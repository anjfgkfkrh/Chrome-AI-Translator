import type { Page, Worker } from "@playwright/test";
import path from "node:path";
import { expect, test, TEST_EXTENSION_PATH } from "./fixtures";
import { apiCalls, injectContentScript, mockTranslationApi, storeSettings, tabIdOf } from "./sw-helpers";

// 화면 근처 번역 (설계 1절 성공 기준, 8절 E2E). 기본 설정(화면 근처, 첫 화면 나눠 보내기 켬, 숨은 텍스트 미리 번역 끔)으로 돌린다.

const FIXTURE_ORIGIN = "http://aitranslator.test";
const FIXTURES_DIR = path.resolve(import.meta.dirname, "../fixtures");
const LONG = `${FIXTURE_ORIGIN}/long.html`;
const MENU = `${FIXTURE_ORIGIN}/menu.html`;
const API_KEY = { apiKeys: { anthropic: "sk-ant-e2e" } };

test.use({ extensionPath: TEST_EXTENSION_PATH });

test.beforeEach(async ({ context, serviceWorker }) => {
  await context.route(`${FIXTURE_ORIGIN}/**`, (route) =>
    route.fulfill({ path: path.join(FIXTURES_DIR, new URL(route.request().url()).pathname) }),
  );
  await mockTranslationApi(serviceWorker);
});

/** 번역 요청에 들어 있던 세그먼트 (호출마다 한 목록) */
async function requestedTexts(serviceWorker: Worker): Promise<string[][]> {
  return (await apiCalls(serviceWorker)).map((call) => {
    const groups = JSON.parse(JSON.parse(call.body).messages[0].content).groups as { segments: string[] }[];
    return groups.flatMap((group) => group.segments);
  });
}

const original = (i: number) => `Paragraph number ${i} of a long article.`;
const translated = (i: number) => original(i).toUpperCase();

/** long.html 문단 번호를 화면 안과 근처(위아래 한 화면)로 나눈다. 제품의 위치 분류와 같은 기준이다. */
function paragraphsByPosition(page: Page): Promise<{ screen: number[]; near: number[] }> {
  return page.evaluate(() => {
    const h = window.innerHeight;
    const screen: number[] = [];
    const near: number[] = [];
    for (let i = 1; i <= 150; i++) {
      const rect = document.getElementById(`p${i}`)!.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < h) screen.push(i);
      else if (rect.bottom > -h && rect.top < 2 * h) near.push(i);
    }
    return { screen, near };
  });
}

/** 번역문으로 바뀐 문단 번호 */
function translatedParagraphs(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const done: number[] = [];
    for (let i = 1; i <= 150; i++) {
      const text = document.getElementById(`p${i}`)!.textContent!;
      if (text === text.toUpperCase()) done.push(i);
    }
    return done;
  });
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => from + k);

/** 한 화면씩 끝까지 내려가며 그때마다 화면 안 문단이 번역되기를 기다린다. */
async function scrollToEnd(page: Page): Promise<void> {
  for (;;) {
    const atEnd = await page.evaluate(() => {
      window.scrollBy(0, window.innerHeight);
      return window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    });
    const { screen } = await paragraphsByPosition(page);
    await expect.poll(() => translatedParagraphs(page)).toEqual(expect.arrayContaining(screen));
    if (atEnd) return;
  }
}

test("long.html: 첫 요청에는 화면 근처 문단만 있고, 화면 안 문단은 따로 3개 요청으로 나뉜다", async ({
  page,
  serviceWorker,
}) => {
  await storeSettings(serviceWorker, API_KEY);
  await page.goto(LONG);
  const { screen, near } = await paragraphsByPosition(page);
  expect(screen.length).toBeGreaterThanOrEqual(3);
  expect(near.length).toBeGreaterThan(0);

  await injectContentScript(serviceWorker, LONG);
  await expect.poll(() => translatedParagraphs(page)).toEqual([...screen, ...near].sort((a, b) => a - b));

  const calls = await requestedTexts(serviceWorker);
  const all = calls.flat();
  expect(all).not.toContain(original(150));
  // 화면 근처 문단 말고는 요청하지 않았다.
  expect(new Set(all)).toEqual(new Set([...screen, ...near].map(original)));

  const screenTexts = new Set(screen.map(original));
  const screenCalls = calls.filter((texts) => texts.some((text) => screenTexts.has(text)));
  // 화면 안 문단이 든 요청에는 근처 문단이 섞이지 않고, 3개로 나뉜다.
  expect(screenCalls).toHaveLength(3);
  for (const texts of screenCalls) expect(texts.every((text) => screenTexts.has(text))).toBe(true);
});

