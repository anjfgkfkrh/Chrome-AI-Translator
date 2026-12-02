import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageTranslator, type TranslateGroups, type TranslateOptions } from "../../src/content/page-translator";
import type { RequestGroup } from "../../src/shared/messages";
import { uppercase, uppercaseTranslate } from "../helpers/mock-translator";
import { structureSnapshot, textSnapshot } from "../helpers/snapshot";

function loadFixture(name: string): void {
  // new URL(..., import.meta.url)은 Vite가 자산 주소로 바꿔 버리므로 경로로 읽는다.
  const html = readFileSync(path.resolve(import.meta.dirname, "../fixtures", name), "utf8");
  const parsed = new DOMParser().parseFromString(html, "text/html");
  document.replaceChild(document.importNode(parsed.documentElement, true), document.documentElement);
}

/** 목 번역기를 감싸 번역 요청을 기록한다. */
function recordingTranslator() {
  const requests: RequestGroup[][] = [];
  const translate = vi.fn<TranslateGroups>(async (groups, deliver) => {
    requests.push(groups);
    deliver(uppercase(groups));
  });
  const segments = () => requests.map((groups) => groups.map((group) => group.segments));
  return { requests, segments, translate };
}

describe.each(["sentences.html", "layout.html"])("%s", (fixture) => {
  it("10.1 번역 전후로 태그·순서·개수·속성·텍스트 노드 위치가 같다", async () => {
    loadFixture(fixture);
    const structure = structureSnapshot();
    const texts = textSnapshot();

    await new PageTranslator(document.body).translate(uppercaseTranslate);

    expect(textSnapshot()).not.toEqual(texts); // 실제로 바뀐 텍스트가 있어야 비교가 의미 있다
    expect(structureSnapshot()).toBe(structure);
  });

  it("10.2 원문 보기 후 모든 텍스트 노드가 번역 전과 문자 단위로 같다", async () => {
    loadFixture(fixture);
    const texts = textSnapshot();
    const page = new PageTranslator(document.body);

    await page.translate(uppercaseTranslate);
    await page.showOriginal();

    expect(textSnapshot()).toEqual(texts);
  });
});

