import type { RequestGroup, SegmentGroup } from "../shared/messages";
import type { Settings } from "../shared/storage";
import type { TokenUsage } from "../shared/usage";
import { cacheLimits, cacheQuality, cacheSlot, lookupCache, storeCache, type CacheQuality } from "./cache";
import { validateGroups } from "./prompt";
import { ProviderError, type TranslationProvider } from "./providers/types";

// 배치, 동시성, 재시도, 캐시 (SPEC 4.2, 4.5, 4.7, 5.4)

/** 토큰 수 어림: 글자 수 ÷ 3 (SPEC 13장 "배치 한도") */
const CHARS_PER_TOKEN = 3;
const BATCH_MAX_TOKENS = 3_000;
const BATCH_MAX_CHARS = BATCH_MAX_TOKENS * CHARS_PER_TOKEN;

// SPEC 13장 "재시도 대기"
const MAX_RETRIES = 3; // 429, 500, 529
const NETWORK_RETRIES = 1;
const BASE_DELAY_MS = 1_000;
const MAX_RETRY_AFTER_MS = 60_000;

export interface TranslationJob {
  provider: TranslationProvider;
  apiKey: string;
  settings: Settings;
  groups: RequestGroup[];
  /** 캐시 정리의 턴. 이 번역에서 쓰거나 넣은 번역문은 이 턴에 쓴 것으로 적는다 (SPEC 13장). */
  turn: number;
  /** "이 품질로 다시 번역"으로 시작한 요청. 직접 입력한 모델이면 그 모델이 번역한 캐시만 쓴다 (SPEC 13장). */
  retranslate?: boolean;
  /** 탭이 닫히거나 페이지를 옮기면 취소된다 (SPEC 5.4). */
  signal: AbortSignal;
  /** 배치가 끝날 때마다 검증을 통과한 그룹을 넘긴다. */
  onResults(groups: SegmentGroup[]): void;
  /** API 응답이 올 때마다 그 사용량을 넘긴다 (재요청한 것, 쓸 수 없던 응답 포함). */
  onUsage?(usage: TokenUsage): void;
  /**
   * 요청 그룹 중 지금 화면 안에 있는 것 (설계 5.3). 이 그룹은 다른 그룹과 섞지 않고 따로 배치로 묶어 먼저 보낸다.
   * 없으면 모든 그룹을 같은 규칙으로 묶는다.
   */
  screenIds?: ReadonlySet<string>;
  /** 캐시에서만 찾을 그룹 (설계 6절). 캐시에 없으면 API를 부르지 않고 실패로도 세지 않는다. */
  cacheOnlyIds?: ReadonlySet<string>;
  /** 캐시에서 꺼낸 그룹 수와 그중 캐시에서만 찾을 그룹의 수 (최근 번역 기록용, SPEC 13장) */
  onCacheHits?(count: number, cacheOnlyCount: number): void;
  /** API 요청을 보낼 때마다 (다시 보낸 것 포함) */
  onRequest?(): void;
}

export interface TranslationSummary {
  /** 번역하지 못해 원문으로 남은 그룹 수 */
  failed: number;
  /** 그 원인 중 마지막 오류 */
  lastError?: unknown;
}

/**
 * 캐시에 있는 그룹은 바로 넘기고, 없는 그룹만 배치로 묶어 번역한다 (SPEC 4.7, 13장).
 * 키 오류처럼 다른 배치도 실패할 오류가 나면 나머지 배치를 멈추고 그 오류를 던진다.
 * 그 밖의 실패(재시도까지 실패, 형식 오류, refusal)는 해당 그룹만 원문으로 두고 계속한다.
 */
