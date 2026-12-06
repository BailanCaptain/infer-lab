import { ArrowLeft, ArrowRight, BookOpen, ChevronDown, ListTree, Network, Search } from "lucide-react";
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
import wikiHomePanoramaSvg from "../../../wiki/diagrams/wiki-home-panorama.svg?raw";
import { alignCalcLabels } from "../../content/wiki/CalcBlock";
import { sanitizeDiagram } from "../../content/wiki/diagram-sanitize";
import {
  createEvidenceViewController,
  ensurePage,
  ensurePageEvidence,
  findByAlias,
  getPage,
  getReaderState,
  subscribeReader,
} from "../../content/wiki/index";
import { pageDisplayTitle, pageShortTitle, splitPageTitle } from "../../content/wiki/param-display";
import { groupRelations, prerequisiteRelations } from "../../content/wiki/relations";
import { type CompiledNode, type RegistryEntry, resolveCanonicalPageId } from "../../content/wiki/schema";
import { EvidenceBadge, EvidenceLegend, Term } from "../../content/wiki/Term";
import { buildToc, CORE_26_SET, groupTocByAct, type TocPart } from "../../content/wiki/toc";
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
  const isRetiredGuideRoute = id === "learning-guide";
  const canonicalId = id && !isRetiredGuideRoute ? resolveCanonicalPageId(pages, id, skipped) : undefined;
  const activeId = isRetiredGuideRoute ? undefined : (canonicalId ?? id);
  useLayoutEffect(() => {
    if (isRetiredGuideRoute) {
      navigate("/wiki", { replace: true });
      return;
    }
    const target = canonicalWikiRedirectTarget(id, canonicalId, location);
    if (target) navigate(target, { replace: true });
  }, [id, isRetiredGuideRoute, canonicalId, location, navigate]);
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
        [
          p.id,
          p.file,
          p.title,
          pageDisplayTitle(p),
          pageShortTitle(p),
          ...(p.legacyIds ?? []),
          ...p.aliases,
        ].some((name) => name.toLocaleLowerCase().includes(query)),
      )
      .map((p) => p.id),
  );
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const isGraphView = (!id || isRetiredGuideRoute) && searchParams.get("view") === "graph";
  const isOverview = (!id || isRetiredGuideRoute) && !isGraphView;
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
  const autoGroup = tocActivePart?.id ?? (activeId ? undefined : "models");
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
          const stickySearch = nav.querySelector<HTMLElement>(".wiki-toc-search");
          const visibleTop = stickySearch
            ? Math.max(navRect.top, stickySearch.getBoundingClientRect().bottom)
            : navRect.top;
          const linkRect = activeLink.getBoundingClientRect();
          const nextScrollTop = computeTocScrollTopAfterActivate({
            scrollTop: nav.scrollTop,
            navTop: visibleTop,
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
      <div className={`wiki-shell is-panel-${panel}${isOverview ? " is-overview" : ""}`}>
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
                activeView={id ? "article" : isGraphView ? "graph" : "directory"}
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
                      {section.pages.map((p) => {
                        const { lead, hook } = splitPageTitle(p);
                        return (
                          <li key={p.id}>
                            <Link
                              className={p.id === activeId ? "is-active" : undefined}
                              aria-current={p.id === activeId ? "page" : undefined}
                              title={pageDisplayTitle(p)}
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
                              <span className="wiki-toc-link-text">
                                <span className="wiki-toc-link-lead">{lead}</span>
                                {hook && <span className="wiki-toc-link-hook">：{hook}</span>}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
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
          {(!id || isRetiredGuideRoute) && !isGraphView && (
            <Landing
              count={pages.length}
              toc={toc}
              focusId={graphFocusParam}
              mode={graphModeParam}
              onPrefetchPage={prefetchPage}
            />
          )}
          {!id && isGraphView && <WikiCausalGraphView initialFocusParam={graphFocusParam} />}
          {id && !isRetiredGuideRoute && !page && !knownPage && <MissingPage id={id} skipped={skipped} />}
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
                <Link className="reader-breadcrumb-overview" to="/wiki" data-testid="wiki-back-to-overview">
                  <ArrowLeft size={13} aria-hidden="true" />
                  <span>主章节</span>
                </Link>
                <span>/</span>
                <span>{activePart?.title}</span>
                {activeSection?.title && (
                  <>
                    <span>/</span>
                    <span>{activeSection.title}</span>
                  </>
                )}
                <span>/</span>
                <span
                  aria-current="page"
                  title={pageDisplayTitle(page.fm)}
                  style={{ minWidth: 0, overflowWrap: "anywhere" }}
                >
                  {pageShortTitle(page.fm)}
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
                    title={pageDisplayTitle(orderedPages[currentIndex - 1]!)}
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
                    title={pageDisplayTitle(orderedPages[currentIndex + 1]!)}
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

/** 首页全景图画布尺寸（与 wiki/diagrams/wiki-home-panorama.yaml 严格一致） */
const HOME_PANORAMA_VIEWBOX = { width: 1120, height: 412 } as const;

export interface HomePanoramaNode {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 与 wiki/diagrams/wiki-home-panorama.svg 各节点框像素坐标 1:1 对齐的可点击热点 */
export const HOME_PANORAMA_NODES: readonly HomePanoramaNode[] = [
  {
    id: "hf-model-anatomy",
    label: "① 读懂模型与权重",
    title: "读懂 HuggingFace 模型目录与 config.json",
    x: 136,
    y: 64,
    w: 212,
    h: 74,
  },
  {
    id: "kv-cache-memory-profiling",
    label: "② 7 级显存算账",
    title: "冷启动第 7 步：KV Cache 显存预算",
    x: 384,
    y: 64,
    w: 212,
    h: 74,
  },
  {
    id: "ascend-config-system",
    label: "③ Ascend 配置生效",
    title: "AscendConfig 三入口优先级与生效规则",
    x: 632,
    y: 64,
    w: 212,
    h: 74,
  },
  {
    id: "acl-graph",
    label: "④ ACLGraph 录图就绪",
    title: "ACLGraph 按批分档捕获与零空泡回放",
    x: 880,
    y: 64,
    w: 212,
    h: 74,
  },
  {
    id: "request-journey",
    label: "① 敲下回车入队",
    title: "敲下回车之后：一条真实聊天请求的完整旅程",
    x: 136,
    y: 197,
    w: 166,
    h: 74,
  },
  {
    id: "prefill",
    label: "② Prefill 预填充",
    title: "Prefill 与 Decode 两阶段计算特征",
    x: 328,
    y: 197,
    w: 166,
    h: 74,
  },
  {
    id: "kv-cache",
    label: "③ 分页 KV 与块表",
    title: "KV Cache 基础、容量账与分页块表",
    x: 520,
    y: 197,
    w: 178,
    h: 74,
  },
  {
    id: "continuous-batching",
    label: "④ 连续批 Decode",
    title: "Continuous Batching 连续批处理调度",
    x: 724,
    y: 197,
    w: 176,
    h: 74,
  },
  {
    id: "streaming-output",
    label: "⑤ 采样流式吐字",
    title: "增量解码与 SSE 流式推回用户屏幕",
    x: 926,
    y: 197,
    w: 166,
    h: 74,
  },
  {
    id: "hardware-devices",
    label: "昇腾硬件与量化",
    title: "昇腾四族硬件体系与低比特量化",
    x: 136,
    y: 323,
    w: 212,
    h: 60,
  },
  {
    id: "tensor-parallel",
    label: "多卡并行 TP / EP",
    title: "多卡集合通信与分布式并行策略",
    x: 384,
    y: 323,
    w: 212,
    h: 60,
  },
  {
    id: "pd-disaggregation",
    label: "分级卸载与 PD 分离",
    title: "分级 KV 卸载、PD 分离与外置缓存池",
    x: 632,
    y: 323,
    w: 212,
    h: 60,
  },
  {
    id: "inference-troubleshooting",
    label: "压测调参与排障",
    title: "推理排障总分诊台与核心调参手册",
    x: 880,
    y: 323,
    w: 212,
    h: 60,
  },
];

/** 首页第 01 篇开门入口页 id */
const FIRST_PAGE_ID = "request-overview";

/** 含内嵌 3D `wiki-scene` 的页面（与磁盘 `wiki/concepts/*.md` 保持一致） */
const PAGE_3D_IDS: ReadonlySet<string> = new Set([
  "attention-qkv",
  "block-table",
  "collective-communication",
  "context-parallel",
  "data-parallel",
  "expert-parallel",
  "glm-5-3-flash",
  "kv-cache-cpu-offload",
  "mlp-residual-norm",
  "one-request",
  "pd-disaggregation",
  "pipeline-parallel",
  "sequence-parallel",
  "tensor-parallel",
]);

/** 含交互式 2D 沙盘或 `wiki-tool` 面板的页面 */
const PAGE_2D_SANDBOX_IDS: ReadonlySet<string> = new Set([
  "token",
  "moe",
  "chunked-prefill",
  "speculative-decoding",
  "acl-graph",
  "roofline-and-metrics",
  "ai-core",
  "kv-cache-memory-profiling",
  "kv-cache",
  "gqa",
  "mla",
  "hf-model-anatomy",
  "ascend-env-and-serve",
  "ascend-config-system",
  "core-cli-params",
  "inference-troubleshooting",
]);

const ACT_SPINE_META: Readonly<
  Record<string, { readonly roman: string; readonly companionLabel: string; readonly companionTo: string }>
> = {
  "act-1-model": { roman: "ACT I", companionLabel: "走进 3D 模型探索", companionTo: "/model" },
  "act-2-inference": {
    roman: "ACT II",
    companionLabel: "先读《敲下回车之后》",
    companionTo: "/wiki/request-journey",
  },
  "act-3-scale": { roman: "ACT III", companionLabel: "走进 3D 硬件探索", companionTo: "/hardware" },
  "act-4-production": { roman: "ACT IV", companionLabel: "打开部署与排障工作台", companionTo: "/tools" },
};

function SyllabusRow({
  entry,
  index,
  showCoreBadge,
  onPrefetchPage,
}: {
  entry: RegistryEntry;
  index: number;
  showCoreBadge: boolean;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const { lead, hook } = splitPageTitle(entry);
  const isCore = CORE_26_SET.has(entry.id);
  const has3D = PAGE_3D_IDS.has(entry.id);
  const has2D = PAGE_2D_SANDBOX_IDS.has(entry.id);
  return (
    <li className="wiki-syllabus-item">
      <Link
        className="wiki-syllabus-link"
        to={`/wiki/${entry.id}`}
        title={pageDisplayTitle(entry)}
        onMouseEnter={() => onPrefetchPage?.(entry.id)}
        onFocus={() => onPrefetchPage?.(entry.id)}
      >
        <span className="wiki-syllabus-index">{String(index + 1).padStart(2, "0")}</span>
        <span className="wiki-syllabus-title">
          <strong className="wiki-chapter-link-lead">{lead}</strong>
          {hook && <span className="wiki-chapter-link-hook">：{hook}</span>}
        </span>
        <span className="wiki-syllabus-tags">
          {showCoreBadge && isCore && <span className="wiki-syllabus-pill is-core">必读</span>}
          {has3D && <span className="wiki-syllabus-pill is-3d">3D</span>}
          {has2D && <span className="wiki-syllabus-pill is-2d">2D 沙盘</span>}
          <ArrowRight size={13} aria-hidden="true" />
        </span>
      </Link>
    </li>
  );
}

function SyllabusChapter({
  part,
  chapterNum,
  coreOnly,
  onPrefetchPage,
}: {
  part: TocPart<RegistryEntry>;
  chapterNum: string;
  coreOnly: boolean;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const sections = part.sections
    .map((sec) => ({
      ...sec,
      pages: coreOnly ? sec.pages.filter((p) => CORE_26_SET.has(p.id)) : sec.pages,
    }))
    .filter((sec) => sec.pages.length > 0);
  const totalCount = sections.reduce((sum, sec) => sum + sec.pages.length, 0);
  if (totalCount === 0) return null;

  const mainlineSections = coreOnly ? sections : sections.filter((sec) => sec.track !== "advanced");
  const advancedSections = coreOnly ? [] : sections.filter((sec) => sec.track === "advanced");
  const mainlinePages = mainlineSections.flatMap((sec) => sec.pages);
  const advancedCount = advancedSections.reduce((sum, sec) => sum + sec.pages.length, 0);
  const advancedNames = advancedSections
    .map((sec) => sec.title)
    .filter(Boolean)
    .join(" · ");

  // 若章节全由 advanced 组成（如 RFork 专题），直接平铺呈现不空置主区
  const primaryPages =
    mainlinePages.length > 0 ? mainlinePages : advancedSections.flatMap((sec) => sec.pages);
  const foldedAdvanced = mainlinePages.length > 0 ? advancedSections : [];

  return (
    <article className="wiki-syllabus-chapter reader-topic" data-testid={`chapter-card-${part.id}`}>
      <header className="wiki-syllabus-chapter-head">
        <span className="wiki-chapter-num">{chapterNum}</span>
        <h3>{part.title}</h3>
        <small className="wiki-chapter-count">{coreOnly ? `${totalCount} 篇必读` : `${totalCount} 篇`}</small>
      </header>
      <p className="wiki-syllabus-chapter-blurb">{part.blurb}</p>
      <ol className="wiki-syllabus-list">
        {primaryPages.map((entry, idx) => (
          <SyllabusRow
            key={entry.id}
            entry={entry}
            index={idx}
            showCoreBadge={!coreOnly}
            onPrefetchPage={onPrefetchPage}
          />
        ))}
      </ol>
      {foldedAdvanced.length > 0 && (
        <details className="wiki-syllabus-advanced reader-topic-more">
          <summary>
            <span>
              同章进阶专题（{advancedCount} 篇）
              {advancedNames ? ` · ${advancedNames}` : ""}
            </span>
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <div className="wiki-syllabus-advanced-body">
            {foldedAdvanced.map((sec) => (
              <div key={sec.title} className="wiki-syllabus-subsec">
                {sec.title && <h4 className="wiki-syllabus-subsec-title">{sec.title}</h4>}
                <ol className="wiki-syllabus-list">
                  {sec.pages.map((entry, idx) => (
                    <SyllabusRow
                      key={entry.id}
                      entry={entry}
                      index={idx}
                      showCoreBadge={true}
                      onPrefetchPage={onPrefetchPage}
                    />
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </details>
      )}
    </article>
  );
}

function ParamDictionaryChapter({
  part,
  chapterNum,
  onPrefetchPage,
}: {
  part: TocPart<RegistryEntry>;
  chapterNum: string;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const total = part.sections.reduce((sum, sec) => sum + sec.pages.length, 0);
  return (
    <article className="wiki-param-dict reader-topic" data-testid={`chapter-card-${part.id}`}>
      <header className="wiki-syllabus-chapter-head">
        <span className="wiki-chapter-num">{chapterNum}</span>
        <h3>{part.title}</h3>
        <small className="wiki-chapter-count">{total} 项现役</small>
      </header>
      <p className="wiki-syllabus-chapter-blurb">{part.blurb}</p>
      <div className="wiki-param-dict-groups">
        {part.sections.map((sec) => (
          <div key={sec.title} className="wiki-param-dict-group">
            {sec.title && <h4 className="wiki-param-dict-group-title">{sec.title}</h4>}
            <ul className="wiki-param-dict-grid">
              {sec.pages.map((entry) => {
                const fullName = pageDisplayTitle(entry);
                const dotIdx = fullName.lastIndexOf(".");
                const ns = dotIdx > 0 ? fullName.slice(0, dotIdx) : undefined;
                const leaf = dotIdx > 0 ? fullName.slice(dotIdx + 1) : fullName;
                return (
                  <li key={entry.id}>
                    <Link
                      className="wiki-param-dict-chip"
                      to={`/wiki/${entry.id}`}
                      title={`${fullName} — ${entry.summary}`}
                      onMouseEnter={() => onPrefetchPage?.(entry.id)}
                      onFocus={() => onPrefetchPage?.(entry.id)}
                    >
                      <span className="wiki-param-dict-ident">
                        {ns && <span className="wiki-param-dict-ns">{ns}.</span>}
                        <span className="wiki-param-dict-leaf">{leaf}</span>
                      </span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </article>
  );
}

export function Landing({
  count,
  toc,
  focusId,
  mode,
  initialCoreOnly,
  onPrefetchPage,
}: {
  count: number;
  toc: TocPart<RegistryEntry>[];
  focusId?: string | undefined;
  mode?: "core-26" | "all" | "params" | undefined;
  initialCoreOnly?: boolean | undefined;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const [coreOnly, setCoreOnly] = useState(initialCoreOnly ?? mode === "core-26");
  const panoramaMarkup = useMemo(
    () => sanitizeDiagram(wikiHomePanoramaSvg, "home-panorama") ?? wikiHomePanoramaSvg,
    [],
  );
  const partNumberById = useMemo(
    () => new Map(toc.map((part, idx) => [part.id, String(idx + 1).padStart(2, "0")])),
    [toc],
  );
  const actGroups = useMemo(() => groupTocByAct(toc), [toc]);
  const coreCount = useMemo(
    () =>
      toc.reduce(
        (sum, part) =>
          sum +
          part.sections.reduce(
            (s, section) => s + section.pages.filter((p) => CORE_26_SET.has(p.id)).length,
            0,
          ),
        0,
      ),
    [toc],
  );

  return (
    <div className="wiki-landing">
      <header className="reader-intro wiki-masthead">
        <div className="wiki-colophon">
          <div className="wiki-colophon-meta">
            <span className="eyebrow">A JOURNEY INTO AI INFRA</span>
            <span className="wiki-colophon-sep" aria-hidden="true">
              ·
            </span>
            <span className="reader-collection-note">
              四幕主线与两馆 · {toc.length} 章 · {count} 篇 · 主基线 v0.30.0
              {coreOnly ? ` · 当前仅显示 ${coreCount} 篇必读` : ""}
            </span>
          </div>
          <div className="wiki-colophon-controls">
            <Link
              className="wiki-masthead-cta wiki-start-link"
              to={`/wiki/${FIRST_PAGE_ID}`}
              data-testid="wiki-start-link"
              onMouseEnter={() => onPrefetchPage?.(FIRST_PAGE_ID)}
              onFocus={() => onPrefetchPage?.(FIRST_PAGE_ID)}
            >
              从第 01 篇开读：穿过模型全景 <ArrowRight size={13} aria-hidden="true" />
            </Link>
            <fieldset className="wiki-core-toggle" aria-label="书架范围切换" data-testid="wiki-core-toggle">
              <button
                type="button"
                className={`wiki-core-toggle-btn${coreOnly ? " is-active" : ""}`}
                aria-pressed={coreOnly}
                data-testid="wiki-toggle-core26"
                onClick={() => setCoreOnly(true)}
              >
                只看 {coreCount || 26} 篇必读
              </button>
              <button
                type="button"
                className={`wiki-core-toggle-btn${!coreOnly ? " is-active" : ""}`}
                aria-pressed={!coreOnly}
                data-testid="wiki-toggle-all"
                onClick={() => setCoreOnly(false)}
              >
                全部章节
              </button>
            </fieldset>
            <WikiViewSwitch activeView="directory" focusId={focusId} mode={coreOnly ? "core-26" : mode} />
          </div>
        </div>
        <h1 className="display">大模型推理</h1>
        <p>从一句话输入穿过模型与推理系统，到昇腾多卡并行与真实生产落地的工程专著。</p>
      </header>

      <section
        className="wiki-home-panorama"
        data-testid="wiki-home-panorama"
        aria-label="大模型与昇腾推理全链路可点击全景图"
      >
        <div className="wiki-home-panorama-stage">
          <div
            className="wiki-home-panorama-svg"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: 经正向白名单 sanitizeDiagram 清洗的静态仓库 SVG 资产
            dangerouslySetInnerHTML={{ __html: panoramaMarkup }}
          />
          {HOME_PANORAMA_NODES.map((node) => (
            <Link
              key={node.id}
              className="wiki-pano-hotspot"
              to={`/wiki/${node.id}`}
              title={node.title}
              aria-label={`进入「${node.label}」：${node.title}`}
              data-testid={`panorama-node-${node.id}`}
              style={{
                left: `${(node.x / HOME_PANORAMA_VIEWBOX.width) * 100}%`,
                top: `${(node.y / HOME_PANORAMA_VIEWBOX.height) * 100}%`,
                width: `${(node.w / HOME_PANORAMA_VIEWBOX.width) * 100}%`,
                height: `${(node.h / HOME_PANORAMA_VIEWBOX.height) * 100}%`,
              }}
              onMouseEnter={() => onPrefetchPage?.(node.id)}
              onFocus={() => onPrefetchPage?.(node.id)}
            >
              <span className="wiki-pano-hotspot-label">{node.label}</span>
            </Link>
          ))}
        </div>
        <div className="wiki-home-panorama-caption">
          <span>全链路导航图 · 点击任意环节直达对应核心页</span>
          <span>冷启动线 · 请求执行线 · 硬件与多卡底座</span>
        </div>
      </section>

      <section
        className="wiki-onboarding-strip"
        data-testid="wiki-onboarding-strip"
        aria-label="两条起步路线"
      >
        <div className="wiki-onboarding-track">
          <div className="wiki-onboarding-head">
            <span className="wiki-onboarding-tag is-primary">路线 A · 推荐顺读</span>
            <h2>从零建立推理与硬件直觉</h2>
          </div>
          <p>
            以主流 <code>Qwen3-8B</code>（Dense GQA）与 <code>Qwen3-30B-A3B</code>
            （MoE）作统一算账标尺，无真机也能纸笔复算；异构 <code>GLM-5.3-Flash</code> 与{" "}
            <code>DeepSeek-V4.1</code> 收在底部全案馆不挡主线。
          </p>
          <div className="wiki-onboarding-links">
            <Link
              className="wiki-onboarding-action is-primary"
              to={`/wiki/${FIRST_PAGE_ID}`}
              onMouseEnter={() => onPrefetchPage?.(FIRST_PAGE_ID)}
              onFocus={() => onPrefetchPage?.(FIRST_PAGE_ID)}
            >
              从第 01 篇开读：穿过模型全景 <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="wiki-onboarding-track">
          <div className="wiki-onboarding-head">
            <span className="wiki-onboarding-tag">路线 B · 速查直通</span>
            <h2>赶新模型上线与线上救火</h2>
          </div>
          <p>
            跳过基础推导，直接核对 <code>config.json</code>
            、镜像起服清单与显存账，或粘贴线上报错堆栈定位根因。
          </p>
          <div className="wiki-onboarding-links">
            <Link
              className="wiki-onboarding-action"
              to="/wiki/hf-model-anatomy"
              onMouseEnter={() => onPrefetchPage?.("hf-model-anatomy")}
              onFocus={() => onPrefetchPage?.("hf-model-anatomy")}
            >
              读懂模型与上线 <ArrowRight size={12} aria-hidden="true" />
            </Link>
            <Link
              className="wiki-onboarding-action"
              to="/wiki/inference-troubleshooting"
              onMouseEnter={() => onPrefetchPage?.("inference-troubleshooting")}
              onFocus={() => onPrefetchPage?.("inference-troubleshooting")}
            >
              排障总分诊台 <ArrowRight size={12} aria-hidden="true" />
            </Link>
            <Link className="wiki-onboarding-action" to="/tools">
              三站工作台与 8 关练兵场 <ArrowRight size={12} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <div className="wiki-monograph" data-testid="knowledge-topics">
        {actGroups.map(({ act, parts }) => {
          const visibleParts = parts.filter((part) => {
            const pages = part.sections.flatMap((sec) => sec.pages);
            return coreOnly ? pages.some((p) => CORE_26_SET.has(p.id)) : pages.length > 0;
          });
          if (visibleParts.length === 0) return null;

          // 四大主线幕（第一幕–第四幕）：统一 240px 左书脊 + 1fr 右开本目录
          if (act.kind === "act") {
            const spine = ACT_SPINE_META[act.id];
            return (
              <section key={act.id} className="wiki-ledger-act" data-testid={`act-${act.id}`}>
                <aside className="wiki-ledger-spine">
                  <span className="wiki-ledger-roman">
                    {spine ? `${spine.roman} · ${act.label}` : act.label}
                  </span>
                  <h2 className="wiki-ledger-title">{act.title}</h2>
                  <p className="wiki-ledger-thesis">{act.blurb}</p>
                  {spine && (
                    <Link className="wiki-ledger-companion" to={spine.companionTo}>
                      {spine.companionLabel} <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  )}
                </aside>
                <div className="wiki-ledger-chapters">
                  {visibleParts.map((part) => (
                    <SyllabusChapter
                      key={part.id}
                      part={part}
                      chapterNum={partNumberById.get(part.id) ?? ""}
                      coreOnly={coreOnly}
                      onPrefetchPage={onPrefetchPage}
                    />
                  ))}
                </div>
              </section>
            );
          }

          // 独立全案馆（10 · cases + 11 · rfork）：对称双栏全案专卷
          if (act.id === "pavilion-cases") {
            return (
              <section key={act.id} className="wiki-pavilion-folio" data-testid={`act-${act.id}`}>
                <header className="wiki-pavilion-head">
                  <span className="wiki-ledger-roman">{act.label}</span>
                  <h2 className="wiki-ledger-title">{act.title}</h2>
                  <p className="wiki-pavilion-blurb">{act.blurb}</p>
                </header>
                <div className="wiki-folio-grid">
                  {visibleParts.map((part) => (
                    <div key={part.id} className="wiki-folio-card">
                      <SyllabusChapter
                        part={part}
                        chapterNum={partNumberById.get(part.id) ?? ""}
                        coreOnly={coreOnly}
                        onPrefetchPage={onPrefetchPage}
                      />
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          // 速查字典馆（12 · params 三列等宽词典 + 13 · references 实测档案）
          return (
            <section key={act.id} className="wiki-pavilion-reference" data-testid={`act-${act.id}`}>
              <header className="wiki-pavilion-head">
                <span className="wiki-ledger-roman">{act.label}</span>
                <h2 className="wiki-ledger-title">{act.title}</h2>
                <p className="wiki-pavilion-blurb">{act.blurb}</p>
              </header>
              <div className="wiki-reference-stack">
                {visibleParts.map((part) =>
                  part.id === "params" ? (
                    <ParamDictionaryChapter
                      key={part.id}
                      part={part}
                      chapterNum={partNumberById.get(part.id) ?? "11"}
                      onPrefetchPage={onPrefetchPage}
                    />
                  ) : (
                    <SyllabusChapter
                      key={part.id}
                      part={part}
                      chapterNum={partNumberById.get(part.id) ?? "12"}
                      coreOnly={coreOnly}
                      onPrefetchPage={onPrefetchPage}
                    />
                  ),
                )}
              </div>
            </section>
          );
        })}
      </div>

      <footer className="wiki-footer-colophon" data-testid="wiki-footer-colophon">
        <section className="wiki-conventions" aria-label="阅读约定与硬件覆盖范围">
          <div className="wiki-convention-item">
            <span className="wiki-convention-num">01</span>
            <p>
              <strong>写法与四版核验：</strong>正文一气呵成讲清 <code>v0.30.0</code> 主基线机制，
              <code>v0.30.0</code> / <code>v0.32.0rc</code> / <code>v0.34.0</code> / <code>main</code>{" "}
              四版差异与源码行号统一折叠在页末「对照源码」。
            </p>
          </div>
          <div className="wiki-convention-item">
            <span className="wiki-convention-num">02</span>
            <p>
              <strong>四族昇腾硬件：</strong>全站覆盖 Atlas A2（910B）、A3 双 Die、昇腾 950 超节点与 310P
              四族硬件能力与选路边界。
            </p>
          </div>
          <div className="wiki-convention-item">
            <span className="wiki-convention-num">03</span>
            <p>
              <strong>快捷检索与离线证据：</strong>随时按 <kbd>Ctrl+K</kbd>{" "}
              全站检索概念、参数或报错码，右下角按钮唤出问答助手与离线源码证据包。
            </p>
          </div>
        </section>
        <details className="reader-evidence-guide">
          <summary>如何理解内容的证据等级</summary>
          <EvidenceLegend />
        </details>
      </footer>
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
  // 本页目录的条目从渲染好的正文里读（id 由 anchors.ts 生成），在绘制前拿到，不闪一下
  const bodyRef = useRef<HTMLDivElement>(null);
  const [headings, setHeadings] = useState<PageHeading[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fallbackCommitSeq 与 diagrams.size 确保异步 Markdown/图表/3D 撑开后重新对齐锚点
  useEffect(() => {
    if (!hash || !page.id || !hasContent || isTransitioning) return;
    let live = true;
    let userInterrupted = false;
    let highlighted = false;
    let pendingRaf = 0;

    const align = () => {
      if (!live || userInterrupted) return;
      const hit = scrollToWikiFragment(hash, { highlight: !highlighted });
      if (hit) highlighted = true;
    };

    const scheduleAlign = () => {
      if (!live || userInterrupted || pendingRaf) return;
      pendingRaf = requestAnimationFrame(() => {
        pendingRaf = 0;
        align();
      });
    };

    const interrupt = () => {
      userInterrupted = true;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "ArrowUp" ||
        event.key === "ArrowDown" ||
        event.key === "PageUp" ||
        event.key === "PageDown" ||
        event.key === "Home" ||
        event.key === "End" ||
        event.key === " "
      ) {
        userInterrupted = true;
      }
    };

    scheduleAlign();
    // 直接打开或跨页跳转时，字体、异步 SVG/WebP 图、CalcBlock 与 3D 场景会在 50-400ms 内把正文撑开：
    // 1500ms 窗口内跟踪 bodyRef 高度变化与媒体 load 自动复对齐，一旦用户手动滚屏即刻停手。
    void document.fonts?.ready.then(scheduleAlign);
    const el = bodyRef.current;
    let lastHeight = el?.scrollHeight ?? 0;
    const resizeObserver =
      el && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            const nextHeight = el.scrollHeight;
            if (Math.abs(nextHeight - lastHeight) >= 2) {
              lastHeight = nextHeight;
              scheduleAlign();
            }
          })
        : null;
    if (el && resizeObserver) resizeObserver.observe(el);
    el?.addEventListener("load", scheduleAlign, true);
    window.addEventListener("wheel", interrupt, { passive: true });
    window.addEventListener("touchmove", interrupt, { passive: true });
    window.addEventListener("keydown", onKeyDown);

    const settleTimer = setTimeout(() => {
      resizeObserver?.disconnect();
      el?.removeEventListener("load", scheduleAlign, true);
    }, 1500);

    return () => {
      live = false;
      clearTimeout(settleTimer);
      if (pendingRaf) cancelAnimationFrame(pendingRaf);
      resizeObserver?.disconnect();
      el?.removeEventListener("load", scheduleAlign, true);
      window.removeEventListener("wheel", interrupt);
      window.removeEventListener("touchmove", interrupt);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [hash, page.id, hasContent, isTransitioning, fallbackCommitSeq, diagrams.size]);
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
          <div className="wiki-article-meta-facts">
            <span className="wiki-type">{TYPE_LABEL[page.type] ?? page.type}</span>
            <EvidenceBadge level={page.evidence} variant="full" />
            {page.verified.length > 0 && (
              <>
                <span className="wiki-article-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span
                  className="wiki-versions"
                  data-testid="wiki-versions"
                  title="这页已经对着这些版本的源码核过；没列出的版本还没人对过，不代表不成立"
                >
                  已核对 {versionOrder(page.verified).map(versionLabel).join(" · ")}
                </span>
              </>
            )}
            {page.type === "source" && (
              <>
                <span className="wiki-article-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`wiki-origin is-${page.origin}`}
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
              </>
            )}
            <span className="wiki-article-meta-sep" aria-hidden="true">
              ·
            </span>
            <span className="wiki-updated">更新于 {page.updated}</span>
          </div>
          <div className="wiki-article-meta-actions">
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
        </div>
        <h1 className="display" style={{ overflowWrap: "anywhere" }}>
          {pageDisplayTitle(page)}
        </h1>
        <p className="wiki-summary">{page.summary}</p>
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
            {(() => {
              const seen = new Map<string, number>();
              return page.sources.map((source, i) => {
                const occ = (seen.get(source) ?? 0) + 1;
                seen.set(source, occ);
                const itemKey = occ > 1 ? `${source}##${occ}` : source;
                const href = hrefOfSource(source);
                return (
                  <li key={itemKey} className="wiki-source-item">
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
              });
            })()}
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