describe("PageTranslator", () => {
  it("번역 요청은 문맥 단위로 묶고, 건너뛸 텍스트는 넣지 않는다 (10.4)", async () => {
    loadFixture("sentences.html");
    const { segments, translate } = recordingTranslator();

    await new PageTranslator(document.body).translate(translate);

    expect(segments()).toEqual([
      [
        ["We'll", "email you a confirmation link", "to complete sign up."],
        ["By continuing, you agree to our", "Terms of Service", "and", "Privacy Policy"],
        ["Code with an AI agent in your terminal using the open source", "CLI."],
        ["Build agents with code using LangChain, LangGraph, and Deep Agents."],
        ["Get started"],
      ],
    ]);
  });

  it("번역하지 않는 텍스트(코드·문장 부호)가 낀 그룹에만 context를 붙여 보낸다 (10.4, 13장)", async () => {
    loadFixture("sentences.html");
    const { requests, translate } = recordingTranslator();

    await new PageTranslator(document.body).translate(translate);

    expect(requests[0]!.map((group) => group.context)).toEqual([
      undefined,
      "By continuing, you agree to our Terms of Service and Privacy Policy.",
      "Code with an AI agent in your terminal using the open source dcode CLI.",
      undefined,
      undefined,
    ]);
  });

  it("blockOf: 같은 그룹의 노드는 같은 객체를 돌려주고 original은 그룹 전체다", async () => {
    loadFixture("sentences.html");
    const page = new PageTranslator(document.body);
    await page.translate(uppercaseTranslate);

    const signup = document.getElementById("signup")!;
    const first = page.blockOf(signup.firstChild as Text);
    const second = page.blockOf(signup.querySelector("a")!.firstChild as Text);

    expect(first).toBeDefined();
    expect(second).toBe(first);
    expect(first!.original).toBe("We'll email you a confirmation link to complete sign up.");
    expect(first!.translated).toBe("WE'LL EMAIL YOU A CONFIRMATION LINK TO COMPLETE SIGN UP.");
  });

  it("blockOf: context가 있으면 original이 context와 같고, 원문 보기 뒤에는 undefined다", async () => {
    loadFixture("sentences.html");
    const page = new PageTranslator(document.body);
    const { requests, translate } = recordingTranslator();
    await page.translate(translate);

    const terms = document.getElementById("terms")!;
    const context = requests[0]!.find((group) => group.context?.startsWith("By continuing"))!.context;
    const node = terms.querySelector("a")!.firstChild as Text;
    expect(page.blockOf(node)!.original).toBe(context);

    await page.showOriginal();
    expect(page.blockOf(node)).toBeUndefined();
  });

  it("화면에 보이는 그룹부터 보낸다 (SPEC 4.5)", async () => {
    document.body.innerHTML = `<p>First in document</p><p id="visible">Visible now</p><p>Last in document</p>`;
    vi.spyOn(document.getElementById("visible")!, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 100, top: 100, left: 0, right: 300, bottom: 120, width: 300, height: 20, toJSON: () => ({}),
    } as DOMRect);
    const { segments, translate } = recordingTranslator();

    await new PageTranslator(document.body).translate(translate);

    expect(segments()).toEqual([[["Visible now"], ["First in document"], ["Last in document"]]]);
  });

  it("changed를 주면 그 노드가 속한 블록만 모아 번역한다 (SPEC 4.6)", async () => {
    document.body.innerHTML = "<p>Stays English</p>";
    const page = new PageTranslator(document.body);
    document.body.insertAdjacentHTML("beforeend", "<p>Added</p>");
    const { segments, translate } = recordingTranslator();

    await page.translate(translate, [document.body.lastElementChild!]);

    expect(segments()).toEqual([[["Added"]]]);
    expect(document.body.textContent).toBe("Stays EnglishADDED");
  });

  it("앞뒤 공백은 그대로 두고 가운데 텍스트만 바꾼다", async () => {
    document.body.innerHTML = "<button>  Get started  </button>";

    await new PageTranslator(document.body).translate(uppercaseTranslate);

    expect(document.querySelector("button")!.firstChild!.nodeValue).toBe("  GET STARTED  ");
  });

  it("결과가 나오는 대로 화면에 넣는다", async () => {
    document.body.innerHTML = "<p>First block</p><p>Second block</p>";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const page = new PageTranslator(document.body);

    const translating = page.translate(async (groups, deliver) => {
      deliver(uppercase(groups.slice(0, 1)));
      await gate;
      deliver(uppercase(groups.slice(1)));
    });
    await vi.waitFor(() => expect(document.body.textContent).toBe("FIRST BLOCKSecond block"));
    release();
    await translating;

    expect(document.body.textContent).toBe("FIRST BLOCKSECOND BLOCK");
  });

  it("원문 보기 ↔ 번역 보기는 번역기를 다시 부르지 않는다 (시나리오 3)", async () => {
    document.body.innerHTML = `<p>Hello <a href="#">world</a></p>`;
    const { translate } = recordingTranslator();
    const page = new PageTranslator(document.body);

    await page.translate(translate);
    await page.showOriginal();
    expect(document.body.textContent).toBe("Hello world");
    expect(page.mode).toBe("original");

    await page.showTranslation();
    expect(document.body.textContent).toBe("HELLO WORLD");
    expect(page.mode).toBe("translation");
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it("원문 보기에서 다시 번역하면 기억한 번역문은 요청 없이 보이고, 새 텍스트만 요청한다", async () => {
    document.body.innerHTML = "<p>Remembered</p>";
    const { segments, translate } = recordingTranslator();
    const page = new PageTranslator(document.body);

    await page.translate(translate);
    await page.showOriginal();
    document.body.insertAdjacentHTML("beforeend", "<p>Added later</p>");
    await page.translate(translate);

    expect(segments()).toEqual([[["Remembered"]], [["Added later"]]]);
    expect(document.body.textContent).toBe("REMEMBEREDADDED LATER");
  });

  it("번역 요청이 실패하면 오류를 던지지만 이미 번역한 부분은 그대로 둔다 (시나리오 5)", async () => {
    document.body.innerHTML = "<p>Already translated</p>";
    const page = new PageTranslator(document.body);
    await page.translate(uppercaseTranslate);
    await page.showOriginal();
    document.body.insertAdjacentHTML("beforeend", "<p>Request fails</p>");

    await expect(
      page.translate(async () => {
        throw new Error("network down");
      }),
    ).rejects.toThrow("network down");

    expect(document.body.textContent).toBe("ALREADY TRANSLATEDRequest fails");
    expect(page.mode).toBe("translation");
  });

  it("이미 번역한 노드는 다시 요청하지 않고, 새로 생긴 텍스트만 요청한다", async () => {
    document.body.innerHTML = "<p>First</p>";
    const { segments, translate } = recordingTranslator();
    const page = new PageTranslator(document.body);

    await page.translate(translate);
    document.body.insertAdjacentHTML("beforeend", "<p>Second</p>");
    await page.translate(translate);

    expect(segments()).toEqual([[["First"]], [["Second"]]]);
    expect(document.body.textContent).toBe("FIRSTSECOND");
  });

  it("수집한 뒤 페이지가 바꾼 노드는 교체하지 않고, 다음 번역 때 다시 모은다 (4.4)", async () => {
    document.body.innerHTML = "<p>Original text</p>";
    const node = document.querySelector("p")!.firstChild as Text;
    const { segments, translate } = recordingTranslator();
    const page = new PageTranslator(document.body);

    await page.translate(async (groups, deliver) => {
      node.nodeValue = "Changed by page"; // 번역을 기다리는 사이 페이지가 바꿈
      return translate(groups, deliver);
    });
    expect(node.nodeValue).toBe("Changed by page");

    await page.translate(translate);
    expect(node.nodeValue).toBe("CHANGED BY PAGE");
    expect(segments()).toEqual([[["Original text"]], [["Changed by page"]]]);
  });

  it("번역 뒤 페이지가 바꾼 텍스트는 원문 보기 때 그대로 둔다", async () => {
    document.body.innerHTML = "<p>Counter label</p>";
    const node = document.querySelector("p")!.firstChild as Text;
    const page = new PageTranslator(document.body);

    await page.translate(uppercaseTranslate);
    node.nodeValue = "Updated by page";
    await page.showOriginal();

    expect(node.nodeValue).toBe("Updated by page");
  });

  it("세그먼트 개수가 다르거나 응답에서 빠진 그룹은 원문으로 둔다", async () => {
    document.body.innerHTML = `<p>Keep <a href="#">this</a></p><p>Missing</p><p>Translate</p>`;
    const page = new PageTranslator(document.body);

    await page.translate(async (groups, deliver) =>
      deliver([
        { id: groups[0]!.id, segments: ["ONLY ONE"] }, // 개수 불일치
        { id: groups[2]!.id, segments: ["TRANSLATED"] }, // groups[1]은 빠짐
      ]),
    );

    expect(document.body.textContent).toBe("Keep thisMissingTRANSLATED");
  });

  it("번역을 기다리는 사이 원문 보기로 바꾸면 번역문은 넣지 않고, 번역 보기 때 보여 준다", async () => {
    document.body.innerHTML = "<p>Slow response</p>";
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const page = new PageTranslator(document.body);

    const translating = page.translate(async (groups, deliver) => {
      await gate;
      deliver(uppercase(groups));
    });
    await page.showOriginal();
    release();
    await translating;
    expect(document.body.textContent).toBe("Slow response");

    await page.showTranslation();
    expect(document.body.textContent).toBe("SLOW RESPONSE");
  });

  it("번역문을 넣는 도중 원문 보기를 누르면 진행 중이던 교체는 멈추고 모두 원문이 된다", async () => {
    document.body.innerHTML = Array.from({ length: 40 }, (_, i) => `<p>Paragraph number ${i}</p>`).join("");
    const texts = textSnapshot();
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (clock += 5)); // 노드 하나에 5ms → 여러 프레임에 걸침
    const page = new PageTranslator(document.body);

    const translating = page.translate(uppercaseTranslate);
    await vi.waitFor(() => expect(document.body.textContent).toContain("PARAGRAPH"));
    await page.showOriginal();
    await translating;

    expect(textSnapshot()).toEqual(texts);
  });
});

