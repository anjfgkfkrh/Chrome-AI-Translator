import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TranslationController } from "../../src/content/controller";
import type { RequestGroup } from "../../src/shared/messages";
import type { ScopeSettings } from "../../src/shared/storage";
import { uppercase } from "../helpers/mock-translator";
import { createPort, installChromeMock } from "./chrome-mock";

let chromeMock: ReturnType<typeof installChromeMock>;
/** 콘텐츠 스크립트가 연 번역 포트 (receive = 백그라운드가 보낸 메시지) */
let ports: ReturnType<typeof createPort>[];
/** 테스트가 끝나면 감시를 멈춘다. 남겨 두면 다음 테스트의 DOM 변경을 보고 요청을 보낸다. */
const controllers: TranslationController[] = [];

function newController(): TranslationController {
  const controller = new TranslationController(document.body);
  controllers.push(controller);
  return controller;
}

afterEach(() => {
  controllers.splice(0).forEach((controller) => controller.dispose());
});

beforeEach(() => {
  chromeMock = installChromeMock();
  ports = [];
  chromeMock.connect.mockImplementation(() => {
    const port = createPort({});
    ports.push(port);
    return port.port;
  });
  document.querySelectorAll("aitranslator-toast").forEach((toast) => toast.remove());
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

/** 마지막 포트로 보낸 번역 요청 그룹 */
function requested(): RequestGroup[] {
  return ports.at(-1)!.posted.find((message) => message.type === "translate").groups;
}

function toastRoot(): ShadowRoot | null | undefined {
  return document.querySelector("aitranslator-toast")?.shadowRoot;
}

describe("TranslationController: 원문 찾기 (설계 4·7절)", () => {
  Range.prototype.getBoundingClientRect = () =>
    ({ left: 10, top: 100, width: 40, bottom: 120, right: 50, height: 20, x: 10, y: 100 }) as DOMRect;

  const lookupLabel = () => document.querySelector("aitranslator-lookup");

  /** 번역을 마치고 번역문 "HELLO WORLD"를 Option+드래그한 상태로 만든다. */
  async function translatedAndSelected() {
    document.body.innerHTML = "<p>Hello world</p>";
    const controller = newController();
    const translating = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await translating;
    const node = document.querySelector("p")!.firstChild as Text;
    const select = () => {
      document.getSelection()!.setBaseAndExtent(node, 0, node, 5);
      document.dispatchEvent(new MouseEvent("mouseup", { altKey: true, bubbles: true }));
    };
    return { controller, select };
  }

  it("번역 전에는 찾지 않는다", () => {
    document.body.innerHTML = "<p>Hello world</p>";
    newController();
    const node = document.querySelector("p")!.firstChild as Text;
    document.getSelection()!.setBaseAndExtent(node, 0, node, 5);
    document.dispatchEvent(new MouseEvent("mouseup", { altKey: true, bubbles: true }));

    expect(lookupLabel()).toBeNull();
    expect(chromeMock.runtimeSendMessage).not.toHaveBeenCalled();
  });

  it("번역문을 Option+드래그하면 라벨이 뜨고, 원문 보기로 바꾸면 닫힌다", async () => {
    const { controller, select } = await translatedAndSelected();
    select();
    expect(lookupLabel()).not.toBeNull();
    expect(chromeMock.runtimeSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "find-source", selection: "HELLO", original: "Hello world" }),
    );

    await controller.showOriginal();
    expect(lookupLabel()).toBeNull();
  });

  it("다시 번역하면 닫힌다", async () => {
    const { controller, select } = await translatedAndSelected();
    select();
    expect(lookupLabel()).not.toBeNull();

    await controller.retranslate();
    expect(lookupLabel()).toBeNull();
  });

  it("dispose()하면 닫히고 더 찾지 않는다", async () => {
    const { controller, select } = await translatedAndSelected();
    select();
    controller.dispose();
    expect(lookupLabel()).toBeNull();

    select();
    expect(lookupLabel()).toBeNull();
  });
});

