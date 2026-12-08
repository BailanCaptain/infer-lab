import "../../design/tools.css";
import "./AscendKnobRadarView.css";
import { type MouseEvent, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { sourceUrl } from "../../content/wiki/index";
import { parseRepoRef } from "../../content/wiki/schema";
import { resolveToolDeepLink } from "../../content/wiki/toolDeeplinks";
import type { WikiToolSpec } from "../../content/wiki/toolFence";
import { runSingleConfigDoctor } from "../../sim/doctor/configDoctor";
import {
  type ActiveKnobEntry,
  ASCEND_KNOB_CATALOG,
  type AscendKnobSpec,
  applyKnobFixAction,
  createRawJsonLiteral,
  evaluateKnobRecipe,
  extractKnobSelectionsFromCommand,
  formatKnobVersionRangeLabel,
  getKnobById,
  getKnobDisplayName,
  KNOB_GOAL_LABELS,
  KNOB_RECIPE_PRESETS,
  type KnobConflictFinding,
  type KnobEntryKind,
  type KnobEvaluationResult,
  type KnobFindingSeverity,
  type KnobFixAction,
  type KnobLifecycleStatus,
  type KnobRecipePreset,
  type KnobSandboxContext,
  type KnobSelectionMap,
  type KnobTuningGoal,
  type KnobVersionTarget,
  mergeKnobsIntoBaseCommand,
  parseLosslessJson,
  resolveKnobLifecycle,
  stringifyLosslessJson,
  URL_SEL_CORRUPT_SENTINEL_PREFIX,
  URL_SEL_PARSE_ERROR_KEY,
} from "../../sim/knobs";
import { useOptionalWikiAssistant } from "../wiki/assistant-context";
import { DiagramPageContext } from "../wiki/page-context";
import { ToolDeepLinkChip } from "./ToolDeepLinkChip";
import {
  BASELINE_KNOB_CONTEXT,
  deriveKnobContextFromCommand,
  familyToDefaultCardId,
  inferKnobModelKindFromPreset,
  parsePositiveTopologyInt,
  sharedWorkbenchEnvStore,
} from "./workbenchContext";
import {
  cardIdToHardwareFamily,
  copyTextToClipboard,
  preserveWikiBackParams,
  sanitizeDiagnosticText,
  workbenchHandoffStore,
} from "./workbenchHandoff";

export interface AscendKnobRadarViewProps {
  mode?: "minimal" | "full" | undefined;
  title?: string | undefined;
  summary?: string | undefined;
  initialPresetId?: string | undefined;
  embedded?: boolean | undefined;
  isActive?: boolean | undefined;
  searchParams?: URLSearchParams | undefined;
  locationKey?: string | undefined;
  onUpdateSearchParams?: ((nextParams: URLSearchParams, opts?: { replace?: boolean }) => void) | undefined;
  onNavigateToDoctor?: (() => void) | undefined;
  onNavigateToCalculator?: (() => void) | undefined;
}

type GoalFilter = "all" | KnobTuningGoal;
type EntryKindFilter = "all" | KnobEntryKind;

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-_]{0,127}$/i;
const MINIMAL_COLLAPSED_LIMIT = 8;

const VERSION_OPTIONS: ReadonlyArray<{ value: KnobVersionTarget; label: string }> = [
  { value: "v0.30.0", label: "v0.30.0 (c09d3e20)" },
  { value: "v0.32.0rc", label: "v0.32.0rc (8b228fa5)" },
  { value: "v0.34.0", label: "v0.34.0 (7f89bbb5)" },
  { value: "main", label: "main (9228f19e)" },
];

const SOC_OPTIONS: ReadonlyArray<{ value: KnobSandboxContext["soc"]; label: string }> = [
  { value: "A2", label: "Atlas A2 (910B)" },
  { value: "A3", label: "Atlas A3 (双裸片)" },
  { value: "310P", label: "Atlas 300I DUO (310P)" },
  { value: "A5", label: "Ascend 950 (A5)" },
];

const MODEL_KIND_OPTIONS: ReadonlyArray<{ value: KnobSandboxContext["modelKind"]; label: string }> = [
  { value: "dense", label: "Dense (Qwen3-8B)" },
  { value: "moe", label: "MoE (Qwen3-235B-A22B)" },
  { value: "mla_moe", label: "MLA+MoE (DeepSeek-V3)" },
  { value: "engram_moe", label: "Engram+MoE (DeepSeek-V4.1)" },
];

const GRAPH_MODE_OPTIONS: ReadonlyArray<{ value: KnobSandboxContext["graphMode"]; label: string }> = [
  { value: "FULL_AND_PIECEWISE", label: "FULL_AND_PIECEWISE" },
  { value: "FULL_DECODE_ONLY", label: "FULL_DECODE_ONLY" },
  { value: "PIECEWISE", label: "PIECEWISE" },
  { value: "NONE", label: "NONE (--enforce-eager)" },
];

const TP_OPTIONS: readonly KnobSandboxContext["tpSize"][] = [1, 2, 4, 8, 16];
const DP_OPTIONS: readonly KnobSandboxContext["dpSize"][] = [1, 2, 4, 8];
const PP_OPTIONS: readonly NonNullable<KnobSandboxContext["ppSize"]>[] = [1, 2, 4];
const CATALOG_ID_SET: ReadonlySet<string> = new Set(ASCEND_KNOB_CATALOG.map((spec) => spec.id));

const PD_ROLE_OPTIONS: ReadonlyArray<{ value: KnobSandboxContext["pdRole"]; label: string }> = [
  { value: "none", label: "混部单实例 (none)" },
  { value: "prefill", label: "PD 分离 · Prefill" },
  { value: "decode", label: "PD 分离 · Decode" },
];

const GOAL_KEYS: readonly KnobTuningGoal[] = ["ttft", "tpot", "memory", "comm", "graph", "pitfall"];

const ENTRY_KIND_OPTIONS: ReadonlyArray<{ value: EntryKindFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "env", label: "ENV" },
  { value: "additional_config", label: "JSON" },
  { value: "cli_core", label: "CLI" },
];

const ENTRY_BADGE_META: Readonly<Record<KnobEntryKind, { label: string; cls: string }>> = {
  env: { label: "ENV", cls: "is-entry-env" },
  additional_config: { label: "JSON", cls: "is-entry-json" },
  cli_core: { label: "CLI", cls: "is-entry-cli" },
};

const LIFECYCLE_BADGE_CLS: Readonly<Record<KnobLifecycleStatus, string>> = {
  active: "is-life-active",
  "main-only": "is-life-main",
  "v030-only": "is-life-v030",
  "retired-trap": "is-life-trap",
};

const MODEL_KIND_TO_DEFAULT_PRESET: Readonly<Record<KnobSandboxContext["modelKind"], string>> = {
  dense: "qwen3-8b",
  moe: "qwen3-235b-a22b",
  mla_moe: "glm-5-3-flash",
  engram_moe: "deepseek-v4-1-flash",
};

const CONTEXT_FIELD_LABELS: Readonly<Record<keyof KnobSandboxContext, string>> = {
  version: "目标版本",
  soc: "芯片",
  modelKind: "模型形态",
  graphMode: "图模式",
  tpSize: "TP",
  dpSize: "DP",
  ppSize: "PP",
  epEnabled: "EP",
  sleepMode: "Sleep",
  rforkEnabled: "RFork",
  loraEnabled: "LoRA",
  pdRole: "PD角色",
};

interface FixPreviewLine {
  readonly kind: "add" | "del" | "ctx";
  readonly text: string;
}

interface KnobUndoSnapshot {
  readonly context: KnobSandboxContext;
  readonly selections: Record<string, string | number | boolean>;
  readonly label: string;
}

const EMPTY_STRING_SET: ReadonlySet<string> = new Set();

const SEVERITY_META: Readonly<
  Record<KnobFindingSeverity, { badge: string; cardCls: string; badgeCls: string; glyphCls: string }>
> = {
  blocker: {
    badge: "启动阻断",
    cardCls: "is-blocker",
    badgeCls: "is-error",
    glyphCls: "is-blocker",
  },
  "silent-reset": {
    badge: "静默重置/失效",
    cardCls: "is-silent-reset",
    badgeCls: "is-silent-rewrite",
    glyphCls: "is-silent-reset",
  },
  "perf-trap": {
    badge: "性能反噬陷阱",
    cardCls: "is-perf-trap",
    badgeCls: "is-warn",
    glyphCls: "is-perf-trap",
  },
  synergy: {
    badge: "协同增益",
    cardCls: "is-synergy",
    badgeCls: "is-life-active",
    glyphCls: "is-synergy",
  },
};

function SeverityGlyph({ severity }: { severity: KnobFindingSeverity }) {
  return <span className={`wt-kr-sev-glyph ${SEVERITY_META[severity].glyphCls}`} aria-hidden="true" />;
}

function formatKnobValue(val: string | number | boolean): string {
  if (typeof val === "boolean") return val ? "true" : "false";
  return String(val);
}

export function resolveKnobCalculatorCardId(
  soc: KnobSandboxContext["soc"],
  sharedCardId: ReturnType<typeof sharedWorkbenchEnvStore.getState>["cardId"],
): ReturnType<typeof sharedWorkbenchEnvStore.getState>["cardId"] {
  return cardIdToHardwareFamily(sharedCardId) === soc ? sharedCardId : familyToDefaultCardId(soc);
}

function resolveEmbeddedFromPage(pageCtxSlug: string, assistantCurrentId: string | undefined): string {
  if (pageCtxSlug && SAFE_SLUG_RE.test(pageCtxSlug.trim())) return pageCtxSlug.trim();
  if (assistantCurrentId && SAFE_SLUG_RE.test(assistantCurrentId.trim())) return assistantCurrentId.trim();
  if (typeof window !== "undefined") {
    const m = /^#\/wiki\/([a-z0-9][a-z0-9-_]{0,127})/i.exec(window.location.hash ?? "");
    if (m?.[1]) return m[1];
  }
  return "";
}