describe("문장 부호 겹침", () => {
  it("번역문 끝 문장 부호가 페이지에서 바로 뒤에 오는 문장 부호와 같으면 하나를 뺀다", async () => {
    document.body.innerHTML = `<p>By continuing, you agree to our <a href="#">Terms</a>.</p><p>Done?</p>`;
    const page = new PageTranslator(document.body);

    await page.translate(async (groups, deliver) =>
      deliver([
        { id: groups[0]!.id, segments: ["계속하면", "약관에 동의하게 됩니다."] },
        { id: groups[1]!.id, segments: ["끝났나요?"] },
      ]),
    );

    expect(document.body.textContent).toBe("계속하면 약관에 동의하게 됩니다.끝났나요?");
  });

  it("문장 부호만 있는 번역문은 비우지 않는다", async () => {
    document.body.innerHTML = "<p>Wait <b>now</b>.</p>";
    const page = new PageTranslator(document.body);

    await page.translate(async (groups, deliver) => deliver([{ id: groups[0]!.id, segments: ["잠깐", "."] }]));

    expect(document.body.textContent).toBe("잠깐 ..");
  });
});

/** 요소의 화면 위치를 정한다 (jsdom 창: 1024 x 768). top만 주면 높이 20인 블록. */
function place(element: Element, top: number): void {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    x: 0, y: top, top, left: 0, right: 300, bottom: top + 20, width: 300, height: 20, toJSON: () => ({}),
  } as DOMRect);
}