describe("TranslationController (SPEC 4.5, 4.9)", () => {
  it("처음에는 대기 상태다", () => {
    document.body.innerHTML = "<p>Hello</p>";

    expect(newController().state()).toEqual({
      status: "idle",
      progress: { done: 0, total: 0 },
      error: undefined,
      partial: false,
    });
  });

  it("번역 중에는 결과가 오는 대로 진행률이 오르고, 끝나면 번역 완료가 된다", async () => {
    document.body.innerHTML = "<p>First</p><p>Second</p>";
    const controller = newController();

    const translating = controller.translate();
    expect(controller.state()).toMatchObject({ status: "translating", progress: { done: 0, total: 2 } });

    const [first, second] = requested();
    ports[0]!.receive({ type: "results", groups: uppercase([first!]) });
    expect(controller.state()).toMatchObject({ status: "translating", progress: { done: 1, total: 2 } });

    ports[0]!.receive({ type: "results", groups: uppercase([second!]) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await translating;

    expect(controller.state()).toMatchObject({ status: "translated", progress: { done: 2, total: 2 } });
    expect(document.body.textContent).toBe("FIRSTSECOND");
    expect(ports[0]!.port.disconnect).toHaveBeenCalled();
  });

  it("원문 보기 → 원문 표시 중, 다시 번역하면 요청 없이 번역 완료 (시나리오 3)", async () => {
    document.body.innerHTML = "<p>Hello</p>";
    const controller = newController();
    const translating = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await translating;

    await controller.showOriginal();
    expect(controller.state().status).toBe("original");
    expect(document.body.textContent).toBe("Hello");

    await controller.translate();
    expect(controller.state().status).toBe("translated");
    expect(document.body.textContent).toBe("HELLO");
    expect(chromeMock.connect).toHaveBeenCalledTimes(1);
  });

  it("키 오류면 오류 상태가 되고 '설정 열기'가 붙은 알림을 띄운다. 이미 번역된 부분은 그대로다 (시나리오 5)", async () => {
    document.body.innerHTML = "<p>Done</p>";
    const controller = newController();
    const first = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await first;
    document.body.insertAdjacentHTML("beforeend", "<p>Added later</p>");

    const second = controller.translate();
    ports[1]!.receive({ type: "error", message: "API 키를 확인하세요.", needsSettings: true });
    await second;

    expect(controller.state()).toMatchObject({ status: "error", error: "API 키를 확인하세요." });
    expect(document.body.textContent).toBe("DONEAdded later");
    expect(toastRoot()?.textContent).toContain("API 키를 확인하세요.");
    const settings = [...toastRoot()!.querySelectorAll("button")].find((button) => button.textContent === "설정 열기");
    settings!.click();
    expect(chromeMock.runtimeSendMessage).toHaveBeenCalledWith({ type: "open-options" });
  });

  it("키 오류가 아니면 알림에 '설정 열기'를 붙이지 않는다", async () => {
    document.body.innerHTML = "<p>Hello</p>";
    const controller = newController();

    const translating = controller.translate();
    ports[0]!.receive({
      type: "error",
      message: "요청 한도를 초과했습니다. 잠시 후 다시 시도하세요.",
      needsSettings: false,
    });
    await translating;

    expect(toastRoot()?.textContent).toContain("요청 한도를 초과했습니다.");
    expect(toastRoot()?.textContent).not.toContain("설정 열기");
  });

  it("일부만 실패하면 번역 완료 + 일부 실패로 표시하고 알림을 띄운다", async () => {
    document.body.innerHTML = "<p>One</p><p>Two</p>";
    const controller = newController();

    const translating = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested().slice(0, 1)) });
    ports[0]!.receive({ type: "done", failed: 1, error: "네트워크에 연결할 수 없습니다. 인터넷 연결을 확인하세요." });
    await translating;

    expect(controller.state()).toMatchObject({ status: "translated", partial: true, progress: { done: 2, total: 2 } });
    expect(toastRoot()?.textContent).toContain("일부는 번역하지 못해 원문으로 두었습니다.");
  });

  it("백그라운드와 연결이 끊기면 오류로 알린다", async () => {
    document.body.innerHTML = "<p>Hello</p>";
    const controller = newController();

    const translating = controller.translate();
    ports[0]!.close();
    await translating;

    expect(controller.state()).toMatchObject({
      status: "error",
      error: "번역 실패: 백그라운드와 연결이 끊어졌습니다.",
    });
  });

  it("번역을 기다리는 동안 20초마다 ping을 보낸다", () => {
    vi.useFakeTimers();
    try {
      document.body.innerHTML = "<p>Hello</p>";
      void newController().translate();

      vi.advanceTimersByTime(20_000);

      expect(ports[0]!.posted).toContainEqual({ type: "ping" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("동적 콘텐츠 (SPEC 4.6)", () => {
  /** 디바운스(300ms)가 지나고도 남을 만큼 기다린다. */
  const pause = () => new Promise((resolve) => setTimeout(resolve, 500));

  async function translated(controller: TranslationController, port = ports.length - 1): Promise<void> {
    ports[port]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[port]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));
  }

  it("번역 보기 중에 새로 들어온 텍스트도 번역한다", async () => {
    document.body.innerHTML = "<p>First</p>";
    const controller = newController();
    void controller.translate();
    await translated(controller);

    document.body.insertAdjacentHTML("beforeend", "<p>Arrived later</p>");

    await vi.waitFor(() => expect(ports).toHaveLength(2), { timeout: 2_000 });
    expect(requested().map((group) => group.segments)).toEqual([["Arrived later"]]);
    await translated(controller);
    await vi.waitFor(() => expect(document.body.textContent).toBe("FIRSTARRIVED LATER"));
  });

  it("우리가 넣은 번역문 때문에 다시 요청하지 않는다 (무한 반복 방지)", async () => {
    document.body.innerHTML = "<p>One</p><p>Two</p>";
    const controller = newController();
    void controller.translate();
    await translated(controller);

    await pause();

    expect(ports).toHaveLength(1);
  });

  it("원문 보기 중에는 새 텍스트를 번역하지 않는다", async () => {
    document.body.innerHTML = "<p>First</p>";
    const controller = newController();
    void controller.translate();
    await translated(controller);
    await controller.showOriginal();

    document.body.insertAdjacentHTML("beforeend", "<p>While original</p>");
    await pause();

    expect(ports).toHaveLength(1);
  });

  it("번역 전체를 멈춘 오류가 나면 감시도 멈춘다 (같은 오류 되풀이 방지)", async () => {
    document.body.innerHTML = "<p>First</p>";
    const controller = newController();
    const translating = controller.translate();
    ports[0]!.receive({ type: "error", message: "API 키를 확인하세요.", needsSettings: true });
    await translating;

    document.body.insertAdjacentHTML("beforeend", "<p>After error</p>");
    await pause();

    expect(ports).toHaveLength(1);
  });
});

describe("확장 프로그램과 끊긴 콘텐츠 스크립트", () => {
  it("확장을 새로고침해 끊기면 페이지가 바뀌어도 요청하지 않고 감시를 멈춘다", async () => {
    document.body.innerHTML = "<p>First</p>";
    const controller = newController();
    const translating = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await translating;

    (chrome.runtime as { id?: string }).id = undefined;
    document.body.insertAdjacentHTML("beforeend", "<p>After reload</p>");
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(ports).toHaveLength(1);
  });
});

describe("사이트별 자동 번역으로 열렸을 때 (SPEC 13장)", () => {
  const missingKey = { type: "error", message: "API 키를 먼저 설정하세요", needsSettings: true, missingKey: true };

  it("키가 없으면 알림 없이 건너뛴다", async () => {
    document.body.innerHTML = "<p>Hello</p>";
    const controller = newController();

    const translating = controller.translate({ auto: true });
    ports[0]!.receive(missingKey);
    await translating;

    expect(toastRoot()).toBeUndefined();
    expect(console.error).not.toHaveBeenCalled();
    expect(controller.state()).toMatchObject({ status: "error", error: "API 키를 먼저 설정하세요" });
    expect(document.body.textContent).toBe("Hello");
  });

  it("자동 번역 사이트라도 직접 번역하면 키가 없다고 알린다", async () => {
    document.body.innerHTML = "<p>Hello</p>";
    const controller = newController();
    const auto = controller.translate({ auto: true });
    ports[0]!.receive(missingKey);
    await auto;

    const manual = controller.translate();
    ports[1]!.receive(missingKey);
    await manual;

    expect(toastRoot()?.textContent).toContain("API 키를 먼저 설정하세요");
  });

  it("키 말고 다른 오류는 자동 번역이어도 알린다", async () => {
    document.body.innerHTML = "<p>Hello</p>";
    const controller = newController();

    const translating = controller.translate({ auto: true });
    ports[0]!.receive({ type: "error", message: "API 키를 확인하세요.", needsSettings: true, missingKey: false });
    await translating;

    expect(toastRoot()?.textContent).toContain("API 키를 확인하세요.");
  });
});

describe("실패 원인 표시 (SPEC 13장)", () => {
  const RATE_LIMITED = "요청 한도를 초과했습니다. 잠시 후 다시 시도하세요.";

  it("일부만 실패하면 \"일부는…\" 알림 아래에 원인 문구를 붙이고, 상태에도 원인을 남긴다", async () => {
    document.body.innerHTML = "<p>One</p><p>Two</p>";
    const controller = newController();

    const translating = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested().slice(0, 1)) });
    ports[0]!.receive({ type: "done", failed: 1, error: RATE_LIMITED });
    await translating;

    expect(controller.state()).toMatchObject({ status: "translated", partial: true, cause: RATE_LIMITED });
    expect(toastRoot()?.querySelector(".message")?.textContent).toBe("일부는 번역하지 못해 원문으로 두었습니다.");
    expect(toastRoot()?.querySelector(".detail")?.textContent).toBe(RATE_LIMITED);
  });

  it("하나도 번역하지 못하면 원인 문구를 오류로 알린다", async () => {
    document.body.innerHTML = "<p>One</p><p>Two</p>";
    const controller = newController();

    const translating = controller.translate();
    ports[0]!.receive({ type: "done", failed: 2, error: RATE_LIMITED });
    await translating;

    expect(controller.state()).toMatchObject({ status: "error", error: RATE_LIMITED, partial: false });
    expect(toastRoot()?.querySelector(".message")?.textContent).toBe(RATE_LIMITED);
    expect(toastRoot()?.textContent).not.toContain("일부는");
    expect(toastRoot()?.textContent).not.toContain("설정 열기");
  });

  it("이미 번역된 페이지에서 새 텍스트만 모두 실패하면 일부 실패로 알린다", async () => {
    document.body.innerHTML = "<p>First</p>";
    const controller = newController();
    const first = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await first;
    document.body.insertAdjacentHTML("beforeend", "<p>Added later</p>");

    const second = controller.translate();
    ports[1]!.receive({ type: "done", failed: 1, error: RATE_LIMITED });
    await second;

    expect(controller.state()).toMatchObject({ status: "translated", partial: true, cause: RATE_LIMITED });
    expect(document.body.textContent).toBe("FIRSTAdded later");
  });

  it("다시 번역하면 지난 원인은 지운다", async () => {
    document.body.innerHTML = "<p>One</p><p>Two</p>";
    const controller = newController();
    const first = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested().slice(0, 1)) });
    ports[0]!.receive({ type: "done", failed: 1, error: RATE_LIMITED });
    await first;

    const second = controller.translate();
    ports[1]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[1]!.receive({ type: "done", failed: 0 });
    await second;

    expect(controller.state()).toMatchObject({ status: "translated", partial: false, cause: undefined });
  });
});

