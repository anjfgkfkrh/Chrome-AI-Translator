import {
  TRANSLATE_PORT,
  type BackgroundToContent,
  type ContentToBackground,
  type LogInfo,
  type PageState,
  type RequestGroup,
  type SegmentGroup,
} from "../shared/messages";
import { DEFAULT_SCOPE_SETTINGS, type ScopeSettings } from "../shared/storage";
import { TermLookup } from "./lookup";
import { MutationWatcher } from "./observer";
import { PageTranslator, type PageTranslateOptions, type TranslateGroups, type TranslateOptions } from "./page-translator";
import { showToast } from "./toast";

/** 번역을 기다리는 동안 서비스 워커가 멈추지 않게 보내는 신호 간격. Chrome은 이벤트 없이 30초가 지나면 멈춘다. */
const KEEPALIVE_MS = 20_000;
const PARTIAL_FAILURE_MESSAGE = "일부는 번역하지 못해 원문으로 두었습니다.";

/** 번역 전체를 멈춘 오류. needsSettings면 알림에 "설정 열기"를 붙인다. missingKey는 키가 아예 없을 때다. */
class TranslationError extends Error {
  readonly needsSettings: boolean;
  readonly missingKey: boolean;

  constructor(message: string, needsSettings: boolean, missingKey = false) {
    super(message);
    this.needsSettings = needsSettings;
    this.missingKey = missingKey;
  }
}

/** 페이지 하나의 번역 상태, 진행률, 동적 콘텐츠, 오류 알림을 맡는다 (SPEC 4.5, 4.6, 4.9, 4.11). */
export class TranslationController {
  private readonly page: PageTranslator;
  private readonly watcher: MutationWatcher;
  /** 번역문 Option+드래그로 원문 찾기 (웹과 PDF 뷰어가 이 클래스를 쓰므로 같은 경로다) */
  private readonly lookup: TermLookup;
  private started = false;
  private running = 0;
  private progress = { done: 0, total: 0 };
  private error: string | undefined;
  private partial = false;
  /** partial일 때 그 원인 문구 */
  private cause: string | undefined;
  /** 이 페이지에 번역문이 하나라도 있는지. 없는데 모두 실패하면 일부 실패가 아니라 오류로 알린다 (SPEC 13장). */
  private hasTranslations = false;
  /** 사이트별 자동 번역으로 시작했는지 */
  private automatic = false;
  /** 최근 번역 기록의 한 건 ID. 페이지 번역을 시작할 때마다 새로 정한다 (SPEC 13장 "기록의 한 건"). */
  private logId = "";
  /** 그 건을 시작한 주소 (쿼리·해시 뺌) */
  private logUrl = "";

  /** 기록에 남기고 페이지 이동을 가늠하는 주소 */
  private readonly pageUrl: () => string;
  /** 번역 범위 설정을 받아 오는 곳. 없으면 범위 없이 예전처럼 번역한다 (설계 7절) */
  private readonly scopeSource: (() => Promise<ScopeSettings>) | undefined;
  /** translate()·retranslate()에서 마지막으로 받은 범위 설정. 동적 콘텐츠·다가온 블록 번역도 이 값을 쓴다. */
  private scope: ScopeSettings | undefined;
  /** 범위 설정을 기다리는 중인 시작의 표시. 원문 보기가 오면 지워서 그 시작을 취소한다. */
  private loading: object | undefined;
  /** "이 품질로 다시 번역"으로 시작한 번역 보기인지. 다가온 블록의 요청에 retranslate를 붙인다. */
  private retranslating = false;

  /**
   * pageUrl: 페이지 주소가 실제 문서 주소가 아닐 때(PDF 뷰어) 넘긴다. 기본은 지금 페이지 주소
   * scopeSettings: 번역 범위 설정을 받아 오는 함수. 웹 페이지(index.ts)만 넘긴다.
   */
  constructor(root: Element, options: { pageUrl?: () => string; scopeSettings?: () => Promise<ScopeSettings> } = {}) {
    this.pageUrl = options.pageUrl ?? locationUrl;
    this.scopeSource = options.scopeSettings;
    this.page = new PageTranslator(root, { onEnter: (blocks) => this.translateEntered(blocks) });
    this.lookup = new TermLookup(this.page);
    this.watcher = new MutationWatcher(
      root,
      (nodes) => void this.translateChanges(nodes),
      (node) => this.page.isShowingTranslation(node),
    );
  }

