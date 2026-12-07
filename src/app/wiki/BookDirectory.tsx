import { ArrowRight, ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import wikiHomePanoramaSvg from "../../../wiki/diagrams/wiki-home-panorama.svg?raw";
import { sanitizeDiagram } from "../../content/wiki/diagram-sanitize";
import { pageDisplayTitle, splitPageTitle } from "../../content/wiki/param-display";
import type { RegistryEntry } from "../../content/wiki/schema";
import { EvidenceLegend } from "../../content/wiki/Term";
import { CORE_26_SET, groupTocByAct, type TocPart } from "../../content/wiki/toc";
import { FIRST_PAGE_ID } from "./readingProgressStore";
import { WikiViewSwitch } from "./WikiCausalGraphView";

export { FIRST_PAGE_ID };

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

const ACT_SHORT_LABEL: Readonly<Record<string, string>> = {
  "act-1-model": "01 穿过模型",
  "act-2-inference": "02 推理系统",
  "act-3-scale": "03 突破单卡",
  "act-4-production": "04 生产落地",
  "pavilion-cases": "全案馆",
  "pavilion-reference": "参数字典",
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
  const [coreOnly, setCoreOnly] = useState(initialCoreOnly ?? mode === "core-26");
  useEffect(() => {
    if (mode === "core-26") setCoreOnly(true);
    else if (mode === "all") setCoreOnly(false);
  }, [mode]);
  const panoramaMarkup = useMemo(
    () => sanitizeDiagram(wikiHomePanoramaSvg, "home-panorama") ?? wikiHomePanoramaSvg,
    [],
  );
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
            const pages = part.sections.flatMap((sec) => sec.pages);
            return coreOnly ? pages.some((p) => CORE_26_SET.has(p.id)) : pages.length > 0;
          }),
        }))
        .filter((group) => group.parts.length > 0),
    [actGroups, coreOnly],
  );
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

  const switchMode = resolveLandingSwitchMode(coreOnly, mode);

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
              <WikiViewSwitch activeView="directory" focusId={focusId} mode={switchMode} />
            </div>
          </div>
          <h1 className="display">大模型推理</h1>
          <p>从一句话输入穿过模型与推理系统，到昇腾多卡并行与真实生产落地的工程专著。</p>
        </header>
      )}

      <section
        id="book-panorama"
        className="wiki-home-panorama"
        data-testid="wiki-home-panorama"
        aria-label="大模型与昇腾推理全链路可点击全景图"
      >
        {embedded && (
          <div className="wiki-section-kicker">
            <span className="eyebrow">ARCHITECTURE MAP</span>
            <span className="wiki-section-kicker-note">全链路导航 · 点击任意环节直达对应核心页</span>
          </div>
        )}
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
        {!embedded && (
          <div className="wiki-home-panorama-caption">
            <span>全链路导航图 · 点击任意环节直达对应核心页</span>
            <span>冷启动线 · 请求执行线 · 硬件与多卡底座</span>
          </div>
        )}
        {embedded && (
          <section
            className="wiki-fasttrack-bar"
            data-testid="wiki-onboarding-strip"
            aria-label="新模型上线与排障速查直通"
          >
            <div className="wiki-fasttrack-lead">
              <span className="wiki-onboarding-tag is-primary">速查直通</span>
              <span>赶新模型上线、算显存账或线上救火，直接切入：</span>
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
      )}

      {embedded && (
        <section
          id="book-directory"
          className="wiki-directory-toolbar"
          data-testid="book-directory-bar"
          aria-label="全书目录导航与筛选"
        >
          <div className="wiki-directory-head-row">
            <div className="wiki-directory-title-group">
              <h2 className="wiki-directory-heading">全书目录</h2>
              <span className="wiki-directory-meta">
                {toc.length} 章 · {coreOnly ? `当前仅显示 ${coreCount} 篇必读` : `${count} 篇`}
              </span>
            </div>
            <div className="wiki-directory-toolbar-end">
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
              <WikiViewSwitch activeView="directory" focusId={focusId} mode={switchMode} />
            </div>
          </div>
          <nav className="wiki-act-jumps" aria-label="四幕快捷跳转">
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
        </section>
      )}

      <div className="wiki-monograph" data-testid="knowledge-topics">
        {visibleActGroups.map(({ act, parts: visibleParts }) => {
          // 四大主线幕（第一幕–第四幕）：统一 240px 左书脊 + 1fr 右开本目录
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