describe("캐시 정리의 턴 (SPEC 13장)", () => {
  it("페이지 번역을 시작하는 요청에는 newTurn을, 화면이 바뀌어 더 번역하는 요청에는 붙이지 않는다", async () => {
    document.body.innerHTML = "<p>First</p>";
    const controller = newController();
    void controller.translate();
    expect(ports[0]!.posted[0]).toMatchObject({ type: "translate", newTurn: true });
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));

    document.body.insertAdjacentHTML("beforeend", "<p>Arrived later</p>");

    await vi.waitFor(() => expect(ports).toHaveLength(2), { timeout: 2_000 });
    expect(ports[1]!.posted[0]).toMatchObject({ type: "translate", newTurn: false });
  });
});

describe("이 품질로 다시 번역 (SPEC 13장)", () => {
  it("기억한 번역문을 버리고 원문으로 되돌린 뒤, 처음부터 새 턴으로 다시 요청한다", async () => {
    document.body.innerHTML = "<p>One</p><p>Two</p>";
    const controller = newController();
    const first = controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await first;
    expect(document.body.textContent).toBe("ONETWO");

    await controller.retranslate();

    expect(document.body.textContent).toBe("OneTwo");
    expect(ports).toHaveLength(2);
    expect(ports[1]!.posted[0]).toMatchObject({ type: "translate", newTurn: true });
    expect(requested().map((group) => group.segments)).toEqual([["One"], ["Two"]]);

    ports[1]!.receive({
      type: "results",
      groups: requested().map((group) => ({ id: group.id, segments: group.segments.map((segment) => `[${segment}]`) })),
    });
    ports[1]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(document.body.textContent).toBe("[One][Two]"));
    expect(controller.state().status).toBe("translated");
  });

  it("번역 중에는 다시 번역하지 않는다", async () => {
    document.body.innerHTML = "<p>One</p>";
    const controller = newController();
    void controller.translate();

    await controller.retranslate();

    expect(ports).toHaveLength(1);
  });

  it("다시 번역의 요청에만 retranslate를 붙인다. 그 뒤 화면이 바뀌어 더 번역하는 요청에는 붙이지 않는다", async () => {
    document.body.innerHTML = "<p>One</p>";
    const controller = newController();
    const first = controller.translate();
    expect(ports[0]!.posted[0]).toMatchObject({ type: "translate", retranslate: false });
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await first;

    await controller.retranslate();
    expect(ports[1]!.posted[0]).toMatchObject({ type: "translate", newTurn: true, retranslate: true });
    ports[1]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[1]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));

    document.body.insertAdjacentHTML("beforeend", "<p>Arrived later</p>");

    await vi.waitFor(() => expect(ports).toHaveLength(3), { timeout: 2_000 });
    expect(ports[2]!.posted[0]).toMatchObject({ type: "translate", newTurn: false, retranslate: false });
  });
});