  state(): PageState {
    let status: PageState["status"];
    if (!this.started) status = "idle";
    else if (this.loading !== undefined) status = "translating";
    else if (this.page.mode === "original") status = "original";
    else if (this.running > 0) status = "translating";
    else if (this.error !== undefined) status = "error";
    else status = "translated";
    return { status, progress: { ...this.progress }, error: this.error, partial: this.partial, cause: this.cause };
  }

  /**
   * 번역을 시작하고, 번역 보기인 동안 새로 생기는 텍스트도 번역한다. 진행 상황은 state()로 본다.
   * auto: 사이트별 자동 번역으로 열린 경우. 키가 없으면 알림 없이 건너뛴다 (SPEC 13장).
   */
  translate(options: { auto?: boolean } = {}): Promise<void> {
    this.automatic = options.auto ?? false;
    this.retranslating = false;
    this.watcher.start();
    return this.start(false);
  }

  /**
   * 기억한 번역문을 버리고 지금 설정(번역 품질)으로 처음부터 다시 번역한다 (SPEC 13장 "이 품질로 다시 번역").
   * 이 번역의 요청에는 retranslate를 붙인다. 직접 입력한 모델이면 그 모델이 번역한 캐시만 쓴다 (SPEC 13장).
   * 번역 중에는 하지 않는다. 돌려주는 Promise는 원문으로 되돌리고 새 번역을 시작했을 때 풀린다.
   */
  async retranslate(): Promise<void> {
    if (this.running > 0) return;
    this.lookup.close();
    this.watcher.stop();
    await this.page.reset();
    this.hasTranslations = false;
    this.automatic = false;
    this.retranslating = true;
    this.watcher.start();
    void this.start(true);
  }

  /** 원문 보기 (API 호출 없음). 원문 보기 상태에서는 새 텍스트를 번역하지 않는다 (SPEC 4.6). */
  showOriginal(): Promise<void> {
    this.loading = undefined;
    this.retranslating = false;
    this.lookup.close();
    this.watcher.stop();
    return this.page.showOriginal();
  }

  /** 감시를 멈추고 페이지에서 손을 뗀다. */
  dispose(): void {
    this.lookup.dispose();
    this.watcher.stop();
    this.page.stopWatching();
  }

  /** 페이지가 바꾼 부분만 다시 모아 번역한다. */
  private translateChanges(nodes: Node[]): Promise<void> {
    // 확장 프로그램을 새로고침·업데이트하면 페이지에 남은 이전 콘텐츠 스크립트는 확장과 끊긴다. 조용히 멈춘다.
    if (chrome.runtime?.id === undefined) {
      this.dispose();
      return Promise.resolve();
    }
    if (this.page.mode !== "translation") return Promise.resolve();
    return this.run(nodes);
  }

  /** 감시하던 블록이 화면에 다가왔다. 동적 콘텐츠와 같은 규칙으로 번역한다 (설계 5.2). */
  private translateEntered(blocks: Element[]): void {
    if (chrome.runtime?.id === undefined) {
      this.dispose();
      return;
    }
    if (this.page.mode !== "translation") return;
    void this.run(blocks, this.retranslating, true);
  }

  /**
   * 페이지 번역을 시작한다. 범위 설정을 받아 오는 곳이 있으면 먼저 받아 온다.
   * 기다리는 동안에도 상태는 "번역 중"이고, 그 사이 원문 보기가 오면 시작하지 않는다.
   */
  private start(retranslate: boolean): Promise<void> {
    const source = this.scopeSource;
    if (source === undefined) return this.run(undefined, retranslate);
    this.begin();
    const token = {};
    this.loading = token;
    return loadScope(source).then((scope) => {
      this.scope = scope;
      if (this.loading !== token) {
        this.running--;
        return;
      }
      this.loading = undefined;
      return this.execute(undefined, retranslate, false);
    });
  }