/**
 * 화면 안·근처·먼 곳·숨음 문단 하나씩. near는 화면 아래 한 화면 안, far는 그보다 멀다. hidden은 크기 0.
 * 문서 순서: far, hidden, screen, near
 */
function positionedPage(): Record<"screen" | "near" | "far" | "hidden", HTMLElement> {
  document.body.innerHTML = `<p id="far">Far away</p><p id="hidden">Hidden text</p><p id="screen">On screen</p><p id="near">Near below</p>`;
  const get = (id: string) => document.getElementById(id)!;
  place(get("screen"), 100);
  place(get("near"), 1000);
  place(get("far"), 5000);
  return { screen: get("screen"), near: get("near"), far: get("far"), hidden: get("hidden") };
}

interface Call {
  /** 그룹별 세그먼트를 이어 붙인 문자열 */
  texts: string[];
  options?: TranslateOptions;
}

/**
 * 범위 정보를 기록하는 목 번역기. 요청 그룹은 모두 번역하고, 캐시만 찾을 그룹은 cached에 있는 텍스트만 돌려준다.
 * options의 id는 텍스트로 바꿔 기록한다.
 */
function scopedTranslator(cached: readonly string[] = []) {
  const calls: Call[] = [];
  const translate = vi.fn<TranslateGroups>(async (groups, deliver, options) => {
    const text = (id: string) => groups.find((group) => group.id === id)!.segments.join(" ");
    const call: Call = { texts: groups.map((group) => group.segments.join(" ")) };
    if (options) {
      call.options = {};
      if (options.screenIds) call.options.screenIds = options.screenIds.map(text);
      if (options.cacheOnlyIds) call.options.cacheOnlyIds = options.cacheOnlyIds.map(text);
    }
    calls.push(call);
    const cacheOnly = new Set(options?.cacheOnlyIds ?? []);
    deliver(uppercase(groups.filter((group) => !cacheOnly.has(group.id) || cached.includes(group.segments.join(" ")))));
  });
  return { calls, translate };
}

