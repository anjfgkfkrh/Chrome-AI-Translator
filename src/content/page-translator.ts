import type { RequestGroup, SegmentGroup } from "../shared/messages";
import type { TranslationScope } from "../shared/storage";
import { TextReplacer, type BlockText } from "./apply";
import { collectGroups, collectGroupsAround, splitWhitespace, type Group } from "./collect";
import { ViewportWatcher } from "./viewport";

/** 번역 요청에 붙이는 범위 정보 (설계 5.4). screenIds는 화면 안 그룹, cacheOnlyIds는 캐시에서만 찾을 그룹. */
export interface TranslateOptions {
  screenIds?: readonly string[];
  cacheOnlyIds?: readonly string[];
}

/**
 * 번역 방법. groups를 번역해 결과가 나오는 대로 deliver()로 넘기고, 모두 끝나면 끝난다.
 * M3부터는 백그라운드 요청(index.ts), 테스트에서는 목 번역기를 넘긴다.
 */
export type TranslateGroups = (
  groups: RequestGroup[],
  deliver: (results: SegmentGroup[]) => void,
  options?: TranslateOptions,
) => Promise<void>;

export interface PageTranslateOptions {
  /** 번역 범위. 주지 않으면 예전처럼 모두 요청하고 범위 정보를 넘기지 않는다. */
  scope?: TranslationScope;
  /** 캐시에서 못 찾은 숨은 텍스트를 첫 요청 뒤 이어서 번역한다 */
  pretranslateHidden?: boolean;
  /** 화면에 다가온 블록(onEnter로 받은 것)을 번역할 때 true. 분류와 상관없이 모두 요청한다. */
  entered?: boolean;
}

/** 페이지 하나의 번역 상태: 수집 → 번역 → 교체, 원문 보기 ↔ 번역 보기. */
export class PageTranslator {
  private readonly root: Element;
  private readonly replacer = new TextReplacer();
  /** 번역 요청 중인 노드. 결과가 오기 전에 다시 수집하지 않도록 한다. */
  private readonly pending = new Set<Text>();
  private showing: "original" | "translation" = "original";
  /** 감시 중인 블록과 그 안에서 아직 번역문이 없는 노드 (설계 5.1) */
  private readonly watched = new Map<Element, Set<Text>>();
  private readonly watchedNodes = new Set<Text>();
  private readonly watcher: ViewportWatcher;
  private readonly onEnter: ((blocks: Element[]) => void) | undefined;

  constructor(root: Element, options?: { onEnter?: (blocks: Element[]) => void }) {
    this.root = root;
    this.onEnter = options?.onEnter;
    this.watcher = new ViewportWatcher((blocks) => this.entered(blocks));
  }

  get mode(): "original" | "translation" {
    return this.showing;
  }

  /** 지금 우리가 넣은 번역문을 보여 주는 노드인지 (자기 변경 무시, SPEC 4.6) */
  isShowingTranslation(node: Text): boolean {
    return this.replacer.isShowingTranslation(node);
  }