export async function translateGroups(job: TranslationJob): Promise<TranslationSummary> {
  // 빠르게여도 사고를 끌 수 없는 모델이면 정확하게로 번역하고 저장한다 (SPEC 13장 "번역 방식과 캐시").
  const fast = job.settings.translationMode === "fast" && (await job.provider.canDisableThinking(job.settings.model));
  const quality = cacheQuality(job.settings, fast);
  const { misses, keyById } = await useCache(job, quality);
  const stopAll = new AbortController();
  const signal = AbortSignal.any([job.signal, stopAll.signal]);
  limiter.max = job.settings.maxConcurrentRequests;

  const assembler = new Assembler(misses, job.settings.batchMaxNodes);
  const saving: Promise<void>[] = [];
  const fastIds = new Set<string>();
  let fatal: { error: unknown } | undefined;
  let lastError: unknown;

  await Promise.all(
    batchesOf(job, assembler).map(async ({ batch, priority }) => {
      try {
        const outcome = await limiter.run(() => translateBatch(job, batch, signal, fast), signal, priority);
        for (const id of outcome.fastIds) fastIds.add(id);
        const done = assembler.complete(outcome.valid, outcome.failed);
        if (done.length > 0) {
          // 조각 하나라도 빠르게로 번역했으면 빠르게로 저장한다.
          const isFast = (id: string) => assembler.piecesOf(id).some((piece) => fastIds.has(piece));
          saving.push(saveToCache(job, done, keyById, quality, isFast));
          job.onResults(done);
        }
        if (outcome.error !== undefined) lastError = outcome.error;
      } catch (err) {
        if (signal.aborted) return; // 탭이 닫혔거나, 다른 배치의 치명적인 오류로 이미 멈췄다
        fatal = { error: err };
        stopAll.abort(err);
      }
    }),
  );
  await Promise.all(saving);
  if (fatal) throw fatal.error;
  job.signal.throwIfAborted();
  return { failed: assembler.failedCount, lastError };
}

/**
 * 캐시에 같거나 높은 품질의 번역문이 있는 그룹은 바로 넘기고, 없는 그룹과 새 번역을 넣을 캐시 키를 돌려준다.
 * 저장소를 못 읽으면 캐시 없이 진행한다.
 */
async function useCache(
  job: TranslationJob,
  quality: CacheQuality,
): Promise<{ misses: RequestGroup[]; keyById: Map<string, string> }> {
  const slots = await Promise.all(job.groups.map((group) => cacheSlot(job.settings, group, job.retranslate === true)));
  const cached = await lookupCache(slots, job.turn, quality).catch((err: unknown) => {
    console.warn("[AITranslator] 캐시를 읽지 못했습니다.", err);
    return [];
  });
  const hits: SegmentGroup[] = [];
  const misses: RequestGroup[] = [];
  const keyById = new Map<string, string>();
  let cacheOnlyHits = 0;
  job.groups.forEach((group, i) => {
    const segments = cached[i];
    const cacheOnly = job.cacheOnlyIds?.has(group.id) === true;
    if (segments?.length === group.segments.length) {
      hits.push({ id: group.id, segments });
      if (cacheOnly) cacheOnlyHits++;
    } else if (!cacheOnly) {
      misses.push(group);
      keyById.set(group.id, slots[i]!.write);
    }
  });
  job.onCacheHits?.(hits.length, cacheOnlyHits);
  if (hits.length > 0) job.onResults(hits);
  return { misses, keyById };
}

async function saveToCache(
  job: TranslationJob,
  groups: readonly SegmentGroup[],
  keyById: ReadonlyMap<string, string>,
  quality: CacheQuality,
  isFast: (id: string) => boolean,
): Promise<void> {
  const accurate = new Map<string, string[]>();
  const fast = new Map<string, string[]>();
  for (const group of groups) {
    const key = keyById.get(group.id);
    if (key) (isFast(group.id) ? fast : accurate).set(key, group.segments);
  }
  const limits = cacheLimits(job.settings);
  try {
    await storeCache(accurate, job.turn, limits, { model: quality.model, fast: false });
    await storeCache(fast, job.turn, limits, { model: quality.model, fast: true });
  } catch (err) {
    console.warn("[AITranslator] 번역을 캐시에 저장하지 못했습니다.", err);
  }
}

interface BatchOutcome {
  valid: SegmentGroup[];
  failed: RequestGroup[];
  error?: unknown;
  /** 사고를 끄고(빠르게) 번역한 그룹 ID. 캐시에 빠르게로 표시한다. */
  fastIds: Set<string>;
}

/**
 * 배치 하나: 형식 오류(파싱 실패, ID 누락, 개수 불일치, 빈 세그먼트)는 해당 그룹만 1회 재요청한다 (SPEC 4.3, 13장).
 * max_tokens에서 잘리면 같은 배치를 다시 보내지 않고 반으로 나눠 차례로 보낸다. 그룹 하나만 남았는데도 잘리면 원문으로 둔다.
 */