export function matchesKnobFilter(
  spec: AscendKnobSpec,
  goalFilter: GoalFilter,
  kindFilter: EntryKindFilter,
  rawQuery: string,
): boolean {
  if (goalFilter !== "all" && !spec.goals.includes(goalFilter)) return false;
  if (kindFilter !== "all" && spec.entryKind !== kindFilter) return false;
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const goalText = spec.goals.map((g) => KNOB_GOAL_LABELS[g]).join(" ");
  const haystack = [
    spec.name,
    spec.id,
    spec.jsonPath ?? "",
    spec.cliFlag ?? "",
    spec.summaryZh,
    spec.mechanismZh,
    spec.tradeoffZh,
    spec.replacementHintZh ?? "",
    goalText,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

function matchExactKnobPresetId(
  context: KnobSandboxContext,
  selections: KnobSelectionMap,
  preferredId?: string,
): string | undefined {
  const matches = (p: KnobRecipePreset): boolean => {
    const ctxKeys = Object.keys(p.context) as Array<keyof KnobSandboxContext>;
    for (const k of ctxKeys) {
      if (k === "ppSize") {
        if ((p.context.ppSize ?? 1) !== (context.ppSize ?? 1)) return false;
      } else if (p.context[k] !== context[k]) {
        return false;
      }
    }
    if ((p.context.ppSize ?? 1) !== (context.ppSize ?? 1)) return false;
    const pSelKeys = Object.keys(p.selections);
    const curSelKeys = Object.keys(selections);
    if (pSelKeys.length !== curSelKeys.length) return false;
    for (const k of pSelKeys) {
      if (!Object.hasOwn(selections, k) || selections[k] !== p.selections[k]) return false;
    }
    return true;
  };
  if (preferredId) {
    const pref = KNOB_RECIPE_PRESETS.find((p) => p.id === preferredId);
    if (pref && matches(pref)) return pref.id;
  }
  return KNOB_RECIPE_PRESETS.find(matches)?.id;
}

function KnobWikiDeepLink({
  pageId,
  anchor,
  label,
}: {
  pageId: string;
  anchor?: string | undefined;
  label?: string | undefined;
}) {
  try {
    const link = resolveToolDeepLink(pageId, { anchor, label });
    return <ToolDeepLinkChip link={link} />;
  } catch {
    const safeAnchor = anchor ? `#${anchor.replace(/^#/, "")}` : "";
    return (
      <a
        className="wt-deeplink"
        href={`#/wiki/${pageId}${safeAnchor}`}
        data-testid={`tool-deeplink-${pageId}`}
        data-legacy-baseline="false"
      >
        <span className="wt-deeplink-label">{label ?? `参数专页 · ${pageId}`}</span>
      </a>
    );
  }
}

function SourceRefLink({ rawRef }: { rawRef: string }) {
  const parsed = parseRepoRef(rawRef);
  const href = parsed ? sourceUrl(parsed) : null;
  if (href) {
    return (
      <a className="wt-source-link" href={href} target="_blank" rel="noreferrer">
        {rawRef}
      </a>
    );
  }
  return <code className="wt-source-link wt-source-link-plain">{rawRef}</code>;
}

function buildKnobAssistantPrompt(
  context: KnobSandboxContext,
  result: KnobEvaluationResult,
  shellCommand: string,
): string {
  const knobLines =
    result.activeKnobs.length > 0
      ? result.activeKnobs.map((entry) => {
          const overrideSuffix =
            entry.effectiveValue !== undefined
              ? `（被规则 ${entry.overriddenByRuleId ?? ""} 静默覆写为 ${formatKnobValue(entry.effectiveValue)}）`
              : "";
          return `  - ${entry.spec.name} = ${formatKnobValue(entry.value)}${overrideSuffix}`;
        })
      : ["  - （当前未显式叠加额外旋钮，仅使用沙盘基础拓扑）"];

  const findingLines =
    result.findings.length > 0
      ? result.findings.map(
          (f) => `  - [${SEVERITY_META[f.severity].badge} · ${f.evidenceLevel}] ${f.title}：${f.detail}`,
        )
      : ["  - 当前组合零阻断、零静默重置"];

  return [
    "我在「昇腾调优旋钮雷达与冲突模拟器」中配置了以下运行拓扑与调优开关组合：",
    `- 目标基线：${context.version} | 芯片：${context.soc} | 模型形态：${context.modelKind} | 图模式：${context.graphMode}`,
    `- 并行与特性：TP=${context.tpSize}, DP=${context.dpSize}, PP=${context.ppSize ?? 1}, EP=${context.epEnabled ? "开" : "关"}, Sleep=${context.sleepMode ? "开" : "关"}, RFork=${context.rforkEnabled ? "开" : "关"}, LoRA=${context.loraEnabled ? "开" : "关"}, PD=${context.pdRole}`,
    "- 已选旋钮：",
    ...knobLines,
    "- 雷达诊断结论：",
    ...findingLines,
    "- 生成启动命令：",
    shellCommand,
    "",
    "请结合本仓库知识库与 vllm-ascend 源码，帮我核查这套调优配方的生效链路、潜在性能权衡及最小上线验证建议。",
  ].join("\n");
}

function formatContextFieldValue(val: unknown): string {
  if (typeof val === "boolean") return val ? "开" : "关";
  return String(val);
}

export function buildFixActionPreviewLines(
  fix: KnobFixAction,
  context: KnobSandboxContext,
  selections: KnobSelectionMap,
): readonly FixPreviewLine[] {
  const lines: FixPreviewLine[] = [];
  if (fix.nextContextPatch) {
    for (const [key, nextVal] of Object.entries(fix.nextContextPatch) as Array<
      [keyof KnobSandboxContext, KnobSandboxContext[keyof KnobSandboxContext]]
    >) {
      if (nextVal === undefined) continue;
      const prevVal = key === "ppSize" ? (context.ppSize ?? 1) : context[key];
      if (prevVal === nextVal) continue;
      const label = CONTEXT_FIELD_LABELS[key] ?? String(key);
      lines.push({
        kind: "ctx",
        text: `${label}: ${formatContextFieldValue(prevVal)} → ${formatContextFieldValue(nextVal)}`,
      });
    }
  }
  if (fix.nextSelections) {
    for (const [knobId, nextVal] of Object.entries(fix.nextSelections)) {
      const name = getKnobDisplayName(knobId);
      const hasPrev = Object.hasOwn(selections, knobId);
      const prevVal = hasPrev ? selections[knobId] : undefined;
      if (nextVal === null) {
        if (hasPrev && prevVal !== undefined) {
          lines.push({ kind: "del", text: `- ${name} = ${formatKnobValue(prevVal)}` });
        } else {
          lines.push({ kind: "del", text: `- 移除 ${name}` });
        }
      } else if (hasPrev && prevVal !== undefined) {
        if (prevVal !== nextVal) {
          lines.push({
            kind: "add",
            text: `${name}: ${formatKnobValue(prevVal)} → ${formatKnobValue(nextVal)}`,
          });
        }
      } else {
        lines.push({ kind: "add", text: `+ ${name} = ${formatKnobValue(nextVal)}` });
      }
    }
  }
  return lines;
}

interface ParsedRadarInit {
  context: KnobSandboxContext;
  selections: Record<string, string | number | boolean>;
  presetId: string;
  goalFilter: GoalFilter;
  kindFilter: EntryKindFilter;
  searchQuery: string;
}

const CUSTOM_CONTEXT_URL_KEYS = [
  "model",
  "graph",
  "tp",
  "dp",
  "pp",
  "pd",
  "ep",
  "sleep",
  "rfork",
  "lora",
] as const;

function parseUrlBoolFlag(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const norm = raw.trim().toLowerCase();
  if (norm === "1" || norm === "true") return true;
  if (norm === "0" || norm === "false") return false;
  return undefined;
}

const UTF8_ENCODER = new TextEncoder();

function utf8ByteLength(text: string): number {
  return UTF8_ENCODER.encode(text).byteLength;
}

interface UrlUnsafeBareInt {
  readonly source: string;
  readonly floatVal: number;
}

const URL_UNSAFE_BARE_INTS = new WeakMap<object, UrlUnsafeBareInt>();

function parseUrlSelections(raw: string | null): Record<string, string | number | boolean> | undefined {
  if (raw === null) return undefined;
  const rawBytes = utf8ByteLength(raw);
  if (rawBytes === 0 || rawBytes > 262144) {
    return { [URL_SEL_PARSE_ERROR_KEY]: rawBytes > 262144 ? "oversized" : "malformed" };
  }
  const trimmed = raw.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
  if (trimmed === "none") return {};
  if (trimmed.length === 0 || !trimmed.startsWith("{")) {
    return { [URL_SEL_PARSE_ERROR_KEY]: "malformed" };
  }
  try {
    const parsed = parseLosslessJson(trimmed, (source, floatVal, isIntToken) => {
      if (!Number.isFinite(floatVal)) {
        if (isIntToken) {
          const box = {};
          URL_UNSAFE_BARE_INTS.set(box, { source, floatVal });
          return box;
        }
        return `${URL_SEL_CORRUPT_SENTINEL_PREFIX}non_finite`;
      }
      if (isIntToken && !Number.isSafeInteger(floatVal)) {
        const box = {};
        URL_UNSAFE_BARE_INTS.set(box, { source, floatVal });
        return box;
      }
      return floatVal;
    });
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || URL_UNSAFE_BARE_INTS.has(parsed)) {
      return { [URL_SEL_PARSE_ERROR_KEY]: "malformed" };
    }
    const out: Record<string, string | number | boolean> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (key === URL_SEL_PARSE_ERROR_KEY) {
        out[URL_SEL_PARSE_ERROR_KEY] = typeof val === "string" && val.length <= 64 ? val : "malformed";
        continue;
      }
      if (!CATALOG_ID_SET.has(key)) continue;
      const spec = getKnobById(key);
      const bareInt = val && typeof val === "object" ? URL_UNSAFE_BARE_INTS.get(val) : undefined;
      if (bareInt) {
        if (spec?.valueType === "int" || spec?.valueType === "float") {
          out[key] =
            utf8ByteLength(bareInt.source) <= 4096
              ? bareInt.source
              : `${URL_SEL_CORRUPT_SENTINEL_PREFIX}oversized`;
        } else {
          out[key] = Number.isFinite(bareInt.floatVal)
            ? bareInt.floatVal
            : `${URL_SEL_CORRUPT_SENTINEL_PREFIX}non_finite`;
        }
      } else if (typeof val === "string") {
        out[key] = utf8ByteLength(val) <= 4096 ? val : `${URL_SEL_CORRUPT_SENTINEL_PREFIX}oversized`;
      } else if (typeof val === "number" || typeof val === "boolean") {
        out[key] = val;
      } else if (val !== undefined) {
        out[key] = `${URL_SEL_CORRUPT_SENTINEL_PREFIX}non_primitive`;
      }
    }
    return out;
  } catch {
    return { [URL_SEL_PARSE_ERROR_KEY]: "malformed" };
  }
}

function serializeUrlSelectionEntries(
  sortedEntries: ReadonlyArray<readonly [string, string | number | boolean | undefined]>,
): string {
  const obj: Record<string, unknown> = {};
  for (const [k, val] of sortedEntries) {
    if (val === undefined) continue;
    if (typeof val === "number") {
      if (!Number.isFinite(val)) {
        obj[k] = `${URL_SEL_CORRUPT_SENTINEL_PREFIX}non_finite`;
      } else if (!Number.isSafeInteger(val) && Number.isInteger(val)) {
        // Preserve float token classification across URL write-back so e.g. 1e20 never flips to bare integer
        obj[k] = createRawJsonLiteral(val.toExponential(), { isIntToken: false, floatVal: val });
      } else {
        obj[k] = val;
      }
    } else {
      obj[k] = val;
    }
  }
  return stringifyLosslessJson(obj);
}