  /**
   * 기억한 번역문을 보여 주고, 아직 번역하지 않은 텍스트를 모아 번역한다. 결과는 배치가 끝날 때마다 화면에 넣는다.
   * changed를 주면 그 노드가 속한 블록만 모은다 (동적 콘텐츠). 화면에 보이는 그룹부터 보낸다 (SPEC 4.5).
   * scope가 "near"·"visible"이면 화면 안(+근처)만 요청하고, 먼 곳·숨음은 캐시에서만 찾으며 화면에 다가오는지 감시한다 (설계 5.1).
   * 번역이 실패하면 오류를 던지지만 이미 번역된 부분은 그대로 둔다 (시나리오 5).
   */
  async translate(translateGroups: TranslateGroups, changed?: Iterable<Node>, options?: PageTranslateOptions): Promise<void> {
    this.showing = "translation";
    // 기억한 번역문은 요청을 기다리지 않고 바로 보여 준다 (원문 보기에서 다시 번역할 때).
    const showRemembered = this.replacer.showTranslations();
    this.pruneWatched();
    const scope = options?.scope;
    const nearScreens = scope === "near" ? 1 : 0;
    const isHandled = (node: Text) =>
      this.pending.has(node) || this.watchedNodes.has(node) || this.replacer.isTracking(node);
    const collected = changed
      ? collectGroupsAround(changed, isHandled, nearScreens)
      : collectGroups(this.root, isHandled, nearScreens);
    const screen = collected.filter((group) => group.position === "screen");
    const others = collected.filter((group) => group.position !== "screen");

    let requested: Group[];
    let cacheOnly: Group[] = [];
    let requestOptions: TranslateOptions | undefined;
    if (scope === undefined) {
      requested = [...screen, ...others];
    } else if (scope === "page" || options?.entered) {
      requested = [...screen, ...others];
      requestOptions = { screenIds: screen.map((group) => group.id) };
    } else {
      requested = [...screen, ...others.filter((group) => group.position === "near")];
      cacheOnly = others.filter((group) => group.position === "far" || group.position === "hidden");
      requestOptions = { screenIds: screen.map((group) => group.id), cacheOnlyIds: cacheOnly.map((group) => group.id) };
    }
    if (requested.length === 0 && cacheOnly.length === 0) {
      await showRemembered;
      return;
    }

    // 먼 곳·숨음은 캐시 결과를 기다리지 않고 바로 감시한다. 기다리는 사이 스크롤한 블록을 놓치지 않기 위해서다.
    this.watchGroups(cacheOnly, nearScreens);
    const cacheOnlyIds = new Set(cacheOnly.map((group) => group.id));
    const byId = new Map([...requested, ...cacheOnly].map((group) => [group.id, group]));
    const deliver = (results: SegmentGroup[]) => {
      for (const id of this.remember(byId, results)) {
        if (cacheOnlyIds.has(id)) this.unwatchGroup(byId.get(id)!);
      }
      if (this.showing === "translation") void this.replacer.showTranslations();
    };

    // 캐시만 찾을 그룹도 함께 보내되(cacheOnlyIds로 표시), 요청 중(pending)으로는 요청 그룹만 둔다.
    let failure = await this.request(translateGroups, [...requested, ...cacheOnly], requested, deliver, requestOptions);
    // 숨은 텍스트 미리 번역: 캐시에서 못 찾은 숨음 그룹을 이어서 요청한다 (첫 요청이 성공했을 때만).
    if (!failure && options?.pretranslateHidden && this.showing === "translation") {
      const hidden = cacheOnly.filter(
        (group) =>
          group.position === "hidden" &&
          group.units.every((unit) => !this.replacer.isTracking(unit.node) && !this.pending.has(unit.node)),
      );
      if (hidden.length > 0) {
        hidden.forEach((group) => this.unwatchGroup(group));
        failure = await this.request(translateGroups, hidden, hidden, deliver, undefined);
      }
    }
    // 기다리는 사이 원문 보기로 바뀌었으면 번역문은 기억만 해 두고 넣지 않는다.
    if (this.showing === "translation") await this.replacer.showTranslations();
    if (failure) throw failure.error;
  }

  /** 감시를 모두 푼다. 다시 번역하면 다시 분류해 감시한다. */
  stopWatching(): void {
    this.watcher.stop();
    this.watched.clear();
    this.watchedNodes.clear();
  }

  /** requested 그룹의 노드를 요청 중으로 표시하고 groups로 translateGroups를 부른다. 실패하면 오류를 돌려준다. */
  private async request(
    translateGroups: TranslateGroups,
    groups: Group[],
    requested: Group[],
    deliver: (results: SegmentGroup[]) => void,
    options: TranslateOptions | undefined,
  ): Promise<{ error: unknown } | undefined> {
    const nodes = requested.flatMap((group) => group.units.map((unit) => unit.node));
    nodes.forEach((node) => this.pending.add(node));
    try {
      const requests = groups.map(toRequestGroup);
      if (options === undefined) await translateGroups(requests, deliver);
      else await translateGroups(requests, deliver, options);
      return undefined;
    } catch (error) {
      return { error };
    } finally {
      nodes.forEach((node) => this.pending.delete(node));
    }
  }

  private watchGroups(groups: readonly Group[], nearScreens: number): void {
    if (groups.length === 0) return;
    for (const group of groups) {
      let nodes = this.watched.get(group.block);
      if (!nodes) {
        nodes = new Set();
        this.watched.set(group.block, nodes);
      }
      for (const unit of group.units) {
        nodes.add(unit.node);
        this.watchedNodes.add(unit.node);
      }
    }
    this.watcher.watch(new Set(groups.map((group) => group.block)), nearScreens);
  }

  /** 그룹의 노드를 감시 목록에서 빼고, 블록에 남은 노드가 없으면 블록 감시를 푼다. */
  private unwatchGroup(group: Group): void {
    const nodes = this.watched.get(group.block);
    for (const unit of group.units) {
      nodes?.delete(unit.node);
      this.watchedNodes.delete(unit.node);
    }
    if (nodes && nodes.size === 0) {
      this.watched.delete(group.block);
      this.watcher.unwatch(group.block);
    }
  }

