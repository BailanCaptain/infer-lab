import { ArrowRight, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { pageDisplayTitle, splitPageTitle } from "../../content/wiki/param-display";
import type { RegistryEntry } from "../../content/wiki/schema";
import { EvidenceLegend } from "../../content/wiki/Term";
import { CORE_26_SET, groupTocByAct, type TocPart } from "../../content/wiki/toc";
import { FIRST_PAGE_ID } from "./readingProgressStore";
import { WikiViewSwitch } from "./WikiCausalGraphView";
import "../../design/book-directory.css";

export { FIRST_PAGE_ID };

export interface HomePanoramaNode {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** 全链路 13 个核心锚点（与三轨架构文字索引 1:1 对齐） */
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

const ARCHITECTURE_TRACKS = [
  { num: "01", label: "冷启动建池", nodes: HOME_PANORAMA_NODES.slice(0, 4) },
  { num: "02", label: "单请求执行", nodes: HOME_PANORAMA_NODES.slice(4, 9) },
  { num: "03", label: "硬件与排障", nodes: HOME_PANORAMA_NODES.slice(9, 13) },
] as const;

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

const ACT_SHORT_LABEL: Readonly<Record<string, string>> = {
  "act-1-model": "01 穿过模型",
  "act-2-inference": "02 推理系统",
  "act-3-scale": "03 突破单卡",
  "act-4-production": "04 生产落地",
  "pavilion-cases": "全案馆",
  "pavilion-reference": "参数字典",
};

type DirectoryScope = "core-26" | "all" | "params";

function matchesEntryQuery(entry: RegistryEntry, q: string): boolean {
  if (!q) return true;
  const fields = [
    entry.id,
    entry.title,
    pageDisplayTitle(entry),
    entry.summary,
    ...(entry.aliases ?? []),
    ...(entry.legacyIds ?? []),
  ];
  return fields.some((field) => field.toLocaleLowerCase().includes(q));
}

function SyllabusRow({
  entry,
  index,
  onPrefetchPage,
}: {
  entry: RegistryEntry;
  index: number;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const { lead, hook } = splitPageTitle(entry);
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
        <span className="bd-syllabus-leader" aria-hidden="true" />
        <span className="wiki-syllabus-tags">
          {has3D && <span className="wiki-syllabus-pill is-3d">3D</span>}
          {has2D && <span className="wiki-syllabus-pill is-2d">2D</span>}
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
  filterQuery,
  onPrefetchPage,
}: {
  part: TocPart<RegistryEntry>;
  chapterNum: string;
  coreOnly: boolean;
  filterQuery: string;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const isFiltering = filterQuery.length > 0;
  const sections = part.sections
    .map((sec) => ({
      ...sec,
      pages: sec.pages.filter((p) => {
        if (isFiltering) return matchesEntryQuery(p, filterQuery);
        return coreOnly ? CORE_26_SET.has(p.id) : true;
      }),
    }))
    .filter((sec) => sec.pages.length > 0);
  const totalCount = sections.reduce((sum, sec) => sum + sec.pages.length, 0);
  if (totalCount === 0) return null;

  const mainlineSections =
    coreOnly || isFiltering ? sections : sections.filter((sec) => sec.track !== "advanced");
  const advancedSections = coreOnly || isFiltering ? [] : sections.filter((sec) => sec.track === "advanced");
  const mainlinePages = mainlineSections.flatMap((sec) => sec.pages);
  const advancedCount = advancedSections.reduce((sum, sec) => sum + sec.pages.length, 0);
  const advancedNames = advancedSections
    .map((sec) => sec.title)
    .filter(Boolean)
    .join(" · ");

  const primaryPages =
    mainlinePages.length > 0 ? mainlinePages : advancedSections.flatMap((sec) => sec.pages);
  const foldedAdvanced = mainlinePages.length > 0 ? advancedSections : [];

  return (
    <article className="wiki-syllabus-chapter reader-topic" data-testid={`chapter-card-${part.id}`}>
      <header className="wiki-syllabus-chapter-head">
        <span className="wiki-chapter-num">{chapterNum}</span>
        <h3>{part.title}</h3>
        <small className="wiki-chapter-count">
          {isFiltering ? `${totalCount} 篇匹配` : coreOnly ? `${totalCount} 篇核心` : `${totalCount} 篇`}
        </small>
      </header>
      <p className="wiki-syllabus-chapter-blurb">{part.blurb}</p>
      <ol className="wiki-syllabus-list">
        {primaryPages.map((entry, idx) => (
          <SyllabusRow key={entry.id} entry={entry} index={idx} onPrefetchPage={onPrefetchPage} />
        ))}
      </ol>
      {foldedAdvanced.length > 0 && (
        <details className="wiki-syllabus-advanced reader-topic-more">
          <summary>
            <span>
              进阶专题（{advancedCount} 篇）{advancedNames ? ` · ${advancedNames}` : ""}
            </span>
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <div className="wiki-syllabus-advanced-body">
            {foldedAdvanced.map((sec) => (
              <div key={sec.title} className="wiki-syllabus-subsec">
                {sec.title && <h4 className="wiki-syllabus-subsec-title">{sec.title}</h4>}
                <ol className="wiki-syllabus-list">
                  {sec.pages.map((entry, idx) => (
                    <SyllabusRow key={entry.id} entry={entry} index={idx} onPrefetchPage={onPrefetchPage} />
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
  filterQuery,
  onPrefetchPage,
}: {
  part: TocPart<RegistryEntry>;
  chapterNum: string;
  filterQuery: string;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const isFiltering = filterQuery.length > 0;
  const sections = part.sections
    .map((sec) => ({
      ...sec,
      pages: isFiltering ? sec.pages.filter((p) => matchesEntryQuery(p, filterQuery)) : sec.pages,
    }))
    .filter((sec) => sec.pages.length > 0);
  const total = sections.reduce((sum, sec) => sum + sec.pages.length, 0);
  if (total === 0) return null;

  return (
    <article className="wiki-param-dict reader-topic" data-testid={`chapter-card-${part.id}`}>
      <header className="wiki-syllabus-chapter-head">
        <span className="wiki-chapter-num">{chapterNum}</span>
        <h3>{part.title}</h3>
        <small className="wiki-chapter-count">{isFiltering ? `${total} 项匹配` : `${total} 项现役`}</small>
      </header>
      <p className="wiki-syllabus-chapter-blurb">{part.blurb}</p>
      <div className="wiki-param-dict-groups">
        {sections.map((sec) => (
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

/** 根据当前书架范围开关与路由 mode 派生传递给 WikiViewSwitch 的模式（切回「全部章节」时清除原 core-26） */
export function resolveLandingSwitchMode(
  coreOnly: boolean,
  mode?: "core-26" | "all" | "params",
): "core-26" | "all" | "params" | undefined {
  if (coreOnly) return "core-26";
  return mode === "core-26" ? undefined : mode;
}

export function Landing({
  count,
  toc,
  focusId,
  mode,
  initialCoreOnly,
  embedded = false,
  onPrefetchPage,
}: {
  count: number;
  toc: TocPart<RegistryEntry>[];
  focusId?: string | undefined;
  mode?: "core-26" | "all" | "params" | undefined;
  initialCoreOnly?: boolean | undefined;
  /** 合体首页模式：3D 城市已承担书封与标题，下方不重复封面抬头与开读按钮 */
  embedded?: boolean | undefined;
  onPrefetchPage?: ((id: string) => void) | undefined;
}) {
  const [scope, setScope] = useState<DirectoryScope>(() => {
    if (mode === "params") return "params";
    if (initialCoreOnly || mode === "core-26") return "core-26";
    return "all";
  });
  const [filterText, setFilterText] = useState("");
  const filterInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode === "core-26") setScope("core-26");
    else if (mode === "params") setScope("params");
    else if (mode === "all") setScope("all");
  }, [mode]);

  useEffect(() => {
    if (!embedded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      filterInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [embedded]);

  const filterQuery = filterText.trim().toLocaleLowerCase();
  const isFiltering = filterQuery.length > 0;
  const coreOnly = scope === "core-26" && !isFiltering;

  const partNumberById = useMemo(
    () => new Map(toc.map((part, idx) => [part.id, String(idx + 1).padStart(2, "0")])),
    [toc],
  );
  const actGroups = useMemo(() => groupTocByAct(toc), [toc]);

  const visibleActGroups = useMemo(
    () =>
      actGroups
        .map(({ act, parts }) => ({
          act,
          parts: parts.filter((part) => {
            if (isFiltering) {
              return part.sections.some((sec) => sec.pages.some((p) => matchesEntryQuery(p, filterQuery)));
            }
            if (scope === "params") {
              return part.id === "params";
            }
            const pages = part.sections.flatMap((sec) => sec.pages);
            return scope === "core-26" ? pages.some((p) => CORE_26_SET.has(p.id)) : pages.length > 0;
          }),
        }))
        .filter((group) => group.parts.length > 0),
    [actGroups, scope, isFiltering, filterQuery],
  );

  const matchCount = useMemo(() => {
    if (!isFiltering) return 0;
    return toc.reduce(
      (sum, part) =>
        sum +
        part.sections.reduce(
          (s, sec) => s + sec.pages.filter((p) => matchesEntryQuery(p, filterQuery)).length,
          0,
        ),
      0,
    );
  }, [toc, isFiltering, filterQuery]);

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

  const switchMode = resolveLandingSwitchMode(scope === "core-26", scope === "params" ? "params" : mode);

  const scrollToAct = (actId: string) => {
    const target = document.getElementById(`home-${actId}`);
    if (!target) return;
    const reduced =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className={`wiki-landing${embedded ? " is-embedded" : ""}`}>
      {!embedded && (
        <header className="reader-intro wiki-masthead">
          <div className="wiki-colophon">
            <div className="wiki-colophon-meta">
              <span className="eyebrow">A JOURNEY INTO AI INFRA</span>
              <span className="wiki-colophon-sep" aria-hidden="true">
                ·
              </span>
              <span className="reader-collection-note">
                四幕主线与两馆 · {toc.length} 章 · {count} 篇 · 主基线 v0.30.0
                {scope === "core-26" ? ` · 当前仅显示 ${coreCount} 篇核心` : ""}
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
                  className={`wiki-core-toggle-btn${scope === "core-26" ? " is-active" : ""}`}
                  aria-pressed={scope === "core-26"}
                  data-testid="wiki-toggle-core26"
                  onClick={() => setScope("core-26")}
                >
                  核心 {coreCount || 26} 篇
                </button>
                <button
                  type="button"
                  className={`wiki-core-toggle-btn${scope === "all" ? " is-active" : ""}`}
                  aria-pressed={scope === "all"}
                  data-testid="wiki-toggle-all"
                  onClick={() => setScope("all")}
                >
                  全书 {count} 篇
                </button>
                <button
                  type="button"
                  className={`wiki-core-toggle-btn${scope === "params" ? " is-active" : ""}`}
                  aria-pressed={scope === "params"}
                  data-testid="wiki-toggle-params"
                  onClick={() => setScope("params")}
                >
                  参数索引
                </button>
              </fieldset>
              <WikiViewSwitch activeView="directory" focusId={focusId} mode={switchMode} />
            </div>
          </div>
          <h1 className="display">大模型推理</h1>
          <p>从一句话输入穿过模型与推理系统，到昇腾多卡并行与真实生产落地的工程专著。</p>
        </header>
      )}

      {/* 三轨全链路文字索引（取代打架的白框静态全景 SVG，直印纸面） */}
      <section
        id="book-panorama"
        className="bd-ledger-map"
        data-testid="wiki-home-panorama"
        aria-label="大模型与昇腾推理全链路索引"
      >
        <div className="bd-ledger-map-head">
          <span className="bd-ledger-map-kicker">ARCHITECTURE INDEX · 全链路十三站</span>
          <span className="bd-ledger-map-note">按请求生命周期与昇腾系统分层编排，点击直达</span>
        </div>
        <div className="bd-tracks">
          {ARCHITECTURE_TRACKS.map((track) => (
            <div key={track.num} className="bd-track-row">
              <span className="bd-track-label">
                <span className="bd-track-num">{track.num}</span>
                <span>{track.label}</span>
              </span>
              <ol className="bd-track-nodes">
                {track.nodes.map((node, idx) => (
                  <li key={node.id} className="bd-track-item">
                    {idx > 0 && (
                      <span className="bd-track-sep" aria-hidden="true">
                        →
                      </span>
                    )}
                    <Link
                      className="bd-track-link"
                      to={`/wiki/${node.id}`}
                      title={node.title}
                      data-testid={`panorama-node-${node.id}`}
                      onMouseEnter={() => onPrefetchPage?.(node.id)}
                      onFocus={() => onPrefetchPage?.(node.id)}
                    >
                      {node.label}
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>

        {embedded && (
          <section
            className="wiki-fasttrack-bar"
            data-testid="wiki-onboarding-strip"
            aria-label="新模型上线与排障速查直通"
          >
            <div className="wiki-fasttrack-lead">
              <span className="wiki-onboarding-tag is-primary">速查直通</span>
              <span>赶新模型上线、算显存账或线上救火：</span>
            </div>
            <div className="wiki-fasttrack-links">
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
                部署与排障工作台 <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </div>
          </section>
        )}
      </section>

      {!embedded && (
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
              （MoE）作统一算账标尺，无真机也能纸笔复算。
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
              <Link className="wiki-onboarding-action" to="/wiki/hf-model-anatomy">
                读懂模型与上线 <ArrowRight size={12} aria-hidden="true" />
              </Link>
              <Link className="wiki-onboarding-action" to="/wiki/inference-troubleshooting">
                排障总分诊台 <ArrowRight size={12} aria-hidden="true" />
              </Link>
              <Link className="wiki-onboarding-action" to="/tools">
                部署与排障工作台 <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {embedded && (
        <section
          id="book-directory"
          className="bd-catalog-rail"
          data-testid="book-directory-bar"
          aria-label="全书目录导航与即时筛选"
        >
          <div className="bd-catalog-rail-main">
            <div className="bd-catalog-left">
              <h2 className="bd-catalog-title">全书目录</h2>
              <div className="bd-filter-box">
                <Search size={13} className="bd-filter-icon" aria-hidden="true" />
                <input
                  ref={filterInputRef}
                  type="search"
                  className="bd-filter-input"
                  data-testid="book-directory-filter"
                  aria-label="即时筛选全书目录"
                  placeholder={`筛选全书 ${count} 篇主题、参数或报错码…`}
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      if (filterText) {
                        e.stopPropagation();
                        setFilterText("");
                      } else {
                        e.currentTarget.blur();
                      }
                    }
                  }}
                />
                {filterText ? (
                  <button
                    type="button"
                    className="bd-filter-clear"
                    aria-label="清空目录筛选"
                    onClick={() => {
                      setFilterText("");
                      filterInputRef.current?.focus();
                    }}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                ) : (
                  <span className="bd-filter-kbd" aria-hidden="true">
                    /
                  </span>
                )}
              </div>
              {isFiltering && (
                <span className="bd-filter-count" role="status">
                  命中 {matchCount} 篇
                </span>
              )}
            </div>

            <div className="bd-catalog-right">
              <fieldset className="wiki-core-toggle" aria-label="目录范围切换" data-testid="wiki-core-toggle">
                <button
                  type="button"
                  className={`wiki-core-toggle-btn${scope === "core-26" && !isFiltering ? " is-active" : ""}`}
                  aria-pressed={scope === "core-26" && !isFiltering}
                  data-testid="wiki-toggle-core26"
                  onClick={() => {
                    setFilterText("");
                    setScope("core-26");
                  }}
                >
                  核心 {coreCount || 26} 篇
                </button>
                <button
                  type="button"
                  className={`wiki-core-toggle-btn${scope === "all" && !isFiltering ? " is-active" : ""}`}
                  aria-pressed={scope === "all" && !isFiltering}
                  data-testid="wiki-toggle-all"
                  onClick={() => {
                    setFilterText("");
                    setScope("all");
                  }}
                >
                  全书 {count} 篇
                </button>
                <button
                  type="button"
                  className={`wiki-core-toggle-btn${scope === "params" && !isFiltering ? " is-active" : ""}`}
                  aria-pressed={scope === "params" && !isFiltering}
                  data-testid="wiki-toggle-params"
                  onClick={() => {
                    setFilterText("");
                    setScope("params");
                  }}
                >
                  参数索引
                </button>
              </fieldset>
              <WikiViewSwitch activeView="directory" focusId={focusId} mode={switchMode} />
            </div>
          </div>

          {!isFiltering && visibleActGroups.length > 1 && (
            <nav className="bd-act-strip" aria-label="篇章快捷跳转">
              {visibleActGroups.map(({ act }) => (
                <button
                  key={act.id}
                  type="button"
                  className="wiki-act-jump-chip"
                  onClick={() => scrollToAct(act.id)}
                >
                  {ACT_SHORT_LABEL[act.id] ?? act.title}
                </button>
              ))}
            </nav>
          )}
        </section>
      )}

      <div className="wiki-monograph" data-testid="knowledge-topics">
        {isFiltering && visibleActGroups.length === 0 && (
          <div className="bd-empty-filter" role="status">
            <span>
              未在 {count} 篇条目中找到「{filterText.trim()}」
            </span>
            <button type="button" onClick={() => setFilterText("")}>
              清除筛选
            </button>
          </div>
        )}

        {visibleActGroups.map(({ act, parts: visibleParts }) => {
          if (act.kind === "act") {
            const spine = ACT_SPINE_META[act.id];
            return (
              <section
                key={act.id}
                id={`home-${act.id}`}
                className="wiki-ledger-act"
                data-testid={`act-${act.id}`}
              >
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
                      filterQuery={filterQuery}
                      onPrefetchPage={onPrefetchPage}
                    />
                  ))}
                </div>
              </section>
            );
          }

          if (act.id === "pavilion-cases") {
            return (
              <section
                key={act.id}
                id={`home-${act.id}`}
                className="wiki-pavilion-folio"
                data-testid={`act-${act.id}`}
              >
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
                        filterQuery={filterQuery}
                        onPrefetchPage={onPrefetchPage}
                      />
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          return (
            <section
              key={act.id}
              id={`home-${act.id}`}
              className="wiki-pavilion-reference"
              data-testid={`act-${act.id}`}
            >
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
                      filterQuery={filterQuery}
                      onPrefetchPage={onPrefetchPage}
                    />
                  ) : (
                    <SyllabusChapter
                      key={part.id}
                      part={part}
                      chapterNum={partNumberById.get(part.id) ?? "12"}
                      coreOnly={coreOnly}
                      filterQuery={filterQuery}
                      onPrefetchPage={onPrefetchPage}
                    />
                  ),
                )}
              </div>
            </section>
          );
        })}
      </div>

      {embedded && coreOnly && (
        <aside className="bd-volumes-bridge" aria-label="展开全书与参数索引">
          <div className="bd-volumes-copy">
            <strong>另有进阶专题、独立全案馆与现役参数索引</strong>
            <span>
              当前呈现 {coreCount || 26} 篇精装核心主线；可随时切至全书 {count} 篇，或按 <kbd>/</kbd>{" "}
              即时检索任意主题与配置项。
            </span>
          </div>
          <div className="bd-volumes-actions">
            <button type="button" className="bd-volume-btn" onClick={() => setScope("all")}>
              展开全书 {count} 篇 <ArrowRight size={13} aria-hidden="true" />
            </button>
            <button type="button" className="bd-volume-btn" onClick={() => setScope("params")}>
              打开参数索引 <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}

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
              <strong>快捷检索与离线证据：</strong>随时按 <kbd>Ctrl+K</kbd> 全站检索概念、参数或报错码，按{" "}
              <kbd>/</kbd> 即时过滤目录，右下角唤出问答助手与离线源码证据。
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