export function appendKnobRadarStateParams(
  params: URLSearchParams,
  opts: {
    context: KnobSandboxContext;
    selections: KnobSelectionMap;
    matchedPresetId?: string | undefined;
    goalFilter: GoalFilter;
    kindFilter: EntryKindFilter;
    searchQuery: string;
    omitDefaultPreset?: boolean | undefined;
  },
): void {
  const { context, selections, matchedPresetId, goalFilter, kindFilter, searchQuery, omitDefaultPreset } =
    opts;
  const defaultPresetId = KNOB_RECIPE_PRESETS[0]?.id;
  if (matchedPresetId) {
    if (!omitDefaultPreset || matchedPresetId !== defaultPresetId) {
      params.set("preset", matchedPresetId);
    }
  } else {
    params.set("ver", context.version);
    params.set("soc", context.soc);
    params.set("model", context.modelKind);
    params.set("graph", context.graphMode);
    params.set("tp", String(context.tpSize));
    params.set("dp", String(context.dpSize));
    params.set("pp", String(context.ppSize ?? 1));
    params.set("pd", context.pdRole);
    params.set("ep", context.epEnabled ? "1" : "0");
    params.set("sleep", context.sleepMode ? "1" : "0");
    params.set("rfork", context.rforkEnabled ? "1" : "0");
    params.set("lora", context.loraEnabled ? "1" : "0");
    const sortedEntries = Object.entries(selections)
      .filter(([, val]) => val !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    params.set("sel", sortedEntries.length === 0 ? "none" : serializeUrlSelectionEntries(sortedEntries));
  }
  if (goalFilter !== "all") params.set("goal", goalFilter);
  if (kindFilter !== "all") params.set("kind", kindFilter);
  if (searchQuery.trim()) params.set("q", searchQuery.trim().slice(0, 80));
}

export function resolveInitialRadarState(
  initialPresetId: string | undefined,
  searchParams: URLSearchParams | undefined,
): ParsedRadarInit {
  const urlPreset = searchParams?.get("preset")?.trim();
  const hasExplicitSel = Boolean(searchParams?.has("sel"));
  const hasCustomCtxParam = Boolean(
    searchParams && CUSTOM_CONTEXT_URL_KEYS.some((key) => searchParams.has(key)),
  );
  const useCustomBase = !urlPreset && (hasExplicitSel || hasCustomCtxParam);

  const targetPresetId = urlPreset || initialPresetId || KNOB_RECIPE_PRESETS[0]!.id;
  const matchedPreset = useCustomBase
    ? undefined
    : (KNOB_RECIPE_PRESETS.find((p) => p.id === targetPresetId) ?? KNOB_RECIPE_PRESETS[0]);

  let context: KnobSandboxContext = matchedPreset
    ? { ...matchedPreset.context, ppSize: matchedPreset.context.ppSize ?? 1 }
    : { ...BASELINE_KNOB_CONTEXT, ppSize: BASELINE_KNOB_CONTEXT.ppSize ?? 1 };
  let selections: Record<string, string | number | boolean> = matchedPreset
    ? { ...matchedPreset.selections }
    : {};

  if (searchParams) {
    const ver = searchParams.get("ver")?.trim();
    if (ver === "v0.30.0" || ver === "v0.32.0rc" || ver === "v0.34.0" || ver === "main") {
      context = { ...context, version: ver };
    }

    const soc = searchParams.get("soc")?.trim();
    if (soc === "A2" || soc === "A3" || soc === "310P" || soc === "A5") {
      context = { ...context, soc };
    }

    const model = searchParams.get("model")?.trim();
    if (model === "dense" || model === "moe" || model === "mla_moe" || model === "engram_moe") {
      context = { ...context, modelKind: model };
    }

    const graph = searchParams.get("graph")?.trim();
    if (
      graph === "FULL_AND_PIECEWISE" ||
      graph === "FULL_DECODE_ONLY" ||
      graph === "PIECEWISE" ||
      graph === "NONE"
    ) {
      context = { ...context, graphMode: graph };
    }

    const tpParsed = parsePositiveTopologyInt(searchParams.get("tp"));
    if (tpParsed !== null) {
      context = { ...context, tpSize: tpParsed as KnobSandboxContext["tpSize"] };
    }

    const dpParsed = parsePositiveTopologyInt(searchParams.get("dp"));
    if (dpParsed !== null) {
      context = { ...context, dpSize: dpParsed as KnobSandboxContext["dpSize"] };
    }

    const ppParsed = parsePositiveTopologyInt(searchParams.get("pp"));
    if (ppParsed !== null) {
      context = { ...context, ppSize: ppParsed as NonNullable<KnobSandboxContext["ppSize"]> };
    }

    const pd = searchParams.get("pd")?.trim();
    if (pd === "none" || pd === "prefill" || pd === "decode") {
      context = { ...context, pdRole: pd };
    }

    const epFlag = parseUrlBoolFlag(searchParams.get("ep"));
    if (epFlag !== undefined) context = { ...context, epEnabled: epFlag };

    const sleepFlag = parseUrlBoolFlag(searchParams.get("sleep"));
    if (sleepFlag !== undefined) context = { ...context, sleepMode: sleepFlag };

    const rforkFlag = parseUrlBoolFlag(searchParams.get("rfork"));
    if (rforkFlag !== undefined) context = { ...context, rforkEnabled: rforkFlag };

    const loraFlag = parseUrlBoolFlag(searchParams.get("lora"));
    if (loraFlag !== undefined) context = { ...context, loraEnabled: loraFlag };

    const parsedSel = parseUrlSelections(searchParams.get("sel"));
    if (parsedSel !== undefined) {
      selections = parsedSel;
    }
  }

  const rawGoal = searchParams?.get("goal")?.trim() as GoalFilter | undefined;
  const goalFilter: GoalFilter =
    rawGoal && (rawGoal === "all" || GOAL_KEYS.includes(rawGoal)) ? rawGoal : "all";

  const rawKind = searchParams?.get("kind")?.trim() as EntryKindFilter | undefined;
  const kindFilter: EntryKindFilter =
    rawKind === "env" || rawKind === "additional_config" || rawKind === "cli_core" ? rawKind : "all";

  const searchQuery = searchParams?.get("q")?.slice(0, 120) ?? "";

  return {
    context,
    selections,
    presetId: matchedPreset?.id ?? "",
    goalFilter,
    kindFilter,
    searchQuery,
  };
}

function KnobCatalogCard({
  spec,
  version,
  selectedValue,
  isFocused = false,
  onToggleValue,
}: {
  spec: AscendKnobSpec;
  version: KnobVersionTarget;
  selectedValue: string | number | boolean | undefined;
  isFocused?: boolean | undefined;
  onToggleValue: (knobId: string, value: string | number | boolean) => void;
}) {
  const lifecycle = resolveKnobLifecycle(spec, version);
  const entryMeta = ENTRY_BADGE_META[spec.entryKind];
  const lifeCls = LIFECYCLE_BADGE_CLS[lifecycle];
  const versionRangeLabel = formatKnobVersionRangeLabel(spec, version);
  const isSelected = selectedValue !== undefined;
  const isTrap = lifecycle === "retired-trap";
  const subpath =
    spec.entryKind === "additional_config" && spec.jsonPath && spec.jsonPath !== spec.name
      ? spec.jsonPath
      : spec.entryKind === "cli_core" && spec.cliFlag && spec.cliFlag !== spec.name
        ? spec.cliFlag
        : null;

  const visibleRecommendedValues = spec.recommendedValuesByVersion?.[version] ?? spec.recommendedValues;
  const hasCustomSelected = isSelected && !visibleRecommendedValues.some((rv) => rv.value === selectedValue);

  return (
    <article
      className={`wt-kr-knob-card${isSelected ? " is-selected" : ""}${isTrap ? " is-trap" : ""}${isFocused ? " is-focused" : ""}`}
      data-testid={`knob-card-${spec.id}`}
      data-entry-kind={spec.entryKind}
      data-lifecycle={lifecycle}
    >
      <div className="wt-kr-knob-head">
        <div className="wt-kr-knob-name-wrap">
          <code className="wt-kr-knob-name">{spec.name}</code>
          {subpath && <code className="wt-kr-knob-subpath">{subpath}</code>}
        </div>
        <div className="wt-kr-badges">
          {isFocused && <span className="wt-kr-badge is-life-v030">关联聚焦</span>}
          <span className={`wt-kr-badge is-mono ${entryMeta.cls}`}>{entryMeta.label}</span>
          <span className={`wt-kr-badge ${lifeCls}`} data-testid={`knob-ver-badge-${spec.id}`}>
            {versionRangeLabel}
          </span>
          <span className="wt-kr-badge is-mono">[{spec.evidenceLevel}]</span>
        </div>
      </div>

      <p className="wt-kr-knob-summary">{spec.summaryZh}</p>

      {spec.replacementHintZh && (
        <p className="wt-kr-replacement-hint">
          <strong>替代指引：</strong>
          {spec.replacementHintZh}
        </p>
      )}

      <div className="wt-kr-values-row">
        {visibleRecommendedValues.map((rv) => {
          const active = isSelected && selectedValue === rv.value;
          return (
            <button
              key={`${spec.id}-val-${String(rv.value)}`}
              type="button"
              aria-pressed={active}
              className={`wt-kr-val-pill${active ? " is-selected" : ""}`}
              data-testid={`knob-val-${spec.id}-${String(rv.value)}`}
              onClick={() => onToggleValue(spec.id, rv.value)}
            >
              <span>{rv.label}</span>
              <code className="wt-kr-val-code">= {formatKnobValue(rv.value)}</code>
            </button>
          );
        })}
        {hasCustomSelected && (
          <button
            type="button"
            aria-pressed={true}
            className="wt-kr-val-pill is-selected"
            data-testid={`knob-val-${spec.id}-custom`}
            onClick={() => onToggleValue(spec.id, selectedValue)}
          >
            <span>当前值</span>
            <code className="wt-kr-val-code">= {formatKnobValue(selectedValue)}</code>
          </button>
        )}
      </div>

      <div className="wt-deeplinks">
        <KnobWikiDeepLink pageId={spec.wikiPageId} anchor={spec.wikiAnchor} />
      </div>

      <details className="wt-collateral-details">
        <summary className="wt-collateral-summary">
          <span>查看底层机制、默认值与源码锚点</span>
          <span className="mono">{spec.sources.length} 处源码</span>
        </summary>
        <div className="wt-collateral-body">
          <div style={{ fontSize: 13, color: "var(--color-ink)" }}>
            <strong>默认行为：</strong>
            {spec.defaultSummary}
          </div>
          <div style={{ fontSize: 13, color: "var(--color-ink)" }}>
            <strong>生效机制：</strong>
            {spec.mechanismZh}
          </div>
          <div style={{ fontSize: 13, color: "var(--color-ink-muted)" }}>
            <strong>工程边界：</strong>
            {spec.tradeoffZh}
          </div>
          <div className="wt-source-links">
            {spec.sources.map((src) => (
              <SourceRefLink key={`${spec.id}-src-${src}`} rawRef={src} />
            ))}
          </div>
        </div>
      </details>
    </article>
  );
}

function KnobFindingCard({
  finding,
  context,
  selections,
  onApplyFix,
}: {
  finding: KnobConflictFinding;
  context: KnobSandboxContext;
  selections: KnobSelectionMap;
  onApplyFix: (fix: KnobFixAction) => void;
}) {
  const meta = SEVERITY_META[finding.severity];
  const previewLines = finding.fixAction
    ? buildFixActionPreviewLines(finding.fixAction, context, selections)
    : [];
  return (
    <article
      className={`wt-kr-finding-card ${meta.cardCls}`}
      data-testid={`knob-finding-${finding.id}`}
      data-severity={finding.severity}
    >
      <div className="wt-finding-head">
        <span className={`wt-badge-judgment ${meta.badgeCls}`}>
          <SeverityGlyph severity={finding.severity} />
          <span>{meta.badge}</span>
        </span>
        <span className="wt-badge-evidence">[{finding.evidenceLevel}]</span>
        <h4 className="wt-finding-title">{finding.title}</h4>
      </div>
      <p className="wt-finding-msg">{finding.detail}</p>
      {finding.fixAction && (
        <div className="wt-kr-fix-preview">
          {previewLines.length > 0 && (
            <div className="wt-diff-box" data-testid={`knob-fix-preview-${finding.id}`}>
              {previewLines.map((line) => (
                <span
                  key={`${finding.id}-prev-${line.text}`}
                  className={`wt-diff-line ${
                    line.kind === "del" ? "wt-diff-del" : line.kind === "add" ? "wt-diff-add" : "wt-diff-ctx"
                  }`}
                >
                  {line.text}
                </span>
              ))}
            </div>
          )}
          <button
            type="button"
            className="wt-kr-fix-btn"
            data-testid={`knob-fix-${finding.id}`}
            onClick={() => onApplyFix(finding.fixAction!)}
          >
            一键修复：{finding.fixAction.label}
          </button>
        </div>
      )}
      {finding.sources.length > 0 && (
        <div className="wt-source-links">
          {finding.sources.map((src) => (
            <SourceRefLink key={`${finding.id}-src-${src}`} rawRef={src} />
          ))}
        </div>
      )}
    </article>
  );
}
export function AscendKnobRadarView({
  mode = "full",
  title,
  summary,
  initialPresetId,
  embedded = false,
  isActive = true,
  searchParams,
  locationKey: _locationKey,
  onUpdateSearchParams,
  onNavigateToDoctor,
  onNavigateToCalculator,
}: AscendKnobRadarViewProps) {
  const idPrefix = useId();
  const assistant = useOptionalWikiAssistant();
  const pageCtxSlug = useContext(DiagramPageContext);
  const effectiveMode: "minimal" | "full" = mode === "minimal" ? "minimal" : "full";

  const [initState] = useState<ParsedRadarInit>(() =>
    resolveInitialRadarState(initialPresetId, !embedded && isActive ? searchParams : undefined),
  );

  const [context, setContext] = useState<KnobSandboxContext>(initState.context);
  const [selections, setSelections] = useState<Record<string, string | number | boolean>>(
    initState.selections,
  );
  const [preferredPresetId, setPreferredPresetId] = useState<string>(initState.presetId);
  const [goalFilter, setGoalFilter] = useState<GoalFilter>(initState.goalFilter);
  const [kindFilter, setKindFilter] = useState<EntryKindFilter>(initState.kindFilter);
  const [searchQuery, setSearchQuery] = useState<string>(initState.searchQuery);
  const [onlySelected, setOnlySelected] = useState<boolean>(false);
  const [minimalExpanded, setMinimalExpanded] = useState<boolean>(false);
  const [exportTab, setExportTab] = useState<"shell" | "json">("shell");
  const [mobileTab, setMobileTab] = useState<"catalog" | "bag">("catalog");
  const [showEvidenceLegend, setShowEvidenceLegend] = useState<boolean>(false);
  const [baseCommandText, setBaseCommandText] = useState<string | null>(null);
  const [baseExtractedKnobIds, setBaseExtractedKnobIds] = useState<ReadonlySet<string>>(() => new Set());
  const [exportMode, setExportMode] = useState<"merge" | "template">("merge");
  const [focusedKnobIds, setFocusedKnobIds] = useState<readonly string[]>([]);
  const [undoStack, setUndoStack] = useState<readonly KnobUndoSnapshot[]>([]);
  const [cmdCopied, setCmdCopied] = useState<boolean>(false);
  const [jsonCopied, setJsonCopied] = useState<boolean>(false);
  const [derivedNotice, setDerivedNotice] = useState<{
    sourceLabel: string;
    derivedLabels: readonly string[];
    unmappedNotes: readonly string[];
    extractedCount: number;
  } | null>(null);
  const lastKnobHandoffSeqRef = useRef<number>(0);
  const strictPendingKnobHandoffRef = useRef<ReturnType<typeof workbenchHandoffStore.consumeKnobs>>(null);
  const lastSharedEnvSeqRef = useRef<number>(0);
  const contextRef = useRef<KnobSandboxContext>(context);
  contextRef.current = context;
  const prevKnobEnvRef = useRef<{
    soc: KnobSandboxContext["soc"];
    version: KnobSandboxContext["version"];
    tpSize: KnobSandboxContext["tpSize"];
    modelKind: KnobSandboxContext["modelKind"];
  }>({
    soc: context.soc,
    version: context.version,
    tpSize: context.tpSize,
    modelKind: context.modelKind,
  });

  const wasActiveRef = useRef<boolean>(isActive);
  const skipNextUrlRestoreRef = useRef<boolean>(false);
  const lastSyncedQueryRef = useRef<string>(searchParams?.toString() ?? "");
  const skipWriteBackForQueryRef = useRef<string | null>(null);

  // Consume cross-station handoff (Doctor command / Universal paste) & auto-derive context + selections
  useEffect(() => {
    if (embedded) return;
    const applyPending = (fromStrictRemount = false) => {
      const fresh = workbenchHandoffStore.consumeKnobs(lastKnobHandoffSeqRef.current);
      const payload = fresh ?? (fromStrictRemount ? strictPendingKnobHandoffRef.current : null);
      if (!payload) return;
      if (fresh) {
        lastKnobHandoffSeqRef.current = fresh.seq;
        strictPendingKnobHandoffRef.current = fresh;
      }
      skipNextUrlRestoreRef.current = true;
      if (payload.searchQuery) {
        setSearchQuery(payload.searchQuery);
      }
      if (payload.focusKnobIds && payload.focusKnobIds.length > 0) {
        const validFocus = Array.from(new Set(payload.focusKnobIds.filter((id) => CATALOG_ID_SET.has(id))));
        setFocusedKnobIds(validFocus);
        setOnlySelected(false);
        setGoalFilter("all");
        setKindFilter("all");
      } else {
        setFocusedKnobIds([]);
      }
      const incomingCommand = (payload.baseCommandText ?? payload.commandText)?.trim() ?? "";
      if (incomingCommand) {
        setPreferredPresetId("");
        const base: KnobSandboxContext = {
          ...contextRef.current,
          ...(payload.hardwareFamily ? { soc: payload.hardwareFamily } : {}),
          ...(payload.version ? { version: payload.version } : {}),
        };
        const derived = deriveKnobContextFromCommand(incomingCommand, base);
        const extracted = extractKnobSelectionsFromCommand(incomingCommand, derived.context.version);
        const mergedSelections: Record<string, string | number | boolean> = {
          ...extracted.selections,
          ...(payload.initialSelections ?? {}),
        };
        prevKnobEnvRef.current = {
          soc: derived.context.soc,
          version: derived.context.version,
          tpSize: derived.context.tpSize,
          modelKind: derived.context.modelKind,
        };
        setContext(derived.context);
        setSelections(mergedSelections);
        setBaseCommandText(incomingCommand);
        setBaseExtractedKnobIds(new Set(extracted.matchedKnobIds));
        setExportMode("merge");
        setUndoStack([]);
        setDerivedNotice({
          sourceLabel: payload.sourceLabel,
          derivedLabels: derived.derivedLabels,
          unmappedNotes: derived.unmappedNotes,
          extractedCount: extracted.matchedKnobIds.length,
        });
      } else {
        if (payload.initialSelections && Object.keys(payload.initialSelections).length > 0) {
          setPreferredPresetId("");
          setSelections((prev) => ({ ...prev, ...payload.initialSelections }));
        }
        if (payload.hardwareFamily || payload.version) {
          setPreferredPresetId("");
          const nextSoc = payload.hardwareFamily ?? contextRef.current.soc;
          const nextVer = payload.version ?? contextRef.current.version;
          prevKnobEnvRef.current = { ...prevKnobEnvRef.current, soc: nextSoc, version: nextVer };
          setContext((prev) => ({
            ...prev,
            soc: nextSoc,
            version: nextVer,
          }));
        }
      }
    };
    applyPending(true);
    return workbenchHandoffStore.subscribe(() => applyPending(false));
  }, [embedded]);

  // Subscribe to explicit user changes from the top Shared Environment Bar or other stations without wiping selections
  useEffect(() => {
    if (embedded) return;
    const hasExplicitUrlEnv = Boolean(
      searchParams && (searchParams.has("soc") || searchParams.has("ver") || searchParams.has("preset")),
    );
    const applyEnvPatch = (isInitialMount: boolean) => {
      const latest = sharedWorkbenchEnvStore.getLastUserPatch();
      if (latest.seq <= lastSharedEnvSeqRef.current) return;
      lastSharedEnvSeqRef.current = latest.seq;
      if (!isInitialMount && latest.source === "knobs") return;
      if (isInitialMount && hasExplicitUrlEnv) return;
      const env = sharedWorkbenchEnvStore.getState();
      const applySoc = isInitialMount
        ? latest.touchedKeys.has("hardwareFamily") || latest.touchedKeys.has("cardId")
        : Boolean(latest.patch.hardwareFamily || latest.patch.cardId);
      const applyVer = isInitialMount ? latest.touchedKeys.has("version") : Boolean(latest.patch.version);
      const applyModel = isInitialMount
        ? latest.touchedKeys.has("modelPresetId")
        : Boolean(latest.patch.modelPresetId);
      if (!applySoc && !applyVer && !applyModel) return;
      const nextModelKind = applyModel
        ? inferKnobModelKindFromPreset(env.modelPresetId)
        : prevKnobEnvRef.current.modelKind;
      prevKnobEnvRef.current = {
        ...prevKnobEnvRef.current,
        ...(applySoc ? { soc: env.hardwareFamily } : {}),
        ...(applyVer ? { version: env.version } : {}),
        ...(applyModel ? { modelKind: nextModelKind } : {}),
      };
      setPreferredPresetId("");
      setContext((prev) => ({
        ...prev,
        ...(applySoc ? { soc: env.hardwareFamily } : {}),
        ...(applyVer ? { version: env.version } : {}),
        ...(applyModel ? { modelKind: nextModelKind } : {}),
      }));
    };
    applyEnvPatch(true);
    return sharedWorkbenchEnvStore.subscribe(() => applyEnvPatch(false));
  }, [embedded, searchParams]);

  // Propagate actual user edits inside KnobRadar back to shared env without clobbering on initial mount
  useEffect(() => {
    if (embedded || !isActive) return;
    const prev = prevKnobEnvRef.current;
    const socChanged = prev.soc !== context.soc;
    const verChanged = prev.version !== context.version;
    const modelChanged = prev.modelKind !== context.modelKind;
    const tpChanged = prev.tpSize !== context.tpSize;
    if (!socChanged && !verChanged && !modelChanged && !tpChanged) return;
    prevKnobEnvRef.current = {
      soc: context.soc,
      version: context.version,
      tpSize: context.tpSize,
      modelKind: context.modelKind,
    };
    const sharedModelNeedsSync =
      modelChanged &&
      inferKnobModelKindFromPreset(sharedWorkbenchEnvStore.getState().modelPresetId) !== context.modelKind;
    if (socChanged || verChanged || sharedModelNeedsSync) {
      sharedWorkbenchEnvStore.applyUserEnvChange(
        {
          ...(socChanged ? { hardwareFamily: context.soc } : {}),
          ...(verChanged ? { version: context.version } : {}),
          ...(sharedModelNeedsSync ? { modelPresetId: MODEL_KIND_TO_DEFAULT_PRESET[context.modelKind] } : {}),
          tpSize: context.tpSize,
        },
        "knobs",
      );
    } else {
      sharedWorkbenchEnvStore.update({ tpSize: context.tpSize });
    }
  }, [embedded, isActive, context.soc, context.version, context.tpSize, context.modelKind]);

  // External browser back/forward URL sync on standalone ToolsPage
  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = isActive;
    if (embedded || !isActive || !searchParams) return;
    const rawStr = searchParams.toString();
    if (skipNextUrlRestoreRef.current) {
      skipNextUrlRestoreRef.current = false;
      lastSyncedQueryRef.current = rawStr;
      return;
    }
    if (rawStr === lastSyncedQueryRef.current) return;
    const hasExplicitKnobQuery =
      searchParams.has("preset") ||
      searchParams.has("sel") ||
      searchParams.has("q") ||
      searchParams.has("goal") ||
      searchParams.has("kind") ||
      CUSTOM_CONTEXT_URL_KEYS.some((k) => searchParams.has(k));
    if (!wasActive && !hasExplicitKnobQuery) {
      // Keep-alive tab reactivation via plain ?tab=knobs preserves in-memory draft & command derivation
      lastSyncedQueryRef.current = rawStr;
      return;
    }
    lastSyncedQueryRef.current = rawStr;
    skipWriteBackForQueryRef.current = rawStr;
    const next = resolveInitialRadarState(initialPresetId, searchParams);
    setContext(next.context);
    setSelections(next.selections);
    setPreferredPresetId(next.presetId);
    setGoalFilter(next.goalFilter);
    setKindFilter(next.kindFilter);
    setSearchQuery(next.searchQuery);
  }, [embedded, isActive, searchParams, initialPresetId]);

  const matchedPresetId = useMemo(
    () => matchExactKnobPresetId(context, selections, preferredPresetId),
    [context, selections, preferredPresetId],
  );

  // Sync full state back to URL query when standalone active tab
  useEffect(() => {
    if (embedded || !isActive || !searchParams || !onUpdateSearchParams) return;
    const currentUrlStr = searchParams.toString();
    if (skipWriteBackForQueryRef.current === currentUrlStr) {
      skipWriteBackForQueryRef.current = null;
      return;
    }
    skipWriteBackForQueryRef.current = null;

    const nextParams = new URLSearchParams();
    nextParams.set("tab", "knobs");
    preserveWikiBackParams(nextParams, searchParams);
    appendKnobRadarStateParams(nextParams, {
      context,
      selections,
      matchedPresetId,
      goalFilter,
      kindFilter,
      searchQuery,
      omitDefaultPreset: true,
    });

    const nextStr = nextParams.toString();
    if (nextStr !== currentUrlStr) {
      lastSyncedQueryRef.current = nextStr;
      onUpdateSearchParams(nextParams, { replace: true });
    }
  }, [
    embedded,
    isActive,
    searchParams,
    onUpdateSearchParams,
    matchedPresetId,
    context,
    selections,
    goalFilter,
    kindFilter,
    searchQuery,
  ]);

  const result = useMemo(() => evaluateKnobRecipe(context, selections), [context, selections]);

  const removedBaseKnobIds = useMemo<ReadonlySet<string>>(() => {
    if (baseExtractedKnobIds.size === 0) return EMPTY_STRING_SET;
    const next = new Set<string>();
    for (const id of baseExtractedKnobIds) {
      if (!Object.hasOwn(selections, id)) next.add(id);
    }
    return next;
  }, [baseExtractedKnobIds, selections]);

  const mergedCommandResult = useMemo(() => {
    if (!baseCommandText || exportMode !== "merge") return null;
    return mergeKnobsIntoBaseCommand(baseCommandText, selections, context, {
      removedKnobIds: removedBaseKnobIds,
    });
  }, [baseCommandText, exportMode, selections, context, removedBaseKnobIds]);

  const effectiveShellCommand = mergedCommandResult ? mergedCommandResult.commandText : result.shellCommand;

  const effectiveAdditionalConfigObj = mergedCommandResult
    ? mergedCommandResult.additionalConfigObj
    : result.additionalConfigObj;

  const additionalConfigJson = useMemo(
    () =>
      Object.keys(effectiveAdditionalConfigObj).length > 0
        ? stringifyLosslessJson(effectiveAdditionalConfigObj, 2)
        : "",
    [effectiveAdditionalConfigObj],
  );

  const knobModelTraits = useMemo(
    () =>
      context.modelKind === "mla_moe" || context.modelKind === "engram_moe"
        ? { isMoe: true, useMla: true }
        : context.modelKind === "moe"
          ? { isMoe: true, useMla: false }
          : { isMoe: false, useMla: false },
    [context.modelKind],
  );

  // Live Doctor cross-check so KnobRadar never emits a command that contradicts ConfigDoctor
  const doctorCrossCheck = useMemo(() => {
    if (result.blockers.length > 0) return null;
    return runSingleConfigDoctor(effectiveShellCommand, {
      mode: "full",
      hardwareFamily: context.soc,
      version: context.version,
      modelTraitOverride: knobModelTraits,
    });
  }, [result.blockers.length, effectiveShellCommand, context.soc, context.version, knobModelTraits]);

  const handleSendToDoctor = () => {
    sharedWorkbenchEnvStore.update({
      hardwareFamily: context.soc,
      version: context.version,
      tpSize: context.tpSize,
      lastCommandText: effectiveShellCommand,
      lastCommandSource: "调优开关配方",
    });
    workbenchHandoffStore.sendToDoctor({
      commandText: effectiveShellCommand,
      hardwareFamily: context.soc,
      version: context.version,
      modelTraitOverride: knobModelTraits,
      sourceLabel: `调优开关配方（${context.version} · ${context.soc} · 已选 ${result.activeKnobs.length} 项）`,
    });
    if (onNavigateToDoctor) {
      onNavigateToDoctor();
    } else if (typeof window !== "undefined") {
      window.location.hash = "#/tools?tab=doctor";
    }
  };

  const handleSendToCalculator = () => {
    const preservedCardId = resolveKnobCalculatorCardId(
      context.soc,
      sharedWorkbenchEnvStore.getState().cardId,
    );
    sharedWorkbenchEnvStore.update({
      cardId: preservedCardId,
      hardwareFamily: context.soc,
      version: context.version,
      tpSize: context.tpSize,
      lastCommandText: effectiveShellCommand,
      lastCommandSource: "调优开关配方",
    });
    workbenchHandoffStore.sendToCalculatorScript({
      topology: "colocated",
      scriptText: effectiveShellCommand,
      cardId: preservedCardId,
      version: context.version,
      sourceLabel: `调优开关配方（${context.version} · ${context.soc} · 已选 ${result.activeKnobs.length} 项）`,
    });
    if (onNavigateToCalculator) {
      onNavigateToCalculator();
    } else if (typeof window !== "undefined") {
      window.location.hash = "#/tools?tab=calculator&panel=script";
    }
  };

  const focusedKnobIdSet = useMemo(() => new Set(focusedKnobIds), [focusedKnobIds]);

  const { filteredKnobs, pinnedFocusedCount } = useMemo(() => {
    const pinned: AscendKnobSpec[] = [];
    const rest: AscendKnobSpec[] = [];
    for (const spec of ASCEND_KNOB_CATALOG) {
      if (onlySelected && !Object.hasOwn(selections, spec.id)) continue;
      const isFocused = focusedKnobIdSet.has(spec.id);
      if (isFocused && !onlySelected) {
        if (matchesKnobFilter(spec, goalFilter, kindFilter, "")) {
          pinned.push(spec);
        }
        continue;
      }
      if (matchesKnobFilter(spec, goalFilter, kindFilter, searchQuery)) {
        if (isFocused) pinned.push(spec);
        else rest.push(spec);
      }
    }
    return { filteredKnobs: [...pinned, ...rest], pinnedFocusedCount: pinned.length };
  }, [goalFilter, kindFilter, searchQuery, onlySelected, selections, focusedKnobIdSet]);

  const visibleKnobs = useMemo(() => {
    if (effectiveMode === "minimal" && !minimalExpanded) {
      return filteredKnobs.slice(0, MINIMAL_COLLAPSED_LIMIT);
    }
    return filteredKnobs;
  }, [effectiveMode, minimalExpanded, filteredKnobs]);

  const orderedFindings = useMemo(
    () => [...result.blockers, ...result.silentResets, ...result.perfTraps, ...result.synergies],
    [result],
  );

  const fixableIssueCount = useMemo(
    () => orderedFindings.filter((f) => f.severity !== "synergy" && f.fixAction !== undefined).length,
    [orderedFindings],
  );

  const pushUndoSnapshot = (label: string) => {
    setUndoStack((prev) => [
      ...prev.slice(-19),
      {
        context: { ...context, ppSize: context.ppSize ?? 1 },
        selections: { ...selections },
        label,
      },
    ]);
  };

  const handleSelectPreset = (preset: KnobRecipePreset) => {
    setPreferredPresetId(preset.id);
    setBaseCommandText(null);
    setBaseExtractedKnobIds(new Set());
    setUndoStack([]);
    setContext({ ...preset.context, ppSize: preset.context.ppSize ?? 1 });
    setSelections({ ...preset.selections });
  };

  const handleClearSelections = () => {
    if (Object.keys(selections).length > 0) {
      pushUndoSnapshot("清空已选旋钮");
    }
    setPreferredPresetId("");
    setSelections({});
  };

  const handleToggleKnobValue = (knobId: string, value: string | number | boolean) => {
    setPreferredPresetId("");
    setSelections((prev) => {
      const next = { ...prev };
      if (Object.hasOwn(next, knobId) && next[knobId] === value) {
        delete next[knobId];
      } else {
        next[knobId] = value;
      }
      return next;
    });
  };

  const handleRemoveKnob = (knobId: string) => {
    setPreferredPresetId("");
    setSelections((prev) => {
      if (!Object.hasOwn(prev, knobId)) return prev;
      const next = { ...prev };
      delete next[knobId];
      return next;
    });
  };

  const handleApplyFix = (fix: KnobFixAction) => {
    pushUndoSnapshot(fix.label);
    setPreferredPresetId("");
    const updated = applyKnobFixAction(context, selections, fix);
    setContext({ ...updated.context, ppSize: updated.context.ppSize ?? 1 });
    setSelections(updated.selections);
  };

  const handleApplyAllFixes = () => {
    pushUndoSnapshot(`一键收敛 ${fixableIssueCount} 项冲突`);
    setPreferredPresetId("");
    let curCtx: KnobSandboxContext = { ...context, ppSize: context.ppSize ?? 1 };
    let curSel: Record<string, string | number | boolean> = { ...selections };
    const serializeState = (ctx: KnobSandboxContext, sel: Record<string, string | number | boolean>) =>
      JSON.stringify([ctx, Object.entries(sel).sort(([a], [b]) => a.localeCompare(b))]);
    const seenStates = new Set<string>([serializeState(curCtx, curSel)]);
    for (let step = 0; step < 100; step += 1) {
      const evalRes = evaluateKnobRecipe(curCtx, curSel);
      const nextFixable = evalRes.findings.find((f) => f.severity !== "synergy" && f.fixAction !== undefined);
      if (!nextFixable?.fixAction) break;
      const applied = applyKnobFixAction(curCtx, curSel, nextFixable.fixAction);
      const nextCtx: KnobSandboxContext = { ...applied.context, ppSize: applied.context.ppSize ?? 1 };
      const sig = serializeState(nextCtx, applied.selections);
      if (seenStates.has(sig)) break;
      seenStates.add(sig);
      curCtx = nextCtx;
      curSel = applied.selections;
    }
    setContext(curCtx);
    setSelections(curSel);
  };

  const handleUndoLastFix = () => {
    if (undoStack.length === 0) return;
    const latest = undoStack[undoStack.length - 1]!;
    setUndoStack((prev) => prev.slice(0, -1));
    setPreferredPresetId("");
    setContext({ ...latest.context, ppSize: latest.context.ppSize ?? 1 });
    setSelections({ ...latest.selections });
  };

  const handleCopyCommand = () => {
    if (result.blockers.length > 0) return;
    void copyTextToClipboard(effectiveShellCommand).then((ok) => {
      if (ok) {
        setCmdCopied(true);
        setTimeout(() => setCmdCopied(false), 1800);
      }
    });
  };

  const handleCopyJson = () => {
    if (!additionalConfigJson || result.blockers.length > 0) return;
    void copyTextToClipboard(additionalConfigJson).then((ok) => {
      if (ok) {
        setJsonCopied(true);
        setTimeout(() => setJsonCopied(false), 1800);
      }
    });
  };
  const handleAskAssistant = (event: MouseEvent<HTMLButtonElement>) => {
    if (!assistant) return;
    const rawPrompt = buildKnobAssistantPrompt(context, result, effectiveShellCommand);
    const { sanitized, redactionCount } = sanitizeDiagnosticText(rawPrompt);
    assistant.openChat({
      pendingAttachment: {
        title: `昇腾调优旋钮雷达快照（${context.version} · ${context.soc}）`,
        summary: `已选 ${result.activeKnobs.length} 项开关 · ${result.blockers.length} 阻断 · ${result.silentResets.length} 静默重置 · ${result.perfTraps.length} 陷阱`,
        sanitizedBlock: sanitized,
        redactionCount,
        suggestedQuestion: `请结合 vllm-ascend ${context.version} 源码，评估这套 ${context.soc} 调优旋钮组合的生效条件与上线风险。`,
      },
      submit: false,
      trigger: event.currentTarget,
    });
  };

  const fromPageSlug = resolveEmbeddedFromPage(pageCtxSlug, assistant?.wikiHost?.currentId);
  const workbenchHref = useMemo(() => {
    const params = new URLSearchParams();
    params.set("tab", "knobs");
    if (fromPageSlug) params.set("fromPage", fromPageSlug);
    appendKnobRadarStateParams(params, {
      context,
      selections,
      matchedPresetId,
      goalFilter,
      kindFilter,
      searchQuery,
    });
    return `#/tools?${params.toString()}`;
  }, [fromPageSlug, context, selections, matchedPresetId, goalFilter, kindFilter, searchQuery]);

  const displayTitle = title ?? "昇腾调优旋钮雷达与冲突模拟器";
  const baselineText = `v0.30.0 c09d3e20 · v0.32.0rc 8b228fa5 · v0.34.0 7f89bbb5 · main 9228f19e · ${ASCEND_KNOB_CATALOG.length} 项源码钉点开关`;
  const minefieldPreset = useMemo(
    () => KNOB_RECIPE_PRESETS.find((p) => p.id === "preset-legacy-docs-minefield"),
    [],
  );

  const radarSummaryCls =
    result.blockers.length > 0
      ? "has-blocker"
      : result.silentResets.length > 0 || result.perfTraps.length > 0
        ? "has-warn"
        : "is-clean";

  const hasActiveFilter =
    goalFilter !== "all" || kindFilter !== "all" || searchQuery.trim().length > 0 || onlySelected;

  const mobileBagIssueSuffix =
    result.blockers.length > 0
      ? ` · 阻断 ${result.blockers.length}`
      : result.silentResets.length + result.perfTraps.length > 0
        ? ` · 告警 ${result.silentResets.length + result.perfTraps.length}`
        : "";

  return (
    <div
      className={`wt-root ${embedded ? "wt-root-embedded" : "wt-root-full"}`}
      data-testid="ascend-knob-radar-view"
      data-mode={effectiveMode}
      data-version={context.version}
    >
      {embedded ? (
        <>
          <header className="wiki-tool-head">
            <div className="wt-embedded-title-group">
              <strong className="wiki-tool-title">{displayTitle}</strong>
              <span className="wiki-tool-badge">{effectiveMode === "minimal" ? "精简模式" : "完整模式"}</span>
              <span className="wt-baseline-pill" data-testid="knob-baseline-badge">
                {baselineText}
              </span>
            </div>
            <a className="wt-open-workbench" href={workbenchHref} data-testid="knob-open-workbench">
              在独立工作台打开完整旋钮雷达 ↗
            </a>
          </header>
          {summary && <p className="wiki-tool-summary">{summary}</p>}
        </>
      ) : (
        <h2 className="sr-only">{displayTitle}</h2>
      )}

      {/* Single-Line Compact Hairline Recipe Sub-Strip */}
      <section className="wt-sub-strip wt-kr-preset-strip" aria-label="场景配方预设">
        <div className="wt-kr-preset-select-group">
          <label className="wt-kr-preset-select-label" htmlFor={`${idPrefix}-preset-select`}>
            典型配方
          </label>
          <select
            id={`${idPrefix}-preset-select`}
            className="wt-select wt-kr-preset-select"
            data-testid="knob-preset-select"
            value={matchedPresetId ?? "__custom__"}
            onChange={(e) => {
              const target = KNOB_RECIPE_PRESETS.find((p) => p.id === e.target.value);
              if (target) handleSelectPreset(target);
            }}
          >
            {!matchedPresetId && (
              <option value="__custom__" disabled>
                {baseCommandText
                  ? `自定义（基于导入命令 · 已选 ${result.activeKnobs.length} 项）`
                  : `自定义组合（已选 ${result.activeKnobs.length} 项）`}
              </option>
            )}
            {KNOB_RECIPE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                [{preset.tagZh}] {preset.titleZh}
              </option>
            ))}
          </select>
        </div>
        <div className="wt-kr-preset-strip-actions">
          {minefieldPreset && (
            <button
              type="button"
              aria-pressed={matchedPresetId === minefieldPreset.id}
              className={`wt-kr-minefield-btn${matchedPresetId === minefieldPreset.id ? " is-active" : ""}`}
              data-testid={`knob-preset-${minefieldPreset.id}`}
              onClick={() => handleSelectPreset(minefieldPreset)}
            >
              排雷靶场
            </button>
          )}
          {!embedded && assistant && (
            <button
              type="button"
              className="wt-assistant-btn"
              data-testid="knob-ask-assistant"
              onClick={handleAskAssistant}
            >
              问知识库助手
            </button>
          )}
        </div>
      </section>

      {derivedNotice && (
        <div className="wt-handoff-banner" data-testid="knob-derived-banner" role="status">
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span>
              已从「<strong>{derivedNotice.sourceLabel}</strong>」自动推导环境并识别{" "}
              <strong>{derivedNotice.extractedCount}</strong> 项旋钮：
              {derivedNotice.derivedLabels.length > 0
                ? derivedNotice.derivedLabels.join(" · ")
                : "沿用当前共享卡型与版本"}
            </span>
            {derivedNotice.unmappedNotes.length > 0 && (
              <span style={{ color: "var(--color-warning)", fontSize: 12.5 }}>
                未能映射项（未静默改写）：{derivedNotice.unmappedNotes.join("；")}
              </span>
            )}
          </div>
          <button type="button" className="wt-preset-btn" onClick={() => setDerivedNotice(null)}>
            知道了
          </button>
        </div>
      )}

      {/* Row 2: Collapsible Runtime Sandbox Context Bar */}
      <details className="wt-kr-context-details" data-testid="knob-context-details">
        <summary className="wt-kr-context-summary" data-testid="knob-context-summary">
          <span className="wt-kr-context-summary-pills">
            <span>当前环境：</span>
            <span>{context.version}</span>
            <span>· {context.soc}</span>
            <span>· {context.modelKind}</span>
            <span>· TP={context.tpSize}</span>
            {context.dpSize > 1 && <span>· DP={context.dpSize}</span>}
            {(context.ppSize ?? 1) > 1 && <span>· PP={context.ppSize}</span>}
            <span>· {context.graphMode}</span>
            {context.epEnabled && <span>· EP</span>}
          </span>
          <span className="wt-kr-context-summary-hint">展开修改 11 项详细环境 ▾</span>
        </summary>
        <section className="wt-kr-context-bar" data-testid="knob-context-bar" aria-label="运行拓扑沙盘上下文">
          <div className="wt-kr-context-grid">
            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-ver`}>
              <span className="wt-field-label">目标版本</span>
              <select
                id={`${idPrefix}-ver`}
                className="wt-select"
                data-testid="knob-ctx-version"
                value={context.version}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({ ...prev, version: e.target.value as KnobVersionTarget }));
                }}
              >
                {VERSION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-soc`}>
              <span className="wt-field-label">昇腾芯片</span>
              <select
                id={`${idPrefix}-soc`}
                className="wt-select"
                data-testid="knob-ctx-soc"
                value={context.soc}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({ ...prev, soc: e.target.value as KnobSandboxContext["soc"] }));
                }}
              >
                {SOC_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-mk`}>
              <span className="wt-field-label">模型形态</span>
              <select
                id={`${idPrefix}-mk`}
                className="wt-select"
                data-testid="knob-ctx-model-kind"
                value={context.modelKind}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({
                    ...prev,
                    modelKind: e.target.value as KnobSandboxContext["modelKind"],
                  }));
                }}
              >
                {MODEL_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-gm`}>
              <span className="wt-field-label">图模式</span>
              <select
                id={`${idPrefix}-gm`}
                className="wt-select"
                data-testid="knob-ctx-graph-mode"
                value={context.graphMode}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({
                    ...prev,
                    graphMode: e.target.value as KnobSandboxContext["graphMode"],
                  }));
                }}
              >
                {GRAPH_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-tp`}>
              <span className="wt-field-label">TP 并行</span>
              <select
                id={`${idPrefix}-tp`}
                className="wt-select"
                data-testid="knob-ctx-tp"
                value={context.tpSize}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({
                    ...prev,
                    tpSize: Number(e.target.value) as KnobSandboxContext["tpSize"],
                  }));
                }}
              >
                {(TP_OPTIONS.includes(context.tpSize)
                  ? TP_OPTIONS
                  : ([...TP_OPTIONS, context.tpSize].sort(
                      (a, b) => a - b,
                    ) as readonly KnobSandboxContext["tpSize"][])
                ).map((n) => (
                  <option key={n} value={n}>
                    TP = {n}
                  </option>
                ))}
              </select>
            </label>

            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-dp`}>
              <span className="wt-field-label">DP 并行</span>
              <select
                id={`${idPrefix}-dp`}
                className="wt-select"
                data-testid="knob-ctx-dp"
                value={context.dpSize}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({
                    ...prev,
                    dpSize: Number(e.target.value) as KnobSandboxContext["dpSize"],
                  }));
                }}
              >
                {(DP_OPTIONS.includes(context.dpSize)
                  ? DP_OPTIONS
                  : ([...DP_OPTIONS, context.dpSize].sort(
                      (a, b) => a - b,
                    ) as readonly KnobSandboxContext["dpSize"][])
                ).map((n) => (
                  <option key={n} value={n}>
                    DP = {n}
                  </option>
                ))}
              </select>
            </label>

            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-pp`}>
              <span className="wt-field-label">PP 流水线</span>
              <select
                id={`${idPrefix}-pp`}
                className="wt-select"
                data-testid="knob-ctx-pp"
                value={context.ppSize ?? 1}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({
                    ...prev,
                    ppSize: Number(e.target.value) as 1 | 2 | 4,
                  }));
                }}
              >
                {(() => {
                  const activePp = context.ppSize ?? 1;
                  const opts = PP_OPTIONS.includes(activePp)
                    ? PP_OPTIONS
                    : ([...PP_OPTIONS, activePp].sort((a, b) => a - b) as readonly NonNullable<
                        KnobSandboxContext["ppSize"]
                      >[]);
                  return opts.map((n) => (
                    <option key={n} value={n}>
                      PP = {n}
                    </option>
                  ));
                })()}
              </select>
            </label>

            <label className="wt-kr-context-field" htmlFor={`${idPrefix}-pd`}>
              <span className="wt-field-label">PD 角色</span>
              <select
                id={`${idPrefix}-pd`}
                className="wt-select"
                data-testid="knob-ctx-pd-role"
                value={context.pdRole}
                onChange={(e) => {
                  setPreferredPresetId("");
                  setContext((prev) => ({ ...prev, pdRole: e.target.value as KnobSandboxContext["pdRole"] }));
                }}
              >
                {PD_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="wt-kr-context-flags">
            {(
              [
                { key: "epEnabled", label: "EP 专家并行", testId: "knob-ctx-ep" },
                { key: "sleepMode", label: "Sleep Mode", testId: "knob-ctx-sleep" },
                { key: "rforkEnabled", label: "RFork 极速拉起", testId: "knob-ctx-rfork" },
                { key: "loraEnabled", label: "LoRA 适配器", testId: "knob-ctx-lora" },
              ] as const
            ).map((item) => {
              const checked = context[item.key];
              return (
                <label key={item.key} className={`wt-kr-flag-chip${checked ? " is-checked" : ""}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    data-testid={item.testId}
                    onChange={(e) => {
                      const nextChecked = e.target.checked;
                      setPreferredPresetId("");
                      setContext((prev) => ({ ...prev, [item.key]: nextChecked }));
                    }}
                  />
                  <span>{item.label}</span>
                </label>
              );
            })}
          </div>
        </section>
      </details>
      {/* Sticky Compact Mobile View Switcher (< 1100px standalone only) */}
      {!embedded && (
        <nav className="wt-kr-mobile-dock" data-testid="knob-mobile-dock" aria-label="移动端视图切换">
          <button
            type="button"
            aria-pressed={mobileTab === "catalog"}
            className={`wt-kr-mobile-tab${mobileTab === "catalog" ? " is-active" : ""}`}
            data-testid="knob-mobile-tab-catalog"
            onClick={() => setMobileTab("catalog")}
          >
            旋钮目录 ({filteredKnobs.length})
          </button>
          <button
            type="button"
            aria-pressed={mobileTab === "bag"}
            className={`wt-kr-mobile-tab${mobileTab === "bag" ? " is-active" : ""}`}
            data-testid="knob-mobile-tab-bag"
            onClick={() => setMobileTab("bag")}
          >
            已选配方与冲突 ({result.activeKnobs.length}
            {mobileBagIssueSuffix})
          </button>
        </nav>
      )}

      {/* Row 3: Wide Catalog (62%) + Sticky Recipe Bag (38%) */}
      <div
        className="wt-kr-workspace"
        data-testid="knob-workspace"
        data-mobile-tab={embedded ? undefined : mobileTab}
      >
        {/* Left Column: Wide Knob Catalog Explorer */}
        <section
          className="wt-kr-col wt-kr-explorer-col"
          data-testid="knob-explorer-col"
          aria-label="旋钮探索目录"
        >
          <div className="wt-kr-filter-panel">
            {/* Row 1: Search + EntryKind segmented + 仅看已选 + matched count */}
            <div className="wt-kr-filter-row1">
              <input
                type="search"
                aria-label="检索调优开关名称、JSON 路径或排障现象"
                className="wt-input wt-kr-search-input"
                data-testid="knob-search-input"
                placeholder="搜 HCCL_BUFFSIZE、weight_nz_mode、睡眠、static_kernel…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <div className="wt-segmented">
                {ENTRY_KIND_OPTIONS.map((opt) => {
                  const active = kindFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      className={`wt-seg-btn${active ? " is-active" : ""}`}
                      data-testid={`knob-kind-${opt.value}`}
                      onClick={() => setKindFilter(opt.value)}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-pressed={onlySelected}
                className={`wt-kr-only-selected-btn${onlySelected ? " is-active" : ""}`}
                data-testid="knob-only-selected-toggle"
                onClick={() => setOnlySelected((prev) => !prev)}
              >
                仅看已选 ({result.activeKnobs.length})
              </button>
              <span className="wt-kr-match-pill" data-testid="knob-match-count">
                {filteredKnobs.length} / {ASCEND_KNOB_CATALOG.length}
              </span>
              {hasActiveFilter && (
                <button
                  type="button"
                  className="wt-preset-btn"
                  data-testid="knob-reset-filters"
                  onClick={() => {
                    setGoalFilter("all");
                    setKindFilter("all");
                    setSearchQuery("");
                    setOnlySelected(false);
                  }}
                >
                  清除筛选
                </button>
              )}
            </div>

            {/* Row 2: 6 tuning-goal chips */}
            <div className="wt-filter-row">
              <button
                type="button"
                aria-pressed={goalFilter === "all"}
                className={`wt-filter-btn${goalFilter === "all" ? " is-active" : ""}`}
                data-testid="knob-goal-all"
                onClick={() => setGoalFilter("all")}
              >
                全部目标
              </button>
              {GOAL_KEYS.map((g) => {
                const active = goalFilter === g;
                return (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={active}
                    className={`wt-filter-btn${active ? " is-active" : ""}`}
                    data-testid={`knob-goal-${g}`}
                    onClick={() => setGoalFilter(active ? "all" : g)}
                  >
                    {KNOB_GOAL_LABELS[g]}
                  </button>
                );
              })}
            </div>
          </div>

          {focusedKnobIds.length > 0 && pinnedFocusedCount > 0 && (
            <div className="wt-kr-focus-banner" data-testid="knob-focus-banner">
              <span>已置顶关联的 {pinnedFocusedCount} 项聚焦旋钮</span>
              <button
                type="button"
                className="wt-preset-btn"
                data-testid="knob-clear-focus"
                onClick={() => setFocusedKnobIds([])}
              >
                清除置顶
              </button>
            </div>
          )}

          {visibleKnobs.length === 0 ? (
            <div className="wt-empty-state" data-testid="knob-empty-catalog">
              未匹配到符合当前目标、入口与关键词的昇腾开关，可点击「清除筛选」查看全部{" "}
              {ASCEND_KNOB_CATALOG.length} 项旋钮。
            </div>
          ) : (
            <div className="wt-kr-knob-list" data-testid="knob-catalog-list">
              {visibleKnobs.map((spec) => (
                <KnobCatalogCard
                  key={spec.id}
                  spec={spec}
                  version={context.version}
                  selectedValue={Object.hasOwn(selections, spec.id) ? selections[spec.id] : undefined}
                  isFocused={focusedKnobIdSet.has(spec.id)}
                  onToggleValue={handleToggleKnobValue}
                />
              ))}
            </div>
          )}

          {effectiveMode === "minimal" && filteredKnobs.length > MINIMAL_COLLAPSED_LIMIT && (
            <button
              type="button"
              className="wt-kr-expand-btn"
              data-testid="knob-minimal-expand-toggle"
              onClick={() => setMinimalExpanded((prev) => !prev)}
            >
              {minimalExpanded
                ? `收起至前 ${MINIMAL_COLLAPSED_LIMIT} 项开关`
                : `展开全部 ${filteredKnobs.length} 项开关`}
            </button>
          )}
        </section>

        {/* Right Sticky Recipe Bag: Verdict, Active Pills, Live Findings & Tabbed Export */}
        <section
          className="wt-kr-col wt-kr-radar-col"
          data-testid="knob-radar-col"
          aria-label="实时冲突雷达与启动命令生成"
        >
          <div className={`wt-kr-radar-summary ${radarSummaryCls}`} data-testid="knob-radar-summary">
            <div className="wt-kr-stat-pills">
              <span className="wt-stat-pill is-error" data-testid="knob-count-blocker">
                <SeverityGlyph severity="blocker" />
                <span>阻断 {result.blockers.length}</span>
              </span>
              <span className="wt-stat-pill is-rewrite" data-testid="knob-count-silent-reset">
                <SeverityGlyph severity="silent-reset" />
                <span>静默重置 {result.silentResets.length}</span>
              </span>
              <span className="wt-stat-pill is-warn" data-testid="knob-count-perf-trap">
                <SeverityGlyph severity="perf-trap" />
                <span>陷阱 {result.perfTraps.length}</span>
              </span>
              <span className="wt-stat-pill" data-testid="knob-count-synergy">
                <SeverityGlyph severity="synergy" />
                <span>协同 {result.synergies.length}</span>
              </span>
            </div>
            <div className="wt-kr-verdict-actions">
              {fixableIssueCount >= 2 && (
                <button
                  type="button"
                  className="wt-kr-fix-btn"
                  data-testid="knob-fix-all"
                  onClick={handleApplyAllFixes}
                >
                  一键收敛全部 {fixableIssueCount} 项冲突
                </button>
              )}
              {undoStack.length > 0 && (
                <button
                  type="button"
                  className="wt-undo-btn"
                  data-testid="knob-undo-fix"
                  onClick={handleUndoLastFix}
                >
                  撤销上次修复
                </button>
              )}
              <button
                type="button"
                className="wt-preset-btn"
                data-testid="knob-clear-selections"
                onClick={handleClearSelections}
              >
                清空
              </button>
            </div>
          </div>

          <div className="wt-kr-active-box" data-testid="knob-active-box">
            <div className="wt-section-head">
              <h3 className="wt-section-title">已选旋钮配方（{result.activeKnobs.length}）</h3>
              <span className="wt-section-meta">被规则静默覆写项会标出实际生效值</span>
            </div>
            {result.activeKnobs.length === 0 ? (
              <div className="wt-empty-state">
                当前未叠加额外旋钮；可从左侧点选候选值、顶部载入典型配方，或从配置体检带入原命令。
              </div>
            ) : (
              <div className="wt-kr-active-pills" data-testid="knob-active-pills">
                {result.activeKnobs.map((entry: ActiveKnobEntry) => {
                  const isOverridden = entry.effectiveValue !== undefined;
                  const isRetired = entry.lifecycle === "retired-trap";
                  return (
                    <span
                      key={entry.spec.id}
                      className={`wt-kr-active-pill${isOverridden ? " is-overridden" : ""}${isRetired ? " is-retired" : ""}`}
                      data-testid={`knob-active-pill-${entry.spec.id}`}
                    >
                      <span>{entry.spec.name}=</span>
                      {isOverridden ? (
                        <>
                          <del className="wt-kr-strike">{formatKnobValue(entry.value)}</del>
                          <span className="wt-kr-effective-val">
                            → {formatKnobValue(entry.effectiveValue!)}
                          </span>
                        </>
                      ) : (
                        <span>{formatKnobValue(entry.value)}</span>
                      )}
                      {isRetired && <span>(废弃剥离)</span>}
                      <button
                        type="button"
                        className="wt-kr-pill-remove"
                        aria-label={`移除 ${entry.spec.name}`}
                        data-testid={`knob-remove-${entry.spec.id}`}
                        onClick={() => handleRemoveKnob(entry.spec.id)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="wt-section" data-testid="knob-findings-section">
            <div className="wt-section-head">
              <h3 className="wt-section-title">实时互斥排雷与协同（{orderedFindings.length}）</h3>
              <button
                type="button"
                className="wt-ev-legend-trigger"
                aria-expanded={showEvidenceLegend}
                data-testid="knob-evidence-legend-toggle"
                onClick={() => setShowEvidenceLegend((prev) => !prev)}
              >
                [C/M/S/I] 证据等级 {showEvidenceLegend ? "▴" : "▾"}
              </button>
            </div>
            {showEvidenceLegend && (
              <div className="wt-ev-legend-bar" data-testid="knob-evidence-legend-bar" role="note">
                <span>
                  <strong>[C]</strong> 源码直读
                </span>
                <span>
                  <strong>[M]</strong> 真机实测
                </span>
                <span>
                  <strong>[S]</strong> 派生推算
                </span>
                <span>
                  <strong>[I]</strong> 证据不足待核
                </span>
              </div>
            )}
            {orderedFindings.length === 0 ? (
              <div className="wt-empty-state" data-testid="knob-findings-clean">
                当前拓扑与旋钮组合未触发已知启动阻断、静默重置或性能反噬陷阱。
              </div>
            ) : (
              <div className="wt-findings-list" data-testid="knob-findings-list">
                {orderedFindings.map((finding) => (
                  <KnobFindingCard
                    key={finding.id}
                    finding={finding}
                    context={context}
                    selections={selections}
                    onApplyFix={handleApplyFix}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="wt-kr-output-card" data-testid="knob-output-box">
            {baseCommandText && (
              <div className="wt-kr-export-mode-row" data-testid="knob-export-mode-bar">
                <div className="wt-segmented">
                  <button
                    type="button"
                    aria-pressed={exportMode === "merge"}
                    className={`wt-seg-btn${exportMode === "merge" ? " is-active" : ""}`}
                    data-testid="knob-export-mode-merge"
                    onClick={() => setExportMode("merge")}
                  >
                    基于原命令增量合并
                  </button>
                  <button
                    type="button"
                    aria-pressed={exportMode === "template"}
                    className={`wt-seg-btn${exportMode === "template" ? " is-active" : ""}`}
                    data-testid="knob-export-mode-template"
                    onClick={() => setExportMode("template")}
                  >
                    独立标准模板
                  </button>
                </div>
                <button
                  type="button"
                  className="wt-preset-btn"
                  data-testid="knob-detach-base-cmd"
                  onClick={() => {
                    setBaseCommandText(null);
                    setBaseExtractedKnobIds(new Set());
                  }}
                >
                  脱离原命令
                </button>
              </div>
            )}

            {mergedCommandResult?.usedFallbackTemplate && (
              <p className="wt-kr-replacement-hint" data-testid="knob-merge-fallback-notice" role="status">
                <strong>未识别到可增量合并的 vllm serve 语句：</strong>
                当前预览已退回独立标准模板，未保留原命令中的自定义参数，请核对原命令或切回配置体检。
              </p>
            )}

            <div className="wt-kr-export-head">
              <div className="wt-segmented" role="tablist" aria-label="导出预览格式切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={exportTab === "shell"}
                  className={`wt-seg-btn${exportTab === "shell" ? " is-active" : ""}`}
                  data-testid="knob-export-tab-shell"
                  onClick={() => setExportTab("shell")}
                >
                  启动命令
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={exportTab === "json"}
                  className={`wt-seg-btn${exportTab === "json" ? " is-active" : ""}`}
                  data-testid="knob-export-tab-json"
                  onClick={() => setExportTab("json")}
                >
                  additional_config JSON
                </button>
              </div>
              {doctorCrossCheck && (
                <span
                  className={`wt-stat-pill ${
                    doctorCrossCheck.errors.length > 0
                      ? "is-error"
                      : doctorCrossCheck.silentRewrites.length > 0
                        ? "is-warn"
                        : "is-pass"
                  }`}
                  data-testid="knob-doctor-recheck-badge"
                >
                  {doctorCrossCheck.errors.length > 0
                    ? `⚠ 体检复核 ${doctorCrossCheck.errors.length} 冲突`
                    : doctorCrossCheck.silentRewrites.length > 0
                      ? `✓ 0 阻断（${doctorCrossCheck.silentRewrites.length} 静默改写）`
                      : "✓ 体检复核通过（0 阻断）"}
                </span>
              )}
            </div>

            <div role="tabpanel" hidden={exportTab !== "shell"}>
              <pre className="wt-kr-code-pre" data-testid="knob-shell-preview">
                {effectiveShellCommand}
              </pre>
            </div>

            <div role="tabpanel" hidden={exportTab !== "json"}>
              {additionalConfigJson ? (
                <pre className="wt-kr-code-pre" data-testid="knob-json-preview">
                  {additionalConfigJson}
                </pre>
              ) : (
                <div className="wt-empty-state" data-testid="knob-json-empty">
                  当前配方未包含 additional_config JSON 键。
                </div>
              )}
            </div>

            <div className="wt-kr-export-footer">
              <div className="wt-kr-export-actions">
                <button
                  type="button"
                  className="wt-assistant-btn"
                  data-testid="knob-copy-cmd"
                  disabled={result.blockers.length > 0}
                  onClick={handleCopyCommand}
                >
                  {result.blockers.length > 0
                    ? `存在 ${result.blockers.length} 项阻断 · 请先修复`
                    : cmdCopied
                      ? "已复制 ✓"
                      : "复制命令"}
                </button>
                {additionalConfigJson && (
                  <button
                    type="button"
                    className="wt-preset-btn"
                    data-testid="knob-copy-json"
                    disabled={result.blockers.length > 0}
                    onClick={handleCopyJson}
                  >
                    {result.blockers.length > 0
                      ? "修复阻断后可复制 JSON"
                      : jsonCopied
                        ? "已复制 JSON ✓"
                        : "复制 JSON"}
                  </button>
                )}
                {!embedded && (
                  <>
                    <button
                      type="button"
                      className="wt-preset-btn"
                      data-testid="knob-send-to-doctor"
                      onClick={handleSendToDoctor}
                    >
                      送去检查命令 →
                    </button>
                    <button
                      type="button"
                      className="wt-preset-btn"
                      data-testid="knob-send-to-calculator"
                      onClick={handleSendToCalculator}
                    >
                      送去 ① 算容量 →
                    </button>
                  </>
                )}
                {embedded && assistant && (
                  <button
                    type="button"
                    className="wt-preset-btn"
                    data-testid="knob-ask-assistant"
                    onClick={handleAskAssistant}
                  >
                    问知识库助手
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export function WikiKnobRadarBlock({ spec }: { spec: WikiToolSpec }) {
  const mode = spec.mode === "minimal" || spec.mode === "full" ? spec.mode : "minimal";
  return (
    <AscendKnobRadarView
      mode={mode}
      title={spec.title}
      summary={spec.summary}
      initialPresetId={spec.preset}
      embedded
    />
  );
}