describe("최근 번역 기록 정보 (SPEC 13장 \"기록의 한 건\")", () => {
  function logOf(port: number) {
    return ports[port]!.posted.find((message) => message.type === "translate").log;
  }

  it("페이지 번역마다 새 ID, 화면 변화로 더 번역하면 같은 ID. 주소의 쿼리·해시는 뺀다", async () => {
    history.replaceState(null, "", "/docs/page?token=secret#part");
    document.title = "  Docs Page  ";
    document.body.innerHTML = "<p>First</p>";
    const controller = newController();
    void controller.translate();
    const first = logOf(0);
    expect(first).toMatchObject({ title: "Docs Page", url: `${location.origin}/docs/page`, automatic: false });
    expect(first.id).toMatch(/^[0-9a-z]+-[0-9a-z]+$/);
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));

    document.body.insertAdjacentHTML("beforeend", "<p>Arrived later</p>");
    await vi.waitFor(() => expect(ports).toHaveLength(2), { timeout: 2_000 });
    expect(logOf(1).id).toBe(first.id);

    ports[1]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[1]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));
    await controller.retranslate();
    expect(logOf(2).id).not.toBe(first.id);
    history.replaceState(null, "", "/");
  });

  it("자동 번역으로 열렸으면 그렇게 남긴다", () => {
    document.body.innerHTML = "<p>Hello</p>";
    void newController().translate({ auto: true });

    expect(logOf(0)).toMatchObject({ automatic: true });
  });
});