test("long.html: 아래로 스크롤하면 새로 다가온 문단을 요청하고, 끝까지 내려가면 모두 번역된다", async ({
  page,
  serviceWorker,
}) => {
  await storeSettings(serviceWorker, API_KEY);
  await page.goto(LONG);
  const first = await paragraphsByPosition(page);
  await injectContentScript(serviceWorker, LONG);
  await expect.poll(() => translatedParagraphs(page)).toEqual([...first.screen, ...first.near]);
  const before = (await apiCalls(serviceWorker)).length;
  const lastNear = Math.max(...first.near);
  expect(await translatedParagraphs(page)).not.toContain(lastNear + 1);

  // 한 화면 내리면 근처였던 문단이 화면에 들어오고, 그 아래 문단이 새로 근처가 된다.
  await page.evaluate(() => window.scrollBy(0, window.innerHeight));
  const second = await paragraphsByPosition(page);
  const newlyNear = second.near.filter((i) => i > lastNear);
  expect(newlyNear.length).toBeGreaterThan(0);
  await expect.poll(async () => (await apiCalls(serviceWorker)).length).toBeGreaterThan(before);
  await expect.poll(() => translatedParagraphs(page)).toEqual(expect.arrayContaining(newlyNear));
  const newTexts = (await requestedTexts(serviceWorker)).slice(before).flat();
  expect(newTexts).toEqual(expect.arrayContaining(newlyNear.map(original)));

  await scrollToEnd(page);
  await expect(page.locator("#p150")).toHaveText(translated(150));
  await expect.poll(() => translatedParagraphs(page)).toEqual(range(1, 150));
});

test("long.html: 끝까지 번역해 둔 페이지는 다시 방문하면 스크롤하지 않아도 끝까지 번역되고 API를 부르지 않는다", async ({
  page,
  serviceWorker,
}) => {
  await storeSettings(serviceWorker, API_KEY);
  await page.goto(LONG);
  await injectContentScript(serviceWorker, LONG);
  await expect(page.locator("#p1")).toHaveText(translated(1));
  await scrollToEnd(page);
  await expect.poll(() => translatedParagraphs(page)).toEqual(range(1, 150));
  // 마지막 요청의 결과가 캐시에 들어갈 때까지 잠깐 기다린다.
  await page.waitForTimeout(500);
  const before = (await apiCalls(serviceWorker)).length;

  await page.reload();
  await page.evaluate(() => window.scrollTo(0, 0));
  await injectContentScript(serviceWorker, LONG);

  await expect(page.locator("#p150")).toHaveText(translated(150));
  await expect.poll(() => translatedParagraphs(page)).toEqual(range(1, 150));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.waitForTimeout(500);
  expect(await apiCalls(serviceWorker)).toHaveLength(before);
});

test.describe("숨은 메뉴 (menu.html)", () => {
  const items = ["Account settings", "Billing history", "Sign out of this device"];

  test("미리 번역 끔: 보이기 전에는 요청하지 않고, 보이게 하면 번역한다", async ({ page, serviceWorker }) => {
    await storeSettings(serviceWorker, API_KEY);
    await page.goto(MENU);
    await injectContentScript(serviceWorker, MENU);
    await expect(page.locator("#intro")).toHaveText("THIS PAGE HAS A MENU THAT STAYS HIDDEN UNTIL YOU OPEN IT.");
    await page.waitForTimeout(500);
    for (const item of items) expect((await requestedTexts(serviceWorker)).flat()).not.toContain(item);
    await expect(page.locator("#item1")).toHaveText("Account settings");

    await page.locator("#toggle").click();

    await expect(page.locator("#item1")).toHaveText("ACCOUNT SETTINGS");
    await expect(page.locator("#item3")).toHaveText("SIGN OUT OF THIS DEVICE");
    expect((await requestedTexts(serviceWorker)).flat()).toEqual(expect.arrayContaining(items));
  });

  test("미리 번역 켬: 보이게 하지 않아도 번역한다", async ({ page, serviceWorker }) => {
    await storeSettings(serviceWorker, { ...API_KEY, pretranslateHidden: true });
    await page.goto(MENU);
    await injectContentScript(serviceWorker, MENU);

    await expect(page.locator("#item1")).toHaveText("ACCOUNT SETTINGS");
    await expect(page.locator("#item2")).toHaveText("BILLING HISTORY");
    await expect(page.locator("#item3")).toHaveText("SIGN OUT OF THIS DEVICE");
    await expect(page.locator("#menu")).toBeHidden();
  });
});

test('"페이지 전체": 스크롤하지 않아도 p150까지 번역한다', async ({ page, serviceWorker }) => {
  await storeSettings(serviceWorker, { ...API_KEY, translationScope: "page" });
  await page.goto(LONG);
  await injectContentScript(serviceWorker, LONG);

  await expect(page.locator("#p150")).toHaveText(translated(150));
  await expect.poll(() => translatedParagraphs(page)).toEqual(range(1, 150));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("원문 보기 중에는 스크롤해도 API를 부르지 않는다", async ({ page, serviceWorker }) => {
  await storeSettings(serviceWorker, API_KEY);
  await page.goto(LONG);
  const { screen, near } = await paragraphsByPosition(page);
  await injectContentScript(serviceWorker, LONG);
  await expect.poll(() => translatedParagraphs(page)).toEqual([...screen, ...near]);
  await page.waitForTimeout(300);
  const before = (await apiCalls(serviceWorker)).length;

  const tabId = await tabIdOf(serviceWorker, LONG);
  await serviceWorker.evaluate(
    (tabId) => chrome.tabs.sendMessage(tabId, { type: "show-original" }, { frameId: 0 }),
    tabId,
  );
  await expect(page.locator("#p1")).toHaveText(original(1));

  for (let step = 0; step < 8; step++) {
    await page.evaluate(() => window.scrollBy(0, window.innerHeight));
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(500);
  expect(await apiCalls(serviceWorker)).toHaveLength(before);
  await expect(page.locator("#p150")).toHaveText(original(150));
});