  /**
   * 돌려주는 Promise는 번역이 끝날 때 풀린다 (테스트용). retranslate는 "이 품질로 다시 번역"으로 시작한 번역이다.
   * 그 뒤 화면이 바뀌어 더 번역하는 것은 평소대로 요청한다.
   */
  private run(changed?: Node[], retranslate = false, entered = false): Promise<void> {
    this.begin();
    return this.execute(changed, retranslate, entered);
  }

  /** 번역 실행 하나를 센다. 실행이 없던 때면 진행률과 지난 결과를 지운다. */
  private begin(): void {
    this.started = true;
    this.error = undefined;
    if (this.running === 0) {
      this.progress = { done: 0, total: 0 };
      this.partial = false;
      this.cause = undefined;
    }
    this.running++;
  }

  /** begin() 뒤에 부른다. 끝나면 실행 수를 내린다. entered는 화면에 다가온 블록의 번역이다. */
  private execute(changed: Node[] | undefined, retranslate: boolean, entered: boolean): Promise<void> {
    // 페이지 번역을 시작할 때만 캐시 정리의 새 턴과 기록의 새 건을 연다. 화면 변화로 더 번역하는 것은 같은 턴·같은 건이다.
    // 다만 주소가 바뀌었으면 페이지를 새로 읽지 않는 사이트(SPA)의 페이지 이동이므로 새로 연다 (SPEC 13장).
    const newTurn = changed === undefined || this.pageUrl() !== this.logUrl;
    if (newTurn) {
      this.logId = newLogId();
      this.logUrl = this.pageUrl();
    }
    // 한 실행 안의 두 번째 요청(숨은 텍스트 미리 번역)은 같은 턴이다.
    let first = true;
    const translateGroups: TranslateGroups = (groups, deliver, options) => {
      const turn = first && newTurn;
      first = false;
      return this.request(groups, deliver, turn, retranslate, options);
    };
    return this.page
      .translate(translateGroups, changed, this.pageOptions(entered))
      .catch((err: unknown) => this.fail(err))
      .finally(() => {
        this.running--;
      });
  }

  /** 마지막으로 받은 범위 설정으로 PageTranslator에 넘길 옵션. 설정이 없으면 범위 없이 번역한다. */
  private pageOptions(entered: boolean): PageTranslateOptions | undefined {
    const scope = this.scope;
    if (scope === undefined) return undefined;
    const options: PageTranslateOptions = { scope: scope.translationScope, pretranslateHidden: scope.pretranslateHidden };
    if (entered) options.entered = true;
    return options;
  }