describe("페이지를 새로 읽지 않는 사이트의 페이지 이동 (SPEC 13장)", () => {
  function translateMessage(port: number) {
    return ports[port]!.posted.find((message) => message.type === "translate");
  }

  async function translatedFirst(controller: TranslationController): Promise<void> {
    void controller.translate();
    ports[0]!.receive({ type: "results", groups: uppercase(requested()) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));
  }

  it("주소가 바뀐 뒤 화면이 바뀌어 더 번역하면 새 건이자 새 턴으로 보낸다", async () => {
    history.replaceState(null, "", "/app");
    document.body.innerHTML = "<p>Home</p>";
    const controller = newController();
    await translatedFirst(controller);

    history.pushState(null, "", "/app/settings");
    document.body.insertAdjacentHTML("beforeend", "<p>Settings screen</p>");

    await vi.waitFor(() => expect(ports).toHaveLength(2), { timeout: 2_000 });
    const next = translateMessage(1);
    expect(next.newTurn).toBe(true);
    expect(next.log.id).not.toBe(translateMessage(0).log.id);
    expect(next.log.url).toBe(`${location.origin}/app/settings`);
    history.replaceState(null, "", "/");
  });

  it("쿼리·해시만 바뀌면 같은 건·같은 턴이다", async () => {
    history.replaceState(null, "", "/search");
    document.body.innerHTML = "<p>Results</p>";
    const controller = newController();
    await translatedFirst(controller);

    history.pushState(null, "", "/search?q=agents#top");
    document.body.insertAdjacentHTML("beforeend", "<p>More results</p>");

    await vi.waitFor(() => expect(ports).toHaveLength(2), { timeout: 2_000 });
    expect(translateMessage(1).newTurn).toBe(false);
    expect(translateMessage(1).log.id).toBe(translateMessage(0).log.id);
    history.replaceState(null, "", "/");
  });
});

