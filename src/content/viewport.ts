// 화면에 다가오는 블록 감시 (설계 5.2): 감시하던 블록이 화면(또는 근처 여백)에 들어오면 모아서 한 번에 알린다.
// 페이지 DOM에는 아무것도 더하지 않는다(관찰만).

/** 들어온 블록을 모으는 시간. 첫 블록 뒤 이만큼 기다렸다가 한 번에 알린다. */
const DEFAULT_DELAY_MS = 150;

export class ViewportWatcher {
  private readonly onEnter: (blocks: Element[]) => void;
  private readonly delayMs: number;
  /** 감시 중(아직 들어오지 않은) 블록 */
  private readonly watched = new Set<Element>();
  /** 들어와서 감시를 풀고 알리기를 기다리는 블록 */
  private readonly pending = new Set<Element>();
  private observer: IntersectionObserver | undefined;
  private rootMargin: string | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(onEnter: (blocks: Element[]) => void, options?: { delayMs?: number }) {
    this.onEnter = onEnter;
    this.delayMs = options?.delayMs ?? DEFAULT_DELAY_MS;
  }

  watch(blocks: Iterable<Element>, nearScreens: number): void {
    if (typeof IntersectionObserver === "undefined") return;
    const rootMargin = nearScreens > 0 ? `${nearScreens * 100}% 0px` : "0px";
    if (this.observer === undefined || this.rootMargin !== rootMargin) {
      // 여백이 바뀌면 감시 중인 블록을 새 여백으로 다시 등록한다.
      this.observer?.disconnect();
      this.rootMargin = rootMargin;
      this.observer = new IntersectionObserver((entries) => this.collect(entries), { rootMargin });
      for (const block of this.watched) this.observer.observe(block);
    }
    for (const block of blocks) {
      if (this.watched.has(block) || this.pending.has(block)) continue;
      this.watched.add(block);
      this.observer.observe(block);
    }
  }

  unwatch(block: Element): void {
    if (this.watched.delete(block)) this.observer?.unobserve(block);
    this.pending.delete(block);
  }

  /** 감시 중이거나 들어와서 알리기를 기다리는 블록이면 true */
  isWatching(block: Element): boolean {
    return this.watched.has(block) || this.pending.has(block);
  }

  /** 페이지에서 빠진 블록의 감시를 풀고 그 블록들을 돌려준다 */
  prune(): Element[] {
    const removed: Element[] = [];
    for (const block of [...this.watched, ...this.pending]) {
      if (block.isConnected) continue;
      this.unwatch(block);
      removed.push(block);
    }
    return removed;
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.rootMargin = undefined;
    this.watched.clear();
    this.pending.clear();
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private collect(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const { width, height } = entry.boundingClientRect;
      if (width === 0 || height === 0) continue;
      const block = entry.target;
      if (!this.watched.delete(block)) continue;
      this.observer?.unobserve(block);
      this.pending.add(block);
    }
    if (this.pending.size > 0 && this.timer === undefined) {
      this.timer = setTimeout(() => this.flush(), this.delayMs);
    }
  }

  private flush(): void {
    this.timer = undefined;
    const blocks = [...this.pending].filter((block) => block.isConnected);
    this.pending.clear();
    // 들어온 순서가 아니라 문서 순서로 넘긴다.
    blocks.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    if (blocks.length > 0) this.onEnter(blocks);
  }
}
