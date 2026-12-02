import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewportWatcher } from "../../src/content/viewport";

/** 테스트용 가짜 IntersectionObserver. 만든 것을 모두 기억한다. */
class FakeObserver {
  static instances: FakeObserver[] = [];
  readonly callback: IntersectionObserverCallback;
  readonly rootMargin: string;
  readonly targets = new Set<Element>();
  disconnected = false;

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
    this.disconnected = true;
    this.targets.clear();
  }

  /** 블록들이 교차했다고 알린다. size가 0이면 크기 0인 사각형. */
  enter(blocks: Element[], size = 10): void {
    const entries = blocks.map(
      (target) =>
        ({
          target,
          isIntersecting: true,
          boundingClientRect: { width: size, height: size },
        }) as unknown as IntersectionObserverEntry,
    );
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}

function latest(): FakeObserver {
  const observer = FakeObserver.instances[FakeObserver.instances.length - 1];
  if (!observer) throw new Error("IntersectionObserver를 만들지 않았다");
  return observer;
}

beforeEach(() => {
  FakeObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 문서 끝에 문단 세 개를 붙여 돌려준다. */
function blocks(): [HTMLParagraphElement, HTMLParagraphElement, HTMLParagraphElement] {
  const make = (i: number) => {
    const p = document.createElement("p");
    p.textContent = `Block ${i}`;
    document.body.append(p);
    return p;
  };
  return [make(0), make(1), make(2)];
}

function setup() {
  const onEnter = vi.fn<(blocks: Element[]) => void>();
  const watcher = new ViewportWatcher(onEnter);
  return { watcher, onEnter };
}

describe("ViewportWatcher (설계 5.2)", () => {
  it("들어온 블록을 150ms 모아 문서 순서로 한 번에 알리고 감시를 푼다", () => {
    const { watcher, onEnter } = setup();
    const [a, b, c] = blocks();
    watcher.watch([a, b, c], 1);
    const observer = latest();

    observer.enter([c]);
    observer.enter([a]);
    vi.advanceTimersByTime(149);
    expect(onEnter).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(onEnter).toHaveBeenCalledWith([a, c]);
    expect(watcher.isWatching(a)).toBe(false);
    expect(watcher.isWatching(c)).toBe(false);
    expect(watcher.isWatching(b)).toBe(true);
    expect(observer.targets.has(a)).toBe(false);
    expect(observer.targets.has(b)).toBe(true);
  });

  it("delayMs 옵션으로 모으는 시간을 바꾼다", () => {
    const onEnter = vi.fn<(blocks: Element[]) => void>();
    const watcher = new ViewportWatcher(onEnter, { delayMs: 50 });
    const [a] = blocks();
    watcher.watch([a], 0);
    latest().enter([a]);
    vi.advanceTimersByTime(50);
    expect(onEnter).toHaveBeenCalledWith([a]);
  });

  it("같은 블록을 두 번 감시해도 한 번만 등록하고 한 번만 알린다", () => {
    const { watcher, onEnter } = setup();
    const [a] = blocks();
    const observe = vi.spyOn(FakeObserver.prototype, "observe");
    watcher.watch([a], 1);
    watcher.watch([a, a], 1);
    expect(observe).toHaveBeenCalledTimes(1);

    latest().enter([a]);
    latest().enter([a]);
    // 들어와서 알리기를 기다리는 중에 다시 감시해도 등록하지 않는다
    watcher.watch([a], 1);
    vi.advanceTimersByTime(150);
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(onEnter).toHaveBeenCalledWith([a]);
    vi.advanceTimersByTime(1000);
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it("여백: nearScreens 1이면 100% 0px, 0이면 0px, 바뀌면 감시 중인 블록을 다시 등록한다", () => {
    const { watcher } = setup();
    const [a, b] = blocks();
    watcher.watch([a], 1);
    const first = latest();
    expect(first.rootMargin).toBe("100% 0px");

    watcher.watch([b], 1);
    expect(FakeObserver.instances).toHaveLength(1);

    watcher.watch([], 0);
    const second = latest();
    expect(FakeObserver.instances).toHaveLength(2);
    expect(second.rootMargin).toBe("0px");
    expect(first.disconnected).toBe(true);
    expect([...second.targets]).toEqual([a, b]);

    watcher.watch([], 2);
    expect(latest().rootMargin).toBe("200% 0px");
  });

  it("교차했어도 크기가 0이면 알리지 않고 계속 감시한다", () => {
    const { watcher, onEnter } = setup();
    const [a] = blocks();
    watcher.watch([a], 0);
    latest().enter([a], 0);
    vi.advanceTimersByTime(1000);
    expect(onEnter).not.toHaveBeenCalled();
    expect(watcher.isWatching(a)).toBe(true);
  });

  it("교차하지 않은 알림은 무시한다", () => {
    const { watcher, onEnter } = setup();
    const [a] = blocks();
    watcher.watch([a], 0);
    latest().callback(
      [{ target: a, isIntersecting: false, boundingClientRect: { width: 10, height: 10 } } as unknown as IntersectionObserverEntry],
      latest() as unknown as IntersectionObserver,
    );
    vi.advanceTimersByTime(1000);
    expect(onEnter).not.toHaveBeenCalled();
  });

  it("알리기 전 페이지에서 빠진 블록은 알리지 않는다", () => {
    const { watcher, onEnter } = setup();
    const [a, b] = blocks();
    watcher.watch([a, b], 1);
    latest().enter([a, b]);
    a.remove();
    vi.advanceTimersByTime(150);
    expect(onEnter).toHaveBeenCalledWith([b]);
  });

  it("prune()은 빠진 블록의 감시를 풀고 돌려준다", () => {
    const { watcher } = setup();
    const [a, b, c] = blocks();
    watcher.watch([a, b, c], 1);
    a.remove();
    c.remove();
    const removed = watcher.prune();
    expect(removed).toEqual([a, c]);
    expect(watcher.isWatching(a)).toBe(false);
    expect(watcher.isWatching(b)).toBe(true);
    expect(latest().targets.has(a)).toBe(false);
    expect(latest().targets.has(b)).toBe(true);
    expect(watcher.prune()).toEqual([]);
  });

  it("unwatch()는 그 블록의 감시를 푼다", () => {
    const { watcher, onEnter } = setup();
    const [a] = blocks();
    watcher.watch([a], 1);
    watcher.unwatch(a);
    expect(watcher.isWatching(a)).toBe(false);
    expect(latest().targets.has(a)).toBe(false);
    latest().enter([a]);
    vi.advanceTimersByTime(150);
    expect(onEnter).not.toHaveBeenCalled();
  });

  it("stop()은 감시와 모아 둔 것을 모두 버린다", () => {
    const { watcher, onEnter } = setup();
    const [a, b] = blocks();
    watcher.watch([a, b], 1);
    const observer = latest();
    observer.enter([a]);
    watcher.stop();
    vi.advanceTimersByTime(1000);
    expect(onEnter).not.toHaveBeenCalled();
    expect(observer.disconnected).toBe(true);
    expect(watcher.isWatching(a)).toBe(false);
    expect(watcher.isWatching(b)).toBe(false);

    // 멈춘 뒤 다시 감시하면 새로 시작한다
    watcher.watch([a], 1);
    expect(FakeObserver.instances).toHaveLength(2);
    latest().enter([a]);
    vi.advanceTimersByTime(150);
    expect(onEnter).toHaveBeenCalledWith([a]);
  });

  it("IntersectionObserver가 없으면 watch는 아무것도 하지 않는다", () => {
    vi.unstubAllGlobals();
    expect(typeof IntersectionObserver).toBe("undefined");
    const { watcher, onEnter } = setup();
    const [a] = blocks();
    watcher.watch([a], 1);
    expect(watcher.isWatching(a)).toBe(false);
    expect(watcher.prune()).toEqual([]);
    watcher.stop();
    expect(onEnter).not.toHaveBeenCalled();
  });
});