/** 요소의 화면 위치를 정한다 (jsdom 창: 1024 x 768). 정하지 않은 요소는 크기 0이라 숨음이다. */
function place(element: Element, top: number): void {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    x: 0, y: top, top, left: 0, right: 300, bottom: top + 20, width: 300, height: 20, toJSON: () => ({}),
  } as DOMRect);
}

/** 화면 안·먼 곳·숨음 문단 하나씩 (문서 순서도 이대로) */
function positionedPage(): Record<"screen" | "far" | "hidden", HTMLElement> {
  document.body.innerHTML = `<p id="screen">On screen</p><p id="far">Far away</p><p id="hidden">Hidden text</p>`;
  const get = (id: string) => document.getElementById(id)!;
  place(get("screen"), 100);
  place(get("far"), 5000);
  return { screen: get("screen"), far: get("far"), hidden: get("hidden") };
}

/** 테스트용 가짜 IntersectionObserver (jsdom에는 없다) */
class FakeObserver {
  static instances: FakeObserver[] = [];
  readonly callback: IntersectionObserverCallback;
  readonly targets = new Set<Element>();

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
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

function latestObserver(): FakeObserver {
  return FakeObserver.instances.at(-1)!;
}

describe("번역 범위 설정 (설계 3절, 5.5, 6절)", () => {
  const NEAR: ScopeSettings = { translationScope: "near", splitFirstScreen: true, pretranslateHidden: false };

  function scopedController(settings: () => Promise<ScopeSettings>): TranslationController {
    const controller = new TranslationController(document.body, { scopeSettings: settings });
    controllers.push(controller);
    return controller;
  }

  function translateMessage(port: number) {
    return ports[port]!.posted.find((message) => message.type === "translate");
  }

  /** 요청 그룹 id → 첫 세그먼트 */
  function textOf(port: number, id: string): string {
    return translateMessage(port).groups.find((group: RequestGroup) => group.id === id).segments[0];
  }

  /** 요청 그룹 중 texts에 든 것만 대문자로 돌려주고 끝낸다. */
  function answer(port: number, texts: string[]): void {
    const groups = translateMessage(port).groups.filter((group: RequestGroup) => texts.includes(group.segments[0]!));
    ports[port]!.receive({ type: "results", groups: uppercase(groups) });
    ports[port]!.receive({ type: "done", failed: 0 });
  }

  beforeEach(() => {
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
  });

  afterEach(() => {
    // chrome 목은 beforeEach에서 다시 넣는다.
    vi.unstubAllGlobals();
  });

  it("범위 설정 함수가 없으면 보내는 메시지에 범위 정보가 없다", () => {
    positionedPage();
    void newController().translate();

    const message = translateMessage(0);
    expect(message).not.toHaveProperty("screenIds");
    expect(message).not.toHaveProperty("cacheOnlyIds");
    expect(message.groups).toHaveLength(3);
  });

  it("translate()·retranslate() 때마다 설정을 받아 오고, 메시지에 screenIds·cacheOnlyIds를 싣는다", async () => {
    positionedPage();
    const settings = vi.fn(async () => NEAR);
    const controller = scopedController(settings);

    const first = controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(1));
    expect(settings).toHaveBeenCalledTimes(1);
    const message = translateMessage(0);
    expect(message.screenIds.map((id: string) => textOf(0, id))).toEqual(["On screen"]);
    expect(message.cacheOnlyIds.map((id: string) => textOf(0, id))).toEqual(["Far away", "Hidden text"]);
    answer(0, ["On screen"]);
    await first;

    await controller.retranslate();
    await vi.waitFor(() => expect(ports).toHaveLength(2));
    expect(settings).toHaveBeenCalledTimes(2);
    expect(translateMessage(1)).toMatchObject({ newTurn: true, retranslate: true });
    expect(translateMessage(1).screenIds).toHaveLength(1);
    expect(translateMessage(1).cacheOnlyIds).toHaveLength(2);
  });

  it("설정을 받아 오지 못하면 기본값(near)으로 번역한다", async () => {
    positionedPage();
    const controller = scopedController(async () => {
      throw new Error("no receiver");
    });

    void controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(1));
    expect(translateMessage(0).cacheOnlyIds).toHaveLength(2);
  });