async function translateBatch(
  job: TranslationJob,
  groups: RequestGroup[],
  signal: AbortSignal,
  fastMode: boolean,
): Promise<BatchOutcome> {
  const valid: SegmentGroup[] = [];
  const fastIds = new Set<string>();
  let pending = groups;
  let error: unknown;
  for (let round = 0; round < 2 && pending.length > 0; round++) {
    // 빠르게여도 재요청은 사고를 켜고 보낸다. 사고를 끄면 칸 수를 자주 어기기 때문이다 (SPEC 13장).
    const fast = round === 0 && fastMode;
    try {
      const response = await requestWithRetry(job, pending, signal, fast);
      const checked = validateGroups(pending, response.groups);
      valid.push(...checked.valid);
      if (fast) for (const group of checked.valid) fastIds.add(group.id);
      pending = checked.invalid;
      if (pending.length > 0) error = new ProviderError("format", "응답 형식이 맞지 않는 그룹이 있습니다.");
    } catch (err) {
      if (signal.aborted || !(err instanceof ProviderError) || isFatal(err)) throw err;
      error = err;
      if (err.kind === "truncated" && pending.length > 1) {
        // 동시 요청 자리 하나 안에서 차례로 보낸다 (SPEC 13장 "잘린 응답").
        const [first, second] = halves(pending);
        const a = await translateBatch(job, first, signal, fastMode);
        const b = await translateBatch(job, second, signal, fastMode);
        return {
          valid: [...valid, ...a.valid, ...b.valid],
          failed: [...a.failed, ...b.failed],
          error: b.error ?? a.error,
          fastIds: new Set([...fastIds, ...a.fastIds, ...b.fastIds]),
        };
      }
      // 파싱 실패만 배치를 다시 보낸다. 재시도까지 실패한 오류, 그룹 하나도 잘린 응답, refusal은 원문으로 둔다.
      if (err.kind !== "format") break;
    }
  }
  if (pending.length > 0) {
    console.warn(
      `[AITranslator] 번역하지 못해 원문으로 둔 그룹: ${pending.map((group) => group.id).join(", ")}`,
      error instanceof Error ? error.message : error,
    );
  }
  return { valid, failed: pending, error: pending.length > 0 ? error : undefined, fastIds };
}

/** HTTP 단계 재시도 (SPEC 5.4) */
async function requestWithRetry(job: TranslationJob, groups: RequestGroup[], signal: AbortSignal, fast: boolean) {
  let retries = 0;
  let networkRetries = 0;
  for (;;) {
    try {
      job.onRequest?.();
      return await job.provider.translate(
        { targetLanguage: "ko", glossary: job.settings.glossary, groups },
        {
          apiKey: job.apiKey,
          model: job.settings.model,
          signal,
          onUsage: job.onUsage,
          maxTokens: job.settings.maxOutputTokens,
          fast,
        },
      );
    } catch (err) {
      if (!(err instanceof ProviderError) || signal.aborted) throw err;
      let delay: number | undefined;
      if (err.kind === "rate_limit" && retries < MAX_RETRIES) {
        delay = err.retryAfterMs !== undefined ? Math.min(err.retryAfterMs, MAX_RETRY_AFTER_MS) : backoff(retries);
        retries++;
      } else if (err.kind === "server" && retries < MAX_RETRIES) {
        delay = backoff(retries);
        retries++;
      } else if ((err.kind === "network" || err.kind === "timeout") && networkRetries < NETWORK_RETRIES) {
        delay = BASE_DELAY_MS;
        networkRetries++;
      }
      if (delay === undefined) throw err;
      await sleep(delay, signal);
    }
  }
}

/** 이 오류는 다른 배치도 같은 이유로 실패하므로 번역 전체를 멈춘다 (키 오류, 없는 모델, 잔액 부족 같은 요청 오류). */
function isFatal(err: ProviderError): boolean {
  return err.kind === "auth" || err.kind === "credits" || err.kind === "not_found" || err.kind === "other";
}

