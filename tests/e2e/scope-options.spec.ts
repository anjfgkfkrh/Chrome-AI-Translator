import { expect, test } from "./fixtures";
import { readStorage } from "./sw-helpers";

// 고도화: 화면 근처 번역 — 옵션 페이지 고급 설정의 세 설정 (SPEC 13장 "화면 근처 번역 화면 문구")

test.beforeEach(async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/options/options.html`);
  await page.getByText("고급 설정", { exact: true }).click();
});

test("처음 열면 기본값(화면 근처, 나눠 보내기 켬, 미리 번역 끔)이 보인다", async ({ page }) => {
  const scope = page.getByLabel("번역 범위");
  await expect(scope.locator("option")).toHaveText([
    "보이는 화면만",
    "화면 근처 (위아래 한 화면)",
    "페이지 전체 (예전 방식)",
  ]);
  await expect(scope).toHaveValue("near");
  await expect(page.getByLabel("첫 화면을 나눠 보내 더 빨리 번역")).toBeChecked();
  await expect(page.getByLabel("숨은 텍스트(메뉴·탭)도 미리 번역")).not.toBeChecked();
});

test("바꾸고 저장하면 바뀐 값만 저장되고, 다시 열면 그 값이 보이며, 기본값으로 저장하면 저장값이 지워진다", async ({
  page,
  serviceWorker,
}) => {
  const scope = page.getByLabel("번역 범위");
  const split = page.getByLabel("첫 화면을 나눠 보내 더 빨리 번역");
  const hidden = page.getByLabel("숨은 텍스트(메뉴·탭)도 미리 번역");
  const save = page.getByRole("button", { name: "저장", exact: true });

  // 번역 범위만 바꾼다
  await scope.selectOption({ label: "페이지 전체 (예전 방식)" });
  await save.click();
  await expect(page.getByRole("status")).toHaveText("저장했습니다.");
  expect(await readStorage(serviceWorker)).toEqual({ settings: { apiKeys: {}, translationScope: "page" } });

  // 두 체크박스도 바꾼다
  await split.uncheck();
  await hidden.check();
  await save.click();
  await expect
    .poll(() => readStorage(serviceWorker))
    .toEqual({
      settings: { apiKeys: {}, translationScope: "page", splitFirstScreen: false, pretranslateHidden: true },
    });

  await page.reload();
  await page.getByText("고급 설정", { exact: true }).click();
  await expect(scope).toHaveValue("page");
  await expect(split).not.toBeChecked();
  await expect(hidden).toBeChecked();

  // 기본값으로 되돌려 저장하면 저장값이 지워진다
  await scope.selectOption({ label: "화면 근처 (위아래 한 화면)" });
  await split.check();
  await hidden.uncheck();
  await save.click();
  await expect.poll(() => readStorage(serviceWorker)).toEqual({ settings: { apiKeys: {} } });
});