  it("translate()를 부른 직후부터(설정을 기다리는 동안 포함) 번역 중이다", async () => {
    positionedPage();
    let resolve!: (settings: ScopeSettings) => void;
    const controller = scopedController(() => new Promise((r) => (resolve = r)));

    void controller.translate();
    expect(controller.state().status).toBe("translating");
    expect(ports).toHaveLength(0);

    resolve(NEAR);
    await vi.waitFor(() => expect(ports).toHaveLength(1));
    expect(controller.state().status).toBe("translating");
  });

  it("설정을 기다리는 사이 원문 보기가 오면 그 번역은 시작하지 않는다", async () => {
    positionedPage();
    let resolve!: (settings: ScopeSettings) => void;
    const controller = scopedController(() => new Promise((r) => (resolve = r)));

    const translating = controller.translate();
    await controller.showOriginal();
    expect(controller.state().status).toBe("original");
    resolve(NEAR);
    await translating;

    expect(ports).toHaveLength(0);
    expect(controller.state().status).toBe("original");
  });

  it("진행률 전체 = 요청 그룹 − 캐시만 찾을 그룹 + 캐시에서 찾은 그룹", async () => {
    positionedPage();
    const controller = scopedController(async () => NEAR);

    const translating = controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(1));
    expect(controller.state().progress).toEqual({ done: 0, total: 1 });

    answer(0, ["On screen", "Far away"]);
    await translating;

    expect(controller.state()).toMatchObject({ status: "translated", progress: { done: 2, total: 2 } });
    expect(document.body.textContent).toBe("ON SCREENFAR AWAYHidden text");
  });

  it("숨은 텍스트 미리 번역의 두 번째 요청은 같은 실행이라 newTurn이 false다", async () => {
    positionedPage();
    const controller = scopedController(async () => ({ ...NEAR, pretranslateHidden: true }));

    const translating = controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(1));
    expect(translateMessage(0).newTurn).toBe(true);
    answer(0, ["On screen"]);

    await vi.waitFor(() => expect(ports).toHaveLength(2));
    expect(controller.state().status).toBe("translating");
    const second = translateMessage(1);
    expect(second).toMatchObject({ newTurn: false, retranslate: false });
    expect(second.log.id).toBe(translateMessage(0).log.id);
    expect(second.groups.map((group: RequestGroup) => group.segments[0])).toEqual(["Hidden text"]);
    expect(second).not.toHaveProperty("screenIds");
    expect(second).not.toHaveProperty("cacheOnlyIds");
    answer(1, ["Hidden text"]);
    await translating;

    expect(controller.state().status).toBe("translated");
  });
});