/** 1초 → 2초 → 4초, ±20% */
function backoff(retry: number): number {
  return BASE_DELAY_MS * 2 ** retry * (0.8 + Math.random() * 0.4);
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

interface Size {
  nodes: number;
  chars: number;
}

function sizeOf(group: RequestGroup): Size {
  const chars = group.segments.reduce((sum, segment) => sum + segment.length, 0) + (group.context?.length ?? 0);
  return { nodes: group.segments.length, chars };
}

function fits(size: Size, maxNodes: number): boolean {
  return size.nodes <= maxNodes && size.chars <= BATCH_MAX_CHARS;
}

/** 글자 수가 반쯤 되는 곳에서 둘로 나눈다. 둘 다 그룹이 하나 이상이다. */
function halves(groups: readonly RequestGroup[]): [RequestGroup[], RequestGroup[]] {
  const half = groups.reduce((sum, group) => sum + sizeOf(group).chars, 0) / 2;
  let at = 0;
  let chars = 0;
  while (at < groups.length - 1 && chars + sizeOf(groups[at]!).chars <= half) chars += sizeOf(groups[at++]!).chars;
  at = Math.max(1, at);
  return [groups.slice(0, at), groups.slice(at)];
}

/**
 * 배치를 만든다. 화면 안 그룹의 조각은 다른 그룹과 섞지 않고 따로 묶어 목록 앞에 둔다 (설계 5.3).
 * 처음 화면 나눠 보내기가 켜져 있으면 화면 안 조각을 동시 요청 수만큼 문서 순서대로 나눈 뒤 묶는다.
 */
function batchesOf(job: TranslationJob, assembler: Assembler): { batch: RequestGroup[]; priority: Priority }[] {
  const maxNodes = job.settings.batchMaxNodes;
  const screenIds = job.screenIds;
  const screen: RequestGroup[] = [];
  const rest: RequestGroup[] = [];
  for (const piece of assembler.pieces) {
    (screenIds?.has(assembler.ownerOf(piece.id)) === true ? screen : rest).push(piece);
  }
  const screenBatches =
    screen.length === 0
      ? []
      : job.settings.splitFirstScreen
        ? spans(screen, Math.min(job.settings.maxConcurrentRequests, screen.length)).flatMap((span) =>
            pack(span, maxNodes),
          )
        : pack(screen, maxNodes);
  return [
    ...screenBatches.map((batch) => ({ batch, priority: "screen" as const })),
    ...pack(rest, maxNodes).map((batch) => ({ batch, priority: "normal" as const })),
  ];
}

/** 순서를 지킨 채 글자 수가 비슷한 연속 구간 k개로 나눈다 (halves를 k개로 넓힌 것). 구간마다 그룹이 하나 이상이다. */
function spans(groups: readonly RequestGroup[], k: number): RequestGroup[][] {
  const count = Math.max(1, Math.min(k, groups.length));
  const total = groups.reduce((sum, group) => sum + sizeOf(group).chars, 0);
  const result: RequestGroup[][] = [];
  let at = 0;
  let chars = 0;
  for (let part = 1; part < count; part++) {
    const goal = (total * part) / count;
    const start = at;
    const limit = groups.length - (count - part); // 남은 구간마다 그룹 하나씩은 남긴다
    while (at < limit && (at === start || chars + sizeOf(groups[at]!).chars <= goal)) {
      chars += sizeOf(groups[at++]!).chars;
    }
    result.push(groups.slice(start, at));
  }
  result.push(groups.slice(at));
  return result;
}

/** 그룹을 쪼개지 않고 배치에 담는다. 한도에 닿으면 새 배치를 연다. */
function pack(groups: readonly RequestGroup[], maxNodes: number): RequestGroup[][] {
  const batches: RequestGroup[][] = [];
  let batch: RequestGroup[] = [];
  let used: Size = { nodes: 0, chars: 0 };
  for (const group of groups) {
    const size = sizeOf(group);
    if (batch.length > 0 && !fits({ nodes: used.nodes + size.nodes, chars: used.chars + size.chars }, maxNodes)) {
      batches.push(batch);
      batch = [];
      used = { nodes: 0, chars: 0 };
    }
    batch.push(group);
    used = { nodes: used.nodes + size.nodes, chars: used.chars + size.chars };
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/**
 * 그룹 하나가 한도를 넘을 때만 나눈다 (SPEC 13장). 문맥을 빼서 들어가면 문맥만 빼고,
 * 그래도 넘으면 한도 크기 조각("g12#1", "g12#2" …)으로 나눈다. 조각에는 문맥을 붙이지 않는다.
 */
function fitGroup(group: RequestGroup, maxNodes: number): RequestGroup[] {
  if (fits(sizeOf(group), maxNodes)) return [group];
  const bare: RequestGroup = { id: group.id, segments: group.segments };
  if (fits(sizeOf(bare), maxNodes)) return [bare];

  const pieces: string[][] = [];
  let current: string[] = [];
  let chars = 0;
  for (const segment of group.segments) {
    if (current.length > 0 && (current.length >= maxNodes || chars + segment.length > BATCH_MAX_CHARS)) {
      pieces.push(current);
      current = [];
      chars = 0;
    }
    current.push(segment);
    chars += segment.length;
  }
  pieces.push(current);
  return pieces.map((segments, i) => ({ id: `${group.id}#${i + 1}`, segments }));
}

/** 나눠 보낸 조각의 결과를 모아, 조각이 모두 온 그룹만 원래 ID로 돌려준다. */
class Assembler {
  readonly pieces: RequestGroup[] = [];
  private readonly owners = new Map<string, { id: string; index: number }>();
  private readonly parts = new Map<string, (string[] | undefined)[]>();
  private readonly failed = new Set<string>();

  constructor(groups: readonly RequestGroup[], maxNodes: number) {
    for (const group of groups) {
      const pieces = fitGroup(group, maxNodes);
      this.parts.set(group.id, pieces.map(() => undefined));
      pieces.forEach((piece, index) => {
        this.owners.set(piece.id, { id: group.id, index });
        this.pieces.push(piece);
      });
    }
  }

  get failedCount(): number {
    return this.failed.size;
  }

  /** 조각의 원래 그룹 ID (나누지 않았으면 그대로) */
  ownerOf(piece: string): string {
    return this.owners.get(piece)?.id ?? piece;
  }

  /** 그룹을 나눠 보낸 조각의 ID (나누지 않았으면 그룹 ID 하나) */
  piecesOf(id: string): string[] {
    return [...this.owners].filter(([, owner]) => owner.id === id).map(([piece]) => piece);
  }

  complete(valid: readonly SegmentGroup[], failed: readonly RequestGroup[]): SegmentGroup[] {
    for (const piece of failed) {
      const owner = this.owners.get(piece.id);
      if (owner) this.failed.add(owner.id);
    }
    const done: SegmentGroup[] = [];
    for (const piece of valid) {
      const owner = this.owners.get(piece.id);
      const parts = owner && this.parts.get(owner.id);
      if (!owner || !parts) continue;
      parts[owner.index] = piece.segments;
      if (!this.failed.has(owner.id) && parts.every((part) => part !== undefined)) {
        done.push({ id: owner.id, segments: parts.flatMap((part) => part ?? []) });
      }
    }
    return done;
  }
}

/** 요청 자리를 기다리는 순서. 화면 안 배치가 근처·숨은 배치보다 먼저 자리를 얻는다 (설계 5.3). */
export type Priority = "screen" | "normal";

/** 백그라운드 전체에서 동시에 보내는 요청 수를 제한한다 (탭이 여러 개여도 합쳐서, SPEC 13장). */
export class Limiter {
  max = 3;
  private active = 0;
  /** 단계별 대기열. 같은 단계끼리는 들어온 순서 */
  private readonly waiting: Record<Priority, (() => void)[]> = { screen: [], normal: [] };

  async run<T>(task: () => Promise<T>, signal: AbortSignal, priority: Priority = "normal"): Promise<T> {
    signal.throwIfAborted();
    if (this.active < this.max) this.active++;
    else await this.wait(signal, priority); // 깨어날 때 끝난 작업의 자리를 그대로 넘겨받는다
    try {
      return await task();
    } finally {
      const next = this.waiting.screen.shift() ?? this.waiting.normal.shift();
      if (next) next();
      else this.active--;
    }
  }

  private wait(signal: AbortSignal, priority: Priority): Promise<void> {
    const queue = this.waiting[priority];
    return new Promise((resolve, reject) => {
      const wake = () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      };
      const onAbort = () => {
        queue.splice(queue.indexOf(wake), 1);
        reject(signal.reason);
      };
      queue.push(wake);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }
}

const limiter = new Limiter();