  /** 백그라운드에 번역을 맡긴다. 페이지 텍스트만 보내고 API 키는 주고받지 않는다 (SPEC 7.1). */
  private request(
    groups: RequestGroup[],
    deliver: (results: SegmentGroup[]) => void,
    newTurn: boolean,
    retranslate: boolean,
    options?: TranslateOptions,
  ): Promise<void> {
    // 캐시에서만 찾을 그룹은 찾았을 때만 전체에 넣는다.
    const cacheOnly = new Set(options?.cacheOnlyIds ?? []);
    this.progress.total += groups.length - cacheOnly.size;
    return new Promise((resolve, reject) => {
      const port = chrome.runtime.connect({ name: TRANSLATE_PORT });
      const send = (message: ContentToBackground) => port.postMessage(message);
      const keepAlive = setInterval(() => send({ type: "ping" }), KEEPALIVE_MS);
      const finish = (settle: () => void) => {
        clearInterval(keepAlive);
        port.disconnect();
        settle();
      };

      port.onMessage.addListener((message: BackgroundToContent) => {
        if (message.type === "results") {
          this.progress.done += message.groups.length;
          this.progress.total += message.groups.filter((group) => cacheOnly.has(group.id)).length;
          if (message.groups.length > 0) this.hasTranslations = true;
          deliver(message.groups);
        } else if (message.type === "done") {
          this.progress.done += message.failed;
          if (message.failed > 0 && !this.hasTranslations) {
            // 하나도 번역하지 못했으면 원인 문구를 오류로 알린다 (SPEC 13장 "실패 원인 표시").
            finish(() => reject(new TranslationError(message.error ?? PARTIAL_FAILURE_MESSAGE, false)));
            return;
          }
          if (message.failed > 0) this.reportPartialFailure(message.failed, message.error);
          finish(resolve);
        } else if (message.type === "error") {
          finish(() => reject(new TranslationError(message.message, message.needsSettings, message.missingKey)));
        }
      });
      port.onDisconnect.addListener(() => {
        clearInterval(keepAlive);
        reject(new TranslationError("번역 실패: 백그라운드와 연결이 끊어졌습니다.", false));
      });
      const message: ContentToBackground = { type: "translate", groups, newTurn, retranslate, log: this.logInfo() };
      // 범위 정보는 값이 있을 때만 싣는다 (빈 배열도 싣는다).
      if (options?.screenIds !== undefined) message.screenIds = [...options.screenIds];
      if (options?.cacheOnlyIds !== undefined) message.cacheOnlyIds = [...options.cacheOnlyIds];
      send(message);
    });
  }

  /** 기록에 남길 페이지 정보. 주소의 쿼리·해시는 뺀다 (SPEC 13장 "기록 항목"). */
  private logInfo(): LogInfo {
    return {
      id: this.logId,
      title: document.title.trim().slice(0, 200),
      url: this.pageUrl(),
      automatic: this.automatic,
    };
  }

  /** 시나리오 5: 원인과 해결 방법을 알리고, 이미 번역된 부분은 그대로 둔다. */
  private fail(err: unknown): void {
    // 페이지가 바뀔 때마다 같은 오류가 되풀이되지 않도록 감시를 멈춘다. 다시 "번역"하면 이어서 감시한다.
    this.watcher.stop();
    this.page.stopWatching();
    this.error = err instanceof Error ? err.message : String(err);
    // 자동 번역 사이트를 열 때마다 "키를 설정하세요" 알림이 뜨지 않게 한다. 팝업에서는 미설정으로 보인다.
    if (this.automatic && err instanceof TranslationError && err.missingKey) return;
    console.error("[AITranslator]", this.error);
    const needsSettings = err instanceof TranslationError && err.needsSettings;
    showToast(this.error, needsSettings ? { onOpenSettings: openSettings } : {});
  }

  /** 일부만 실패하면 원인 문구를 한 줄 덧붙인다 (SPEC 13장 "실패 원인 표시"). */
  private reportPartialFailure(failed: number, cause: string | undefined): void {
    this.partial = true;
    this.cause = cause;
    console.warn(`[AITranslator] ${failed}개 그룹은 원문으로 두었습니다.`, cause ?? "");
    showToast(PARTIAL_FAILURE_MESSAGE, { detail: cause });
  }
}

/** 기록에 남기고 페이지 이동을 가늠하는 주소: 쿼리·해시는 뺀다 (SPEC 13장 "기록 항목") */
function locationUrl(): string {
  return location.href.split(/[?#]/)[0]!;
}

/** 범위 설정을 받아 온다. 받아 오지 못하면 기본값으로 진행한다. */
async function loadScope(source: () => Promise<ScopeSettings>): Promise<ScopeSettings> {
  try {
    return (await source()) ?? DEFAULT_SCOPE_SETTINGS;
  } catch {
    return DEFAULT_SCOPE_SETTINGS;
  }
}

/** http 페이지에서는 crypto.randomUUID를 쓸 수 없으므로 시각과 난수로 만든다. */
function newLogId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function openSettings(): void {
  void chrome.runtime.sendMessage({ type: "open-options" });
}