describe("화면에 다가온 블록 (설계 5.2)", () => {
  const NEAR: ScopeSettings = { translationScope: "near", splitFirstScreen: true, pretranslateHidden: false };

  function translateMessage(port: number) {
    return ports[port]!.posted.find((message) => message.type === "translate");
  }

  function answerAll(port: number): void {
    ports[port]!.receive({ type: "results", groups: uppercase(translateMessage(port).groups) });
    ports[port]!.receive({ type: "done", failed: 0 });
  }

  /** 화면 안만 번역하고 먼 곳·숨음은 캐시에서 못 찾은 상태 */
  async function translatedNear(): Promise<{ controller: TranslationController; far: HTMLElement }> {
    const { far } = positionedPage();
    const controller = new TranslationController(document.body, { scopeSettings: async () => NEAR });
    controllers.push(controller);
    const translating = controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(1));
    const screen = translateMessage(0).groups.filter((group: RequestGroup) => group.segments[0] === "On screen");
    ports[0]!.receive({ type: "results", groups: uppercase(screen) });
    ports[0]!.receive({ type: "done", failed: 0 });
    await translating;
    return { controller, far };
  }

  beforeEach(() => {
    FakeObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("다가온 블록은 같은 기록 건, newTurn: false로 요청한다", async () => {
    const { controller, far } = await translatedNear();
    expect([...latestObserver().targets]).toContain(far);

    latestObserver().enter([far]);

    await vi.waitFor(() => expect(ports).toHaveLength(2));
    const message = translateMessage(1);
    expect(message).toMatchObject({ newTurn: false, retranslate: false });
    expect(message.log.id).toBe(translateMessage(0).log.id);
    expect(message.groups.map((group: RequestGroup) => group.segments[0])).toEqual(["Far away"]);
    expect(message.cacheOnlyIds).toBeUndefined();
    answerAll(1);
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));
    expect(far.textContent).toBe("FAR AWAY");
  });

  it("다시 번역 뒤 다가온 블록은 retranslate: true, 다음 translate()나 원문 보기 뒤면 false다", async () => {
    const { controller, far } = await translatedNear();

    await controller.retranslate();
    await vi.waitFor(() => expect(ports).toHaveLength(2));
    const screen = translateMessage(1).groups.filter((group: RequestGroup) => group.segments[0] === "On screen");
    ports[1]!.receive({ type: "results", groups: uppercase(screen) });
    ports[1]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));

    latestObserver().enter([far]);
    await vi.waitFor(() => expect(ports).toHaveLength(3));
    expect(translateMessage(2)).toMatchObject({ newTurn: false, retranslate: true });
    expect(translateMessage(2).log.id).toBe(translateMessage(1).log.id);
    // 결과 없이 끝내 먼 곳 블록은 아직 번역문이 없다.
    ports[2]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));

    // 다음 translate(): 다시 분류해 먼 곳을 감시하고, 다가온 블록에는 retranslate를 붙이지 않는다.
    void controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(4));
    expect(translateMessage(3)).toMatchObject({ newTurn: true, retranslate: false });
    ports[3]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));
    latestObserver().enter([far]);
    await vi.waitFor(() => expect(ports).toHaveLength(5));
    expect(translateMessage(4)).toMatchObject({ newTurn: false, retranslate: false });
  });

  it("다시 번역 뒤 원문 보기를 하면 다시 번역 표시를 끈다", async () => {
    const { controller, far } = await translatedNear();

    await controller.retranslate();
    await vi.waitFor(() => expect(ports).toHaveLength(2));
    ports[1]!.receive({ type: "done", failed: 0 });
    await vi.waitFor(() => expect(controller.state().status).toBe("translated"));

    await controller.showOriginal();
    // 원문 보기 중에는 다가와도 번역하지 않는다.
    latestObserver().enter([far]);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(ports).toHaveLength(2);

    void controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(3));
    expect(translateMessage(2)).toMatchObject({ newTurn: true, retranslate: false });
  });

  it("원문 보기 중에는 다가온 블록을 번역하지 않는다", async () => {
    const { controller, far } = await translatedNear();
    const observer = latestObserver();
    // 원문 보기로 바뀌기 직전에 들어와 알리기를 기다리던 블록
    observer.enter([far]);
    await controller.showOriginal();

    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(ports).toHaveLength(1);
  });

  it("dispose()하면 감시를 멈춘다", async () => {
    const { controller } = await translatedNear();
    expect(latestObserver().targets.size).toBeGreaterThan(0);

    controller.dispose();

    expect(latestObserver().targets.size).toBe(0);
  });

  it("번역 전체 오류(fail)가 나면 감시를 멈춘다", async () => {
    positionedPage();
    const controller = new TranslationController(document.body, { scopeSettings: async () => NEAR });
    controllers.push(controller);
    const translating = controller.translate();
    await vi.waitFor(() => expect(ports).toHaveLength(1));
    expect(latestObserver().targets.size).toBeGreaterThan(0);

    ports[0]!.receive({ type: "error", message: "API 키를 확인하세요.", needsSettings: true });
    await translating;

    expect(controller.state().status).toBe("error");
    expect(latestObserver().targets.size).toBe(0);
  });

  it("확장과 끊긴 뒤 다가오면 요청하지 않고 감시를 멈춘다", async () => {
    const { far } = await translatedNear();
    (chrome.runtime as { id?: string }).id = undefined;

    latestObserver().enter([far]);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(ports).toHaveLength(1);
    expect(latestObserver().targets.size).toBe(0);
  });
});
