import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Box,
  ChevronDown,
  Cpu,
  ListTree,
  Network,
  Search,
  Wrench,
} from "lucide-react";
import {
  type JSX,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { alignCalcLabels } from "../../content/wiki/CalcBlock";
import {
  createEvidenceViewController,
  ensurePage,
  ensurePageEvidence,
  findByAlias,
  getPage,
  getReaderState,
  subscribeReader,
} from "../../content/wiki/index";
import { pageDisplayTitle } from "../../content/wiki/param-display";
import { groupRelations, prerequisiteRelations } from "../../content/wiki/relations";
import { type CompiledNode, type RegistryEntry, resolveCanonicalPageId } from "../../content/wiki/schema";
import { EvidenceBadge, EvidenceLegend, Term } from "../../content/wiki/Term";
import { buildToc, type TocPart } from "../../content/wiki/toc";
import { ASCEND_KNOB_CATALOG, type AscendKnobSpec, resolveKnobLifecycle } from "../../sim/knobs";
import { useWikiAssistant } from "../wiki/assistant-context";
import {
  CompiledHastView,
  createWikiMarkdownComponents,
  DiagramEvidenceContext,
  DiagramPageContext,
  DiagramSnapshot,
  hrefOfSource,
} from "../wiki/CompiledHastView";
import { hasPageToc, type PageHeading, PageTocFab, PageTocSide, readHeadings } from "../wiki/PageToc";
import { requestOpenQuickSearch } from "../wiki/QuickSearch";
import { ReaderResizeHandle } from "../wiki/ReaderResizeHandle";
import { markPageRead } from "../wiki/readingProgressStore";
import { WikiCausalGraphView, WikiViewSwitch } from "../wiki/WikiCausalGraphView";
import { canonicalWikiRedirectTarget, expandAncestorDetails, scrollToWikiFragment } from "../wiki/WikiLink";
import "katex/dist/katex.min.css";
import "../../design/tools.css";
import "../../design/wiki.css";

export { canonicalWikiRedirectTarget } from "../wiki/WikiLink";

/** 与 scripts/wiki/build.ts 的显示名保持一致；漏一个页型会把原始字符串印在页面上 */
/** seeds 里的分支名 → 页头上给读者看的版本名：`releases/v0.26.0rc` → `v0.26.0rc` */
const versionLabel = (ref: string) =>
  ref === "rfork:main" ? "RFork 工作版" : ref.replace(/^releases\//, "");
/** 发布分支按版本号从旧到新，开发主线 main 放最后 */
const versionOrder = (refs: string[]) =>
  [...refs].sort(
    (a, b) => Number(a === "main") - Number(b === "main") || a.localeCompare(b, "en", { numeric: true }),
  );

const TYPE_LABEL: Record<string, string> = {
  concept: "概念",
  feature: "特性",
  param: "参数",
  source: "来源",
  pr: "PR",
};

interface FallbackMarkdownProps {
  body: string;
  page: Pick<RegistryEntry, "id" | "legacyAnchors" | "sources">;
  onOpenSource?: ((sourceIndex: number, trigger: HTMLElement | null) => void) | undefined;
  onRendered?: (() => void) | undefined;
}

type FallbackMarkdownComponent = (props: FallbackMarkdownProps) => JSX.Element;

let resolvedFallbackMarkdown: FallbackMarkdownComponent | undefined;
let fallbackMarkdownTask: Promise<{ default: FallbackMarkdownComponent }> | undefined;

function loadFallbackMarkdown() {
  if (!fallbackMarkdownTask) {
    fallbackMarkdownTask = Promise.all([
      import("react-markdown"),
      import("../../content/wiki/markdown"),
    ]).then(([{ default: ReactMarkdown }, { WIKI_REMARK_PLUGINS, createWikiRehypePlugins }]) => {
      const FallbackMarkdown: FallbackMarkdownComponent = ({ body, page, onOpenSource, onRendered }) => {
        // biome-ignore lint/correctness/useExhaustiveDependencies: body 与 page 变化时通知 Article 重测目录与锚点
        useLayoutEffect(() => {
          onRendered?.();
        }, [body, page, onRendered]);
        return (
          <ReactMarkdown
            remarkPlugins={WIKI_REMARK_PLUGINS}
            rehypePlugins={createWikiRehypePlugins(page.legacyAnchors)}
            components={createWikiMarkdownComponents(page, onOpenSource) as never}
          >
            {body}
          </ReactMarkdown>
        );
      };
      resolvedFallbackMarkdown = FallbackMarkdown;
      return { default: FallbackMarkdown };
    });
  }
  return fallbackMarkdownTask;
}

const LazyFallbackMarkdown = lazy(loadFallbackMarkdown);

if (import.meta.env.MODE === "test") {
  void loadFallbackMarkdown();
}

const desktopDirectory = () => window.matchMedia("(min-width: 1025px)").matches;
function subscribeDirectory(listener: () => void) {
  const media = window.matchMedia("(min-width: 1025px)");
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

/**
 * 窄窗目录抽屉状态机：跨过桌面断点（进入或离开桌面常驻栏）时清零窄窗临时展开态，
 * 保证 1440 → 1000 手动展开 → 1440 → 1000 回到收起，且不触碰目录内分组的手动展开集合。
 */
export function resolveDirectoryDrawerState(
  prev: { readonly desktop: boolean; readonly directoryOpen: boolean },
  nextDesktop: boolean,
): { readonly desktop: boolean; readonly directoryOpen: boolean } {
  if (prev.desktop === nextDesktop) return prev;
  return { desktop: nextDesktop, directoryOpen: false };
}

/**
 * 左侧目录激活项滚动计算：
 * - 条目已在目录容器可视区内时严格保持原 `scrollTop`（零位移，点击目录切页绝不跳回顶部或抖动）；
 * - 外部路由跳转到目录外远处条目时，仅调整目录自身 `scrollTop` 滚入可视区，绝不调用会污染 `window` 的 `scrollIntoView`。
 */
export function computeTocScrollTopAfterActivate(params: {
  scrollTop: number;
  navTop: number;
  navBottom: number;
  itemTop: number;
  itemBottom: number;
  padding?: number;
}): number {
  const { scrollTop, navTop, navBottom, itemTop, itemBottom } = params;
  const navHeight = navBottom - navTop;
  const itemHeight = itemBottom - itemTop;
  if (navHeight <= 0) return scrollTop;
  if (itemTop >= navTop && itemBottom <= navBottom) {
    return scrollTop;
  }
  const pad = Math.min(params.padding ?? 24, Math.max(0, (navHeight - itemHeight) / 2));
  if (itemTop < navTop) {
    return Math.max(0, scrollTop - (navTop + pad - itemTop));
  }
  return Math.max(0, scrollTop + (itemBottom - (navBottom - pad)));
}

export interface PageKnobRadarTarget {
  readonly to: string;
  readonly knobId: string;
  readonly knobName: string;
}

type KnobRadarPage = Pick<RegistryEntry, "id" | "type" | "title" | "aliases" | "verified">;

/** 去掉 `scheduler_config.` / `ascend_compilation_config.` 等父路径后的叶子参数名 */
const knobLeafName = (spec: AscendKnobSpec): string =>
  (spec.jsonPath ?? spec.name).split(".").at(-1) ?? spec.name;

/** 叶子名在目录中出现的次数：`enabled` 这类多个配置块共用的叶子名不足以确认参数身份 */
const KNOB_LEAF_COUNTS = ASCEND_KNOB_CATALOG.reduce((counts, spec) => {
  const leaf = knobLeafName(spec);
  counts.set(leaf, (counts.get(leaf) ?? 0) + 1);
  return counts;
}, new Map<string, number>());

/** 参数页标题或别名是否精确指向该旋钮：完整名 / JSON 路径 / CLI 旗标，或目录内唯一的 snake_case 叶子名 */
function knobMatchesPageNames(spec: AscendKnobSpec, names: ReadonlySet<string>): boolean {
  if (names.has(spec.name)) return true;
  if (spec.jsonPath && names.has(spec.jsonPath)) return true;
  if (spec.cliFlag && names.has(spec.cliFlag)) return true;
  const leaf = knobLeafName(spec);
  return leaf.includes("_") && KNOB_LEAF_COUNTS.get(leaf) === 1 && names.has(leaf);
}

const isRetiredKnob = (spec: AscendKnobSpec) =>
  resolveKnobLifecycle(spec, "v0.30.0") === "retired-trap" &&
  resolveKnobLifecycle(spec, "main") === "retired-trap";

function isJsonObjectText(text: string): boolean {
  if (!text.trim().startsWith("{")) return false;
  try {
    const parsed = JSON.parse(text) as unknown;
    return Boolean(parsed) && typeof parsed === "object" && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

/**
 * 预装进配方篮的取值：布尔开关预装 `true`（打开后才会参与互斥与静默失效判定）；
 * JSON 旋钮只接受合法对象字符串（雷达的 `sel` 解析器会丢弃数组或坏 JSON），否则用 `"{}"`；
 * 其余类型取目录里排在首位的推荐值。
 */
function knobRadarSeedValue(spec: AscendKnobSpec): string | number | boolean {
  if (spec.valueType === "bool") return true;
  if (spec.valueType === "json") {
    const objectValue = spec.recommendedValues.find(
      (rv) => typeof rv.value === "string" && isJsonObjectText(rv.value),
    );
    return typeof objectValue?.value === "string" ? objectValue.value : "{}";
  }
  return spec.recommendedValues[0]?.value ?? true;
}

/**
 * 正式参数页 → 调优旋钮雷达的反向深链。
 * - 只对 `type: "param"` 的参数页生效：`cann-hccl`、`ascend-config-system` 等概念大页挂着多个旋钮，不能绑到页头；
 * - 优先取 `wikiPageId` 指向本页的旋钮；多个时按「名字对上页标题 > 对上别名 > 未退役」排序，
 *   同一参数的旧环境变量常被列为别名，标题才是本页参数本身；
 *   没有 `wikiPageId` 命中时，再按参数名精确匹配标题或别名；
 * - 路由预装该旋钮到配方篮；页面只核对过 `main`、或旋钮只在 `main` 存在时附带 `ver=main`。
 */
export function resolvePageKnobRadarTarget(page: KnobRadarPage): PageKnobRadarTarget | null {
  if (page.type !== "param") return null;
  const titleOnly = new Set([page.title]);
  const names = new Set([page.title, ...page.aliases]);
  const byPage = ASCEND_KNOB_CATALOG.filter((spec) => spec.wikiPageId === page.id);
  const rank = (spec: AscendKnobSpec) =>
    (knobMatchesPageNames(spec, titleOnly) ? 4 : 0) +
    (knobMatchesPageNames(spec, names) ? 2 : 0) +
    (isRetiredKnob(spec) ? 0 : 1);
  const spec =
    byPage.length > 0
      ? byPage.reduce((best, candidate) => (rank(candidate) > rank(best) ? candidate : best))
      : ASCEND_KNOB_CATALOG.find((candidate) => knobMatchesPageNames(candidate, names));
  if (!spec) return null;
  const params = new URLSearchParams();
  params.set("tab", "knobs");
  params.set("fromPage", page.id);
  params.set("q", spec.name);
  params.set("sel", JSON.stringify({ [spec.id]: knobRadarSeedValue(spec) }));
  const mainOnlyPage = page.verified.includes("main") && !page.verified.includes("releases/v0.30.0");
  if (mainOnlyPage || resolveKnobLifecycle(spec, "v0.30.0") === "main-only") params.set("ver", "main");
  return { to: `/tools?${params.toString()}`, knobId: spec.id, knobName: spec.name };
}

export function WikiPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { pages, revision, mode, diagrams, skipped } = useSyncExternalStore(
    subscribeReader,
    getReaderState,
    getReaderState,
  );
  const canonicalId = id ? resolveCanonicalPageId(pages, id, skipped) : undefined;
  const activeId = canonicalId ?? id;
  useLayoutEffect(() => {
    const target = canonicalWikiRedirectTarget(id, canonicalId, location);
    if (target) navigate(target, { replace: true });
  }, [id, canonicalId, location, navigate]);
  const assistant = useWikiAssistant();
  const { panel, snapshotError, openEvidence, registerWikiHost } = assistant;
  const evidenceController = useMemo(
    () => createEvidenceViewController({ loadPageEvidence: ensurePageEvidence }),
    [],
  );
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [pageError, setPageError] = useState("");
  const rawPage = activeId ? getPage(activeId) : undefined;
  const knownPage = Boolean(canonicalId);
  const lastLoadedPageRef = useRef<typeof rawPage>(undefined);
  if (!id || !knownPage) {
    lastLoadedPageRef.current = undefined;
  } else if (rawPage) {
    lastLoadedPageRef.current = rawPage;
  }
  const isTransitioningPage = Boolean(id && !rawPage && knownPage && !pageError && lastLoadedPageRef.current);
  const page = rawPage ?? (isTransitioningPage ? lastLoadedPageRef.current : undefined);
  const displayPageId = page?.fm.id ?? activeId;
  useEffect(() => {
    evidenceController.syncContext(displayPageId, revision);
  }, [displayPageId, revision, evidenceController]);
  const openSourceEvidence = useCallback(
    (sourceIndex: number, trigger: HTMLElement | null) => {
      if (!displayPageId) return;
      openEvidence(trigger);
      void evidenceController.openForSource(displayPageId, revision, sourceIndex);
    },
    [displayPageId, revision, evidenceController, openEvidence],
  );
  const openDiagramRef = useRef<(diagramId: string, trigger: HTMLElement | null) => void>(() => {});
  openDiagramRef.current = (diagramId: string, trigger: HTMLElement | null) => {
    if (!displayPageId) return;
    openEvidence(trigger);
    void evidenceController.openForDiagram(displayPageId, revision, diagramId, 0);
  };
  const openDiagramEvidence = useCallback((diagramId: string, trigger: HTMLElement | null) => {
    openDiagramRef.current(diagramId, trigger);
  }, []);
  useLayoutEffect(
    () =>
      registerWikiHost({
        currentId: displayPageId,
        evidenceController,
        onQuickSearchNavigate: () => setDirectoryOpen(false),
      }),
    [displayPageId, evidenceController, registerWikiHost],
  );
  const desktop = useSyncExternalStore(subscribeDirectory, desktopDirectory, () => true);
  const [prevDesktop, setPrevDesktop] = useState(desktop);
  if (desktop !== prevDesktop) {
    const nextDrawer = resolveDirectoryDrawerState({ desktop: prevDesktop, directoryOpen }, desktop);
    setPrevDesktop(nextDrawer.desktop);
    if (nextDrawer.directoryOpen !== directoryOpen) {
      setDirectoryOpen(nextDrawer.directoryOpen);
    }
  }
  const toc = useMemo(() => buildToc(pages), [pages]);
  const query = directoryQuery.trim().toLocaleLowerCase();
  const matchingIds = new Set(
    pages
      .filter((p) =>
        [p.id, p.file, p.title, pageDisplayTitle(p), ...(p.legacyIds ?? []), ...p.aliases].some((name) =>
          name.toLocaleLowerCase().includes(query),
        ),
      )
      .map((p) => p.id),
  );
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const isGraphView = !id && searchParams.get("view") === "graph";
  const graphFocusParam = searchParams.get("focus") ?? undefined;
  const rawGraphMode = searchParams.get("mode");
  const graphModeParam =
    rawGraphMode === "core-26" || rawGraphMode === "all" || rawGraphMode === "params"
      ? rawGraphMode
      : undefined;
  const autoMarkedRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!canonicalId || rawPage?.fm.id !== canonicalId) {
      if (!id) autoMarkedRef.current = undefined;
      return;
    }
    if (autoMarkedRef.current === canonicalId) return;
    autoMarkedRef.current = canonicalId;
    markPageRead(canonicalId, pages, skipped);
  }, [id, canonicalId, rawPage?.fm.id, pages, skipped]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A new snapshot must retry the external page loader.
  useEffect(() => {
    setPageError("");
    if (!activeId) return;
    let live = true;
    void ensurePage(activeId).catch((error: Error) => {
      if (live) setPageError(error.message);
    });
    return () => {
      live = false;
    };
  }, [activeId, revision]);
  const prefetchPage = useCallback((targetId: string | undefined) => {
    if (!targetId) return;
    void ensurePage(targetId).catch(() => {});
  }, []);
  const prewarmCurrentEvidence = useCallback(() => {
    if (!activeId) return;
    void ensurePageEvidence(activeId).catch(() => {});
  }, [activeId]);
  const activePart = toc.find((part) =>
    part.sections.some((section) => section.pages.some((p) => p.id === displayPageId)),
  );
  const activeSection = activePart?.sections.find((section) =>
    section.pages.some((p) => p.id === displayPageId),
  );
  const orderedPages = toc.flatMap((part) => part.sections.flatMap((section) => section.pages));
  const currentIndex = orderedPages.findIndex((p) => p.id === displayPageId);

  // 左侧目录各分组的展开状态放在这一层：换页不重挂目录，读者手动展开/收起的分组都保留。
  // 每换到一页（或目录数据到位），当前页所在分组补成展开；首页展开「指南」。
  const tocActivePart = toc.find((part) =>
    part.sections.some((section) => section.pages.some((p) => p.id === activeId)),
  );
  const autoGroup = tocActivePart?.id ?? (activeId ? undefined : "guide");
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [autoOpenedFor, setAutoOpenedFor] = useState<string>();
  const autoKey = `${activeId ?? ""}|${autoGroup ?? ""}`;
  if (autoKey !== autoOpenedFor) {
    setAutoOpenedFor(autoKey);
    if (autoGroup && !expandedGroups.has(autoGroup))
      setExpandedGroups(new Set(expandedGroups).add(autoGroup));
  }
  const setGroupOpen = (groupId: string, open: boolean) =>
    setExpandedGroups((groups) => {
      if (groups.has(groupId) === open) return groups;
      const next = new Set(groups);
      if (open) next.add(groupId);
      else next.delete(groupId);
      return next;
    });

  // 换页后：仅当目录激活项不在目录容器可视范围时调整目录自身 scrollTop（严禁调用 Element.scrollIntoView
  // 污染 window 滚动或重置用户在左栏内的当前滚动位置），焦点移到正文（首次进入不抢焦点）
  const tocNav = useRef<HTMLElement>(null);
  const tocPinnedScrollRef = useRef<{ readonly targetId: string; readonly scrollTop: number } | null>(null);
  const shownId = useRef(activeId);
  // biome-ignore lint/correctness/useExhaustiveDependencies: tocActivePart?.id 确保目录分组首次挂载展开后亦同步校正可视范围
  useLayoutEffect(() => {
    const nav = tocNav.current;
    const pinned = tocPinnedScrollRef.current;
    tocPinnedScrollRef.current = null;
    if (nav) {
      if (pinned && pinned.targetId === activeId) {
        nav.scrollTop = pinned.scrollTop;
      } else {
        const activeLink = nav.querySelector<HTMLElement>(".wiki-toc-group a.is-active");
        if (activeLink) {
          const navRect = nav.getBoundingClientRect();
          const linkRect = activeLink.getBoundingClientRect();
          const nextScrollTop = computeTocScrollTopAfterActivate({
            scrollTop: nav.scrollTop,
            navTop: navRect.top,
            navBottom: navRect.bottom,
            itemTop: linkRect.top,
            itemBottom: linkRect.bottom,
          });
          if (nextScrollTop !== nav.scrollTop) {
            nav.scrollTop = nextScrollTop;
          }
        }
      }
    }
    if (shownId.current === activeId) return;
    shownId.current = activeId;
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [activeId, tocActivePart?.id]);

  const activeDisplayTitle = rawPage
    ? pageDisplayTitle(rawPage.fm)
    : page
      ? pageDisplayTitle(page.fm)
      : undefined;
  useEffect(() => {
    document.title = `${activeDisplayTitle ?? "大模型推理"} · AI Infra`;
  }, [activeDisplayTitle]);

  return (
    <div className="reader-content">
      <div className={`wiki-shell is-panel-${panel}`}>
        <details
          className="reader-directory"
          open={desktop || directoryOpen}
          onToggle={(event) => {
            if (!desktop) setDirectoryOpen(event.currentTarget.open);
          }}
        >
          <summary>
            <ListTree size={17} aria-hidden="true" />
            主题目录
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="reader-directory-body">
            <div className="wiki-toc-head">
              <Link className="reader-overview" to="/wiki" onClick={() => setDirectoryOpen(false)}>
                全部主题 <span>{pages.length} 篇</span>
              </Link>
              <WikiViewSwitch
                activeView={isGraphView ? "graph" : "directory"}
                focusId={canonicalId ?? graphFocusParam}
                mode={graphModeParam}
                compact
                testId="wiki-toc-view-switch"
                onNavigate={() => setDirectoryOpen(false)}
              />
            </div>
            <nav ref={tocNav} className="wiki-toc" data-testid="wiki-toc" aria-label="知识库目录">
              <div className="wiki-toc-search">
                <label className="reader-search">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="搜索知识库目录"
                    placeholder="搜索概念、别名或参数"
                    value={directoryQuery}
                    onChange={(event) => setDirectoryQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.nativeEvent.isComposing &&
                        directoryQuery.trim() &&
                        matchingIds.size === 0
                      ) {
                        event.preventDefault();
                        requestOpenQuickSearch({
                          query: directoryQuery.trim(),
                          origin: event.currentTarget,
                        });
                      }
                    }}
                  />
                </label>
                {directoryQuery && (
                  <button type="button" onClick={() => setDirectoryQuery("")}>
                    清除搜索
                  </button>
                )}
                {query && (
                  <div className="wiki-toc-search-meta">
                    <small role="status">
                      {matchingIds.size ? `${matchingIds.size} 个匹配页面` : "没有匹配的页面"}
                    </small>
                    <button
                      type="button"
                      className="wiki-toc-fullsearch-btn"
                      data-testid="wiki-toc-open-fullsearch"
                      onClick={(event) => {
                        requestOpenQuickSearch({
                          query: directoryQuery.trim(),
                          origin: event.currentTarget,
                        });
                      }}
                    >
                      搜全文 ↗
                    </button>
                  </div>
                )}
              </div>
              {toc.map((part, i) => {
                const sections = part.sections
                  .map((section) => ({
                    ...section,
                    pages: section.pages.filter((p) => matchingIds.has(p.id)),
                  }))
                  .filter((section) => section.pages.length);
                const count = sections.reduce((n, s) => n + s.pages.length, 0);
                if (!count) return null;
                const body = sections.map((section) => (
                  <section key={section.title} className="wiki-toc-group">
                    {section.title && <h3 className="wiki-toc-section">{section.title}</h3>}
                    <ul>
                      {section.pages.map((p) => (
                        <li key={p.id}>
                          <Link
                            className={p.id === activeId ? "is-active" : undefined}
                            aria-current={p.id === activeId ? "page" : undefined}
                            to={`/wiki/${p.id}`}
                            onMouseEnter={() => prefetchPage(p.id)}
                            onFocus={() => prefetchPage(p.id)}
                            onPointerDown={(event) => {
                              if (
                                event.button === 0 &&
                                !event.metaKey &&
                                !event.ctrlKey &&
                                !event.shiftKey &&
                                !event.altKey &&
                                tocNav.current
                              ) {
                                tocPinnedScrollRef.current = {
                                  targetId: p.id,
                                  scrollTop: tocNav.current.scrollTop,
                                };
                              }
                            }}
                            onClick={() => setDirectoryOpen(false)}
                          >
                            {pageDisplayTitle(p)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ));
                const head = (
                  <>
                    <span className="wiki-toc-chapter">{String(i + 1).padStart(2, "0")}</span>
                    <span className="wiki-toc-title">{part.title}</span>
                    <small className="wiki-toc-count">{count}</small>
                  </>
                );
                return (
                  <details
                    // 搜索时全部展开；进出搜索重挂一次，让 DOM 回到受控的展开状态
                    key={`${part.id}-${!!query}`}
                    className="wiki-toc-part"
                    data-testid={`toc-${part.id}`}
                    open={!!query || expandedGroups.has(part.id)}
                    onToggle={(event) => {
                      if (!query) setGroupOpen(part.id, event.currentTarget.open);
                    }}
                  >
                    <summary className="wiki-toc-part-head" title={part.blurb}>
                      {head}
                    </summary>
                    {body}
                  </details>
                );
              })}
              <details className="reader-build-info">
                <summary>内容与版本</summary>
                <small data-testid="reader-version" title={revision}>
                  {`${mode === "build" ? "构建版本" : "知识版本"} ${revision.slice(0, 12)}`}
                </small>
                <p>结论的适用版本与来源列在各篇正文中。</p>
                {snapshotError && <small role="status">{snapshotError}</small>}
              </details>
            </nav>
          </div>
          <ReaderResizeHandle side="directory" />
        </details>

        <main className="wiki-main" id="main-content" tabIndex={-1}>
          {!id && !isGraphView && (
            <Landing
              count={pages.length}
              guide={pages.find((entry) => entry.id === GUIDE_ID)}
              toc={toc}
              focusId={graphFocusParam}
              mode={graphModeParam}
              onPrefetchPage={prefetchPage}
            />
          )}
          {!id && isGraphView && <WikiCausalGraphView initialFocusParam={graphFocusParam} />}
          {id && !page && !knownPage && <MissingPage id={id} skipped={skipped} />}
          {id && (!page || pageError) && knownPage && (
            <p className="reader-loading" role="status">
              {pageError || "正在载入正文…"}
              {/* A failed module import is cached by the browser until the document reloads. */}
              {pageError && (
                <button type="button" onClick={() => window.location.reload()}>
                  重试
                </button>
              )}
            </p>
          )}
          {page && !pageError && (
            <>
              <nav className="reader-breadcrumb" aria-label="当前位置">
                <Link to="/wiki">主章节</Link>
                <span>/</span>
                <span>{activePart?.title}</span>
                {activeSection?.title && (
                  <>
                    <span>/</span>
                    <span>{activeSection.title}</span>
                  </>
                )}
                <span>/</span>
                <span aria-current="page" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                  {pageDisplayTitle(page.fm)}
                </span>
              </nav>
              <Article
                key={page.fm.id}
                page={page.fm}
                body={page.body}
                compiled={page.compiled}
                diagrams={diagrams}
                isTransitioning={isTransitioningPage}
                onPrewarmEvidence={prewarmCurrentEvidence}
                onOpenSource={openSourceEvidence}
                onOpenDiagram={openDiagramEvidence}
              />
              <nav className="reader-pagination" aria-label="章节翻页">
                {orderedPages[currentIndex - 1] ? (
                  <Link
                    to={`/wiki/${orderedPages[currentIndex - 1]!.id}`}
                    style={{ minWidth: 0 }}
                    onMouseEnter={() => prefetchPage(orderedPages[currentIndex - 1]!.id)}
                    onFocus={() => prefetchPage(orderedPages[currentIndex - 1]!.id)}
                  >
                    <small>
                      <ArrowLeft size={14} /> 上一节
                    </small>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      {pageDisplayTitle(orderedPages[currentIndex - 1]!)}
                    </span>
                  </Link>
                ) : (
                  <span />
                )}
                {orderedPages[currentIndex + 1] && (
                  <Link
                    to={`/wiki/${orderedPages[currentIndex + 1]!.id}`}
                    style={{ minWidth: 0 }}
                    onMouseEnter={() => prefetchPage(orderedPages[currentIndex + 1]!.id)}
                    onFocus={() => prefetchPage(orderedPages[currentIndex + 1]!.id)}
                  >
                    <small>
                      下一节 <ArrowRight size={14} />
                    </small>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      {pageDisplayTitle(orderedPages[currentIndex + 1]!)}
                    </span>
                  </Link>
                )}
              </nav>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/**
 * 路由指向的页不在快照里。被跳过的坏页（写手存了半页、校验没过）只说「暂不可用」，
 * 校验细节在 console 里给写手看，不堆给读者；快照里根本没有的页才说「还没有」。
 */
export function MissingPage({ id, skipped }: { id: string; skipped: ReadonlySet<string> }) {
  return skipped.has(id) ? (
    <div className="wiki-empty" data-testid="wiki-unavailable">
      <BookOpen size={28} />
      <strong>{id}</strong>
      <p>该页暂不可用</p>
    </div>
  ) : (
    <div className="wiki-empty" data-testid="wiki-notfound">
      <BookOpen size={28} />
      <strong>知识库里还没有「{id}」这一页</strong>
      <p>可以从左侧目录挑一页读，或让灌种流程补上这个词条。</p>
    </div>
  );
}

/** 首页「从这里开始」的入口页：标题与导语都取它的 frontmatter，不在这里复写一遍 */
const GUIDE_ID = "learning-guide";

function Landing({
  count,
  guide,
  toc,
  focusId,
  mode,
  onPrefetchPage,
}: {
  count: number;
  guide: RegistryEntry | undefined;
  toc: TocPart<RegistryEntry>[];
  focusId?: string | undefined;
  mode?: "core-26" | "all" | "params" | undefined;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  return (
    <div className="wiki-landing">
      <header className="reader-intro">
        <span className="eyebrow">THE INFERENCE HANDBOOK</span>
        <h1 className="display">大模型推理</h1>
        <p>从模型计算到系统执行，按主题读懂推理的每一部分。</p>
        <div className="wiki-graph-landing-bar">
          <span className="reader-collection-note">
            {toc.length} 个主题 · {count} 篇内容
          </span>
          <WikiViewSwitch activeView="directory" focusId={focusId} mode={mode} />
        </div>
      </header>

      {guide && (
        <section className="wiki-start" data-testid="wiki-start">
          <div>
            <span className="eyebrow">START HERE</span>
            <h2>第一次来，从阅读指南开始</h2>
          </div>
          <Link
            className="wiki-start-link"
            to={`/wiki/${GUIDE_ID}`}
            onMouseEnter={() => onPrefetchPage?.(GUIDE_ID)}
            onFocus={() => onPrefetchPage?.(GUIDE_ID)}
          >
            {pageDisplayTitle(guide)} <ArrowRight size={14} />
          </Link>
          <p>{guide.summary}</p>
        </section>
      )}

      <section className="wt-landing-tools" data-testid="wiki-landing-tools" aria-label="交互工程工作台">
        <div className="wt-landing-tools-head">
          <h2 className="wt-landing-tools-title">交互工程工作台</h2>
          <p className="wt-landing-tools-note">
            六大源码级工程实验室与实战闯关场，不改阅读路线即可随手算账、体检、排障、对拍、演练与调参排雷
          </p>
        </div>
        <div className="wt-landing-tools-grid">
          <Link
            className="wt-landing-tool-card"
            to="/tools?tab=calculator"
            data-testid="landing-tool-calculator"
          >
            <span className="wt-landing-tool-card-top">
              <span>① 部署算账台</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
            <span className="wt-landing-tool-card-desc">
              7 级冷启动显存区间、Roofline 落点与启动日志逐项对账
            </span>
          </Link>
          <Link className="wt-landing-tool-card" to="/tools?tab=doctor" data-testid="landing-tool-doctor">
            <span className="wt-landing-tool-card-top">
              <span>② vllm serve 配置体检器</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
            <span className="wt-landing-tool-card-desc">
              单机与 P/D 分离双实例规则联检、升级冲击波雷达与源码锚点
            </span>
          </Link>
          <Link
            className="wt-landing-tool-card"
            to="/tools?tab=troubleshoot"
            data-testid="landing-tool-troubleshoot"
          >
            <span className="wt-landing-tool-card-top">
              <span>③ 交互式排障工作台</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
            <span className="wt-landing-tool-card-desc">
              真实日志与 /metrics 首错 Rank 定位，叠加以物理隔离的 6 故障相对时序沙箱
            </span>
          </Link>
          <Link className="wt-landing-tool-card" to="/tools?tab=aicore" data-testid="landing-tool-aicore">
            <span className="wt-landing-tool-card-top">
              <span>④ AI Core 算子实验室</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
            <span className="wt-landing-tool-card-desc">
              QuantMatmul + AddRMSNorm 泳道、910B vs 950 片上直通与跨组离群量化沙箱
            </span>
          </Link>
          <Link className="wt-landing-tool-card" to="/tools?tab=wargame" data-testid="landing-tool-wargame">
            <span className="wt-landing-tool-card-top">
              <span>⑤ 生产故障演练场</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
            <span className="wt-landing-tool-card-desc">
              多关生产故障演练（含真机实测、源码还原与社区脱敏案例）及启动命令判卷通关
            </span>
          </Link>
          <Link className="wt-landing-tool-card" to="/tools?tab=knobs" data-testid="landing-tool-knobs">
            <span className="wt-landing-tool-card-top">
              <span>⑥ 调优旋钮雷达</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
            <span className="wt-landing-tool-card-desc">
              反查昇腾环境变量、additional_config 与隐藏开关，排雷互斥组合与静默失效
            </span>
          </Link>
        </div>
      </section>

      <div className="reader-topics" data-testid="knowledge-topics">
        {toc.map((part, index) => {
          const entries = part.sections.flatMap((section) => section.pages);
          return (
            <section key={part.id} className="reader-topic">
              <header>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <h2>{part.title}</h2>
                <small>{entries.length} 篇</small>
              </header>
              <p>{part.blurb}</p>
              <ul>
                {entries.slice(0, 4).map((entry) => (
                  <li key={entry.id}>
                    <Link
                      to={`/wiki/${entry.id}`}
                      onMouseEnter={() => onPrefetchPage?.(entry.id)}
                      onFocus={() => onPrefetchPage?.(entry.id)}
                    >
                      {pageDisplayTitle(entry)}
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
              {entries.length > 4 && (
                <details className="reader-topic-more">
                  <summary>
                    展开其余 {entries.length - 4} 篇 <ChevronDown size={14} />
                  </summary>
                  <ul>
                    {entries.slice(4).map((entry) => (
                      <li key={entry.id}>
                        <Link
                          to={`/wiki/${entry.id}`}
                          onMouseEnter={() => onPrefetchPage?.(entry.id)}
                          onFocus={() => onPrefetchPage?.(entry.id)}
                        >
                          {pageDisplayTitle(entry)}
                          <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          );
        })}
      </div>
      <details className="reader-evidence-guide">
        <summary>如何理解内容的证据等级</summary>
        <EvidenceLegend />
      </details>
    </div>
  );
}

export const Article = memo(function Article({
  page,
  body,
  compiled,
  diagrams,
  isTransitioning = false,
  onPrewarmEvidence,
  onOpenSource,
  onOpenDiagram,
}: {
  page: RegistryEntry;
  body: string;
  compiled?: CompiledNode | undefined;
  /** 图跟着同一份知识快照传下来，不另起一次订阅 */
  diagrams: Map<string, string>;
  isTransitioning?: boolean | undefined;
  onPrewarmEvidence?: (() => void) | undefined;
  onOpenSource?: ((sourceIndex: number, trigger: HTMLElement | null) => void) | undefined;
  onOpenDiagram?: ((diagramId: string, trigger: HTMLElement | null) => void) | undefined;
}) {
  // hash 路由下 `#/wiki/<id>#锚点` 的锚点在 location.hash。跨页链接、页内链接、直接打开
  // 带锚点的地址都走这里；换页时新正文和标题 id 已在同一次提交里渲染好。
  const { hash } = useLocation();
  const hasContent = Boolean(body || compiled);
  const [fallbackCommitSeq, setFallbackCommitSeq] = useState(0);
  const handleFallbackRendered = useCallback(() => {
    setFallbackCommitSeq((n) => n + 1);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fallbackCommitSeq 确保异步懒加载 Markdown 挂载后重新对齐锚点
  useEffect(() => {
    if (!hash || !page.id || !hasContent) return;
    let live = true;
    const align = () => {
      if (live) scrollToWikiFragment(hash);
    };
    const raf = requestAnimationFrame(align);
    // 直接打开时中文字体的子集随后才下载完，重排会把目标挤出视口：字体就绪后再对一次
    void document.fonts?.ready.then(align);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [hash, page.id, hasContent, fallbackCommitSeq]);
  // 本页目录的条目从渲染好的正文里读（id 由 anchors.ts 生成），在绘制前拿到，不闪一下
  const bodyRef = useRef<HTMLDivElement>(null);
  const [headings, setHeadings] = useState<PageHeading[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: body、compiled 与 fallbackCommitSeq 变化均代表正文 DOM 更新，需重读标题锚点
  useLayoutEffect(() => {
    const el = bodyRef.current;
    setHeadings(el && hasContent ? readHeadings(el) : []);
  }, [body, compiled, hasContent, fallbackCommitSeq]);
  // 页内查找命中默认收起的「对照源码」等折叠区内部节点时，响应 beforematch 自动展开；
  // 展开「对照源码」或「查看来源」折叠区时提前预热本页离线证据包，点按 [C1] 等角标零等待秒开。
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const onBeforeMatch = (event: Event) => {
      if (event.target instanceof Element) expandAncestorDetails(event.target);
    };
    const onToggle = (event: Event) => {
      if (
        event.target instanceof HTMLDetailsElement &&
        event.target.open &&
        (event.target.classList.contains("wiki-source-check") ||
          event.target.classList.contains("wiki-sources"))
      ) {
        onPrewarmEvidence?.();
      }
    };
    el.addEventListener("beforematch", onBeforeMatch);
    el.addEventListener("toggle", onToggle, true);
    return () => {
      el.removeEventListener("beforematch", onBeforeMatch);
      el.removeEventListener("toggle", onToggle, true);
    };
  }, [onPrewarmEvidence]);
  // 整页的算式块标签栏对齐（CalcBlock.tsx）：换页、正文变宽变窄、字体就绪后各量一次
  // biome-ignore lint/correctness/useExhaustiveDependencies: body、compiled 与 fallbackCommitSeq 变化均代表正文 DOM 更新，需重对算式标签宽度
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || !hasContent || !el.querySelector(".wiki-calc-label")) return;
    let width = -1;
    const align = () => {
      width = el.clientWidth;
      alignCalcLabels(el);
    };
    align();
    // 只跟宽度走：对齐本身会改变正文高度，按高度触发会自己追自己；
    // 拖拽调宽期间防抖，避免每像素触发整页算式标签强制回流导致卡顿
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      if (resizeTimer !== undefined) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = undefined;
        if (live && el.clientWidth !== width) align();
      }, 120);
    });
    observer.observe(el);
    let live = true;
    if (document.fonts?.status === "loading") void document.fonts.ready.then(() => live && align());
    return () => {
      live = false;
      if (resizeTimer !== undefined) clearTimeout(resizeTimer);
      observer.disconnect();
    };
  }, [body, compiled, hasContent, fallbackCommitSeq]);
  const articlePage = useMemo(
    () => ({ id: page.id, legacyAnchors: page.legacyAnchors, sources: page.sources }),
    [page.id, page.legacyAnchors, page.sources],
  );
  // TOC state and hash navigation must not parse or remount the article again.
  const markdown = useMemo(() => {
    if (compiled) {
      return <CompiledHastView root={compiled} page={articlePage} onOpenSource={onOpenSource} />;
    }
    if (!body) return null;
    if (resolvedFallbackMarkdown) {
      const Resolved = resolvedFallbackMarkdown;
      return (
        <Resolved
          body={body}
          page={articlePage}
          onOpenSource={onOpenSource}
          onRendered={handleFallbackRendered}
        />
      );
    }
    return (
      <Suspense fallback={null}>
        <LazyFallbackMarkdown
          body={body}
          page={articlePage}
          onOpenSource={onOpenSource}
          onRendered={handleFallbackRendered}
        />
      </Suspense>
    );
  }, [articlePage, body, compiled, handleFallbackRendered, onOpenSource]);
  // 只给长页（H2 ≥ 4）；短页一屏半就读完，导航只是噪音
  const withToc = hasPageToc(headings);
  const tocProps = { pageId: page.id, headings, scrollTo: scrollToWikiFragment };
  const knobTarget = useMemo(
    () =>
      resolvePageKnobRadarTarget({
        id: page.id,
        type: page.type,
        title: page.title,
        aliases: page.aliases,
        verified: page.verified,
      }),
    [page.id, page.type, page.title, page.aliases, page.verified],
  );
  const article = (
    <article className="wiki-article">
      <header className="wiki-article-head">
        <div className="wiki-article-meta">
          <span className="wiki-type">{TYPE_LABEL[page.type] ?? page.type}</span>
          <EvidenceBadge level={page.evidence} variant="full" />
          {page.verified.length > 0 && (
            <span
              className="wiki-chip wiki-versions"
              data-testid="wiki-versions"
              title="这页已经对着这些版本的源码核过；没列出的版本还没人对过，不代表不成立"
            >
              已核对 {versionOrder(page.verified).map(versionLabel).join(" · ")}
            </span>
          )}
          {page.type === "source" && (
            <span
              className={`wiki-chip wiki-origin is-${page.origin}`}
              data-testid="wiki-origin"
              title="生产入口，与事实证据等级分开记录"
            >
              {
                {
                  seed: "源码提取",
                  drop: "资料投喂",
                  chat: "问答沉淀",
                  pr: "PR 整理",
                  gap: "缺口补充",
                  direct: "直接撰写",
                }[page.origin]
              }
            </span>
          )}
          <span className="wiki-updated">更新于 {page.updated}</span>
          <Link
            className="wiki-chip wiki-article-graph-link"
            data-testid="article-open-graph"
            to={`/wiki?view=graph&focus=${encodeURIComponent(page.id)}`}
          >
            <Network size={12} aria-hidden="true" />
            在星图中查看前后因果
          </Link>
          {knobTarget && (
            <Link
              className="wiki-chip wiki-article-graph-link"
              data-testid="article-open-knob-radar"
              to={knobTarget.to}
              title={`在调优旋钮雷达中预装 ${knobTarget.knobName}，检查互斥组合与静默失效`}
            >
              去旋钮雷达试配互斥 →
            </Link>
          )}
        </div>
        <h1 className="display" style={{ overflowWrap: "anywhere" }}>
          {pageDisplayTitle(page)}
        </h1>
        <p className="wiki-summary">{page.summary}</p>
        {page.id === "learning-guide" && (
          <nav
            className="wiki-landing-strip"
            data-testid="wiki-landing-strip"
            aria-label="交互式 3D 与部署排障工作台快捷入口"
          >
            <Link className="wiki-landing-card" to="/model" data-testid="landing-card-model">
              <span className="wiki-landing-card-head">
                <span className="wiki-landing-card-title">
                  <Box size={16} aria-hidden="true" />
                  <span>模型探索</span>
                </span>
                <span className="wiki-landing-badge">3D</span>
              </span>
              <span className="wiki-landing-card-desc">走进 Qwen3 与 GLM 逐层计算过程</span>
            </Link>
            <Link className="wiki-landing-card" to="/hardware" data-testid="landing-card-hardware">
              <span className="wiki-landing-card-head">
                <span className="wiki-landing-card-title">
                  <Cpu size={16} aria-hidden="true" />
                  <span>硬件探索</span>
                </span>
                <span className="wiki-landing-badge">3D</span>
              </span>
              <span className="wiki-landing-card-desc">从整机机柜一路下钻到昇腾芯片</span>
            </Link>
            <Link className="wiki-landing-card is-accent" to="/tools" data-testid="landing-card-tools">
              <span className="wiki-landing-card-head">
                <span className="wiki-landing-card-title">
                  <Wrench size={16} aria-hidden="true" />
                  <span>部署与排障工作台</span>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </span>
              <span className="wiki-landing-card-desc">算卡数 · 配参体检 · 查报错 · 8 关闯关</span>
            </Link>
          </nav>
        )}
        {page.aliases.length > 0 && (
          <details className="wiki-aliases" key={page.id}>
            <summary>别名与参数名（{page.aliases.length}）</summary>
            <p>{page.aliases.join("、")}</p>
          </details>
        )}
        <PrerequisiteBar page={page} />
      </header>

      <div className="wiki-body" data-testid="wiki-body" ref={bodyRef}>
        <DiagramPageContext.Provider value={page.id}>
          <DiagramEvidenceContext.Provider value={onOpenDiagram}>
            <DiagramSnapshot.Provider value={diagrams}>{markdown}</DiagramSnapshot.Provider>
          </DiagramEvidenceContext.Provider>
        </DiagramPageContext.Provider>

        <WhatsNext page={page} />
        <details
          className="wiki-sources"
          data-testid="wiki-sources"
          onMouseEnter={() => onPrewarmEvidence?.()}
        >
          <summary>查看来源（{page.sources.length}）</summary>
          <p>来源供你核对原文；有来源不代表本页结论已经验证。</p>
          <ol>
            {page.sources.map((source, i) => {
              const href = hrefOfSource(source);
              return (
                <li key={source} className="wiki-source-item">
                  <span className="wiki-source-row">
                    <button
                      type="button"
                      className="wiki-source-open"
                      data-testid={`source-item-open-${i + 1}`}
                      onClick={(event) => onOpenSource?.(i, event.currentTarget)}
                    >
                      {source}
                    </button>
                    {href && (
                      <a
                        className="wiki-source-ext"
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`在新窗口打开来源 ${i + 1}`}
                      >
                        {source.startsWith("raw:") ? "原文页 ↗" : "外链 ↗"}
                      </a>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </details>
      </div>

      {page.contradicts.length > 0 && (
        <section className="wiki-contradicts" data-testid="wiki-contradicts">
          <h2>这页里有还没定论的地方</h2>
          <ul>
            {page.contradicts.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
  // 正文与右侧导航并排；放不下时（wiki.css 的容器查询）导航收起、改用右下角按钮。
  // 外框短页也套着：长短页结构相同，量完标题后加上导航时正文不会被卸载重挂
  return (
    <div className="wiki-reading-frame" data-transitioning={isTransitioning || undefined}>
      <div className="wiki-reading" data-page-toc={withToc || undefined}>
        {article}
        {withToc && <PageTocSide {...tocProps} />}
      </div>
      {withToc && <PageTocFab {...tocProps} />}
    </div>
  );
});

/**
 * 页头紧凑前置阅读（`builds-on`）导览条：
 * 从同一份 `page.relations` 读取直接前置概念，复用 `<Term>` 保留悬停/聚焦卡片与关系 `note`；无前置关系时不占位。
 */
export function PrerequisiteBar({ page }: { page: RegistryEntry }) {
  const items = prerequisiteRelations(page.relations).filter((item) => Boolean(findByAlias(item.id)));
  if (items.length === 0) return null;
  return (
    <nav className="wiki-prereq-bar" data-testid="wiki-prereq-bar" aria-label="前置概念">
      <span className="wiki-prereq-label">先读基础</span>
      <ul className="wiki-prereq-list">
        {items.map((item) => (
          <li key={item.id} className="wiki-prereq-item">
            <Term id={item.id} title={item.note} note={item.note} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * 「接着看」由 relations 生成，不再让 agent 手写。
 *
 * 以前它在正文里手写一遍、侧栏的「相关词条」又列一遍无理由的 id，两份对不上，
 * 而且侧栏那份更差（没有理由、没有排序）。现在只有一份真相：每条边的 note。
 */
function WhatsNext({ page }: { page: RegistryEntry }) {
  const groups = groupRelations(page.relations, page.backlinks);
  if (groups.length === 0) return null;
  return (
    <section className="wiki-next" data-testid="wiki-next">
      <h2>接着看</h2>
      {groups.map((g) => (
        <div key={g.title} className="wiki-next-group">
          <h3>
            {g.title}
            <span className="wiki-next-hint">{g.hint}</span>
          </h3>
          <ul>
            {g.items.map((it) => (
              <li key={it.id}>
                <Term id={it.id} />
                <span className="wiki-next-note">{it.note}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