/** 테스트용 가짜 IntersectionObserver */
class FakeObserver {
  static instances: FakeObserver[] = [];
  readonly callback: IntersectionObserverCallback;
  readonly rootMargin: string;
  readonly targets = new Set<Element>();

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.rootMargin = options?.rootMargin ?? "0px";
    FakeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.targets.add(target);
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.targets.clear();
  }

  enter(blocks: Element[]): void {
    const entries = blocks.map(
      (target) =>
        ({ target, isIntersecting: true, boundingClientRect: { width: 10, height: 10 } }) as unknown as IntersectionObserverEntry,
    );
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

/** 지금 감시 중인 블록 (가장 최근 observer 기준) */
function observed(): Element[] {
  const observer = FakeObserver.instances[FakeObserver.instances.length - 1];
  return observer ? [...observer.targets] : [];
}

describe("번역 범위 (설계 5.1)", () => {
  beforeEach(() => {
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("범위가 없으면 예전처럼 모두 요청하고 세 번째 인자를 넘기지 않는다", async () => {
    positionedPage();
    const { calls, translate } = scopedTranslator();

    await new PageTranslator(document.body).translate(translate);

    expect(calls).toEqual([{ texts: ["On screen", "Far away", "Hidden text", "Near below"] }]);
    expect(translate.mock.calls[0]!.length).toBe(2);
    expect(observed()).toEqual([]);
  });

  it("near: 화면 안 + 근처를 요청하고(화면 안이 앞), 먼 곳·숨음은 캐시에서만 찾으며 감시한다", async () => {
    const { far, hidden } = positionedPage();
    const { calls, translate } = scopedTranslator();

    await new PageTranslator(document.body).translate(translate, undefined, { scope: "near" });

    expect(calls).toEqual([
      {
        texts: ["On screen", "Near below", "Far away", "Hidden text"],
        options: { screenIds: ["On screen"], cacheOnlyIds: ["Far away", "Hidden text"] },
      },
    ]);
    expect(FakeObserver.instances[0]!.rootMargin).toBe("100% 0px");
    expect(observed()).toEqual([far, hidden]);
    expect(document.body.textContent).toBe("Far awayHidden textON SCREENNEAR BELOW");
  });

  it("visible: 근처가 없어 화면 밖은 모두 캐시에서만 찾는다", async () => {
    const { near, far, hidden } = positionedPage();
    const { calls, translate } = scopedTranslator();

    await new PageTranslator(document.body).translate(translate, undefined, { scope: "visible" });

    expect(calls).toEqual([
      {
        texts: ["On screen", "Far away", "Hidden text", "Near below"],
        options: { screenIds: ["On screen"], cacheOnlyIds: ["Far away", "Hidden text", "Near below"] },
      },
    ]);
    expect(FakeObserver.instances[0]!.rootMargin).toBe("0px");
    expect(new Set(observed())).toEqual(new Set([far, hidden, near]));
  });

  it("page: 모두 요청하고(화면 안이 앞) screenIds만 넘기며 감시하지 않는다", async () => {
    positionedPage();
    const { calls, translate } = scopedTranslator();

    await new PageTranslator(document.body).translate(translate, undefined, { scope: "page" });

    expect(calls).toEqual([
      { texts: ["On screen", "Far away", "Hidden text", "Near below"], options: { screenIds: ["On screen"] } },
    ]);
    expect(observed()).toEqual([]);
    expect(document.body.textContent).toBe("FAR AWAYHIDDEN TEXTON SCREENNEAR BELOW");
  });

  it("캐시만 찾기에서 결과가 온 그룹은 번역문이 들어가고 그 블록의 감시를 푼다", async () => {
    const { hidden } = positionedPage();
    const { translate } = scopedTranslator(["Far away"]);

    await new PageTranslator(document.body).translate(translate, undefined, { scope: "near" });

    expect(document.body.textContent).toBe("FAR AWAYHidden textON SCREENNEAR BELOW");
    expect(observed()).toEqual([hidden]);
  });

  it("요청할 그룹이 없어도 캐시만 찾을 그룹이 있으면 번역기를 부른다", async () => {
    document.body.innerHTML = `<p id="far">Far away</p>`;
    place(document.getElementById("far")!, 5000);
    const { calls, translate } = scopedTranslator();

    await new PageTranslator(document.body).translate(translate, undefined, { scope: "near" });

    expect(calls).toEqual([{ texts: ["Far away"], options: { screenIds: [], cacheOnlyIds: ["Far away"] } }]);
  });
});

describe("감시와 다가옴 (설계 5.2)", () => {
  beforeEach(() => {
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("감시 중인 노드는 다시 수집하지 않는다", async () => {
    const { far, hidden } = positionedPage();
    const { calls, translate } = scopedTranslator();
    const page = new PageTranslator(document.body);

    await page.translate(translate, undefined, { scope: "near" });
    await page.translate(translate, undefined, { scope: "near" });
    await page.translate(translate, [far, hidden], { scope: "near" });

    expect(calls).toHaveLength(1);
    expect(observed()).toEqual([far, hidden]);
  });

  it("블록이 다가오면 onEnter로 알리고, entered로 번역하면 모두 요청하고 화면 안 것은 screenIds다", async () => {
    const { far, hidden } = positionedPage();
    const onEnter = vi.fn<(blocks: Element[]) => void>();
    const { calls, translate } = scopedTranslator();
    const page = new PageTranslator(document.body, { onEnter });
    await page.translate(translate, undefined, { scope: "near" });

    place(far, 100); // 화면 안으로 스크롤
    place(hidden, 1000); // 보이게 되어 근처에 있음
    FakeObserver.instances[0]!.enter([hidden, far]);
    await vi.waitFor(() => expect(onEnter).toHaveBeenCalledTimes(1));
    const blocks = onEnter.mock.calls[0]![0];
    expect(blocks).toEqual([far, hidden]); // 문서 순서
    expect(observed()).toEqual([]);

    await page.translate(translate, blocks, { scope: "near", entered: true });

    expect(calls[1]).toEqual({ texts: ["Far away", "Hidden text"], options: { screenIds: ["Far away"] } });
    expect(document.body.textContent).toBe("FAR AWAYHIDDEN TEXTON SCREENNEAR BELOW");
  });

  it("pretranslateHidden: 첫 요청 뒤 캐시에서 못 찾은 숨음 그룹을 두 번째 요청으로 보낸다", async () => {
    const { far } = positionedPage();
    const { calls, translate } = scopedTranslator();

    await new PageTranslator(document.body).translate(translate, undefined, { scope: "near", pretranslateHidden: true });

    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ texts: ["Hidden text"] });
    expect(translate.mock.calls[1]!.length).toBe(2);
    expect(observed()).toEqual([far]);
    expect(document.body.textContent).toBe("Far awayHIDDEN TEXTON SCREENNEAR BELOW");
  });

  it("pretranslateHidden: 캐시에서 찾은 숨음 그룹은 다시 보내지 않는다", async () => {
    positionedPage();
    const { calls, translate } = scopedTranslator(["Hidden text"]);

    await new PageTranslator(document.body).translate(translate, undefined, { scope: "near", pretranslateHidden: true });

    expect(calls).toHaveLength(1);
  });

  it("pretranslateHidden: 첫 요청이 실패하면 두 번째 요청을 보내지 않는다", async () => {
    positionedPage();
    const translate = vi.fn<TranslateGroups>(async () => {
      throw new Error("network down");
    });

    await expect(
      new PageTranslator(document.body).translate(translate, undefined, { scope: "near", pretranslateHidden: true }),
    ).rejects.toThrow("network down");

    expect(translate).toHaveBeenCalledTimes(1);
  });

  it.each(["showOriginal", "reset", "stopWatching"] as const)(
    "%s는 감시를 모두 풀고, 다시 번역하면 다시 분류해 감시한다",
    async (method) => {
      const { far, hidden } = positionedPage();
      const { calls, translate } = scopedTranslator();
      const page = new PageTranslator(document.body);
      await page.translate(translate, undefined, { scope: "near" });
      expect(observed()).toEqual([far, hidden]);

      await page[method]();
      expect(observed()).toEqual([]);

      await page.translate(translate, undefined, { scope: "near" });
      expect(observed()).toEqual([far, hidden]);
      expect(calls[1]!.options!.cacheOnlyIds).toEqual(["Far away", "Hidden text"]);
    },
  );

  it("페이지에서 빠진 블록은 다음 번역 때 감시 목록에서 지운다", async () => {
    const { far, hidden } = positionedPage();
    const { calls, translate } = scopedTranslator();
    const page = new PageTranslator(document.body);
    await page.translate(translate, undefined, { scope: "near" });

    hidden.remove();
    await page.translate(translate, undefined, { scope: "near" });

    expect(calls).toHaveLength(1);
    expect(observed()).toEqual([far]);
  });
});