  private forgetBlock(block: Element): void {
    const nodes = this.watched.get(block);
    if (!nodes) return;
    nodes.forEach((node) => this.watchedNodes.delete(node));
    this.watched.delete(block);
  }

  /** 페이지에서 빠진 블록을 감시 목록에서 지운다. 알리기 전에 빠진 블록은 watcher가 조용히 버리므로 isConnected도 본다. */
  private pruneWatched(): void {
    for (const block of this.watcher.prune()) this.forgetBlock(block);
    for (const block of [...this.watched.keys()]) {
      if (block.isConnected) continue;
      this.watcher.unwatch(block);
      this.forgetBlock(block);
    }
  }

  /** 감시하던 블록이 화면에 다가왔다. 감시 목록에서 지우고 알린다. 번역은 알림을 받은 쪽이 entered로 한다. */
  private entered(blocks: Element[]): void {
    blocks.forEach((block) => this.forgetBlock(block));
    this.onEnter?.(blocks);
  }

  /** 번역문을 보여 주는 노드가 속한 문단의 원문·번역문 (원문 찾기용). 원문 보기 중에는 없다. */
  blockOf(node: Text): BlockText | undefined {
    return this.showing === "translation" ? this.replacer.blockOf(node) : undefined;
  }

  /** 원문으로 되돌리고 기억한 번역문을 모두 버린다. 다음 translate()는 처음부터 다시 요청한다 (SPEC 13장 "이 품질로 다시 번역"). */
  async reset(): Promise<void> {
    this.showing = "original";
    this.stopWatching();
    await this.replacer.showOriginals();
    this.replacer.clear();
  }

  /** 원문 보기 (API 호출 없음) */
  async showOriginal(): Promise<void> {
    this.showing = "original";
    this.stopWatching();
    await this.replacer.showOriginals();
  }

  /** 기억한 번역문을 다시 보여 준다 (API 호출 없음) */
  async showTranslation(): Promise<void> {
    this.showing = "translation";
    await this.replacer.showTranslations();
  }

  /** 결과를 기억하고, 번역문을 받아들인 그룹 id를 돌려준다. */
  private remember(groups: Map<string, Group>, results: readonly SegmentGroup[]): string[] {
    const accepted: string[] = [];
    for (const result of results) {
      const group = groups.get(result.id);
      // 세그먼트 개수가 다르면 DOM 구조에 맞춰 넣을 수 없으므로 그 그룹은 원문으로 둔다.
      if (!group || result.segments.length !== group.units.length) continue;
      const translations = group.units.map((unit, i) => withoutRepeatedPunctuation(result.segments[i]!, unit.after));
      const block: BlockText = {
        original: collapseSpaces(group.context ?? group.units.map((unit) => unit.value).join("")),
        translated: collapseSpaces(
          group.units
            .map((unit, i) => {
              const { lead, tail } = splitWhitespace(unit.value);
              return lead + translations[i]! + tail;
            })
            .join(""),
        ),
      };
      group.units.forEach((unit, i) => this.replacer.remember(unit, translations[i]!, block));
      accepted.push(result.id);
    }
    return accepted;
  }
}

// 번역문 끝에 붙으면 페이지의 다음 텍스트와 겹칠 수 있는 문장 부호
const TRAILING_PUNCTUATION = new Set([".", ",", "!", "?", ":", ";", "…", ")", "]"]);

/**
 * 번역문 끝의 문장 부호가 페이지에서 바로 뒤에 오는 문장 부호와 같으면 뺀다.
 * 모델은 한국어 문장 끝에 마침표를 붙이는데, 링크 뒤의 "."처럼 원래 마침표가 따로 남아 있으면 ".."가 되기 때문이다.
 */
function withoutRepeatedPunctuation(translated: string, after: string): string {
  const next = after.trimStart()[0];
  if (next === undefined || !TRAILING_PUNCTUATION.has(next) || !translated.endsWith(next)) return translated;
  const trimmed = translated.slice(0, -1).trimEnd();
  return trimmed === "" ? translated : trimmed;
}

function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function toRequestGroup(group: Group): RequestGroup {
  const segments = group.units.map((unit) => unit.core);
  return group.context === undefined ? { id: group.id, segments } : { id: group.id, segments, context: group.context };
}
