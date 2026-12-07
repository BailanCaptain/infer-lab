import { Zap } from "lucide-react";
import { type CSSProperties, Fragment, useEffect, useMemo, useRef, useState } from "react";
import { sourceUrl } from "../../content/wiki/index";
import { parseRepoRef } from "../../content/wiki/schema";
import {
  LEGACY_BASELINE_BADGE_TEXT,
  type ResolvedToolDeepLink,
  resolveToolDeepLink,
} from "../../content/wiki/toolDeeplinks";
import { inferEffectiveSpeculativeMethod } from "../../sim/doctor/cliParser";
import { analyzeParams, fmtBytes, fmtCount } from "../../sim/modelspec/analyze";
import {
  ASCEND_CALC_CARDS,
  type AscendCalcCardId,
  buildCurrentPlanCliHint,
  type CalcEvidenceLevel,
  type ColocatedAutoFixResult,
  DEFAULT_GPU_MEMORY_UTILIZATION,
  DEFAULT_MAX_NUM_BATCHED_TOKENS,
  DEFAULT_MAX_NUM_SEQS,
  type DeployPlanInput,
  type DeployPlanReport,
  evaluateDeployPlan,
  extractDoctorModelTraitsFromSpec,
  GIB,
  getCardMaxRanksPerNode,
  getSmartColocatedStarterDefaults,
  type KvCacheDtype,
  MIB,
  type RooflineAnalysis,
  solveMinimalViableColocatedPlan,
  WAVE4_DEMO_PRESETS,
  type Wave3ModelGateResult,
  type Wave4ArchitectureSummary,
  type Wave4DemoPreset,
  type WeightPrecision,
} from "../../sim/modelspec/deployCalculator";
import {
  EXTENDED_MODEL_PRESETS,
  parseDraftModelConfigJson,
  parseQuantModelDescription,
  type QuickModelSkeletonInput,
  type ResolvedModelSource,
  resolveEstimatedSkeletonFromPath,
  resolveModelFromHfConfigJson,
  resolveModelFromPreset,
  resolveModelFromQuickSkeleton,
} from "../../sim/modelspec/modelResolution";
import {
  applyPdPoolPatch,
  buildPdServeCliCommands,
  evaluatePdDeployPlan,
  getSmartPdStarterDefaults,
  type PoolDeployInput,
  sanitizePoolDeployInput,
  solveMinimalViablePdPlan,
} from "../../sim/modelspec/pdDeployCalculator";
import { MODEL_PRESETS } from "../../sim/modelspec/presets";
import {
  type ImportedSingleScript,
  importDeployScripts,
  type SupportedPdConnector,
} from "../../sim/modelspec/scriptImporter";
import {
  type LogReconciliationReport,
  parseAscendStartupLog,
  type ReconciliationItemStatus,
  reconcileStartupLog,
  SAMPLE_ASCEND_STARTUP_LOGS,
  type SampleStartupLogTemplate,
} from "../../sim/modelspec/startupLogParser";
import {
  type AscendTargetVersion,
  type CudaGraphMode,
  isAscendTargetVersion,
  isV034OrMain,
  type RuleVersion,
} from "../../sim/rules/types";
import {
  buildHardwareDeployHrefV2,
  buildOverlayV2FromPdReport,
  buildOverlayV2FromSinglePlan,
  type DeployOverlayModelKey,
  MAX_DEPLOY_OVERLAY_RANKS,
} from "../model/hardwareDeployOverlay";
import { useOptionalWikiAssistant } from "../wiki/assistant-context";
import { PdDeployPanel } from "./calc/PdDeployPanel";
import {
  SAMPLE_DEPLOY_SCRIPTS,
  ScriptImportPanel,
  type ScriptSampleKind,
  type WeightTierMode,
} from "./calc/ScriptImportPanel";
import { WeightAnatomyCard, WeightBoundaryNotices } from "./calc/WeightAnatomyCard";
import { ToolDeepLinkChip } from "./ToolDeepLinkChip";
import { sharedWorkbenchEnvStore } from "./workbenchContext";
import {
  buildCalculatorQueryParams,
  buildDeployViewChatAnalysis,
  buildDeployViewSharedParams,
  type CalculatorQueryOverrides,
  cardIdToHardwareFamily,
  copyTextToClipboard,
  type DeployCalculatorHandoffState,
  type DeployChatAnalysisPayload,
  evaluateCalculatorModelGate,
  parseCalculatorQueryParams,
  parseCustomModelParam,
  sanitizeDiagnosticText,
  serializeCustomModelForShare,
  stripDiagnosticControlAndInvisibleChars,
  stripTerminalControlSequences,
  workbenchHandoffStore,
} from "./workbenchHandoff";

export {
  buildDeployViewChatAnalysis,
  buildDeployViewSharedParams,
  type DeployCalculatorHandoffState,
  evaluateCalculatorModelGate,
  parseCustomModelParam,
  serializeCustomModelForShare,
};

const DEFAULT_MAX_MODEL_LEN = 32768;
const DEFAULT_PREFILL_TOKENS = 512;
const DEFAULT_DECODE_BATCH_SIZE = 16;
const DEFAULT_DECODE_CONTEXT_LEN = 4096;

const CALCULATOR_SHARE_QUERY_KEYS = [
  "topology",
  "panel",
  "preset",
  "modelName",
  "customModel",
  "card",
  "precision",
  "actDtype",
  "kv",
  "nz",
  "tp",
  "pp",
  "dp",
  "dpLocal",
  "pcp",
  "dcp",
  "ep",
  "sharedEpDp",
  "eplb",
  "eplbRedundant",
  "u",
  "bs",
  "specTokens",
  "specConfig",
  "maxLen",
  "allowLongLen",
  "hcclBuff",
  "batchTokens",
  "maxSeqs",
  "cudagraph",
  "eager",
  "v2",
  "prefill",
  "decodeBatch",
  "decodeCtx",
  "version",
] as const;

function normalizeCalcInt(value: number, min: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  return rounded >= min ? rounded : Math.max(min, fallback);
}

export function parseV2ModelRunnerParam(params?: URLSearchParams): boolean | undefined {
  const raw = params?.get("v2")?.trim().toLowerCase();
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return undefined;
}

function getCalculatorQuerySignature(params?: URLSearchParams): string {
  if (!params) return "";
  const pairs: string[] = [];
  for (const key of CALCULATOR_SHARE_QUERY_KEYS) {
    const value = params.get(key);
    if (value !== null) {
      pairs.push(`${key}=${value}`);
    }
  }
  return pairs.join("&");
}

export function hasAdvancedQueryOverrides(
  q: CalculatorQueryOverrides,
  useV2ModelRunner?: boolean | undefined,
): boolean {
  const defaultCg: CudaGraphMode = (q.cardId ?? "a2-64g") === "310p-24g" ? "NONE" : "PIECEWISE";
  return Boolean(
    (q.ppSize !== undefined && q.ppSize !== 1) ||
      (q.dpSize !== undefined && q.dpSize !== 1) ||
      (q.dpLocalSize !== undefined && q.dpLocalSize !== (q.dpSize ?? 1)) ||
      (q.pcpSize !== undefined && q.pcpSize !== 1) ||
      (q.dcpSize !== undefined && q.dcpSize !== 1) ||
      (q.kvCacheDtype !== undefined && q.kvCacheDtype !== "auto") ||
      q.activationDtype !== undefined ||
      (q.numSpecTokens !== undefined && q.numSpecTokens > 0) ||
      q.speculativeConfig !== undefined ||
      q.autoMaxModelLen !== undefined ||
      q.enableSharedExpertDp === true ||
      q.enableEplb === true ||
      (q.numRedundantExperts !== undefined && q.numRedundantExperts > 0) ||
      q.allowLongMaxModelLen === true ||
      q.hcclBuffsizeMiB !== undefined ||
      (q.weightNzMode !== undefined && q.weightNzMode !== 1) ||
      (q.cudagraphMode !== undefined && q.cudagraphMode !== defaultCg) ||
      (q.enforceEager === true && defaultCg !== "NONE") ||
      useV2ModelRunner !== undefined ||
      (q.maxNumBatchedTokens !== undefined && q.maxNumBatchedTokens !== DEFAULT_MAX_NUM_BATCHED_TOKENS) ||
      (q.maxNumSeqs !== undefined && q.maxNumSeqs !== DEFAULT_MAX_NUM_SEQS) ||
      (q.prefillTokens !== undefined && q.prefillTokens !== DEFAULT_PREFILL_TOKENS) ||
      (q.decodeBatchSize !== undefined && q.decodeBatchSize !== DEFAULT_DECODE_BATCH_SIZE) ||
      (q.decodeContextLen !== undefined && q.decodeContextLen !== DEFAULT_DECODE_CONTEXT_LEN) ||
      (q.version !== undefined && q.version !== "v0.30.0"),
  );
}

function hasNonPanelCalculatorParams(
  q: CalculatorQueryOverrides,
  customModel: string | null,
  useV2ModelRunner?: boolean | undefined,
): boolean {
  if (customModel !== null || useV2ModelRunner !== undefined) return true;
  return Object.entries(q).some(
    ([key, value]) => key !== "subMode" && key !== "topology" && value !== undefined,
  );
}

export interface DeployCalculatorViewProps {
  mode?: "quick-screen" | "minimal" | "full" | undefined;
  title?: string | undefined;
  summary?: string | undefined;
  initialModel?: string | undefined;
  embedded?: boolean | undefined;
  searchParams?: URLSearchParams | undefined;
  locationKey?: string | undefined;
  onUpdateSearchParams?: ((params: URLSearchParams, options?: { replace?: boolean }) => void) | undefined;
  onClearCalculatorShareParams?:
    | ((subMode: "static" | "script" | "reconcile", pushHistory?: boolean) => void)
    | undefined;
  onNavigateToDoctor?: (() => void) | undefined;
}

const PRECISION_OPTIONS: readonly { value: WeightPrecision; label: string }[] = [
  { value: "bf16", label: "BF16（2 B/param）" },
  { value: "fp16", label: "FP16（2 B/param）" },
  { value: "w8a8", label: "W8A8（静态 INT8）" },
  { value: "w8a8_dynamic", label: "W8A8_DYNAMIC（动态 INT8）" },
  { value: "w4a8", label: "W4A8（INT4 权 / INT8 激）" },
  { value: "fp8_block", label: "FP8_BLOCK（原生分块 FP8）" },
  { value: "w8a8sc_310p", label: "W8A8SC（310P 专用稀疏）" },
];

const CUDAGRAPH_OPTIONS: readonly { value: CudaGraphMode; label: string }[] = [
  { value: "PIECEWISE", label: "PIECEWISE（分段图 · 默认）" },
  { value: "FULL_DECODE_ONLY", label: "FULL_DECODE_ONLY（仅解码全图）" },
  { value: "FULL_AND_PIECEWISE", label: "FULL_AND_PIECEWISE（混合）" },
  { value: "FULL", label: "FULL（整图）" },
  { value: "NONE", label: "NONE（纯 Eager 不录图）" },
];

const DEFAULT_WAVE4_MLA_JSON = JSON.stringify(WAVE4_DEMO_PRESETS[0]!.config, null, 2);

const WAVE4_WIKI_FALLBACK: Record<string, { id: string; label?: string }> = {
  kda: { id: "linear-attention", label: "KDA（线性注意力）" },
  "attention-variants": { id: "sparse-attention", label: "注意力变体与稀疏注意力" },
};

function resolveSafeDeepLink(
  pageId: string,
  opts?: { anchor?: string | undefined; label?: string | undefined },
): ResolvedToolDeepLink {
  try {
    return resolveToolDeepLink(pageId, opts);
  } catch {
    const mapped = WAVE4_WIKI_FALLBACK[pageId];
    if (mapped) {
      try {
        return resolveToolDeepLink(mapped.id, {
          anchor: opts?.anchor,
          label: opts?.label ?? mapped.label,
        });
      } catch {
        // fall through to honest static fallback
      }
    }
    return {
      pageId,
      canonicalId: pageId,
      href: `#/wiki/${pageId}`,
      label: opts?.label ?? pageId,
      verified: [],
      isV030Verified: false,
      isLegacyBaseline: true,
      badgeText: LEGACY_BASELINE_BADGE_TEXT,
    };
  }
}

function matchWave4ByToken(token?: string): Wave4DemoPreset | undefined {
  if (!token) return undefined;
  const norm = token.trim().toLowerCase();
  const alnum = norm.replace(/[^a-z0-9]/g, "");
  return WAVE4_DEMO_PRESETS.find(
    (d) =>
      d.id.toLowerCase() === norm ||
      d.id.toLowerCase().replace(/[^a-z0-9]/g, "") === alnum ||
      d.shortLabel.toLowerCase().replace(/[^a-z0-9]/g, "") === alnum,
  );
}

function matchInitialPresetId(initialModel?: string): string {
  if (!initialModel) return "qwen3-8b";
  const norm = initialModel
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const hit = MODEL_PRESETS.find(
    (p) =>
      p.id.toLowerCase().replace(/[^a-z0-9]/g, "") === norm ||
      p.name.toLowerCase().replace(/[^a-z0-9]/g, "") === norm,
  );
  return hit ? hit.id : "qwen3-8b";
}

function fmtGiB(bytes: number): string {
  return `${(bytes / GIB).toFixed(2)} GiB`;
}

function fmtGiBRange(lowBytes: number, highBytes: number): string {
  if (Math.abs(highBytes - lowBytes) < 1024 * 1024) return fmtGiB(lowBytes);
  return `[${(lowBytes / GIB).toFixed(2)}, ${(highBytes / GIB).toFixed(2)}] GiB`;
}

const EVIDENCE_META: Record<CalcEvidenceLevel, { tag: string; color: string; bg: string }> = {
  C: { tag: "[C] 源码实证", color: "var(--color-kv-ink)", bg: "var(--color-kv-soft)" },
  D: { tag: "[D] 公式推导", color: "var(--color-token-ink)", bg: "var(--color-token-soft)" },
  I: { tag: "[I] 工程区间", color: "var(--color-weight-ink)", bg: "var(--color-weight-soft)" },
};

const RECON_STATUS_META: Record<
  ReconciliationItemStatus,
  { label: string; color: string; bg: string; border: string }
> = {
  "within-interval": {
    label: "区间内吻合",
    color: "var(--color-token-ink)",
    bg: "var(--color-token-soft)",
    border: "color-mix(in srgb, var(--color-token) 40%, var(--color-line))",
  },
  "above-interval": {
    label: "高于预测上界",
    color: "var(--color-weight-ink)",
    bg: "var(--color-weight-soft)",
    border: "color-mix(in srgb, var(--color-weight) 45%, var(--color-line))",
  },
  "below-interval": {
    label: "低于预测下界",
    color: "var(--color-kv-ink)",
    bg: "var(--color-kv-soft)",
    border: "color-mix(in srgb, var(--color-kv) 40%, var(--color-line))",
  },
  "oom-risk": {
    label: "OOM 风险",
    color: "var(--color-danger-ink)",
    bg: "var(--color-danger-soft)",
    border: "color-mix(in srgb, var(--color-danger) 48%, var(--color-line))",
  },
  missing: {
    label: "日志未提供",
    color: "var(--color-ink-muted)",
    bg: "var(--color-surface-sunken)",
    border: "var(--color-line)",
  },
};

function SourceRefList({ sources }: { sources: readonly string[] }) {
  if (sources.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
      {sources.map((src) => {
        if (src.startsWith("wiki:")) {
          const id = src.slice(5);
          return <ToolDeepLinkChip key={src} link={resolveSafeDeepLink(id)} />;
        }
        const repoRef = parseRepoRef(src);
        const href = repoRef ? sourceUrl(repoRef) : src.startsWith("http") ? src : null;
        if (href) {
          return (
            <a
              key={src}
              href={href}
              target="_blank"
              rel="noreferrer"
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 12,
                color: "var(--color-kv)",
                background: "var(--color-surface)",
                border: "1px solid var(--color-line)",
                borderRadius: 999,
                padding: "2px 8px",
                textDecoration: "none",
              }}
            >
              {src} ↗
            </a>
          );
        }
        return (
          <code
            key={src}
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 12,
              color: "var(--color-ink-muted)",
              background: "var(--color-surface-sunken)",
              borderRadius: 6,
              padding: "2px 6px",
            }}
          >
            {src}
          </code>
        );
      })}
    </div>
  );
}

function Wave4ArchActiveBanner({
  arch,
  tpSize,
  maxNumSeqs,
}: {
  arch: Wave4ArchitectureSummary;
  tpSize: number;
  maxNumSeqs: number;
}) {
  if (arch.activeFeatures.length === 0) return null;
  const wikiIds = new Set<string>();
  if (arch.hasMla) wikiIds.add("mla");
  if (arch.hasCsa2) wikiIds.add("sparse-attention");
  if (arch.hasKda) wikiIds.add("linear-attention");
  if (arch.hasEngram) wikiIds.add("engram-conditional-memory");
  wikiIds.add("kv-cache-spec");

  return (
    <div
      className="wt-calc-wave4-banner"
      data-testid="wave4-arch-active"
      role="status"
      style={{
        padding: "14px 16px",
        borderRadius: "var(--radius-card)",
        border: "1.5px solid color-mix(in srgb, var(--color-token) 58%, var(--color-line))",
        background: "color-mix(in srgb, var(--color-token-soft) 68%, var(--color-surface-elevated))",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <span
          style={{
            padding: "3px 10px",
            borderRadius: 999,
            background: "var(--color-token)",
            color: "var(--color-ink-inverse)",
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          异构架构专属账本已激活 · 检测到 {arch.activeFeatures.join(" / ")}
        </span>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 5,
          fontSize: 13.5,
          color: "var(--color-ink)",
          lineHeight: 1.6,
        }}
      >
        {arch.mla && (
          <div>
            <strong>MLA 潜向量压缩与 TP/DCP 守恒：</strong>
            单层潜向量 ({arch.mla.kvLoraRank} + {arch.mla.qkRopeHeadDim}) 维 →{" "}
            <code style={{ fontFamily: "var(--font-mono)" }}>
              {arch.mla.latentBytesPerTokenPerLayer} B/tok/层
            </code>
            （较等效 MHA 压缩 <strong>{arch.mla.compressionRatio.toFixed(1)}×</strong>）。因单潜向量头（
            <code>num_kv_heads_effective=1</code>）无法被 TP={tpSize} 切分，每张 TP 卡均全量复制潜向量，
            {arch.mla.dcpSize > 1
              ? `已通过 DCP=${arch.mla.dcpSize} 沿序列轴分摊为 1/${arch.mla.dcpSize}`
              : "仅开启 DCP > 1 可沿序列轴切分"}
            ；Decode 矩阵吸收（<code>mlapo</code>）显著抬升注意力算术强度。
          </div>
        )}

        {arch.csa2 && (
          <div>
            <strong>CSA2 / DSA 稀疏索引器：</strong>
            除主 KV/潜向量外，每层每 token 额外存储{" "}
            <code style={{ fontFamily: "var(--font-mono)" }}>{arch.csa2.indexerBytesPerTokenPerLayer} B</code>{" "}
            稀疏索引器缓存（<code>index_head_dim={arch.csa2.indexHeadDim}</code>,{" "}
            <code>index_n_heads={arch.csa2.indexNumHeads}</code>），Decode 主 KV 读取从全上下文骤降至{" "}
            <strong>top-{arch.csa2.indexTopk}</strong>（有效读取{" "}
            <code>{arch.csa2.effectiveDecodeContextLen}</code> tok，综合读取压缩约{" "}
            <strong>{arch.csa2.decodeBandwidthSavingsRatio.toFixed(1)}×</strong>）。
          </div>
        )}

        {arch.kda && (
          <div>
            <strong>KDA / 线性注意力混合栈：</strong>共 {arch.kda.linearLayerCount} 层线性注意力 +{" "}
            {arch.kda.fullAttnLayerCount} 层全注意力。线性层采用{" "}
            <strong>O(1) 固定递推状态 S + 短卷积态</strong>（每并发序列{" "}
            <code style={{ fontFamily: "var(--font-mono)" }}>
              {(arch.kda.perSeqFixedLinearStateBytes / MIB).toFixed(2)} MiB/seq
            </code>
            ，按 <code>max_num_seqs={maxNumSeqs}</code> 预留{" "}
            <strong>{fmtGiB(arch.kda.totalFixedLinearStateBytes)}</strong>，与上下文长度无关）；仅{" "}
            {arch.kda.fullAttnLayerCount} 层全注意力消耗按 token 分页 KV（
            <code style={{ fontFamily: "var(--font-mono)" }}>
              {fmtBytes(arch.kda.perTokenPagedKvBytes)}/tok
            </code>
            ）。
          </div>
        )}

        {arch.engram && (
          <div>
            <strong>Engram 条件记忆（{arch.engram.layerCount} 层）：</strong>
            {arch.engram.dpSharedMemory && !arch.engram.cpuOffload ? (
              <>
                配置校验冲突（<code>dp_shared_memory=true</code> 但 <code>cpu_offload=false</code>
                ，启动期将抛 <code>ValueError</code> 阻断）：未卸载时词表按{" "}
                <code>ETP={arch.engram.etpSize}</code> 计单卡常驻 HBM{" "}
                <strong>{fmtGiB(arch.engram.npuWeightBytesPerRank)}</strong>（Host DRAM <strong>0 B</strong>
                ）。
              </>
            ) : arch.engram.cpuOffload && arch.engram.dpSharedMemory ? (
              <>
                已启用 <code>engram_dp_shared_memory=true</code>（Host DRAM / <code>/dev/shm</code>{" "}
                卸载共享）：单卡 NPU 权重 HBM 占用 <strong>0 B</strong>，单节点需预留{" "}
                <strong>{fmtGiB(arch.engram.hostDramBytesPerNode)}</strong> Host DRAM，Stage 5 中{" "}
                <code>edp</code> 走 Gloo 通信不占 HCCL 显存。
              </>
            ) : arch.engram.cpuOffload ? (
              <>
                已启用 <code>engram_cpu_offload=true</code>、<code>dp_shared_memory=false</code>
                （进程私有 Host DRAM 卸载）：单卡 NPU 权重 HBM 占用 <strong>0 B</strong>，单节点需预留{" "}
                <strong>{fmtGiB(arch.engram.hostDramBytesPerNode)}</strong> Host DRAM（按{" "}
                <code>ETP={arch.engram.etpSize}</code> 切分）。
              </>
            ) : (
              <>
                <code>engram_cpu_offload=false</code>（NPU HBM 常驻）：按{" "}
                <code>ETP={arch.engram.etpSize}</code> 切分，单卡常驻权重增加{" "}
                <strong>{fmtGiB(arch.engram.npuWeightBytesPerRank)}</strong>，并已纳入 Stage 5 HCCL{" "}
                <code>etp/edp</code> 域核算。
              </>
            )}
          </div>
        )}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {Array.from(wikiIds).map((id) => (
          <ToolDeepLinkChip key={id} link={resolveSafeDeepLink(id)} />
        ))}
      </div>
    </div>
  );
}

function Wave3InterceptCard({
  gate,
  onReset,
}: {
  gate: Extract<Wave3ModelGateResult, { ok: true; supportedInWave3: false }>;
  onReset: () => void;
}) {
  const deepLink = resolveSafeDeepLink(gate.targetWikiId);
  return (
    <div
      className="wt-calc-intercept"
      data-testid="wave3-arch-intercept"
      role="alert"
      style={{
        padding: "16px 18px",
        borderRadius: "var(--radius-card)",
        border: "1.5px solid color-mix(in srgb, var(--color-weight) 65%, var(--color-line))",
        background: "color-mix(in srgb, var(--color-weight-soft) 72%, var(--color-surface-elevated))",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <span
          style={{
            padding: "3px 10px",
            borderRadius: 999,
            background: "var(--color-weight)",
            color: "var(--color-ink-inverse)",
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          特殊架构边界拦截 · {gate.blockedFeature}
        </span>
        <code
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 13,
            color: "var(--color-ink)",
            background: "var(--color-surface-elevated)",
            padding: "2px 8px",
            borderRadius: 6,
            border: "1px solid var(--color-line)",
          }}
        >
          model_type={gate.modelType} · 命中: {gate.blockedFeatures.join(" / ")}
        </code>
      </div>
      <p style={{ margin: 0, fontSize: 14, color: "var(--color-ink)", lineHeight: 1.65 }}>{gate.reason}</p>
      <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: "var(--color-warning)" }}>
        说明：当前模型包含尚未内置专属公式的结构，拒绝套用标准 GQA 公式输出失真估算，请先对照对应原理页核验。
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <ToolDeepLinkChip link={deepLink} />
        <button type="button" className="wt-preset-btn" onClick={onReset}>
          切回 Qwen3-8B 标准示例
        </button>
      </div>
    </div>
  );
}

function HbmStackedBar({ plan, compact = false }: { plan: DeployPlanReport; compact?: boolean }) {
  const total = Math.max(1, plan.totalHbmBytes);
  const wBytes = plan.stages[2].pointEstimateBytes;
  const actBytes = plan.stages[3].pointEstimateBytes;
  const nonTorchBytes = plan.stages[4].pointEstimateBytes;
  const kvBytes = plan.stages[5].pointEstimateBytes;
  const aclBytes = plan.stages[6].pointEstimateBytes;
  const uPct = Math.min(100, (plan.requestedBytes / total) * 100);
  const segs = [
    { id: "w", label: "权重", bytes: wBytes, color: "var(--color-weight)" },
    { id: "act", label: "试跑激活峰值", bytes: actBytes, color: "var(--color-accent)" },
    { id: "nt", label: "非 Torch / HCCL", bytes: nonTorchBytes, color: "var(--color-comm)" },
    { id: "kv", label: "可用 KV 池", bytes: kvBytes, color: "var(--color-kv)" },
  ];
  const usedInBudget = wBytes + actBytes + nonTorchBytes + kvBytes;
  const overflow = usedInBudget > plan.requestedBytes;
  const headOverflow = aclBytes > plan.unbudgetedHeadroomBytes;

  return (
    <div
      className="wt-calc-hbm-bar"
      style={{
        padding: compact ? "10px 12px" : "14px 16px",
        borderRadius: "var(--radius-card)",
        border: "1px solid var(--color-line)",
        background: "var(--color-surface-elevated)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 6,
          fontSize: 13.5,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <strong>
          单卡 HBM {plan.card.hbmGiB} GiB 账目拆解（u = {plan.inputSummary.gpuMemoryUtilization.toFixed(2)} →
          预算 {fmtGiB(plan.requestedBytes)} ｜ 预算外 1−u 余量 {fmtGiB(plan.unbudgetedHeadroomBytes)}）
        </strong>
        <span
          style={{
            color: overflow || headOverflow ? "var(--color-danger)" : "var(--color-token)",
            fontWeight: 600,
          }}
        >
          {overflow ? "预算内超额（OOM）" : headOverflow ? "录图穿透 1−u 余量" : "7 级账目闭环"}
        </span>
      </div>
      <div
        style={{
          position: "relative",
          display: "flex",
          height: compact ? 22 : 28,
          borderRadius: 8,
          overflow: "hidden",
          background: "var(--color-surface-sunken)",
          border: "1px solid var(--color-line)",
        }}
      >
        {segs.map((s) => {
          const pct = Math.min(100, Math.max(0, (s.bytes / total) * 100));
          if (pct <= 0.2) return null;
          return (
            <div
              key={s.id}
              title={`${s.label}: ${fmtGiB(s.bytes)}`}
              style={{
                width: `${pct}%`,
                background: s.color,
                transition: "width 180ms ease",
              }}
            />
          );
        })}
        <div
          title={`Stage 7 ACLGraph + 150 MiB 裕度: ${fmtGiB(aclBytes)}（由 1−u 余量支付）`}
          style={{
            position: "absolute",
            left: `${uPct}%`,
            top: 0,
            bottom: 0,
            width: `${Math.min(100 - uPct, (aclBytes / total) * 100)}%`,
            background: headOverflow
              ? "var(--color-danger)"
              : "repeating-linear-gradient(45deg, var(--color-token), var(--color-token) 4px, var(--color-token-soft) 4px, var(--color-token-soft) 8px)",
          }}
        />
        <div
          title={`requested_memory = M_total × u (${fmtGiB(plan.requestedBytes)})`}
          style={{
            position: "absolute",
            left: `${uPct}%`,
            top: 0,
            bottom: 0,
            width: 2,
            background: "var(--color-ink)",
          }}
        />
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "6px 14px",
          fontSize: 13.5,
          color: "var(--color-ink-muted)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {segs.map((s) => (
          <span key={s.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: "inline-block" }}
            />
            <span>
              {s.label} <strong style={{ color: "var(--color-ink)" }}>{fmtGiB(s.bytes)}</strong>
            </span>
          </span>
        ))}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              background: headOverflow ? "var(--color-danger)" : "var(--color-token)",
              display: "inline-block",
            }}
          />
          <span>
            Stage 7 录图+150M <strong style={{ color: "var(--color-ink)" }}>{fmtGiB(aclBytes)}</strong> / 1−u{" "}
            {fmtGiB(plan.unbudgetedHeadroomBytes)}
          </span>
        </span>
      </div>
    </div>
  );
}

function RooflineSvgChart({ roofline, compact = false }: { roofline: RooflineAnalysis; compact?: boolean }) {
  const width = compact ? 540 : 680;
  const height = compact ? 235 : 275;
  const padL = 62;
  const padR = 24;
  const padT = 26;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const hasSplitRoof = Math.abs(roofline.prefillPeakComputeTflops - roofline.decodePeakComputeTflops) > 1e-6;
  const minX = 1;
  const maxX = Math.max(
    1024,
    Math.ceil(
      Math.max(
        roofline.prefillIntensityFlopsPerByte,
        roofline.prefillRidgePointFlopsPerByte,
        roofline.decodeRidgePointFlopsPerByte,
      ) * 2.2,
    ),
  );
  const minY = 1;
  const maxY = Math.max(roofline.maxPeakComputeTflops * 1.45, 64);
  const logX = (v: number) =>
    padL +
    ((Math.log10(Math.max(minX, v)) - Math.log10(minX)) / (Math.log10(maxX) - Math.log10(minX))) * plotW;
  const logY = (v: number) =>
    padT +
    plotH -
    ((Math.log10(Math.max(minY, v)) - Math.log10(minY)) / (Math.log10(maxY) - Math.log10(minY))) * plotH;

  const decodeSlopeMinY = Math.min(
    roofline.decodePeakComputeTflops,
    (minX * roofline.hbmBandwidthGBs) / 1000,
  );
  const ridgeX = logX(roofline.decodeRidgePointFlopsPerByte);
  const ridgeY = logY(roofline.decodePeakComputeTflops);
  const roofPath = `M ${logX(minX)} ${logY(decodeSlopeMinY)} L ${ridgeX} ${ridgeY} L ${logX(maxX)} ${ridgeY}`;

  const prefillSlopeMinY = Math.min(
    roofline.prefillPeakComputeTflops,
    (minX * roofline.hbmBandwidthGBs) / 1000,
  );
  const prefillRidgeX = logX(roofline.prefillRidgePointFlopsPerByte);
  const prefillRidgeY = logY(roofline.prefillPeakComputeTflops);
  const prefillRoofPath = `M ${logX(minX)} ${logY(prefillSlopeMinY)} L ${prefillRidgeX} ${prefillRidgeY} L ${logX(maxX)} ${prefillRidgeY}`;

  const ridgeLabelOnLeft = Math.min(ridgeX, prefillRidgeX) > padL + 165;
  const ridgeLabelX = ridgeLabelOnLeft ? ridgeX - 6 : ridgeX + 6;
  const ridgeLabelAnchor = ridgeLabelOnLeft ? "end" : "start";
  const ridgeLabelY = padT + plotH - 10;
  const prefillRidgeLabelX = ridgeLabelOnLeft ? prefillRidgeX - 6 : prefillRidgeX + 6;
  const prefillRidgeLabelY = padT + plotH - 28;
  const prefillPeakHigher = roofline.prefillPeakComputeTflops > roofline.decodePeakComputeTflops;
  const prefillPeakLabelY = prefillPeakHigher
    ? Math.max(16, prefillRidgeY - 8)
    : Math.min(padT + plotH - 42, prefillRidgeY + 15);
  const decodePeakLabelY = hasSplitRoof
    ? prefillPeakHigher
      ? Math.min(padT + plotH - 42, ridgeY + 15)
      : Math.max(16, ridgeY - 8)
    : Math.max(14, ridgeY - 11);
  const shortDecodePrecision =
    roofline.computePrecisionLabel.split("（")[0] ?? roofline.computePrecisionLabel;

  const points = [
    {
      id: "kv",
      label: `Decode KV (${roofline.decodeKvAttnIntensityFlopsPerByte.toFixed(1)})`,
      xVal: roofline.decodeKvAttnIntensityFlopsPerByte,
      yVal: roofline.decodeKvAttnAchievedTflops,
      color: "var(--color-kv)",
      dy: -12,
    },
    {
      id: "dec",
      label: `Decode GEMM (${roofline.decodeLinearIntensityFlopsPerByte.toFixed(1)})`,
      xVal: roofline.decodeLinearIntensityFlopsPerByte,
      yVal: roofline.decodeLinearAchievedTflops,
      color: "var(--color-weight)",
      dy: 20,
    },
    {
      id: "pre",
      label: `Prefill (${roofline.prefillIntensityFlopsPerByte.toFixed(0)})`,
      xVal: roofline.prefillIntensityFlopsPerByte,
      yVal: roofline.prefillAchievedTflops,
      color: "var(--color-token)",
      dy: -11,
    },
  ];
  const xTicks = [1, 4, 16, 64, 256, 1024].filter((t) => t <= maxX);

  return (
    <div className="wt-calc-roofline-chart" style={{ width: "100%", overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={
          hasSplitRoof
            ? `Roofline 对照图：Prefill 脊点 ${roofline.prefillRidgePointFlopsPerByte.toFixed(1)} FLOP/B，Decode 脊点 ${roofline.decodeRidgePointFlopsPerByte.toFixed(1)} FLOP/B`
            : `Roofline 对照图：脊点 ${roofline.ridgePointFlopsPerByte.toFixed(1)} FLOP/B`
        }
        style={{
          display: "block",
          maxWidth: width,
          height: "auto",
          background: "transparent",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {xTicks.map((t) => (
          <g key={t}>
            <line
              x1={logX(t)}
              x2={logX(t)}
              y1={padT}
              y2={padT + plotH}
              stroke="var(--color-line)"
              strokeDasharray="3 4"
            />
            <text
              x={logX(t)}
              y={padT + plotH + 18}
              textAnchor="middle"
              fontSize="13.5"
              fill="var(--color-ink-muted)"
              fontFamily="var(--font-mono)"
            >
              {t}
            </text>
          </g>
        ))}
        <line
          x1={padL}
          x2={padL + plotW}
          y1={padT + plotH}
          y2={padT + plotH}
          stroke="var(--color-ink-muted)"
        />
        <line x1={padL} x2={padL} y1={padT} y2={padT + plotH} stroke="var(--color-ink-muted)" />
        <line
          x1={ridgeX}
          x2={ridgeX}
          y1={padT}
          y2={padT + plotH}
          stroke="var(--color-danger)"
          strokeDasharray="5 4"
          strokeWidth="1.5"
        />
        {hasSplitRoof && (
          <>
            <line
              x1={prefillRidgeX}
              x2={prefillRidgeX}
              y1={padT}
              y2={padT + plotH}
              stroke="var(--color-token)"
              strokeDasharray="4 4"
              strokeWidth="1.3"
              strokeOpacity="0.75"
            />
            <path
              d={prefillRoofPath}
              data-testid="roofline-prefill-ceiling"
              fill="none"
              stroke="var(--color-token)"
              strokeWidth="2.2"
              strokeDasharray="6 4"
            />
          </>
        )}
        <path d={roofPath} fill="none" stroke="var(--color-ink)" strokeWidth="2.4" />
        {hasSplitRoof && (
          <text
            x={prefillRidgeLabelX}
            y={prefillRidgeLabelY}
            textAnchor={ridgeLabelAnchor}
            fontSize="12.5"
            fontWeight="700"
            fill="var(--color-token)"
            paintOrder="stroke"
            stroke="var(--color-surface-elevated)"
            strokeWidth={3.5}
            strokeLinejoin="round"
          >
            Prefill 脊点 {roofline.prefillRidgePointFlopsPerByte.toFixed(1)} FLOP/B
          </text>
        )}
        <text
          x={ridgeLabelX}
          y={ridgeLabelY}
          textAnchor={ridgeLabelAnchor}
          fontSize={hasSplitRoof ? "12.5" : "13.5"}
          fontWeight="700"
          fill="var(--color-danger)"
          paintOrder="stroke"
          stroke="var(--color-surface-elevated)"
          strokeWidth={3.5}
          strokeLinejoin="round"
        >
          {hasSplitRoof
            ? `Decode 脊点 ${roofline.decodeRidgePointFlopsPerByte.toFixed(1)} FLOP/B`
            : `脊点 ${roofline.ridgePointFlopsPerByte.toFixed(1)} FLOP/B`}
        </text>
        {hasSplitRoof && (
          <text
            x={padL + 6}
            y={prefillPeakLabelY}
            fontSize="12.5"
            fill="var(--color-token)"
            fontWeight="700"
            paintOrder="stroke"
            stroke="var(--color-surface-elevated)"
            strokeWidth={3.5}
            strokeLinejoin="round"
          >
            Prefill 峰值 {roofline.prefillPeakComputeTflops}{" "}
            {roofline.prefillPrecisionLabel.includes("INT") ? "TOPS" : "TFLOP/s"} (
            {roofline.prefillPrecisionLabel})
          </text>
        )}
        <text
          x={padL + 6}
          y={decodePeakLabelY}
          fontSize={hasSplitRoof ? "12.5" : "13.5"}
          fill="var(--color-ink)"
          fontWeight="600"
          paintOrder="stroke"
          stroke="var(--color-surface-elevated)"
          strokeWidth={3.5}
          strokeLinejoin="round"
        >
          {hasSplitRoof
            ? `Decode 峰值 ${roofline.decodePeakComputeTflops} ${shortDecodePrecision.includes("INT") ? "TOPS" : "TFLOP/s"} (${shortDecodePrecision})`
            : `峰值 ${roofline.peakComputeTflops} ${roofline.computePrecisionLabel.includes("INT") ? "TOPS" : "TFLOP/s"} (${roofline.computePrecisionLabel})`}
        </text>
        {points.map((pt) => {
          const cx = logX(pt.xVal);
          const cy = logY(pt.yVal);
          const anchor = cx > width - 155 ? "end" : "start";
          const dx = anchor === "end" ? -10 : 10;
          const labelY =
            pt.id === "pre" ? Math.max(16, cy - 11) : Math.min(padT + plotH - 6, Math.max(14, cy + pt.dy));
          return (
            <g key={pt.id}>
              <circle
                cx={cx}
                cy={cy}
                r="6.5"
                data-point-id={pt.id}
                data-achieved-tflops={pt.yVal.toFixed(1)}
                fill={pt.color}
                stroke="var(--color-surface-elevated)"
                strokeWidth="2"
              />
              <text
                x={cx + dx}
                y={labelY}
                textAnchor={anchor}
                fontSize="13.5"
                fontWeight="700"
                fill={pt.color}
                paintOrder="stroke"
                stroke="var(--color-surface-elevated)"
                strokeWidth={3.5}
                strokeLinejoin="round"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
        <text
          x={padL + plotW / 2}
          y={height - 6}
          textAnchor="middle"
          fontSize="13.5"
          fill="var(--color-ink-muted)"
        >
          算术强度（FLOP / Byte，对数轴）
        </text>
        <text
          x={16}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="13.5"
          fill="var(--color-ink-muted)"
          transform={`rotate(-90 16 ${padT + plotH / 2})`}
        >
          {roofline.prefillPrecisionLabel.includes("INT") || roofline.computePrecisionLabel.includes("INT")
            ? hasSplitRoof
              ? "TFLOP/s · TOPS"
              : "TOPS"
            : "TFLOP/s"}
        </text>
      </svg>
    </div>
  );
}

function MetricTile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "accent" | "token" | "weight" | "kv" | "danger";
}) {
  const accentColor =
    tone === "danger"
      ? "var(--color-danger)"
      : tone === "token"
        ? "var(--color-token)"
        : tone === "weight"
          ? "var(--color-weight)"
          : tone === "kv"
            ? "var(--color-kv)"
            : tone === "accent"
              ? "var(--color-accent)"
              : "var(--color-ink)";
  return (
    <div
      style={{
        padding: "11px 13px",
        borderRadius: "var(--radius-field)",
        border: "1px solid var(--color-line)",
        background: "var(--color-surface-elevated)",
        display: "flex",
        flexDirection: "column",
        gap: 3,
      }}
    >
      <span style={{ fontSize: 13.5, color: "var(--color-ink-muted)" }}>{label}</span>
      <strong
        style={{
          fontSize: 18,
          lineHeight: 1.3,
          color: accentColor,
          fontFamily: "var(--font-mono)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </strong>
      {sub && (
        <span style={{ fontSize: 13, color: "var(--color-ink-muted)", fontVariantNumeric: "tabular-nums" }}>
          {sub}
        </span>
      )}
    </div>
  );
}

function QuickScreenBody({ plan }: { plan: DeployPlanReport }) {
  const params = useMemo(() => analyzeParams(plan.spec), [plan.spec]);
  const { q1Fit, q2Capacity } = plan.fourQuestions;
  const gridStyle: CSSProperties = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
    gap: 10,
  };

  return (
    <div className="wt-calc-quick" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={gridStyle}>
        <MetricTile
          label="总参数 / 激活参数"
          value={`${fmtCount(params.total)} / ${fmtCount(params.active)}`}
          sub={plan.isMoe ? "MoE 稀疏激活架构" : "稠密架构（全参激活）"}
          tone="token"
        />
        <MetricTile
          label="单卡常驻权重（Stage 3）"
          value={fmtGiB(plan.stages[2].pointEstimateBytes)}
          sub={`区间 ${fmtGiBRange(plan.stages[2].lowBytes, plan.stages[2].highBytes)} · ${plan.inputSummary.effectiveWeightPrecision}`}
          tone="weight"
        />
        <MetricTile
          label={`单 token / 每 ${q2Capacity.effectiveBlockSize}-tok 块 KV`}
          value={`${fmtBytes(q2Capacity.kvBytesPerTokenPerRank)} / ${fmtBytes(q2Capacity.kvBytesPerBlock)}`}
          sub={`可用 KV 池 ${fmtGiBRange(q2Capacity.kvPoolLowBytes, q2Capacity.kvPoolHighBytes)}`}
          tone="kv"
        />
        <MetricTile
          label={`建议最少卡数（${formatHumanPrecisionLabel(plan.inputSummary.weightPrecision)}）`}
          value={`${q2Capacity.minCardsRecommended ?? "—"} 逻辑卡`}
          sub={`约 ${q2Capacity.minPhysicalCardsRecommended ?? "—"} 张物理卡（当前 ${q2Capacity.currentTotalCards} 逻辑卡）`}
          tone={
            q2Capacity.oomStatus === "fits"
              ? "token"
              : q2Capacity.oomStatus === "tight_budget_oom_risk"
                ? "weight"
                : "danger"
          }
        />
      </div>
      <HbmStackedBar plan={plan} compact />
      {(q1Fit.blockers.length > 0 || q1Fit.silentRewrites.length > 0) && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            padding: "11px 14px",
            borderRadius: "var(--radius-field)",
            border: `1px solid ${q1Fit.blockers.length > 0 ? "var(--color-danger)" : "var(--color-weight)"}`,
            background:
              q1Fit.blockers.length > 0
                ? "color-mix(in srgb, var(--color-danger) 8%, var(--color-surface-elevated))"
                : "var(--color-weight-soft)",
          }}
        >
          {q1Fit.blockers.map((b) => (
            <div key={b.id} style={{ fontSize: 13.5, color: "var(--color-danger)" }}>
              <strong>[阻塞] {b.title}：</strong>
              {b.message}
              {b.remediation ? `（建议：${b.remediation}）` : ""}
            </div>
          ))}
          {q1Fit.silentRewrites.map((rw) => (
            <div key={rw.id} style={{ fontSize: 13.5, color: "var(--color-warning)" }}>
              <strong>[静默改写] {rw.title}：</strong>
              {rw.fromValue} → {rw.toValue}。{rw.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MinimalRooflineBody({ plan }: { plan: DeployPlanReport }) {
  const { roofline } = plan;
  const { q2Capacity, q3Roofline } = plan.fourQuestions;
  const hasSplitRoof = Math.abs(roofline.prefillPeakComputeTflops - roofline.decodePeakComputeTflops) > 1e-6;
  const shortDecodePrecision =
    roofline.computePrecisionLabel.split("（")[0] ?? roofline.computePrecisionLabel;
  const moeNote =
    roofline.moeRouterDilutedRows !== null && roofline.localExpertsPerRank !== null
      ? `MoE 路由稀释：M_eff = (B × topK) / 本卡专家(${roofline.localExpertsPerRank}) = ${roofline.moeRouterDilutedRows.toFixed(2)}`
      : `稠密层有效行数 M_eff = B = ${roofline.decodeLinearMEff.toFixed(0)}`;

  return (
    <div className="wt-calc-minimal" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 10,
        }}
      >
        <MetricTile
          label={hasSplitRoof ? "分阶段脊点（Prefill / Decode）" : "硬件脊点（算力 / 带宽）"}
          value={
            hasSplitRoof
              ? `${roofline.prefillRidgePointFlopsPerByte.toFixed(1)} / ${roofline.decodeRidgePointFlopsPerByte.toFixed(1)} FLOP/B`
              : `${roofline.ridgePointFlopsPerByte.toFixed(1)} FLOP/B`
          }
          sub={
            hasSplitRoof
              ? `Prefill ${roofline.prefillPeakComputeTflops} (${roofline.prefillPrecisionLabel}) · Decode ${roofline.decodePeakComputeTflops} (${shortDecodePrecision})`
              : `${roofline.peakComputeTflops} ${roofline.computePrecisionLabel} ÷ ${roofline.hbmBandwidthGBs} GB/s`
          }
          tone="danger"
        />
        <MetricTile
          label={`Prefill（${roofline.prefillTokens} tok）`}
          value={`${roofline.prefillIntensityFlopsPerByte.toFixed(1)} FLOP/B`}
          sub={
            roofline.prefillRegime === "compute-bound" ? "算力墙（Compute-bound）" : "带宽墙（Memory-bound）"
          }
          tone="token"
        />
        <MetricTile
          label={`Decode GEMM（B=${roofline.decodeBatchSize}）`}
          value={`${roofline.decodeLinearIntensityFlopsPerByte.toFixed(1)} FLOP/B`}
          sub={moeNote}
          tone="weight"
        />
        <MetricTile
          label={roofline.attentionModeLabel}
          value={`${roofline.decodeKvAttnIntensityFlopsPerByte.toFixed(1)} FLOP/B`}
          sub={`单步 KV/态流量 ${fmtBytes(roofline.decodeKvTrafficBytesPerStep)}（有效 ctx=${roofline.effectiveDecodeContextLen}）`}
          tone="kv"
        />
      </div>
      <div className="wt-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <RooflineSvgChart roofline={roofline} compact />
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--color-ink-muted)" }}>{q3Roofline.summary}</p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px 16px",
            paddingTop: 8,
            borderTop: "1px solid var(--color-line)",
            fontSize: 13.5,
          }}
        >
          <span>
            可用 KV 池：
            <strong>{fmtGiBRange(q2Capacity.kvPoolLowBytes, q2Capacity.kvPoolHighBytes)}</strong>
          </span>
          <span>
            可用块数：
            <strong>
              [{q2Capacity.usableBlocksRange[0]}, {q2Capacity.usableBlocksRange[1]}]
            </strong>
          </span>
          <span>
            满长并发（{plan.inputSummary.maxModelLen}）：
            <strong>
              [{q2Capacity.maxConcurrencyRange[0].toFixed(1)}x, {q2Capacity.maxConcurrencyRange[1].toFixed(1)}
              x]
            </strong>
          </span>
        </div>
      </div>
    </div>
  );
}

export interface CalcState {
  version: RuleVersion;
  cliModelName?: string | undefined;
  cardId: AscendCalcCardId;
  weightPrecision: WeightPrecision;
  activationDtype?: "bfloat16" | "float16" | undefined;
  kvCacheDtype: KvCacheDtype;
  weightNzMode: 0 | 1 | 2;
  tpSize: number;
  ppSize: number;
  dpSize: number;
  dpLocalSize?: number | undefined;
  pcpSize: number;
  dcpSize: number;
  enableEp: boolean;
  enableSharedExpertDp?: boolean | undefined;
  enableEplb?: boolean | undefined;
  numRedundantExperts?: number | undefined;
  blockSize?: number | undefined;
  numSpecTokens?: number | undefined;
  speculativeConfig?: Readonly<Record<string, unknown>> | undefined;
  gpuMemoryUtilization: number;
  maxModelLen: number;
  autoMaxModelLen?: "auto" | "-1" | undefined;
  allowLongMaxModelLen?: boolean | undefined;
  hcclBuffsizeMiB?: number | undefined;
  maxNumBatchedTokens: number;
  maxNumSeqs: number;
  cudagraphMode: CudaGraphMode;
  useV2ModelRunner: boolean | undefined;
  prefillTokens: number;
  decodeBatchSize: number;
  decodeContextLen: number;
}

const ALLOWED_UI_PARALLEL_SIZES = [1, 2, 4, 8] as const;
const ALLOWED_UI_PARALLEL_SET = new Set<number>(ALLOWED_UI_PARALLEL_SIZES);

const POWER_OF_TWO_TOPOLOGIES: ReadonlyArray<readonly [number, number, number]> = (() => {
  const list: Array<[number, number, number]> = [];
  for (const tp of ALLOWED_UI_PARALLEL_SIZES) {
    for (const pp of ALLOWED_UI_PARALLEL_SIZES) {
      for (const dp of ALLOWED_UI_PARALLEL_SIZES) {
        if (tp * pp * dp <= 64) {
          list.push([tp, pp, dp]);
        }
      }
    }
  }
  list.sort((a, b) => {
    const cardsA = a[0] * a[1] * a[2];
    const cardsB = b[0] * b[1] * b[2];
    if (cardsA !== cardsB) return cardsA - cardsB;
    const dpPenaltyA = a[2] > 1 ? 1 : 0;
    const dpPenaltyB = b[2] > 1 ? 1 : 0;
    if (dpPenaltyA !== dpPenaltyB) return dpPenaltyA - dpPenaltyB;
    if (a[1] !== b[1]) return a[1] - b[1];
    return b[0] - a[0];
  });
  return list;
})();

export function formatHumanPrecisionLabel(prec: WeightPrecision): string {
  switch (prec) {
    case "bf16":
      return "BF16";
    case "fp16":
      return "FP16";
    case "w8a8":
      return "静态 INT8";
    case "w8a8_dynamic":
      return "动态 INT8";
    case "w4a8":
      return "W4A8";
    case "fp8_block":
      return "FP8_BLOCK";
    case "w8a8sc_310p":
      return "W8A8SC";
  }
}

function formatShortPrecisionCode(prec: WeightPrecision): string {
  if (prec === "w8a8sc_310p") return "W8A8SC";
  if (prec === "w8a8_dynamic") return "W8A8_DYN";
  return prec.toUpperCase();
}

export function formatTopologySummaryBadge(input: {
  tpSize: number;
  ppSize: number;
  dpSize: number;
  pcpSize?: number | undefined;
  dcpSize?: number | undefined;
  enableEp?: boolean | undefined;
}): string {
  const parts = [`TP=${input.tpSize}`];
  if (input.ppSize > 1) parts.push(`PP=${input.ppSize}`);
  if (input.dpSize > 1) parts.push(`DP=${input.dpSize}`);
  if ((input.pcpSize ?? 1) > 1) parts.push(`PCP=${input.pcpSize}`);
  if ((input.dcpSize ?? 1) > 1) parts.push(`DCP=${input.dcpSize}`);
  if (input.enableEp) parts.push("EP");
  return parts.join(" · ");
}

export function isHardOverflowOrBlocked(plan: DeployPlanReport): boolean {
  const oom = plan.fourQuestions.q2Capacity.oomStatus;
  return (
    plan.fourQuestions.q1Fit.verdict === "blocked" ||
    (oom !== "fits" && oom !== "tight_budget_oom_risk") ||
    plan.headroomStatus === "overflow"
  );
}

export function isCurrentDeployPlanValid(plan: DeployPlanReport): boolean {
  return !isHardOverflowOrBlocked(plan);
}

function extractStateFromPlan(plan: DeployPlanReport, currentState?: Partial<CalcState>): CalcState {
  const s = plan.inputSummary;
  const hasExplicitV2 = currentState !== undefined && "useV2ModelRunner" in currentState;
  const hasExplicitCliModelName = currentState !== undefined && "cliModelName" in currentState;
  const effCliModelName = hasExplicitCliModelName ? currentState.cliModelName : s.cliModelName;
  return {
    version: currentState?.version ?? plan.version,
    ...(effCliModelName ? { cliModelName: effCliModelName } : {}),
    cardId: currentState?.cardId ?? plan.card.id,
    weightPrecision: currentState?.weightPrecision ?? s.weightPrecision,
    ...((currentState?.activationDtype ?? s.activationDtype)
      ? { activationDtype: currentState?.activationDtype ?? s.activationDtype }
      : {}),
    kvCacheDtype: currentState?.kvCacheDtype ?? s.kvCacheDtype,
    weightNzMode: currentState?.weightNzMode ?? s.weightNzMode,
    tpSize: currentState?.tpSize ?? s.tpSize,
    ppSize: currentState?.ppSize ?? s.ppSize,
    dpSize: currentState?.dpSize ?? s.dpSize,
    ...((currentState?.dpLocalSize ?? s.dpLocalSize) !== undefined
      ? { dpLocalSize: currentState?.dpLocalSize ?? s.dpLocalSize }
      : {}),
    pcpSize: currentState?.pcpSize ?? s.pcpSize,
    dcpSize: currentState?.dcpSize ?? s.dcpSize,
    enableEp: currentState?.enableEp ?? s.requestedEnableEp ?? s.enableEp,
    ...((currentState?.enableSharedExpertDp ?? s.enableSharedExpertDp) ? { enableSharedExpertDp: true } : {}),
    ...((currentState?.enableEplb ?? s.enableEplb) ? { enableEplb: true } : {}),
    ...((currentState?.numRedundantExperts ?? s.numRedundantExperts) !== undefined &&
    (currentState?.numRedundantExperts ?? s.numRedundantExperts ?? 0) > 0
      ? { numRedundantExperts: currentState?.numRedundantExperts ?? s.numRedundantExperts }
      : {}),
    ...(currentState?.blockSize !== undefined
      ? { blockSize: currentState.blockSize }
      : s.userSpecifiedBlockSize
        ? { blockSize: s.requestedBlockSize }
        : {}),
    ...(currentState?.numSpecTokens !== undefined
      ? { numSpecTokens: currentState.numSpecTokens }
      : s.numSpecTokens > 0
        ? { numSpecTokens: s.numSpecTokens }
        : {}),
    ...((currentState?.speculativeConfig ?? s.speculativeConfig)
      ? { speculativeConfig: currentState?.speculativeConfig ?? s.speculativeConfig }
      : {}),
    gpuMemoryUtilization: currentState?.gpuMemoryUtilization ?? s.gpuMemoryUtilization,
    maxModelLen: currentState?.maxModelLen ?? s.maxModelLen,
    ...((currentState?.autoMaxModelLen ?? s.autoMaxModelLen)
      ? { autoMaxModelLen: currentState?.autoMaxModelLen ?? s.autoMaxModelLen }
      : {}),
    ...((currentState?.allowLongMaxModelLen ?? s.allowLongMaxModelLen) ? { allowLongMaxModelLen: true } : {}),
    ...((currentState?.hcclBuffsizeMiB ?? s.hcclBuffsizeMiB) !== undefined
      ? { hcclBuffsizeMiB: currentState?.hcclBuffsizeMiB ?? s.hcclBuffsizeMiB }
      : {}),
    maxNumBatchedTokens: currentState?.maxNumBatchedTokens ?? s.maxNumBatchedTokens,
    maxNumSeqs: currentState?.maxNumSeqs ?? s.maxNumSeqs,
    cudagraphMode: currentState?.cudagraphMode ?? (s.enforceEager ? "NONE" : s.cudagraphMode),
    useV2ModelRunner: hasExplicitV2
      ? currentState.useV2ModelRunner
      : s.userSpecifiedUseV2ModelRunner
        ? Boolean(s.useV2ModelRunner)
        : undefined,
    prefillTokens: currentState?.prefillTokens ?? plan.roofline.prefillTokens,
    decodeBatchSize: currentState?.decodeBatchSize ?? plan.roofline.decodeBatchSize,
    decodeContextLen: currentState?.decodeContextLen ?? plan.roofline.decodeContextLen,
  };
}

export interface CanonicalRecommendationWeightOptions {
  readonly quantPrecisionMap?: DeployPlanInput["quantPrecisionMap"];
  readonly draftModelSpec?: DeployPlanInput["draftModelSpec"];
  readonly draftWeightPrecision?: DeployPlanInput["draftWeightPrecision"];
  readonly isCustomConfigJson?: boolean | undefined;
}

function evaluateCalcState(
  spec: DeployPlanInput["model"],
  s: CalcState,
  options?: CanonicalRecommendationWeightOptions,
): DeployPlanReport {
  return evaluateDeployPlan({
    model: spec,
    ...(s.cliModelName ? { cliModelName: s.cliModelName } : {}),
    cardId: s.cardId,
    version: s.version,
    weightPrecision: s.weightPrecision,
    ...(s.activationDtype ? { activationDtype: s.activationDtype } : {}),
    kvCacheDtype: s.kvCacheDtype,
    weightNzMode: s.weightNzMode,
    tpSize: s.tpSize,
    ppSize: s.ppSize,
    dpSize: s.dpSize,
    ...(s.dpLocalSize !== undefined ? { dpLocalSize: s.dpLocalSize } : {}),
    pcpSize: s.pcpSize,
    dcpSize: s.dcpSize,
    enableEp: s.enableEp,
    ...(s.enableSharedExpertDp ? { enableSharedExpertDp: true } : {}),
    ...(s.enableEplb ? { enableEplb: true } : {}),
    ...(s.numRedundantExperts !== undefined && s.numRedundantExperts > 0
      ? { numRedundantExperts: s.numRedundantExperts }
      : {}),
    ...(s.hcclBuffsizeMiB !== undefined ? { hcclBuffsizeMiB: s.hcclBuffsizeMiB } : {}),
    ...(s.useV2ModelRunner !== undefined ? { useV2ModelRunner: s.useV2ModelRunner } : {}),
    ...(s.blockSize !== undefined ? { blockSize: s.blockSize, userSpecifiedBlockSize: true } : {}),
    ...(s.numSpecTokens !== undefined && s.numSpecTokens > 0 ? { numSpecTokens: s.numSpecTokens } : {}),
    ...(s.speculativeConfig ? { speculativeConfig: s.speculativeConfig } : {}),
    ...(options?.quantPrecisionMap ? { quantPrecisionMap: options.quantPrecisionMap } : {}),
    ...(options?.draftModelSpec ? { draftModelSpec: options.draftModelSpec } : {}),
    ...(options?.draftWeightPrecision ? { draftWeightPrecision: options.draftWeightPrecision } : {}),
    ...(options?.isCustomConfigJson ? { isCustomConfigJson: true } : {}),
    gpuMemoryUtilization: s.gpuMemoryUtilization,
    ...(s.autoMaxModelLen ? { autoMaxModelLen: s.autoMaxModelLen } : { maxModelLen: s.maxModelLen }),
    ...(s.allowLongMaxModelLen ? { allowLongMaxModelLen: true } : {}),
    maxNumBatchedTokens: s.maxNumBatchedTokens,
    maxNumSeqs: s.maxNumSeqs,
    cudagraphMode: s.cudagraphMode,
    enforceEager: s.cudagraphMode === "NONE",
    prefillTokens: s.prefillTokens,
    decodeBatchSize: s.decodeBatchSize,
    decodeContextLen: s.decodeContextLen,
  });
}

export interface CanonicalRecommendedPlan {
  readonly nextState: CalcState;
  readonly nextPlan: DeployPlanReport;
  readonly summary: string;
  readonly buttonLabel: string;
  readonly cliHint: string;
  readonly rationale: string;
  readonly theoreticalMinCards: number | null;
  readonly canonicalCards: number;
}

export function resolveCanonicalRecommendedPlan(
  plan: DeployPlanReport,
  currentState?: Partial<CalcState>,
  weightOptions?: CanonicalRecommendationWeightOptions,
): CanonicalRecommendedPlan | null {
  const base = extractStateFromPlan(plan, currentState);
  const q4 = plan.fourQuestions.q4Recommendation;
  const theoreticalMatch = /建议起步\s+(\d+)\s+逻辑设备/.exec(q4.rationale);
  const theoreticalMinCards = theoreticalMatch ? Number(theoreticalMatch[1]) : null;

  const normalizeCandidate = (cand: CalcState): CalcState => {
    let useV2 = cand.useV2ModelRunner;
    if (isV034OrMain(cand.version) && useV2 === false) {
      useV2 = undefined;
    }
    if (cand.pcpSize > 1 && cand.version === "v0.30.0") {
      useV2 = true;
    }
    if (
      plan.spec.engram?.enabled &&
      plan.spec.engram.cpuOffload === false &&
      cand.version === "v0.30.0" &&
      useV2 === true &&
      cand.pcpSize === 1
    ) {
      useV2 = undefined;
    }
    let kvDtype = cand.kvCacheDtype;
    if (kvDtype === "mxfp8" && (plan.card.family !== "A5" || plan.wave4Arch.hasCsa2)) {
      kvDtype = "auto";
    }
    const hasQuantWeights =
      cand.weightPrecision === "w8a8" ||
      cand.weightPrecision === "w8a8_dynamic" ||
      cand.weightPrecision === "w4a8" ||
      cand.weightPrecision === "w8a8sc_310p";
    if (kvDtype === "int8" && !hasQuantWeights && !plan.wave4Arch.hasMla) {
      kvDtype = "auto";
    }
    let cgMode = cand.cudagraphMode;
    if (plan.card.family === "310P") {
      cgMode = "NONE";
    } else if (cand.pcpSize > 1 && (cgMode === "FULL" || cgMode === "FULL_AND_PIECEWISE")) {
      cgMode = "PIECEWISE";
    }
    const canUseEplb = plan.card.family === "A3" || plan.card.family === "A5";
    const epWorld = cand.tpSize * cand.dpSize * cand.pcpSize;
    let enableEplb = cand.enableEplb;
    let numRedundantExperts = cand.numRedundantExperts;
    if (!cand.enableEp || !canUseEplb) {
      enableEplb = undefined;
      numRedundantExperts = undefined;
    } else if (enableEplb && numRedundantExperts !== undefined && numRedundantExperts > 0) {
      if (epWorld <= 1) {
        enableEplb = undefined;
        numRedundantExperts = undefined;
      } else if (numRedundantExperts % epWorld !== 0) {
        numRedundantExperts = Math.max(epWorld, Math.round(numRedundantExperts / epWorld) * epWorld);
      }
    }
    const enableSharedExpertDp =
      cand.enableEp && cand.tpSize > 1 && cand.enableSharedExpertDp ? true : undefined;
    return {
      ...cand,
      useV2ModelRunner: useV2,
      kvCacheDtype: kvDtype,
      cudagraphMode: cgMode,
      enableEplb,
      numRedundantExperts,
      enableSharedExpertDp,
    };
  };

  const utilCandidates = Array.from(
    new Set(
      [
        q4.recommendedGpuMemoryUtilization,
        base.gpuMemoryUtilization <= 0.92 ? base.gpuMemoryUtilization : undefined,
        plan.card.family === "310P" ? 0.85 : plan.isMoe ? 0.9 : 0.92,
        0.88,
        0.85,
      ].filter((u): u is number => typeof u === "number" && Number.isFinite(u) && u >= 0.1 && u <= 0.99),
    ),
  );

  const cgFallbacks = (initialCg: CudaGraphMode): CudaGraphMode[] => {
    const out: CudaGraphMode[] = [initialCg];
    if (plan.card.family !== "310P" && !out.includes("PIECEWISE")) {
      out.push("PIECEWISE");
    }
    if (!out.includes("NONE")) out.push("NONE");
    return out;
  };

  let fallbackTightMatch: { state: CalcState; report: DeployPlanReport } | null = null;

  const tryTuple = (
    tp: number,
    pp: number,
    dp: number,
    pcp: number,
    dcp: number,
    ep: boolean,
    prec: WeightPrecision,
  ): { state: CalcState; report: DeployPlanReport } | null => {
    if (
      !ALLOWED_UI_PARALLEL_SET.has(tp) ||
      !ALLOWED_UI_PARALLEL_SET.has(pp) ||
      !ALLOWED_UI_PARALLEL_SET.has(dp) ||
      !ALLOWED_UI_PARALLEL_SET.has(pcp) ||
      !ALLOWED_UI_PARALLEL_SET.has(dcp) ||
      tp * pp * dp * pcp > 64
    ) {
      return null;
    }
    const primaryUtil = utilCandidates[0] ?? base.gpuMemoryUtilization;
    const firstBase = normalizeCandidate({
      ...base,
      tpSize: tp,
      ppSize: pp,
      dpSize: dp,
      pcpSize: pcp,
      dcpSize: dcp,
      enableEp: plan.isMoe ? ep : false,
      weightPrecision: prec,
      gpuMemoryUtilization: primaryUtil,
    });
    const firstReport = evaluateCalcState(plan.spec, firstBase, weightOptions);
    if (isCurrentDeployPlanValid(firstReport)) {
      if (firstReport.fourQuestions.q2Capacity.oomStatus === "fits") {
        return { state: firstBase, report: firstReport };
      }
      if (!fallbackTightMatch) {
        fallbackTightMatch = { state: firstBase, report: firstReport };
      }
    }
    const firstOom = firstReport.fourQuestions.q2Capacity.oomStatus;
    // Lowering `u` or changing `cudagraphMode` ONLY rescues Stage-7 `headroomStatus === "overflow"`,
    // never Stage 3–6 budget OOM or head/expert divisibility blockers.
    if (
      (firstOom !== "fits" && firstOom !== "tight_budget_oom_risk") ||
      firstReport.headroomStatus !== "overflow"
    ) {
      return null;
    }
    for (const u of utilCandidates) {
      const normalizedBase = normalizeCandidate({
        ...base,
        tpSize: tp,
        ppSize: pp,
        dpSize: dp,
        pcpSize: pcp,
        dcpSize: dcp,
        enableEp: plan.isMoe ? ep : false,
        weightPrecision: prec,
        gpuMemoryUtilization: u,
      });
      for (const cg of cgFallbacks(normalizedBase.cudagraphMode)) {
        if (u === primaryUtil && cg === firstBase.cudagraphMode) continue;
        const candState: CalcState = { ...normalizedBase, cudagraphMode: cg };
        const report = evaluateCalcState(plan.spec, candState, weightOptions);
        if (!isCurrentDeployPlanValid(report)) continue;
        if (report.fourQuestions.q2Capacity.oomStatus === "fits") {
          return { state: candState, report };
        }
        if (!fallbackTightMatch) {
          fallbackTightMatch = { state: candState, report };
        }
      }
    }
    return null;
  };

  let winner: { state: CalcState; report: DeployPlanReport } | null = null;

  if (!q4.unsolvable && q4.recommendedTp !== null) {
    winner = tryTuple(
      q4.recommendedTp,
      q4.recommendedPp ?? 1,
      q4.recommendedDp ?? 1,
      q4.recommendedPcp ?? base.pcpSize,
      q4.recommendedDcp ?? base.dcpSize,
      q4.recommendedEnableEp,
      q4.recommendedPrecision,
    );
  }

  if (!winner) {
    const precOrder = Array.from(
      new Set<WeightPrecision>(
        plan.card.family === "310P"
          ? [q4.recommendedPrecision, "w8a8sc_310p", "fp16"]
          : [q4.recommendedPrecision, base.weightPrecision, "w8a8_dynamic", "w4a8", "bf16"],
      ),
    ).filter((p) => !(plan.card.family === "310P" && p === "bf16"));

    const cpPairs: Array<[number, number]> = [];
    const basePcp = ALLOWED_UI_PARALLEL_SET.has(base.pcpSize) ? base.pcpSize : 1;
    const baseDcp = ALLOWED_UI_PARALLEL_SET.has(base.dcpSize) ? base.dcpSize : 1;
    cpPairs.push([basePcp, baseDcp]);
    if (basePcp !== 1 || baseDcp !== 1) cpPairs.push([1, 1]);

    outerSearch: for (const prec of precOrder) {
      for (const [pcp, dcp] of cpPairs) {
        for (const [tp, pp, dp] of POWER_OF_TWO_TOPOLOGIES) {
          const epChoices = plan.isMoe && tp * dp * pcp > 1 ? [true, false] : [false];
          for (const ep of epChoices) {
            const hit = tryTuple(tp, pp, dp, pcp, dcp, ep, prec);
            if (hit) {
              winner = hit;
              break outerSearch;
            }
          }
        }
      }
    }
  }

  const chosen = winner ?? fallbackTightMatch;
  if (!chosen) return null;

  const next = chosen.state;
  const nextPlan = chosen.report;
  const parallelChanged =
    next.tpSize !== base.tpSize ||
    next.ppSize !== base.ppSize ||
    next.dpSize !== base.dpSize ||
    next.pcpSize !== base.pcpSize ||
    next.dcpSize !== base.dcpSize ||
    next.enableEp !== base.enableEp;

  const parts: string[] = [];
  if (parallelChanged) {
    parts.push(`TP=${next.tpSize}`);
    if (next.ppSize > 1 || next.ppSize !== base.ppSize) parts.push(`PP=${next.ppSize}`);
    if (next.dpSize > 1 || next.dpSize !== base.dpSize) parts.push(`DP=${next.dpSize}`);
    if (next.pcpSize > 1 || next.pcpSize !== base.pcpSize) parts.push(`PCP=${next.pcpSize}`);
    if (next.dcpSize > 1 || next.dcpSize !== base.dcpSize) parts.push(`DCP=${next.dcpSize}`);
    if (next.enableEp && !base.enableEp) parts.push("EP");
  }
  if (next.weightPrecision !== base.weightPrecision) {
    parts.push(formatShortPrecisionCode(next.weightPrecision));
  }
  if (next.useV2ModelRunner !== base.useV2ModelRunner) {
    parts.push(next.useV2ModelRunner ? "MRV2=1" : "默认MRV2");
  }
  if (next.kvCacheDtype !== base.kvCacheDtype) {
    parts.push(`KV=${next.kvCacheDtype}`);
  }
  if (next.cudagraphMode !== base.cudagraphMode && !(plan.card.family === "310P" && parallelChanged)) {
    parts.push(next.cudagraphMode === "NONE" ? "Eager" : `图=${next.cudagraphMode}`);
  }
  if (next.enableEplb !== base.enableEplb || next.numRedundantExperts !== base.numRedundantExperts) {
    parts.push(
      next.enableEplb ? (next.numRedundantExperts ? `EPLB+${next.numRedundantExperts}` : "EPLB") : "关EPLB",
    );
  }
  if (!parallelChanged && Math.abs(next.gpuMemoryUtilization - base.gpuMemoryUtilization) > 1e-4) {
    parts.push(`u=${next.gpuMemoryUtilization.toFixed(2)}`);
  }
  if (parts.length === 0) {
    parts.push(`TP=${next.tpSize}`);
  }

  const summary = parts.join(" · ");
  const buttonLabel = `一键修成最小可行配比 (${summary})`;
  const cliHint = buildCurrentPlanCliHint(nextPlan);
  const canonicalCards = next.tpSize * next.ppSize * next.dpSize * next.pcpSize;
  const physCards = Math.ceil(canonicalCards / plan.card.diesPerPhysicalCard);
  const topoBadge = formatTopologySummaryBadge(next);
  const uStr = next.gpuMemoryUtilization.toFixed(2);
  const recHumanPrec = formatHumanPrecisionLabel(next.weightPrecision);
  const rationale =
    theoreticalMinCards !== null && theoreticalMinCards < canonicalCards
      ? `在 ${plan.card.shortName} 上，${recHumanPrec} 理论最少需 ${theoreticalMinCards} 逻辑卡；按标准整机 2 的幂切分推荐 ${canonicalCards} 逻辑卡（${physCards} 张物理卡，${topoBadge}），预算比例 ${uStr}。`
      : `在 ${plan.card.shortName} 上建议采用 ${canonicalCards} 逻辑卡（${physCards} 张物理卡，${topoBadge}），精度 ${recHumanPrec}，预算比例 ${uStr}。`;

  return {
    nextState: next,
    nextPlan,
    summary,
    buttonLabel,
    cliHint,
    rationale,
    theoreticalMinCards,
    canonicalCards,
  };
}

export function formatRecommendedParallelSummary(plan: DeployPlanReport): string | null {
  return resolveCanonicalRecommendedPlan(plan)?.summary ?? null;
}

export function formatHardware3dLinkLabel(plan: DeployPlanReport): string {
  const curTopo =
    plan.inputSummary.ppSize > 1
      ? `TP=${plan.inputSummary.tpSize}·PP=${plan.inputSummary.ppSize}`
      : `TP=${plan.inputSummary.tpSize}`;
  const maxPerNode = getCardMaxRanksPerNode(plan.card.id);
  const nodeCount = Math.max(1, Math.ceil(plan.fourQuestions.q2Capacity.currentTotalCards / maxPerNode));
  const multiPrefix = nodeCount > 1 ? `${nodeCount}机·` : "";
  const oom = plan.fourQuestions.q2Capacity.oomStatus;
  if ((oom !== "fits" && oom !== "tight_budget_oom_risk") || plan.headroomStatus === "overflow") {
    return nodeCount > 1
      ? `去 3D 多机查看当前 ${multiPrefix}${curTopo} 溢出态`
      : `去 3D 查看当前 ${curTopo} 溢出态`;
  }
  if (plan.fourQuestions.q1Fit.verdict === "blocked") {
    return `去 3D 查看当前 ${multiPrefix}${curTopo} 阻断态`;
  }
  if (oom === "tight_budget_oom_risk") {
    return nodeCount > 1
      ? `在 3D 多机机柜中透视此方案 (${multiPrefix}${curTopo} · 显存偏紧) →`
      : `在 3D 整机中透视此方案 (${curTopo} · 显存偏紧) →`;
  }
  return nodeCount > 1
    ? `在 3D 多机机柜中透视此方案 (${multiPrefix}${curTopo}) →`
    : `在 3D 整机中透视此方案 (${curTopo}) →`;
}

export function selectContextualPrincipleWikiIds(plan: DeployPlanReport): string[] {
  const ids: string[] = [];
  const pushUnique = (id: string) => {
    if (!ids.includes(id)) ids.push(id);
  };
  if (plan.wave4Arch.hasCsa2) pushUnique("sparse-attention");
  if (plan.wave4Arch.hasMla) pushUnique("mla");
  else if (plan.wave4Arch.hasKda) pushUnique("linear-attention");
  else if (!plan.wave4Arch.hasCsa2) pushUnique("gqa");

  if (plan.wave4Arch.hasEngram) pushUnique("engram-conditional-memory");
  if (plan.isMoe) pushUnique("moe");

  pushUnique("kv-cache-memory-profiling");

  if (plan.isMoe && (plan.inputSummary.enableEp || plan.fourQuestions.q4Recommendation.recommendedEnableEp)) {
    pushUnique("expert-parallel");
  } else if (plan.inputSummary.weightPrecision !== "bf16" && plan.inputSummary.weightPrecision !== "fp16") {
    pushUnique("quantization");
  } else if (plan.inputSummary.tpSize > 1) {
    pushUnique("tensor-parallel");
  }
  return ids.slice(0, 4);
}

const DEMO_HUMAN_LABELS: Readonly<Record<Wave4DemoPreset["id"], string>> = {
  "deepseek-v3-mla": "DeepSeek-V3（MLA 潜向量）",
  "deepseek-v4-1-flash": "DeepSeek-V4.1-Flash（CED+CSA2+Engram）",
  "glm-5-3-flash": "GLM-5.3-Flash（KDA+DSA 混合）",
  "hybrid-kda-gqa": "Kimi-Linear（KDA+GQA 混合）",
  "csa2-sparse-mla": "DeepSeek-V4（CSA2 稀疏索引）",
  "engram-conditional": "Qwen3-Engram（条件记忆）",
};

function DeployVerdictStrip({
  plan,
  canonicalRecommendation,
  colocatedAutoFix,
  onApplyRecommended,
  autoFixNotice,
  estimationBadge,
  estimationModelName,
}: {
  plan: DeployPlanReport;
  canonicalRecommendation: CanonicalRecommendedPlan | null;
  colocatedAutoFix?: ColocatedAutoFixResult | null | undefined;
  onApplyRecommended?: (() => void) | undefined;
  autoFixNotice?: string | null | undefined;
  estimationBadge?: string | null | undefined;
  estimationModelName?: string | undefined;
}) {
  const { q1Fit, q2Capacity, q3Roofline } = plan.fourQuestions;
  const currentPlanValid = isCurrentDeployPlanValid(plan);
  const isBlocked = !currentPlanValid;
  const isTightBudget = !isBlocked && q2Capacity.oomStatus === "tight_budget_oom_risk";
  const isWarn = !isBlocked && (isTightBudget || q1Fit.verdict === "warn" || plan.headroomStatus === "risk");
  const stripTone = isBlocked ? "is-blocked" : isWarn ? "is-warn" : "is-pass";
  const fitText =
    q2Capacity.oomStatus !== "fits" && q2Capacity.oomStatus !== "tight_budget_oom_risk"
      ? "显存不足（需加卡或降精度）"
      : plan.headroomStatus === "overflow"
        ? "录图穿透 1−u 余量（OOM）"
        : q1Fit.verdict === "blocked"
          ? "存在配置阻塞"
          : isTightBudget
            ? "显存偏紧（可启动，高并发/录图有 OOM 风险）"
            : isWarn
              ? "可装下（有提示）"
              : "装得下 ✓";
  const fitClass = isBlocked ? "is-danger" : isWarn ? "is-warning" : "is-token";
  const curPrecLabel = formatHumanPrecisionLabel(plan.inputSummary.weightPrecision);
  const recPrec = canonicalRecommendation?.nextState.weightPrecision;
  const recPrecLabel = recPrec ? formatHumanPrecisionLabel(recPrec) : null;
  const minCardsValueText =
    q2Capacity.minCardsRecommended !== null
      ? `当前 ${curPrecLabel} 至少 ${q2Capacity.minCardsRecommended} 卡`
      : `当前 ${curPrecLabel} 单节点超限`;
  const minCardsSubText = (() => {
    if (canonicalRecommendation && recPrec && recPrecLabel && recPrec !== plan.inputSummary.weightPrecision) {
      const { theoreticalMinCards, canonicalCards } = canonicalRecommendation;
      if (theoreticalMinCards !== null && theoreticalMinCards < canonicalCards) {
        return `改${recPrecLabel}理论最少 ${theoreticalMinCards} 卡（推荐 ${canonicalCards} 卡整机并行）`;
      }
      return `改${recPrecLabel}推荐 ${canonicalCards} 卡整机并行（当前 ${q2Capacity.currentTotalCards} 逻辑卡）`;
    }
    if (q2Capacity.minPhysicalCardsRecommended !== null) {
      if (
        canonicalRecommendation &&
        q2Capacity.minCardsRecommended !== null &&
        canonicalRecommendation.canonicalCards > q2Capacity.minCardsRecommended
      ) {
        return `${curPrecLabel} 约 ${q2Capacity.minPhysicalCardsRecommended} 张物理卡 · 推荐 ${canonicalRecommendation.canonicalCards} 卡整机并行`;
      }
      return `${curPrecLabel} 约 ${q2Capacity.minPhysicalCardsRecommended} 张物理卡（当前 ${q2Capacity.currentTotalCards} 逻辑卡）`;
    }
    return `当前 ${q2Capacity.currentTotalCards} 逻辑卡（单节点 64 卡内无解）`;
  })();
  const bottleneckLabel =
    q3Roofline.primaryBottleneck === "memory-bound"
      ? "带宽墙（Memory-bound）"
      : q3Roofline.primaryBottleneck === "compute-bound"
        ? "算力墙（Compute-bound）"
        : q3Roofline.primaryBottleneck;

  return (
    <div className={`wt-verdict-strip ${stripTone}`} data-testid="calc-verdict-strip" role="status">
      <div className="wt-verdict-item">
        <span className="wt-verdict-label">当前配置能否装下</span>
        <span className={`wt-verdict-value ${fitClass}`}>{fitText}</span>
        <span className="wt-verdict-sub">
          {plan.card.shortName} · {plan.inputSummary.effectiveWeightPrecision} · TP={plan.inputSummary.tpSize}
        </span>
      </div>
      <div className="wt-verdict-item">
        <span className="wt-verdict-label">建议最少卡数</span>
        <span className="wt-verdict-value">{minCardsValueText}</span>
        <span className="wt-verdict-sub">{minCardsSubText}</span>
      </div>
      <div className="wt-verdict-item">
        <span className="wt-verdict-label">单卡可用 KV 缓存</span>
        <span className="wt-verdict-value is-token">
          {fmtGiBRange(q2Capacity.kvPoolLowBytes, q2Capacity.kvPoolHighBytes)}
        </span>
        <span className="wt-verdict-sub">
          满长并发 [{q2Capacity.maxConcurrencyRange[0].toFixed(1)}x,{" "}
          {q2Capacity.maxConcurrencyRange[1].toFixed(1)}x]
        </span>
      </div>
      <div className="wt-verdict-item">
        <span className="wt-verdict-label">当前主要瓶颈</span>
        <span className="wt-verdict-value">{bottleneckLabel}</span>
        <span className="wt-verdict-sub">
          {Math.abs(plan.roofline.prefillPeakComputeTflops - plan.roofline.decodePeakComputeTflops) > 1e-6
            ? `Prefill 脊点 ${plan.roofline.prefillRidgePointFlopsPerByte.toFixed(1)} / Decode ${plan.roofline.decodeRidgePointFlopsPerByte.toFixed(1)} FLOP/B`
            : `硬件脊点 ${plan.roofline.ridgePointFlopsPerByte.toFixed(1)} FLOP/B`}
        </span>
      </div>
      {estimationBadge && (
        <div className="wt-verdict-estimate-badge" data-testid="calc-verdict-estimate-badge">
          <span className="wt-verdict-estimate-pill">{estimationBadge}</span>
          <span>
            当前按近似骨架（{estimationModelName ?? plan.spec.name}）估算；补齐 config.json 后可零误差复核。
          </span>
        </div>
      )}
      {!currentPlanValid &&
        (canonicalRecommendation || (colocatedAutoFix?.solved && colocatedAutoFix.changed)) &&
        onApplyRecommended && (
          <div className="wt-verdict-cta-bar" data-testid="calc-verdict-cta-bar">
            <span style={{ fontSize: 13, color: "var(--color-ink)" }}>
              当前配置（<strong>{formatTopologySummaryBadge(plan.inputSummary)}</strong>
              ）无法直接启动；一键修正后，下方启动命令与 3D 硬件拓扑将自动对齐：
            </span>
            <button
              type="button"
              className="wt-assistant-btn wt-autofix-btn"
              data-testid="calc-apply-recommended-plan"
              onClick={onApplyRecommended}
            >
              <Zap size={13} aria-hidden="true" />
              <span>
                {canonicalRecommendation
                  ? canonicalRecommendation.buttonLabel
                  : `一键修成最小可行配比${colocatedAutoFix?.changes.length ? ` (${colocatedAutoFix.changes.slice(0, 3).join(" · ")})` : ""}`}
              </span>
            </button>
          </div>
        )}
      {currentPlanValid && autoFixNotice && (
        <div className="wt-verdict-cta-bar is-applied" data-testid="calc-autofix-notice">
          <span style={{ fontSize: 12.5, color: "var(--color-token)", fontWeight: 600 }}>
            {autoFixNotice}
          </span>
        </div>
      )}
    </div>
  );
}

function InlineFitAlertBox({ plan }: { plan: DeployPlanReport }) {
  const { q1Fit } = plan.fourQuestions;
  if (q1Fit.blockers.length === 0 && q1Fit.silentRewrites.length === 0) return null;
  const hasBlockers = q1Fit.blockers.length > 0;
  return (
    <div
      className={`wt-calc-inline-alert ${hasBlockers ? "is-danger" : "is-warn"}`}
      data-testid="calc-inline-fit-alerts"
      role="status"
    >
      {q1Fit.blockers.map((b) => (
        <div key={b.id} className="wt-calc-inline-alert-row is-danger">
          <strong>[阻断] {b.title}：</strong>
          {b.message}
          {b.remediation ? `（建议：${b.remediation}）` : ""}
        </div>
      ))}
      {q1Fit.silentRewrites.map((rw) => (
        <div key={rw.id} className="wt-calc-inline-alert-row is-warn">
          <strong>[静默改写 {rw.param}]</strong>（{rw.fromValue} → {rw.toValue}）：{rw.message}
        </div>
      ))}
    </div>
  );
}

function LaunchCommandCard({
  plan,
  canonicalRecommendation,
  hardware3dHref,
  onHandoffToDoctor,
}: {
  plan: DeployPlanReport;
  canonicalRecommendation: CanonicalRecommendedPlan | null;
  hardware3dHref: string | null;
  onHandoffToDoctor?: (() => void) | undefined;
}) {
  const [copied, setCopied] = useState(false);
  const { q2Capacity, q4Recommendation } = plan.fourQuestions;
  const currentPlanValid = isCurrentDeployPlanValid(plan);
  const isTightBudget = currentPlanValid && q2Capacity.oomStatus === "tight_budget_oom_risk";
  const currentPlanCli = useMemo(() => buildCurrentPlanCliHint(plan), [plan]);
  const activeCli = currentPlanValid
    ? currentPlanCli
    : (canonicalRecommendation?.cliHint ?? q4Recommendation.cliHint);
  const activeRationale = currentPlanValid
    ? isTightBudget
      ? "当前配置可启动（显存偏紧，高并发或录图落到区间上界时有 OOM 风险），已按当前参数生成启动命令："
      : "当前配置可装下，已按你选定的并行度、上下文与图模式生成启动命令："
    : (canonicalRecommendation?.rationale ?? q4Recommendation.rationale);
  const hwLinkLabel = formatHardware3dLinkLabel(plan);
  const contextualPrinciples = useMemo(() => selectContextualPrincipleWikiIds(plan), [plan]);

  const handleCopyCli = () => {
    void copyTextToClipboard(activeCli).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  return (
    <article className="wt-card wt-calc-cli-card">
      <div className="wt-calc-cli-head">
        <strong style={{ fontSize: 14.5 }}>
          {currentPlanValid ? "启动命令与下一步验证" : "推荐起步拓扑与启动命令"}
        </strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {activeCli && (
            <button type="button" className="wt-preset-btn" onClick={handleCopyCli}>
              {copied ? "已复制命令" : "复制命令"}
            </button>
          )}
          {onHandoffToDoctor && activeCli && (
            <button
              type="button"
              className="wt-preset-btn"
              data-testid="handoff-to-doctor"
              onClick={onHandoffToDoctor}
            >
              送去配置体检 →
            </button>
          )}
          {hardware3dHref ? (
            <a
              href={hardware3dHref}
              className={currentPlanValid ? "wt-assistant-btn" : "wt-3d-overflow-link"}
              data-testid="calc-open-3d-hardware"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
            >
              {hwLinkLabel}
            </a>
          ) : (
            <span
              className="wt-stat-pill is-warn"
              data-testid="calc-open-3d-hardware-cap-notice"
              aria-disabled="true"
              title={`3D 整机透视最多支持 ${MAX_DEPLOY_OVERLAY_RANKS.toLocaleString()} Ranks`}
            >
              3D 透视上限 {MAX_DEPLOY_OVERLAY_RANKS.toLocaleString()} Ranks（当前{" "}
              {q2Capacity.currentTotalCards.toLocaleString()} Ranks，请调低并行度）
            </span>
          )}
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 13, color: "var(--color-ink-muted)" }}>{activeRationale}</p>
      {activeCli && (
        <pre
          data-testid="calc-handoff-cli"
          style={{
            margin: 0,
            padding: "9px 11px",
            borderRadius: 8,
            background: "var(--color-surface-sunken)",
            border: "1px solid var(--color-line)",
            fontFamily: "var(--font-mono)",
            fontSize: 12.5,
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
          }}
        >
          {activeCli}
        </pre>
      )}
      {currentPlanValid && canonicalRecommendation && currentPlanCli !== canonicalRecommendation.cliHint && (
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--color-ink-muted)" }}>
          <strong>标准整机参考：</strong>
          {canonicalRecommendation.rationale}
        </p>
      )}
      <div
        data-testid="calc-contextual-principles"
        style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}
      >
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--color-ink-muted)" }}>关联原理页：</span>
        {contextualPrinciples.map((id) => (
          <ToolDeepLinkChip key={`ctx-${id}`} link={resolveSafeDeepLink(id)} />
        ))}
        {q4Recommendation.relatedWikiIds.includes("hccl-buffer") &&
          !contextualPrinciples.includes("hccl-buffer") && (
            <ToolDeepLinkChip link={resolveSafeDeepLink("hccl-buffer")} />
          )}
      </div>
    </article>
  );
}

function FourQuestionsDetails({
  plan,
  canonicalRecommendation,
}: {
  plan: DeployPlanReport;
  canonicalRecommendation: CanonicalRecommendedPlan | null;
}) {
  const { q1Fit, q2Capacity, q3Roofline } = plan.fourQuestions;
  const curPrecLabel = formatHumanPrecisionLabel(plan.inputSummary.weightPrecision);
  const recPrec = canonicalRecommendation?.nextState.weightPrecision;
  const recPrecLabel = recPrec ? formatHumanPrecisionLabel(recPrec) : null;
  const q1Tone =
    q1Fit.verdict === "blocked"
      ? "var(--color-danger)"
      : q1Fit.verdict === "warn"
        ? "var(--color-warning)"
        : "var(--color-token)";
  const q2Tone =
    q2Capacity.oomStatus === "fits"
      ? "var(--color-token)"
      : q2Capacity.oomStatus === "tight_budget_oom_risk"
        ? "var(--color-warning)"
        : "var(--color-danger)";
  const q2StatusLabel =
    q2Capacity.oomStatus === "fits"
      ? "装得下"
      : q2Capacity.oomStatus === "tight_budget_oom_risk"
        ? "显存偏紧（有 OOM 风险）"
        : q2Capacity.oomStatus;

  return (
    <div
      className="wt-calc-4q-grid"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
        gap: 12,
      }}
    >
      <article className="wt-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>Q1 · 模型与精度兼容吗</strong>
          <span
            style={{
              padding: "2px 9px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              color: q1Tone,
              border: `1px solid ${q1Tone}`,
            }}
          >
            {q1Fit.verdict === "blocked"
              ? "阻塞"
              : q1Fit.verdict === "warn"
                ? "可跑但有改写/风险"
                : "兼容通过"}
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--color-ink)" }}>{q1Fit.summary}</p>
        {q1Fit.blockers.map((b) => (
          <div key={b.id} style={{ fontSize: 13, color: "var(--color-danger)" }}>
            • <strong>{b.title}</strong>：{b.message}
            {b.remediation ? ` 建议：${b.remediation}` : ""}
          </div>
        ))}
        {q1Fit.silentRewrites.map((rw) => (
          <div key={rw.id} style={{ fontSize: 13, color: "var(--color-warning)" }}>
            • <strong>静默改写 {rw.param}</strong>（{rw.fromValue} → {rw.toValue}）：{rw.message}
          </div>
        ))}
        {q1Fit.warnings.slice(0, 3).map((w) => (
          <div key={w.id} style={{ fontSize: 13, color: "var(--color-ink-muted)" }}>
            • <strong>提示</strong>：{w.title} — {w.message}
          </div>
        ))}
      </article>

      <article className="wt-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>Q2 · 显存装得下吗，剩多少 KV</strong>
          <span
            style={{
              padding: "2px 9px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              color: q2Tone,
              border: `1px solid ${q2Tone}`,
            }}
          >
            {q2StatusLabel}
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--color-ink)" }}>{q2Capacity.summary}</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 13 }}>
          <span>
            当前 {curPrecLabel} 最少卡数：
            <strong>{q2Capacity.minCardsRecommended ?? "超限"}</strong>
            {q2Capacity.minPhysicalCardsRecommended !== null
              ? `（${q2Capacity.minPhysicalCardsRecommended} 物理卡）`
              : ""}
          </span>
          {canonicalRecommendation &&
            recPrec &&
            recPrecLabel &&
            recPrec !== plan.inputSummary.weightPrecision && (
              <span>
                改{recPrecLabel}最少卡数：
                <strong>
                  {canonicalRecommendation.theoreticalMinCards !== null &&
                  canonicalRecommendation.theoreticalMinCards < canonicalRecommendation.canonicalCards
                    ? `理论 ${canonicalRecommendation.theoreticalMinCards} 卡 / 推荐 ${canonicalRecommendation.canonicalCards} 卡`
                    : `${canonicalRecommendation.canonicalCards} 卡`}
                </strong>
              </span>
            )}
          <span>
            单 token 分页 KV：<strong>{fmtBytes(q2Capacity.perTokenPagedKvBytes)}</strong>
          </span>
          {q2Capacity.perSeqFixedLinearStateBytes > 0 && (
            <span>
              单序列线性状态：<strong>{fmtBytes(q2Capacity.perSeqFixedLinearStateBytes)}</strong>
            </span>
          )}
          <span>
            KV 块（{q2Capacity.effectiveBlockSize} tok）：
            <strong>{fmtBytes(q2Capacity.kvBytesPerBlock)}</strong>
          </span>
          <span>
            总词元槽位：
            <strong>{q2Capacity.totalKvTokenSlotsPoint.toLocaleString()}</strong>
          </span>
        </div>
      </article>

      <article className="wt-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>Q3 · 跑起来卡算力还是卡带宽</strong>
          <span className="wt-stat-pill is-warn">{q3Roofline.primaryBottleneck}</span>
        </div>
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--color-ink)" }}>{q3Roofline.summary}</p>
        {plan.roofline.moeRouterDilutedRows !== null && (
          <div style={{ fontSize: 13, color: "var(--color-warning)" }}>
            MoE 路由稀释后单专家有效行 M_eff = {plan.roofline.moeRouterDilutedRows.toFixed(2)}（每卡{" "}
            {plan.roofline.localExpertsPerRank} 个本地专家），Decode 线性层更难爬过脊点。
          </div>
        )}
      </article>
    </div>
  );
}

function SevenStageSection({ plan }: { plan: DeployPlanReport }) {
  const [expandedStage, setExpandedStage] = useState<number | null>(null);

  return (
    <section className="wt-section wt-calc-stages">
      <div className="wt-section-head">
        <h3 className="wt-section-title">单卡显存 7 级冷启动账目拆解</h3>
        <span className="wt-section-meta">
          预算内 = 总显存 × u（{fmtGiB(plan.requestedBytes)}）｜ 预算外 1−u（
          {fmtGiB(plan.unbudgetedHeadroomBytes)}）用来支付录图 + 150 MiB 裕度；HCCL 归入非 Torch
          固定区，不重复扣减
        </span>
      </div>

      <HbmStackedBar plan={plan} />

      <div
        className="wt-card"
        style={{
          padding: 0,
          overflowX: "auto",
        }}
      >
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: 13.5,
          }}
        >
          <thead>
            <tr style={{ background: "var(--color-surface)", borderBottom: "1px solid var(--color-line)" }}>
              <th style={{ textAlign: "left", padding: "9px 12px" }}>阶段</th>
              <th style={{ textAlign: "left", padding: "9px 12px" }}>账目名称</th>
              <th style={{ textAlign: "right", padding: "9px 12px" }}>点估计</th>
              <th style={{ textAlign: "right", padding: "9px 12px" }}>估算区间 [低, 高]</th>
              <th style={{ textAlign: "left", padding: "9px 12px" }}>证据等级</th>
              <th style={{ textAlign: "right", padding: "9px 12px" }}>公式与源码</th>
            </tr>
          </thead>
          <tbody>
            {plan.stages.map((st) => {
              const ev = EVIDENCE_META[st.evidenceLevel];
              const isOpen = expandedStage === st.stageIndex;
              return (
                <Fragment key={st.id}>
                  <tr
                    style={{
                      borderBottom: "1px solid var(--color-line)",
                      background: isOpen ? "var(--color-canvas)" : "transparent",
                    }}
                  >
                    <td
                      style={{
                        padding: "9px 12px",
                        fontFamily: "var(--font-mono)",
                        fontVariantNumeric: "tabular-nums",
                        fontWeight: 700,
                      }}
                    >
                      S{st.stageIndex}
                    </td>
                    <td style={{ padding: "9px 12px", fontWeight: 600 }}>{st.title}</td>
                    <td
                      style={{
                        padding: "9px 12px",
                        textAlign: "right",
                        fontFamily: "var(--font-mono)",
                        fontVariantNumeric: "tabular-nums",
                        fontWeight: 700,
                      }}
                    >
                      {fmtGiB(st.pointEstimateBytes)}
                    </td>
                    <td
                      style={{
                        padding: "9px 12px",
                        textAlign: "right",
                        fontFamily: "var(--font-mono)",
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--color-ink-muted)",
                      }}
                    >
                      {fmtGiBRange(st.lowBytes, st.highBytes)}
                    </td>
                    <td style={{ padding: "9px 12px" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          color: ev.color,
                          background: ev.bg,
                        }}
                      >
                        {ev.tag}
                      </span>
                    </td>
                    <td style={{ padding: "9px 12px", textAlign: "right" }}>
                      <button
                        type="button"
                        className="wt-preset-btn"
                        style={{ padding: "3px 10px", fontSize: 13 }}
                        onClick={() => setExpandedStage(isOpen ? null : st.stageIndex)}
                      >
                        {isOpen ? "收起" : "展开明细"}
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr key={`${st.id}-detail`} style={{ borderBottom: "1px solid var(--color-line)" }}>
                      <td colSpan={6} style={{ padding: "11px 14px", background: "var(--color-surface)" }}>
                        <div style={{ fontFamily: "var(--font-mono)", fontSize: 13, marginBottom: 6 }}>
                          <strong>公式：</strong>
                          {st.formula}
                        </div>
                        {st.notes.map((n) => (
                          <div
                            key={n}
                            style={{ fontSize: 13.5, color: "var(--color-ink-muted)", marginBottom: 4 }}
                          >
                            • {n}
                          </div>
                        ))}
                        <SourceRefList sources={st.sources} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        className="wt-card wt-calc-hccl-box"
        style={{
          borderColor: "color-mix(in srgb, var(--color-comm) 45%, var(--color-line))",
          background: "color-mix(in srgb, var(--color-comm-soft) 50%, var(--color-surface-elevated))",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
          <strong style={{ color: "var(--color-comm)", fontSize: 14.5 }}>
            Stage 5 · HCCL 通信域配置 / 条件复用与不重扣守恒
          </strong>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 13.5, fontWeight: 700 }}>
            逐组配置和 {plan.hcclEstimate.totalConfiguredMiB.toLocaleString()} MiB（
            {plan.hcclEstimate.configuredGroupCount} 组） · 条件复用下界{" "}
            {plan.hcclEstimate.conditionalReuseLowerBoundMiB} MiB（
            {plan.hcclEstimate.uniqueMaterializedGroups.length} 域）
          </span>
        </div>
        <div
          style={{
            padding: "9px 12px",
            borderRadius: 10,
            background: "var(--color-surface-elevated)",
            border: "1px solid color-mix(in srgb, var(--color-comm) 35%, var(--color-line))",
            fontSize: 13.5,
            color: "var(--color-ink)",
          }}
        >
          <strong>严禁在 profile_run 峰值之上二次重扣 HCCL：</strong>
          {plan.workspaceHcclOverlap.explanation}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {plan.hcclEstimate.uniqueMaterializedGroups.map((g) => (
            <div
              key={`${g.groupName}-${g.ranksSignature}-${g.reuseDomain}`}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                background: "var(--color-surface-elevated)",
                border: "1px solid var(--color-line)",
                fontSize: 13,
                fontFamily: "var(--font-mono)",
              }}
            >
              <strong>{g.groupName}</strong> · {g.bufferSizeMiB ?? 0} MiB · domain={g.reuseDomain} · ranks=
              {g.ranksSignature}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function formatReconcileValue(value: number | null, unit: "GiB" | "tokens"): string {
  if (value === null) return "—";
  if (unit === "tokens") return `${Math.round(value).toLocaleString()} tok`;
  return `${value.toFixed(2)} GiB`;
}

function formatReconcileDelta(delta: number | null, unit: "GiB" | "tokens"): string {
  if (delta === null) return "—";
  const sign = delta > 0 ? "+" : "";
  if (unit === "tokens") return `${sign}${Math.round(delta).toLocaleString()} tok`;
  return `${sign}${delta.toFixed(2)} GiB`;
}

export function buildReconcileAssistantAttachment(input: {
  plan: DeployPlanReport;
  recon: LogReconciliationReport;
  lines: string;
  deployAnalysis?: DeployChatAnalysisPayload | undefined;
}) {
  const { plan, recon, lines, deployAnalysis } = input;
  const sanitizeControlJoined = (raw: string) => {
    const pass1 = sanitizeDiagnosticText(stripTerminalControlSequences(raw));
    const noControls = stripDiagnosticControlAndInvisibleChars(pass1.sanitized);
    if (noControls === pass1.sanitized) return pass1;
    const pass2 = sanitizeDiagnosticText(noControls);
    return {
      sanitized: pass2.sanitized,
      redactionCount: pass1.redactionCount + pass2.redactionCount,
    };
  };
  const sanitizeSingleLineLabel = (raw: string, fallback: string) => {
    const res = sanitizeControlJoined(raw);
    const clean = res.sanitized.replace(/[\r\n\t]+/g, " ").trim();
    return {
      text: clean || fallback,
      count: res.redactionCount,
    };
  };
  const specLabel = sanitizeSingleLineLabel(plan.spec.name, "custom-model");
  const cardLabel = sanitizeSingleLineLabel(plan.card.name, plan.card.id);
  const cardShortLabel = sanitizeSingleLineLabel(plan.card.shortName, plan.card.id);
  const summaryClean = sanitizeControlJoined(recon.summary);
  const safeSpecName = specLabel.text;
  const safeCardName = cardLabel.text;
  const safeCardShort = cardShortLabel.text;
  const safeSummary = summaryClean.sanitized.replace(/[\r\n\t]+/g, " ").trim();
  const safeLines = sanitizeControlJoined(lines).sanitized;
  const rawPrompt = [
    `我在昇腾 ${safeCardName} 上用 ${safeSpecName}（${plan.inputSummary.weightPrecision}，TP=${plan.inputSummary.tpSize}，PP=${plan.inputSummary.ppSize}，EP=${plan.inputSummary.enableEp ? plan.inputSummary.epWorldSize : "关"}，u=${plan.inputSummary.gpuMemoryUtilization}）做启动日志对账：`,
    safeSummary,
    safeLines,
    "请结合 vLLM-Ascend 7 级显存账目与 HCCL 不二次扣减守恒，帮我分析偏差根因和调参建议。",
  ].join("\n\n");
  const promptResult = sanitizeDiagnosticText(rawPrompt);
  const redactionCount =
    specLabel.count +
    Math.max(cardLabel.count, cardShortLabel.count) +
    summaryClean.redactionCount +
    promptResult.redactionCount;
  const safeTitle = sanitizeDiagnosticText(
    `启动日志对账脱敏快照（${safeSpecName} · ${safeCardShort}）`,
  ).sanitized;
  const safeSuggestedQuestion = sanitizeDiagnosticText(
    `请结合 ${safeSpecName} 在 ${safeCardShort} 上的 7 级显存对账结果，分析偏差根因与调参建议。`,
  ).sanitized;
  return {
    title: safeTitle,
    summary: safeSummary,
    sanitizedBlock: promptResult.sanitized,
    redactionCount,
    suggestedQuestion: safeSuggestedQuestion,
    ...(deployAnalysis ? { analysis: deployAnalysis } : {}),
  };
}

function ReconcileLogSection({
  plan,
  deployAnalysis,
  hardware3dHref,
  logText,
  onLogTextChange,
  activeTemplateId,
  onApplyTemplate,
}: {
  plan: DeployPlanReport;
  deployAnalysis?: DeployChatAnalysisPayload | undefined;
  hardware3dHref: string | null;
  logText: string;
  onLogTextChange: (next: string) => void;
  activeTemplateId: string | null;
  onApplyTemplate: (tpl: SampleStartupLogTemplate) => void;
}) {
  const assistant = useOptionalWikiAssistant();
  const parsed = useMemo(() => parseAscendStartupLog(logText), [logText]);
  const recon: LogReconciliationReport = useMemo(() => reconcileStartupLog(plan, parsed), [plan, parsed]);

  const handleAskAssistant = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!assistant) return;
    const lines = recon.items
      .filter((it) => it.status !== "missing")
      .map(
        (it) =>
          `- ${it.title}: 实测 ${formatReconcileValue(it.measured, it.unit)} vs 预测 [${it.predictedLow}, ${it.predictedHigh}] ${it.unit}（${RECON_STATUS_META[it.status].label}，Δ=${formatReconcileDelta(it.delta, it.unit)}）`,
      )
      .join("\n");
    assistant.openChat({
      pendingAttachment: buildReconcileAssistantAttachment({ plan, recon, lines, deployAnalysis }),
      submit: false,
      trigger: event.currentTarget,
    });
  };

  return (
    <section className="wt-section wt-calc-reconcile">
      <div className="wt-presets">
        <span className="wt-presets-label">示例启动日志（点击自动同步上方模型与卡型）：</span>
        {SAMPLE_ASCEND_STARTUP_LOGS.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            className={`wt-preset-btn${activeTemplateId === tpl.id ? " is-active" : ""}`}
            onClick={() => onApplyTemplate(tpl)}
          >
            <span>{tpl.title}</span>
            <span
              style={{
                padding: "1px 7px",
                borderRadius: 999,
                fontSize: 12,
                background: tpl.isReferenceTemplate ? "var(--color-weight-soft)" : "var(--color-kv-soft)",
                color: tpl.isReferenceTemplate ? "var(--color-warning)" : "var(--color-kv)",
                fontWeight: 700,
              }}
            >
              {tpl.isReferenceTemplate ? "参考模板 · 非真机实测" : "910B3 真机实测 [M]"}
            </span>
          </button>
        ))}
        <button type="button" className="wt-preset-btn" onClick={() => onLogTextChange("")}>
          清空日志
        </button>
      </div>

      <div className="wt-editor-card">
        <div className="wt-editor-head">
          <span className="wt-editor-title">
            粘贴真实 vllm serve 启动日志（自动解析权重 / profile_run / KV / ACLGraph）
          </span>
          <span className="wt-baseline-pill">
            对照基准：{plan.spec.name} · {plan.card.shortName} · TP={plan.inputSummary.tpSize} · u=
            {plan.inputSummary.gpuMemoryUtilization.toFixed(2)}
          </span>
        </div>
        <textarea
          className="wt-textarea"
          data-testid="calc-log-input"
          value={logText}
          onChange={(e) => onLogTextChange(e.target.value)}
          placeholder="粘贴包含 Loading model weights took / Memory profiling takes / Available KV cache memory / NPU KV cache size / Graph capturing finished / Actual usage 的启动日志..."
        />
      </div>

      <div
        className={`wt-summary-bar${recon.overallStatus === "aligned" ? " is-pass" : recon.overallStatus === "oom-risk" ? " is-blocked" : ""}`}
      >
        <div className="wt-summary-left">
          <span
            className={
              recon.overallStatus === "oom-risk"
                ? "wt-blocked-banner"
                : recon.overallStatus === "aligned"
                  ? "wt-pass-banner"
                  : "wt-warn-banner"
            }
          >
            {recon.summary}
          </span>
          <span className="wt-stat-pill">已提取行：{parsed.matchedLines.length}</span>
          {recon.impliedKvBytesPerToken !== null && (
            <span className="wt-stat-pill is-warn">
              日志反推单 token KV：{fmtBytes(recon.impliedKvBytesPerToken)}
            </span>
          )}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {assistant && (
            <button type="button" className="wt-assistant-btn" onClick={handleAskAssistant}>
              送入问答助手分析偏差
            </button>
          )}
          {hardware3dHref ? (
            <a
              href={hardware3dHref}
              className={isCurrentDeployPlanValid(plan) ? "wt-assistant-btn" : "wt-3d-overflow-link"}
              data-testid="calc-open-3d-hardware"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
            >
              {formatHardware3dLinkLabel(plan)}
            </a>
          ) : (
            <span
              className="wt-stat-pill is-warn"
              data-testid="calc-open-3d-hardware-cap-notice"
              aria-disabled="true"
            >
              3D 透视上限 {MAX_DEPLOY_OVERLAY_RANKS.toLocaleString()} Ranks（当前{" "}
              {plan.fourQuestions.q2Capacity.currentTotalCards.toLocaleString()} Ranks）
            </span>
          )}
        </div>
      </div>

      <div
        data-testid="hccl-no-double-count-guard"
        style={{
          padding: "10px 14px",
          borderRadius: "var(--radius-field)",
          border: "1px solid color-mix(in srgb, var(--color-comm) 42%, var(--color-line))",
          background: "color-mix(in srgb, var(--color-comm-soft) 55%, var(--color-surface-elevated))",
          fontSize: 13.5,
          color: "var(--color-ink)",
        }}
      >
        <strong style={{ color: "var(--color-comm)" }}>
          HCCL 不二次扣减守恒（hcclDoubleCounted: {String(recon.hcclDoubleCounted)}）：
        </strong>
        {recon.hcclAccountingNote}
      </div>

      {recon.logErrors.length > 0 && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: "var(--radius-field)",
            border: "1px solid var(--color-danger)",
            background: "color-mix(in srgb, var(--color-danger) 10%, var(--color-surface-elevated))",
            color: "var(--color-danger)",
            fontSize: 13.5,
          }}
        >
          <strong>日志中检测到启动异常 / OOM 报错：</strong>
          {recon.logErrors.map((err) => (
            <div key={err} style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, marginTop: 4 }}>
              {err}
            </div>
          ))}
        </div>
      )}

      <div className="wt-card" style={{ padding: 0, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead>
            <tr style={{ background: "var(--color-surface)", borderBottom: "1px solid var(--color-line)" }}>
              <th style={{ textAlign: "left", padding: "9px 12px" }}>对账项</th>
              <th style={{ textAlign: "right", padding: "9px 12px" }}>静态估算区间</th>
              <th style={{ textAlign: "right", padding: "9px 12px" }}>日志实测值</th>
              <th style={{ textAlign: "right", padding: "9px 12px" }}>偏差 Δ</th>
              <th style={{ textAlign: "left", padding: "9px 12px" }}>状态</th>
              <th style={{ textAlign: "left", padding: "9px 12px" }}>诊断结论与可能成因</th>
            </tr>
          </thead>
          <tbody>
            {recon.items.map((it) => {
              const st = RECON_STATUS_META[it.status];
              return (
                <tr key={it.id} style={{ borderBottom: "1px solid var(--color-line)" }}>
                  <td style={{ padding: "9px 12px", fontWeight: 600 }}>{it.title}</td>
                  <td
                    style={{
                      padding: "9px 12px",
                      textAlign: "right",
                      fontFamily: "var(--font-mono)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    [{it.unit === "tokens" ? it.predictedLow.toLocaleString() : it.predictedLow.toFixed(2)},{" "}
                    {it.unit === "tokens" ? it.predictedHigh.toLocaleString() : it.predictedHigh.toFixed(2)}]{" "}
                    {it.unit === "tokens" ? "tok" : "GiB"}
                  </td>
                  <td
                    style={{
                      padding: "9px 12px",
                      textAlign: "right",
                      fontFamily: "var(--font-mono)",
                      fontVariantNumeric: "tabular-nums",
                      fontWeight: 700,
                    }}
                  >
                    {formatReconcileValue(it.measured, it.unit)}
                  </td>
                  <td
                    style={{
                      padding: "9px 12px",
                      textAlign: "right",
                      fontFamily: "var(--font-mono)",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatReconcileDelta(it.delta, it.unit)}
                  </td>
                  <td style={{ padding: "9px 12px" }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        color: st.color,
                        background: st.bg,
                        border: `1px solid ${st.border}`,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {st.label}
                    </span>
                  </td>
                  <td style={{ padding: "9px 12px", color: "var(--color-ink-muted)" }}>
                    <div style={{ color: "var(--color-ink)" }}>{it.summary}</div>
                    {it.likelyRootCauses.map((c) => (
                      <div key={c} style={{ fontSize: 13, marginTop: 3 }}>
                        • {c}
                      </div>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const DENSE_PRESET_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "qwen3-0.6b", label: "Qwen3-0.6B（0.6B · Dense · GQA）" },
  { id: "qwen3-8b", label: "Qwen3-8B（8.2B · Dense · 入门标尺）" },
  { id: "qwen3-32b", label: "Qwen3-32B（32.8B · Dense · GQA）" },
];

const MOE_PRESET_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "qwen3-30b-a3b", label: "Qwen3-30B-A3B（30.5B/3.3B · MoE 128E）" },
  { id: "qwen3-235b-a22b", label: "Qwen3-235B-A22B（235B/22B · MoE 128E）" },
];

function ModelPickerBar({
  mode,
  selectedValue,
  archTag,
  useCustomJson,
  customEditorOpen,
  smartNote,
  onSelectModel,
  onToggleCustomJson,
  onResetToStandard,
}: {
  mode: "quick-screen" | "minimal" | "full";
  selectedValue: string;
  archTag: string | null;
  useCustomJson: boolean;
  customEditorOpen: boolean;
  smartNote?: string | null | undefined;
  onSelectModel: (value: string) => void;
  onToggleCustomJson: () => void;
  onResetToStandard: () => void;
}) {
  return (
    <div className="wt-calc-model-picker" data-testid="calc-model-picker">
      <div className="wt-calc-panel-head">
        <span className="wt-calc-panel-eyebrow">① 模型与架构</span>
        {archTag && (
          <span className="wt-calc-arch-tag" data-testid="calc-model-arch-tag">
            {archTag}
          </span>
        )}
      </div>

      <div className="wt-calc-model-row">
        <select
          className="wt-select wt-calc-model-select"
          data-testid="calc-model-select"
          aria-label="选择模型预设"
          value={selectedValue}
          onChange={(e) => {
            if (e.target.value !== "__custom__") {
              onSelectModel(e.target.value);
            }
          }}
        >
          <optgroup label="标准主线">
            {DENSE_PRESET_OPTIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="MoE">
            {MOE_PRESET_OPTIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </optgroup>
          {mode === "full" && (
            <optgroup label="异构 MLA·KDA·Engram">
              {WAVE4_DEMO_PRESETS.map((demo) => (
                <option key={demo.id} value={`wave4:${demo.id}`}>
                  {DEMO_HUMAN_LABELS[demo.id]}
                </option>
              ))}
            </optgroup>
          )}
          {selectedValue === "__custom__" && (
            <option value="__custom__">自定义 HuggingFace config.json</option>
          )}
        </select>

        <button
          type="button"
          data-testid="calc-toggle-custom-json"
          className={`wt-preset-btn wt-calc-json-btn${useCustomJson && selectedValue === "__custom__" ? " is-active" : ""}`}
          title="拖拽或粘贴 HuggingFace config.json 原文"
          onClick={onToggleCustomJson}
        >
          {customEditorOpen ? "收起 JSON" : "+ config.json"}
        </button>

        {useCustomJson && selectedValue === "__custom__" && !customEditorOpen && (
          <button
            type="button"
            className="wt-preset-btn wt-calc-json-btn"
            onClick={onResetToStandard}
            title="恢复默认 Qwen3-8B 内置预设"
          >
            恢复预设
          </button>
        )}
      </div>

      {mode === "full" && (
        <p className="wt-calc-smart-hint" data-testid="calc-smart-starter-hint">
          {smartNote ?? "切换模型或切入 PD 模式时自动带入可行起步精度与并行，避免满屏爆红 OOM。"}
        </p>
      )}
    </div>
  );
}

function CalcControlsBar({
  mode,
  compact = false,
  state,
  isMoe,
  onPatch,
}: {
  mode: "quick-screen" | "minimal" | "full";
  compact?: boolean | undefined;
  state: CalcState;
  isMoe: boolean;
  onPatch: (patch: Partial<CalcState>) => void;
}) {
  const externalMaxLenToken = `${state.autoMaxModelLen ?? ""}:${state.maxModelLen}`;
  const [maxLenDraftState, setMaxLenDraftState] = useState<{ token: string; value: string } | null>(null);
  const activeMaxLenDraft = maxLenDraftState?.token === externalMaxLenToken ? maxLenDraftState.value : null;

  if (compact && mode === "full") {
    return (
      <div className="wt-calc-controls-compact" data-testid="calc-controls-compact">
        <div className="wt-calc-panel-head">
          <span className="wt-calc-panel-eyebrow">② 机器、精度与并行</span>
          <span className="wt-calc-panel-meta mono">
            共 {state.tpSize * state.ppSize * state.dpSize * state.pcpSize} 逻辑卡
          </span>
        </div>

        <div className="wt-calc-grid-2">
          <label className="wt-field" style={{ minWidth: 0 }}>
            <span className="wt-field-label">昇腾硬件卡型</span>
            <select
              className="wt-select"
              data-testid="calc-card-select"
              value={state.cardId}
              onChange={(e) => onPatch({ cardId: e.target.value as AscendCalcCardId })}
            >
              {ASCEND_CALC_CARDS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="wt-field" style={{ minWidth: 0 }}>
            <span className="wt-field-label">权重精度</span>
            <select
              className="wt-select"
              data-testid="calc-precision-select"
              value={state.weightPrecision}
              onChange={(e) =>
                onPatch({ weightPrecision: e.target.value as WeightPrecision, activationDtype: undefined })
              }
            >
              {PRECISION_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="wt-field" style={{ minWidth: 0 }}>
          <span className="wt-field-label">张量并行 TP（卡数）</span>
          <div className="wt-segmented" style={{ padding: 2 }}>
            {Array.from(new Set([1, 2, 4, 8, 16, state.tpSize]))
              .sort((a, b) => a - b)
              .map((tp) => (
                <button
                  key={tp}
                  type="button"
                  data-testid={`calc-tp-${tp}`}
                  className={`wt-seg-btn${state.tpSize === tp ? " is-active" : ""}`}
                  style={{ padding: "4px 9px", flex: "1 1 0" }}
                  onClick={() => onPatch({ tpSize: tp })}
                >
                  {tp}
                </button>
              ))}
          </div>
        </div>

        <div className="wt-calc-parallel-mini">
          <label className="wt-field" style={{ minWidth: 0 }}>
            <span className="wt-field-label">PP</span>
            <select
              className="wt-select"
              data-testid="calc-quick-pp"
              value={state.ppSize}
              onChange={(e) => onPatch({ ppSize: Number(e.target.value) })}
            >
              {Array.from(new Set([1, 2, 4, 8, state.ppSize]))
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    PP={n}
                  </option>
                ))}
            </select>
          </label>

          <label className="wt-field" style={{ minWidth: 0 }}>
            <span className="wt-field-label">DP</span>
            <select
              className="wt-select"
              data-testid="calc-quick-dp"
              value={state.dpSize}
              onChange={(e) => onPatch({ dpSize: Number(e.target.value) })}
            >
              {Array.from(new Set([1, 2, 4, 8, state.dpSize]))
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    DP={n}
                  </option>
                ))}
            </select>
          </label>

          {isMoe ? (
            <label className="wt-checkbox-label" style={{ alignSelf: "end", justifyContent: "center" }}>
              <input
                type="checkbox"
                data-testid="calc-ep-checkbox"
                checked={state.enableEp}
                onChange={(e) => onPatch({ enableEp: e.target.checked })}
              />
              <span>开启 EP</span>
            </label>
          ) : (
            <div className="wt-calc-dense-tag" title="稠密模型无需专家并行">
              Dense 全参
            </div>
          )}
        </div>

        <div className="wt-calc-grid-2">
          <label className="wt-field" style={{ minWidth: 0 }}>
            <span className="wt-field-label">显存预算 u = {state.gpuMemoryUtilization.toFixed(2)}</span>
            <input
              type="range"
              min={0.7}
              max={0.98}
              step={0.01}
              value={state.gpuMemoryUtilization}
              onChange={(e) =>
                onPatch({
                  gpuMemoryUtilization: Math.min(0.99, Math.max(0.1, Number(e.target.value) || 0.9)),
                })
              }
              style={{ accentColor: "var(--color-accent)", height: 36 }}
            />
          </label>

          <label className="wt-field" style={{ minWidth: 0 }}>
            <span className="wt-field-label">目标上下文长度</span>
            <input
              className="wt-input"
              type={state.autoMaxModelLen || activeMaxLenDraft !== null ? "text" : "number"}
              min={state.autoMaxModelLen || activeMaxLenDraft !== null ? undefined : 1}
              max={state.autoMaxModelLen || activeMaxLenDraft !== null ? undefined : 1048576}
              step={state.autoMaxModelLen || activeMaxLenDraft !== null ? undefined : 1024}
              value={activeMaxLenDraft ?? state.autoMaxModelLen ?? state.maxModelLen}
              onBlur={() => setMaxLenDraftState(null)}
              onChange={(e) => {
                const rawVal = e.target.value;
                const trimmed = rawVal.trim().toLowerCase();
                if (trimmed === "auto" || trimmed === "-1") {
                  setMaxLenDraftState(null);
                  onPatch({ autoMaxModelLen: trimmed });
                } else if (/^\d+$/.test(trimmed)) {
                  const parsedNum = Number(trimmed);
                  if (Number.isSafeInteger(parsedNum) && parsedNum >= 1) {
                    setMaxLenDraftState(null);
                    const boundedNum = Math.min(1_048_576, parsedNum);
                    onPatch(
                      state.autoMaxModelLen
                        ? { autoMaxModelLen: undefined, maxModelLen: boundedNum }
                        : { maxModelLen: boundedNum },
                    );
                  }
                } else {
                  setMaxLenDraftState({ token: externalMaxLenToken, value: rawVal });
                }
              }}
            />
          </label>
        </div>
      </div>
    );
  }

  return (
    <div className="wt-controls-bar wt-calc-controls">
      <label className="wt-field" style={{ minWidth: 220 }}>
        <span className="wt-field-label">昇腾硬件卡型</span>
        <select
          className="wt-select"
          value={state.cardId}
          onChange={(e) => onPatch({ cardId: e.target.value as AscendCalcCardId })}
        >
          {ASCEND_CALC_CARDS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      <label className="wt-field" style={{ minWidth: 185 }}>
        <span className="wt-field-label">权重精度</span>
        <select
          className="wt-select"
          value={state.weightPrecision}
          onChange={(e) =>
            onPatch({ weightPrecision: e.target.value as WeightPrecision, activationDtype: undefined })
          }
        >
          {PRECISION_OPTIONS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <div className="wt-field" style={{ minWidth: 185 }}>
        <span className="wt-field-label">张量并行 TP（卡数）</span>
        <div className="wt-segmented" style={{ padding: 2 }}>
          {Array.from(new Set([1, 2, 4, 8, 16, state.tpSize]))
            .sort((a, b) => a - b)
            .map((tp) => (
              <button
                key={tp}
                type="button"
                data-testid={`calc-tp-${tp}`}
                className={`wt-seg-btn${state.tpSize === tp ? " is-active" : ""}`}
                style={{ padding: "4px 9px" }}
                onClick={() => onPatch({ tpSize: tp })}
              >
                {tp}
              </button>
            ))}
        </div>
      </div>

      {mode !== "quick-screen" && isMoe && (
        <label className="wt-checkbox-label">
          <input
            type="checkbox"
            checked={state.enableEp}
            onChange={(e) => onPatch({ enableEp: e.target.checked })}
          />
          <span>开启专家并行 EP</span>
        </label>
      )}

      {mode === "minimal" && (
        <>
          <label className="wt-field" style={{ minWidth: 120 }}>
            <span className="wt-field-label">Prefill tokens</span>
            <input
              className="wt-input"
              type="number"
              min={1}
              max={1048576}
              step={128}
              value={state.prefillTokens}
              onChange={(e) =>
                onPatch({
                  prefillTokens: Math.min(1_048_576, Math.max(1, Number(e.target.value) || 512)),
                })
              }
            />
          </label>
          <label className="wt-field" style={{ minWidth: 115 }}>
            <span className="wt-field-label">Decode 批 B</span>
            <input
              className="wt-input"
              type="number"
              min={1}
              max={65536}
              value={state.decodeBatchSize}
              onChange={(e) =>
                onPatch({
                  decodeBatchSize: Math.min(65_536, Math.max(1, Number(e.target.value) || 16)),
                })
              }
            />
          </label>
          <label className="wt-field" style={{ minWidth: 130 }}>
            <span className="wt-field-label">Decode 上下文长</span>
            <input
              className="wt-input"
              type="number"
              min={1}
              max={1048576}
              step={512}
              value={state.decodeContextLen}
              onChange={(e) =>
                onPatch({
                  decodeContextLen: Math.min(1_048_576, Math.max(1, Number(e.target.value) || 4096)),
                })
              }
            />
          </label>
        </>
      )}

      {mode === "full" && (
        <>
          <label className="wt-field" style={{ minWidth: 145 }}>
            <span className="wt-field-label">目标上下文长度</span>
            <input
              className="wt-input"
              type={state.autoMaxModelLen || activeMaxLenDraft !== null ? "text" : "number"}
              min={state.autoMaxModelLen || activeMaxLenDraft !== null ? undefined : 1}
              max={state.autoMaxModelLen || activeMaxLenDraft !== null ? undefined : 1048576}
              step={state.autoMaxModelLen || activeMaxLenDraft !== null ? undefined : 1024}
              value={activeMaxLenDraft ?? state.autoMaxModelLen ?? state.maxModelLen}
              onBlur={() => setMaxLenDraftState(null)}
              onChange={(e) => {
                const rawVal = e.target.value;
                const trimmed = rawVal.trim().toLowerCase();
                if (trimmed === "auto" || trimmed === "-1") {
                  setMaxLenDraftState(null);
                  onPatch({ autoMaxModelLen: trimmed });
                } else if (/^\d+$/.test(trimmed)) {
                  const parsedNum = Number(trimmed);
                  if (Number.isSafeInteger(parsedNum) && parsedNum >= 1) {
                    setMaxLenDraftState(null);
                    const boundedNum = Math.min(1_048_576, parsedNum);
                    onPatch(
                      state.autoMaxModelLen
                        ? { autoMaxModelLen: undefined, maxModelLen: boundedNum }
                        : { maxModelLen: boundedNum },
                    );
                  }
                } else {
                  setMaxLenDraftState({ token: externalMaxLenToken, value: rawVal });
                }
              }}
            />
          </label>

          <label className="wt-field" style={{ minWidth: 180 }}>
            <span className="wt-field-label">显存预算占比 u = {state.gpuMemoryUtilization.toFixed(2)}</span>
            <input
              type="range"
              min={0.7}
              max={0.98}
              step={0.01}
              value={state.gpuMemoryUtilization}
              onChange={(e) =>
                onPatch({
                  gpuMemoryUtilization: Math.min(0.99, Math.max(0.1, Number(e.target.value) || 0.9)),
                })
              }
              style={{ accentColor: "var(--color-accent)", height: 36 }}
            />
          </label>
        </>
      )}
    </div>
  );
}

export function resolveUiSpeculativeMethod(
  speculativeConfig?: Readonly<Record<string, unknown>> | undefined,
  numSpecTokens?: number | undefined,
): string {
  if (speculativeConfig) {
    return inferEffectiveSpeculativeMethod(speculativeConfig).trim().toLowerCase();
  }
  return numSpecTokens && numSpecTokens > 0 ? "mtp" : "";
}

function AdvancedCalcControls({
  state,
  isMoe,
  open,
  onOpenChange,
  onPatch,
}: {
  state: CalcState;
  isMoe: boolean;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  onPatch: (patch: Partial<CalcState>) => void;
}) {
  const activeSpecMethod = resolveUiSpeculativeMethod(state.speculativeConfig, state.numSpecTokens);
  const activeSpecTokens =
    state.numSpecTokens ??
    (typeof state.speculativeConfig?.num_speculative_tokens === "number"
      ? state.speculativeConfig.num_speculative_tokens
      : 0);

  return (
    <details
      className="wt-advanced-details"
      data-testid="calc-advanced-controls"
      open={open}
      onToggle={(e) => onOpenChange(e.currentTarget.open)}
    >
      <summary className="wt-advanced-summary">
        <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 10px" }}>
          <span className="wt-advanced-summary-title">
            进阶参数微调（多维并行 / KV 压缩 / 投机解码 / 图模式 / Roofline 批假设）
          </span>
          <span className="wt-advanced-summary-meta">
            PP={state.ppSize} · DP={state.dpSize} · PCP={state.pcpSize} · DCP={state.dcpSize} · KV=
            {state.kvCacheDtype} · NZ={state.weightNzMode} · 图={state.cudagraphMode}
            {activeSpecMethod && activeSpecTokens > 0
              ? ` · 投机=${activeSpecMethod}×${activeSpecTokens}`
              : ""}
            {state.useV2ModelRunner !== undefined ? ` · V2=${state.useV2ModelRunner ? "开" : "关"}` : ""}
          </span>
        </span>
        <span className="wt-advanced-summary-cta">{open ? "收起进阶参数" : "展开微调"}</span>
      </summary>

      <div className="wt-advanced-body">
        <div className="wt-advanced-group">
          <span className="wt-advanced-group-title">多维并行与长序列切分</span>
          <div className="wt-advanced-row">
            <label className="wt-field" style={{ minWidth: 96 }}>
              <span className="wt-field-label">流水线 PP</span>
              <select
                className="wt-select"
                data-testid="calc-pp-select"
                value={state.ppSize}
                onChange={(e) => onPatch({ ppSize: Number(e.target.value) })}
              >
                {Array.from(new Set([1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, state.ppSize]))
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      PP={n}
                    </option>
                  ))}
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 96 }}>
              <span className="wt-field-label">数据并行 DP</span>
              <select
                className="wt-select"
                data-testid="calc-dp-select"
                value={state.dpSize}
                onChange={(e) => onPatch({ dpSize: Number(e.target.value) })}
              >
                {Array.from(new Set([1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, state.dpSize]))
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      DP={n}
                    </option>
                  ))}
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 118 }}>
              <span className="wt-field-label">PCP（Prefill 切分）</span>
              <select
                className="wt-select"
                data-testid="calc-pcp-select"
                value={state.pcpSize}
                onChange={(e) => onPatch({ pcpSize: Number(e.target.value) })}
              >
                {Array.from(new Set([1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, state.pcpSize]))
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      PCP={n}
                    </option>
                  ))}
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 118 }}>
              <span className="wt-field-label">DCP（Decode 切分）</span>
              <select
                className="wt-select"
                data-testid="calc-dcp-select"
                value={state.dcpSize}
                onChange={(e) => onPatch({ dcpSize: Number(e.target.value) })}
              >
                {Array.from(new Set([1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, state.dcpSize]))
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      DCP={n}
                    </option>
                  ))}
              </select>
            </label>

            {isMoe && state.enableEp && (
              <>
                <label
                  className="wt-checkbox-label"
                  title={state.tpSize <= 1 ? "仅在 EP=开 且 TP>1 时生效" : "每卡全量复制共享专家以省 TP 归约"}
                >
                  <input
                    type="checkbox"
                    data-testid="calc-shared-expert-dp"
                    disabled={state.tpSize <= 1}
                    checked={state.tpSize > 1 && Boolean(state.enableSharedExpertDp)}
                    onChange={(e) => onPatch({ enableSharedExpertDp: e.target.checked || undefined })}
                  />
                  <span>enable_shared_expert_dp{state.tpSize <= 1 ? " (需TP>1)" : ""}</span>
                </label>

                <label className="wt-checkbox-label">
                  <input
                    type="checkbox"
                    data-testid="calc-eplb-toggle"
                    checked={Boolean(state.enableEplb)}
                    onChange={(e) =>
                      onPatch({
                        enableEplb: e.target.checked || undefined,
                        ...(!e.target.checked ? { numRedundantExperts: undefined } : {}),
                      })
                    }
                  />
                  <span>开启 EPLB</span>
                </label>

                {state.enableEplb && (
                  <label className="wt-field" style={{ minWidth: 120 }}>
                    <span className="wt-field-label">EPLB 冗余专家数</span>
                    <input
                      className="wt-input"
                      data-testid="calc-eplb-redundant"
                      type="number"
                      min={0}
                      max={512}
                      value={state.numRedundantExperts ?? 0}
                      onChange={(e) => {
                        const n = Math.max(0, Math.min(512, Math.trunc(Number(e.target.value) || 0)));
                        onPatch({ numRedundantExperts: n > 0 ? n : undefined });
                      }}
                    />
                  </label>
                )}
              </>
            )}
          </div>
        </div>

        <div className="wt-advanced-group">
          <span className="wt-advanced-group-title">KV 缓存精度、权重格式与图捕获模式</span>
          <div className="wt-advanced-row">
            <label className="wt-field" style={{ minWidth: 145 }}>
              <span className="wt-field-label">KV Cache 精度</span>
              <select
                className="wt-select"
                value={state.kvCacheDtype}
                onChange={(e) => onPatch({ kvCacheDtype: e.target.value as KvCacheDtype })}
              >
                <option value="auto">auto（同权重 2B）</option>
                <option value="int8">int8（C8 压缩）</option>
                <option value="mxfp8">mxfp8（A5 原生）</option>
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 155 }}>
              <span className="wt-field-label">权重排布 weight_nz_mode</span>
              <select
                className="wt-select"
                value={state.weightNzMode}
                onChange={(e) => onPatch({ weightNzMode: Number(e.target.value) as 0 | 1 | 2 })}
              >
                <option value={1}>1（默认按需）</option>
                <option value={2}>2（强制 FRACTAL_NZ）</option>
                <option value={0}>0（关闭）</option>
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 215 }}>
              <span className="wt-field-label">图捕获模式 cudagraph_mode</span>
              <select
                className="wt-select"
                value={state.cudagraphMode}
                onChange={(e) => onPatch({ cudagraphMode: e.target.value as CudaGraphMode })}
              >
                {CUDAGRAPH_OPTIONS.map((cg) => (
                  <option key={cg.value} value={cg.value}>
                    {cg.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 135 }}>
              <span className="wt-field-label">代码规则基线</span>
              <select
                className="wt-select"
                value={state.version}
                onChange={(e) => onPatch({ version: e.target.value as RuleVersion })}
              >
                <option value="v0.30.0">v0.30.0（推荐）</option>
                <option value="v0.32.0rc">v0.32.0rc（预览）</option>
                <option value="v0.34.0">v0.34.0（预览）</option>
                <option value="main">main（最新）</option>
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 210 }}>
              <span className="wt-field-label">Model Runner V2</span>
              <select
                className="wt-select"
                data-testid="calc-v2-runner-select"
                value={state.useV2ModelRunner === undefined ? "auto" : state.useV2ModelRunner ? "1" : "0"}
                onChange={(e) =>
                  onPatch({
                    useV2ModelRunner:
                      e.target.value === "1" ? true : e.target.value === "0" ? false : undefined,
                  })
                }
              >
                <option value="auto">默认（随版本自动）</option>
                <option value="1">开启（VLLM_USE_V2_MODEL_RUNNER=1）</option>
                <option value="0">关闭（VLLM_USE_V2_MODEL_RUNNER=0）</option>
              </select>
            </label>

            <label className="wt-field" style={{ minWidth: 185 }}>
              <span className="wt-field-label">投机解码方法</span>
              <select
                className="wt-select"
                data-testid="calc-spec-method-select"
                value={activeSpecMethod}
                onChange={(e) => {
                  const nextMethod = e.target.value;
                  if (!nextMethod) {
                    onPatch({ numSpecTokens: undefined, speculativeConfig: undefined });
                    return;
                  }
                  const defaultK = nextMethod === "mtp" ? 1 : 3;
                  const nextK = activeSpecTokens > 0 ? activeSpecTokens : defaultK;
                  onPatch({
                    numSpecTokens: nextK,
                    speculativeConfig: {
                      ...(state.speculativeConfig ?? {}),
                      method: nextMethod,
                      num_speculative_tokens: nextK,
                    },
                  });
                }}
              >
                <option value="">关闭（常规自回归）</option>
                <option value="mtp">MTP（内置草稿层）</option>
                <option value="dspark">DSpark（一体/独立草稿）</option>
                <option value="eagle3">Eagle3（独立草稿）</option>
                <option value="draft_model">Draft Model（独立草稿）</option>
                {activeSpecMethod &&
                  !["mtp", "dspark", "eagle3", "draft_model"].includes(activeSpecMethod) && (
                    <option value={activeSpecMethod}>{activeSpecMethod}</option>
                  )}
              </select>
            </label>

            {activeSpecMethod && (
              <label className="wt-field" style={{ minWidth: 118 }}>
                <span className="wt-field-label">草稿步数 k</span>
                <input
                  className="wt-input"
                  data-testid="calc-spec-tokens-input"
                  type="number"
                  min={1}
                  max={16}
                  value={activeSpecTokens > 0 ? activeSpecTokens : 1}
                  onChange={(e) => {
                    const nextK = Math.max(1, Math.min(16, Math.trunc(Number(e.target.value) || 1)));
                    onPatch({
                      numSpecTokens: nextK,
                      speculativeConfig: {
                        ...(state.speculativeConfig ?? {}),
                        method: activeSpecMethod,
                        num_speculative_tokens: nextK,
                      },
                    });
                  }}
                />
              </label>
            )}
          </div>
        </div>

        <div className="wt-advanced-group">
          <span className="wt-advanced-group-title">调度批处理上限与 Roofline 吞吐假设</span>
          <div className="wt-advanced-row">
            <label className="wt-field" style={{ minWidth: 155 }}>
              <span className="wt-field-label">max_num_batched_tokens</span>
              <input
                className="wt-input"
                type="number"
                min={1}
                max={1048576}
                step={512}
                value={state.maxNumBatchedTokens}
                onChange={(e) =>
                  onPatch({
                    maxNumBatchedTokens: Math.min(
                      1_048_576,
                      Math.max(1, Number(e.target.value) || DEFAULT_MAX_NUM_BATCHED_TOKENS),
                    ),
                  })
                }
              />
            </label>

            <label className="wt-field" style={{ minWidth: 120 }}>
              <span className="wt-field-label">max_num_seqs</span>
              <input
                className="wt-input"
                type="number"
                min={1}
                max={65536}
                step={16}
                value={state.maxNumSeqs}
                onChange={(e) =>
                  onPatch({
                    maxNumSeqs: Math.min(65_536, Math.max(1, Number(e.target.value) || DEFAULT_MAX_NUM_SEQS)),
                  })
                }
              />
            </label>

            <label className="wt-field" style={{ minWidth: 120 }}>
              <span className="wt-field-label">Prefill tokens</span>
              <input
                className="wt-input"
                type="number"
                min={1}
                max={1048576}
                step={128}
                value={state.prefillTokens}
                onChange={(e) =>
                  onPatch({ prefillTokens: Math.min(1_048_576, Math.max(1, Number(e.target.value) || 512)) })
                }
              />
            </label>

            <label className="wt-field" style={{ minWidth: 115 }}>
              <span className="wt-field-label">Decode 批 B</span>
              <input
                className="wt-input"
                type="number"
                min={1}
                max={65536}
                value={state.decodeBatchSize}
                onChange={(e) =>
                  onPatch({ decodeBatchSize: Math.min(65_536, Math.max(1, Number(e.target.value) || 16)) })
                }
              />
            </label>

            <label className="wt-field" style={{ minWidth: 130 }}>
              <span className="wt-field-label">Decode 上下文长</span>
              <input
                className="wt-input"
                type="number"
                min={1}
                max={1048576}
                step={512}
                value={state.decodeContextLen}
                onChange={(e) =>
                  onPatch({
                    decodeContextLen: Math.min(1_048_576, Math.max(1, Number(e.target.value) || 4096)),
                  })
                }
              />
            </label>
          </div>
        </div>
      </div>
    </details>
  );
}

function buildCalcStateFromQuery(
  query: CalculatorQueryOverrides,
  wave4Demo?: Wave4DemoPreset,
  useV2ModelRunner?: boolean | undefined,
): CalcState {
  const cardId = query.cardId ?? "a2-64g";
  const tpSize = query.tpSize ?? wave4Demo?.recommendedTp ?? 1;
  const ppSize = query.ppSize ?? wave4Demo?.recommendedPp ?? 1;
  const dpSize = query.dpSize ?? wave4Demo?.recommendedDp ?? 1;
  const pcpSize = query.pcpSize ?? 1;
  const rawDl = query.dpLocalSize;
  const dpLocalSize =
    rawDl !== undefined &&
    rawDl >= 1 &&
    rawDl <= dpSize &&
    dpSize % rawDl === 0 &&
    rawDl * tpSize * ppSize * pcpSize <= getCardMaxRanksPerNode(cardId)
      ? rawDl
      : undefined;
  return {
    version: query.version ?? "v0.30.0",
    ...(query.cliModelName ? { cliModelName: query.cliModelName } : {}),
    cardId,
    weightPrecision: query.weightPrecision ?? wave4Demo?.recommendedPrecision ?? "bf16",
    ...(query.activationDtype ? { activationDtype: query.activationDtype } : {}),
    kvCacheDtype: query.kvCacheDtype ?? "auto",
    weightNzMode: query.weightNzMode ?? 1,
    tpSize,
    ppSize,
    dpSize,
    dpLocalSize,
    pcpSize,
    dcpSize: query.dcpSize ?? 1,
    enableEp: query.enableEp ?? wave4Demo?.recommendedEnableEp ?? false,
    ...(query.enableSharedExpertDp ? { enableSharedExpertDp: true } : {}),
    ...(query.enableEplb ? { enableEplb: true } : {}),
    ...(query.numRedundantExperts !== undefined && query.numRedundantExperts > 0
      ? { numRedundantExperts: query.numRedundantExperts }
      : {}),
    ...(query.blockSize !== undefined ? { blockSize: query.blockSize } : {}),
    ...(query.numSpecTokens !== undefined && query.numSpecTokens > 0
      ? { numSpecTokens: query.numSpecTokens }
      : {}),
    ...(query.speculativeConfig ? { speculativeConfig: query.speculativeConfig } : {}),
    gpuMemoryUtilization: Math.min(
      0.99,
      Math.max(0.1, query.gpuMemoryUtilization ?? DEFAULT_GPU_MEMORY_UTILIZATION),
    ),
    maxModelLen: Math.min(
      1_048_576,
      normalizeCalcInt(query.maxModelLen ?? DEFAULT_MAX_MODEL_LEN, 1, DEFAULT_MAX_MODEL_LEN),
    ),
    ...(query.autoMaxModelLen ? { autoMaxModelLen: query.autoMaxModelLen } : {}),
    ...(query.allowLongMaxModelLen ? { allowLongMaxModelLen: true } : {}),
    ...(query.hcclBuffsizeMiB !== undefined ? { hcclBuffsizeMiB: query.hcclBuffsizeMiB } : {}),
    maxNumBatchedTokens: Math.min(
      1_048_576,
      normalizeCalcInt(
        query.maxNumBatchedTokens ?? DEFAULT_MAX_NUM_BATCHED_TOKENS,
        1,
        DEFAULT_MAX_NUM_BATCHED_TOKENS,
      ),
    ),
    maxNumSeqs: Math.min(
      65_536,
      normalizeCalcInt(query.maxNumSeqs ?? DEFAULT_MAX_NUM_SEQS, 1, DEFAULT_MAX_NUM_SEQS),
    ),
    cudagraphMode: query.enforceEager
      ? "NONE"
      : (query.cudagraphMode ?? ((query.cardId ?? "a2-64g") === "310p-24g" ? "NONE" : "PIECEWISE")),
    useV2ModelRunner,
    prefillTokens: Math.min(
      1_048_576,
      normalizeCalcInt(query.prefillTokens ?? DEFAULT_PREFILL_TOKENS, 1, DEFAULT_PREFILL_TOKENS),
    ),
    decodeBatchSize: Math.min(
      65_536,
      normalizeCalcInt(query.decodeBatchSize ?? DEFAULT_DECODE_BATCH_SIZE, 1, DEFAULT_DECODE_BATCH_SIZE),
    ),
    decodeContextLen: Math.min(
      1_048_576,
      normalizeCalcInt(query.decodeContextLen ?? DEFAULT_DECODE_CONTEXT_LEN, 1, DEFAULT_DECODE_CONTEXT_LEN),
    ),
  };
}

const DEFAULT_SKELETON_INPUT: QuickModelSkeletonInput = {
  displayName: "自定义 72B 骨架",
  totalParamsB: 72,
  numLayers: 80,
  hiddenSize: 8192,
  numAttentionHeads: 64,
  numKvHeads: 8,
  headDim: 128,
  archKind: "dense",
  numExperts: 128,
  numExpertsPerTok: 8,
  kvLoraRank: 512,
  qkRopeHeadDim: 64,
  vocabSize: 152064,
};

function createDefaultPdPools(baseCardId: AscendCalcCardId): {
  prefill: PoolDeployInput;
  decode: PoolDeployInput;
} {
  const is310p = baseCardId === "310p-24g";
  const prec: WeightPrecision = is310p ? "fp16" : "bf16";
  const cg: CudaGraphMode = is310p ? "NONE" : "PIECEWISE";
  return {
    prefill: {
      cardId: baseCardId,
      instanceCount: 1,
      weightPrecision: prec,
      kvCacheDtype: "auto",
      weightNzMode: 1,
      tpSize: 4,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: false,
      gpuMemoryUtilization: 0.9,
      maxModelLen: DEFAULT_MAX_MODEL_LEN,
      maxNumBatchedTokens: 4096,
      maxNumSeqs: 128,
      cudagraphMode: cg,
    },
    decode: {
      cardId: baseCardId === "a3-die64g" ? "a2-64g" : baseCardId,
      instanceCount: 2,
      weightPrecision: prec,
      kvCacheDtype: "auto",
      weightNzMode: 1,
      tpSize: 2,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: false,
      gpuMemoryUtilization: DEFAULT_GPU_MEMORY_UTILIZATION,
      maxModelLen: DEFAULT_MAX_MODEL_LEN,
      maxNumBatchedTokens: DEFAULT_MAX_NUM_BATCHED_TOKENS,
      maxNumSeqs: DEFAULT_MAX_NUM_SEQS,
      cudagraphMode: cg,
    },
  };
}

function mergeImportedScriptIntoCalcState(
  prev: CalcState,
  script: ImportedSingleScript,
  cardOverride?: AscendCalcCardId,
): CalcState {
  const p = script.extractedParams;
  const nextCard = cardOverride ?? p.suggestedCardId ?? prev.cardId;
  return {
    ...prev,
    cardId: nextCard,
    cliModelName: p.cliModelName ?? prev.cliModelName,
    ...(p.weightPrecision ? { weightPrecision: p.weightPrecision } : {}),
    ...(p.activationDtype ? { activationDtype: p.activationDtype } : {}),
    ...(p.kvCacheDtype ? { kvCacheDtype: p.kvCacheDtype } : {}),
    ...(p.weightNzMode !== undefined ? { weightNzMode: p.weightNzMode } : {}),
    ...(p.tpSize !== undefined ? { tpSize: p.tpSize } : {}),
    ...(p.ppSize !== undefined ? { ppSize: p.ppSize } : {}),
    ...(p.dpSize !== undefined ? { dpSize: p.dpSize } : {}),
    dpLocalSize: p.dpLocalSize,
    ...(p.pcpSize !== undefined ? { pcpSize: p.pcpSize } : {}),
    ...(p.dcpSize !== undefined ? { dcpSize: p.dcpSize } : {}),
    ...(p.enableEp !== undefined ? { enableEp: p.enableEp } : {}),
    enableSharedExpertDp: p.enableSharedExpertDp || undefined,
    enableEplb: p.enableEplb || undefined,
    numRedundantExperts: p.numRedundantExperts,
    ...(p.gpuMemoryUtilization !== undefined ? { gpuMemoryUtilization: p.gpuMemoryUtilization } : {}),
    ...(p.blockSize !== undefined ? { blockSize: p.blockSize } : {}),
    ...(p.autoMaxModelLen
      ? { autoMaxModelLen: p.autoMaxModelLen }
      : p.maxModelLen !== undefined
        ? { autoMaxModelLen: undefined, maxModelLen: p.maxModelLen }
        : {}),
    allowLongMaxModelLen: p.allowLongMaxModelLen || undefined,
    hcclBuffsizeMiB: p.hcclBuffsizeMiB,
    ...(p.maxNumBatchedTokens !== undefined ? { maxNumBatchedTokens: p.maxNumBatchedTokens } : {}),
    ...(p.maxNumSeqs !== undefined ? { maxNumSeqs: p.maxNumSeqs } : {}),
    ...(p.enforceEager
      ? { cudagraphMode: "NONE" as const }
      : p.cudagraphMode
        ? { cudagraphMode: p.cudagraphMode }
        : {}),
    ...(p.useV2ModelRunner !== undefined ? { useV2ModelRunner: p.useV2ModelRunner } : {}),
    ...(p.numSpecTokens !== undefined ? { numSpecTokens: p.numSpecTokens } : {}),
    ...(p.speculativeConfig ? { speculativeConfig: p.speculativeConfig } : {}),
  };
}

function mergeImportedScriptIntoPool(
  prev: PoolDeployInput,
  script: ImportedSingleScript,
  cardOverride?: AscendCalcCardId,
): PoolDeployInput {
  const p = script.extractedParams;
  const nextCard = cardOverride ?? p.suggestedCardId ?? prev.cardId;
  return sanitizePoolDeployInput({
    ...prev,
    cardId: nextCard,
    ...(p.weightPrecision ? { weightPrecision: p.weightPrecision } : {}),
    ...(p.activationDtype ? { activationDtype: p.activationDtype } : {}),
    ...(p.kvCacheDtype ? { kvCacheDtype: p.kvCacheDtype } : {}),
    ...(p.weightNzMode !== undefined ? { weightNzMode: p.weightNzMode } : {}),
    ...(p.tpSize !== undefined ? { tpSize: p.tpSize } : {}),
    ...(p.ppSize !== undefined ? { ppSize: p.ppSize } : {}),
    ...(p.dpSize !== undefined ? { dpSize: p.dpSize } : {}),
    dpLocalSize: p.dpLocalSize,
    ...(p.pcpSize !== undefined ? { pcpSize: p.pcpSize } : {}),
    ...(p.dcpSize !== undefined ? { dcpSize: p.dcpSize } : {}),
    ...(p.enableEp !== undefined ? { enableEp: p.enableEp } : {}),
    enableSharedExpertDp: p.enableSharedExpertDp || undefined,
    enableEplb: p.enableEplb || undefined,
    numRedundantExperts: p.numRedundantExperts,
    ...(p.gpuMemoryUtilization !== undefined ? { gpuMemoryUtilization: p.gpuMemoryUtilization } : {}),
    ...(p.maxModelLen !== undefined ? { maxModelLen: p.maxModelLen } : {}),
    ...(p.maxNumBatchedTokens !== undefined ? { maxNumBatchedTokens: p.maxNumBatchedTokens } : {}),
    ...(p.maxNumSeqs !== undefined ? { maxNumSeqs: p.maxNumSeqs } : {}),
    ...(p.enforceEager
      ? { cudagraphMode: "NONE" as const, enforceEager: true }
      : p.cudagraphMode
        ? { cudagraphMode: p.cudagraphMode, enforceEager: false }
        : {}),
    ...(p.useV2ModelRunner !== undefined ? { useV2ModelRunner: p.useV2ModelRunner } : {}),
    hcclBuffsizeMiB: p.hcclBuffsizeMiB,
    ...(p.blockSize !== undefined ? { blockSize: p.blockSize, userSpecifiedBlockSize: true } : {}),
    ...(p.numSpecTokens !== undefined ? { numSpecTokens: p.numSpecTokens } : {}),
    ...(p.speculativeConfig ? { speculativeConfig: p.speculativeConfig } : {}),
    visibleDevices: p.visibleDevices,
  });
}

function resolveOverlayModelKeyForPlan(
  plan: DeployPlanReport,
  presetId: string,
  useCustomJson: boolean,
  activeWave4DemoId: string | null,
  resolvedPresetId?: string | undefined,
): DeployOverlayModelKey {
  if (resolvedPresetId) {
    const ext = EXTENDED_MODEL_PRESETS.find((item) => item.id === resolvedPresetId);
    if (ext) return ext.overlayModelKey;
  }
  if (!useCustomJson) {
    const ext = EXTENDED_MODEL_PRESETS.find((item) => item.id === presetId);
    if (ext) return ext.overlayModelKey;
  } else if (
    activeWave4DemoId === "deepseek-v3-mla" ||
    activeWave4DemoId === "deepseek-v4-1-flash" ||
    activeWave4DemoId === "glm-5-3-flash" ||
    activeWave4DemoId === "hybrid-kda-gqa" ||
    activeWave4DemoId === "csa2-sparse-mla" ||
    activeWave4DemoId === "engram-conditional"
  ) {
    return activeWave4DemoId;
  }
  if (plan.wave4Arch.hasMla) return "custom-mla";
  if (plan.wave4Arch.hasKda) return "custom-kda";
  if (plan.isMoe) return "custom-moe";
  return "custom-dense";
}

function isSameQuickSkeleton(a: QuickModelSkeletonInput, b: QuickModelSkeletonInput): boolean {
  return (
    a.totalParamsB === b.totalParamsB &&
    a.numLayers === b.numLayers &&
    a.hiddenSize === b.hiddenSize &&
    a.numAttentionHeads === b.numAttentionHeads &&
    a.numKvHeads === b.numKvHeads &&
    (a.headDim ?? Math.floor(a.hiddenSize / Math.max(1, a.numAttentionHeads))) ===
      (b.headDim ?? Math.floor(b.hiddenSize / Math.max(1, b.numAttentionHeads))) &&
    a.archKind === b.archKind &&
    (a.numExperts ?? 0) === (b.numExperts ?? 0) &&
    (a.numExpertsPerTok ?? 0) === (b.numExpertsPerTok ?? 0) &&
    (a.kvLoraRank ?? 0) === (b.kvLoraRank ?? 0) &&
    (a.qkRopeHeadDim ?? 0) === (b.qkRopeHeadDim ?? 0) &&
    (a.vocabSize ?? 151936) === (b.vocabSize ?? 151936)
  );
}

export function resolveScriptModelSource(input: {
  topology: "colocated" | "pd";
  importedBundle: ReturnType<typeof importDeployScripts> | null;
  weightTierMode: WeightTierMode;
  extendedPresetId: string;
  scriptConfigJson: string;
  quantDescJson: string;
  skeleton: QuickModelSkeletonInput;
}): { resolved: ResolvedModelSource | null; error: string | null } {
  const {
    topology,
    importedBundle,
    weightTierMode,
    extendedPresetId,
    scriptConfigJson,
    quantDescJson,
    skeleton,
  } = input;
  const primaryScript =
    topology === "pd"
      ? (importedBundle?.prefill ?? importedBundle?.decode)
      : (importedBundle?.single ?? importedBundle?.prefill);
  const rawModelArg = primaryScript?.rawModelArg ?? undefined;
  const effectiveTier: "preset" | "hf-config-json" | "quick-skeleton" =
    weightTierMode !== "auto"
      ? weightTierMode
      : primaryScript?.matchedPresetId
        ? "preset"
        : rawModelArg
          ? "hf-config-json"
          : "preset";

  if (effectiveTier === "preset") {
    const targetId =
      weightTierMode === "auto" && primaryScript?.matchedPresetId
        ? primaryScript.matchedPresetId
        : extendedPresetId;
    try {
      return { resolved: resolveModelFromPreset(targetId, rawModelArg), error: null };
    } catch {
      return { resolved: resolveModelFromPreset("qwen3-8b", rawModelArg), error: null };
    }
  }
  if (effectiveTier === "hf-config-json") {
    const res = resolveModelFromHfConfigJson(scriptConfigJson, {
      cliModelHint: rawModelArg,
      quantDescriptionJson: quantDescJson.trim() ? quantDescJson : undefined,
    });
    return res.ok ? { resolved: res.resolved, error: null } : { resolved: null, error: res.error };
  }
  const estimatedFromPath = resolveEstimatedSkeletonFromPath(rawModelArg);
  if (
    estimatedFromPath?.pathClueGuess &&
    isSameQuickSkeleton(estimatedFromPath.pathClueGuess.skeleton, skeleton)
  ) {
    return { resolved: estimatedFromPath, error: null };
  }
  return {
    resolved: resolveModelFromQuickSkeleton(skeleton, rawModelArg),
    error: null,
  };
}

export interface ReconcileJumpSyncPlan {
  readonly nextTopology?: "colocated" | undefined;
  readonly modelSync?:
    | { readonly kind: "custom"; readonly customJsonText: string; readonly activeWave4DemoId: string | null }
    | { readonly kind: "preset"; readonly presetId: string }
    | undefined;
  readonly nextStaticQuantDescJson?: string | undefined;
  readonly statePatch?: Partial<CalcState> | undefined;
}

export function buildReconcileJumpSync(input: {
  subMode: "static" | "script" | "reconcile";
  topology: "colocated" | "pd";
  scriptResolved: ResolvedModelSource | null;
  scriptConfigJson: string;
  quantDescJson: string;
  pdPrefill: PoolDeployInput;
  pdDecode: PoolDeployInput;
  pdPrefillHasNotice?: boolean | undefined;
  pdDecodeHasNotice?: boolean | undefined;
}): ReconcileJumpSyncPlan {
  let modelSync: ReconcileJumpSyncPlan["modelSync"];
  let nextStaticQuantDescJson: string | undefined;

  if (input.subMode === "script") {
    if (input.quantDescJson.trim()) {
      nextStaticQuantDescJson = input.quantDescJson;
    }
    const resolved = input.scriptResolved;
    if (resolved?.tier === "hf-config-json" && input.scriptConfigJson.trim()) {
      modelSync = {
        kind: "custom",
        customJsonText: input.scriptConfigJson,
        activeWave4DemoId: null,
      };
    } else if (resolved?.presetId) {
      const pid = resolved.presetId;
      const w4 = WAVE4_DEMO_PRESETS.find((d) => d.id === pid);
      if (w4) {
        modelSync = {
          kind: "custom",
          customJsonText: JSON.stringify(w4.config, null, 2),
          activeWave4DemoId: w4.id,
        };
      } else if (MODEL_PRESETS.some((p) => p.id === pid)) {
        modelSync = { kind: "preset", presetId: pid };
      } else if (resolved.compactConfigJson) {
        modelSync = {
          kind: "custom",
          customJsonText: resolved.compactConfigJson,
          activeWave4DemoId: null,
        };
      }
    } else if (resolved?.compactConfigJson) {
      modelSync = {
        kind: "custom",
        customJsonText: resolved.compactConfigJson,
        activeWave4DemoId: null,
      };
    }
  }

  let nextTopology: "colocated" | undefined;
  let statePatch: Partial<CalcState> | undefined;

  if (input.topology === "pd") {
    nextTopology = "colocated";
    const pool = input.pdDecodeHasNotice
      ? input.pdDecode
      : input.pdPrefillHasNotice
        ? input.pdPrefill
        : input.pdDecode;
    statePatch = {
      cardId: pool.cardId,
      weightPrecision: pool.weightPrecision,
      activationDtype: pool.activationDtype,
      kvCacheDtype: pool.kvCacheDtype,
      weightNzMode: pool.weightNzMode ?? 1,
      tpSize: pool.tpSize,
      ppSize: pool.ppSize,
      dpSize: pool.dpSize,
      dpLocalSize: pool.dpLocalSize,
      pcpSize: pool.pcpSize,
      dcpSize: pool.dcpSize,
      enableEp: pool.enableEp,
      enableSharedExpertDp: pool.enableSharedExpertDp || undefined,
      enableEplb: pool.enableEplb || undefined,
      numRedundantExperts:
        pool.numRedundantExperts !== undefined && pool.numRedundantExperts > 0
          ? pool.numRedundantExperts
          : undefined,
      gpuMemoryUtilization: pool.gpuMemoryUtilization,
      maxModelLen: pool.maxModelLen,
      autoMaxModelLen: undefined,
      maxNumBatchedTokens: pool.maxNumBatchedTokens,
      maxNumSeqs: pool.maxNumSeqs,
      cudagraphMode: pool.enforceEager ? "NONE" : pool.cudagraphMode,
      useV2ModelRunner: pool.useV2ModelRunner,
      hcclBuffsizeMiB: pool.hcclBuffsizeMiB,
      blockSize: pool.blockSize,
      numSpecTokens:
        pool.numSpecTokens !== undefined && pool.numSpecTokens > 0 ? pool.numSpecTokens : undefined,
      speculativeConfig: pool.speculativeConfig,
    };
  }

  return {
    ...(nextTopology ? { nextTopology } : {}),
    ...(modelSync ? { modelSync } : {}),
    ...(nextStaticQuantDescJson !== undefined ? { nextStaticQuantDescJson } : {}),
    ...(statePatch ? { statePatch } : {}),
  };
}

export function DeployCalculatorView({
  mode = "full",
  title,
  summary,
  initialModel,
  embedded = false,
  searchParams,
  locationKey,
  onUpdateSearchParams,
  onClearCalculatorShareParams,
  onNavigateToDoctor,
}: DeployCalculatorViewProps) {
  const activeTabParam = searchParams?.get("tab");
  const isCalculatorRouteActive = !activeTabParam || activeTabParam === "calculator";
  const initialQuery = useMemo(
    () =>
      !embedded && searchParams && isCalculatorRouteActive ? parseCalculatorQueryParams(searchParams) : {},
    [embedded, searchParams, isCalculatorRouteActive],
  );
  const initialCustomModelParam = useMemo(
    () => (!embedded && searchParams && isCalculatorRouteActive ? parseCustomModelParam(searchParams) : null),
    [embedded, searchParams, isCalculatorRouteActive],
  );
  const initialV2Param = useMemo(
    () =>
      !embedded && searchParams && isCalculatorRouteActive
        ? parseV2ModelRunnerParam(searchParams)
        : undefined,
    [embedded, searchParams, isCalculatorRouteActive],
  );
  const initialTrimmed = initialModel?.trim() ?? "";
  const initialWave4Demo = useMemo(
    () =>
      !initialCustomModelParam
        ? initialQuery.presetId
          ? matchWave4ByToken(initialQuery.presetId)
          : !initialTrimmed.startsWith("{")
            ? matchWave4ByToken(initialTrimmed)
            : undefined
        : undefined,
    [initialCustomModelParam, initialQuery.presetId, initialTrimmed],
  );
  const startsWithJson =
    Boolean(initialCustomModelParam) || initialTrimmed.startsWith("{") || Boolean(initialWave4Demo);
  const defaultPreset =
    !initialCustomModelParam && !initialWave4Demo && initialQuery.presetId
      ? matchInitialPresetId(initialQuery.presetId)
      : matchInitialPresetId(startsWithJson ? undefined : initialModel);
  const [presetId, setPresetId] = useState<string>(defaultPreset);
  const [useCustomJson, setUseCustomJson] = useState(startsWithJson);
  const [customEditorOpen, setCustomEditorOpen] = useState<boolean>(
    Boolean(initialCustomModelParam) || initialTrimmed.startsWith("{"),
  );
  const [customJsonText, setCustomJsonText] = useState<string>(
    initialCustomModelParam ??
      (initialWave4Demo
        ? JSON.stringify(initialWave4Demo.config, null, 2)
        : startsWithJson
          ? initialTrimmed
          : DEFAULT_WAVE4_MLA_JSON),
  );
  const [activeWave4DemoId, setActiveWave4DemoId] = useState<string | null>(initialWave4Demo?.id ?? null);
  const prevInitialModelRef = useRef<string | undefined>(initialModel);
  useEffect(() => {
    if (prevInitialModelRef.current === initialModel) return;
    prevInitialModelRef.current = initialModel;
    const nextTrimmed = initialModel?.trim() ?? "";
    const nextIsJson = nextTrimmed.startsWith("{");
    const nextWave4 = !nextIsJson ? matchWave4ByToken(nextTrimmed) : undefined;
    if (nextIsJson) {
      setUseCustomJson(true);
      setCustomEditorOpen(true);
      setActiveWave4DemoId(null);
      setCustomJsonText(nextTrimmed);
    } else if (nextWave4) {
      setUseCustomJson(true);
      setCustomEditorOpen(false);
      setActiveWave4DemoId(nextWave4.id);
      setCustomJsonText(JSON.stringify(nextWave4.config, null, 2));
    } else {
      setUseCustomJson(false);
      setCustomEditorOpen(false);
      setActiveWave4DemoId(null);
      setPresetId(matchInitialPresetId(initialModel));
    }
  }, [initialModel]);
  const [topology, setTopology] = useState<"colocated" | "pd">(initialQuery.topology ?? "colocated");
  const [subMode, setSubMode] = useState<"static" | "script" | "reconcile">(initialQuery.subMode ?? "static");
  const [logText, setLogText] = useState<string>(SAMPLE_ASCEND_STARTUP_LOGS[0]?.logText ?? "");
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(
    SAMPLE_ASCEND_STARTUP_LOGS[0]?.id ?? null,
  );
  const [reconcileHandoffSource, setReconcileHandoffSource] = useState<string | null>(null);
  const [reconcileHandoffHasStartupLines, setReconcileHandoffHasStartupLines] = useState<boolean | null>(
    null,
  );
  const [scriptHandoffSource, setScriptHandoffSource] = useState<string | null>(null);
  const [singleScriptText, setSingleScriptText] = useState<string>(
    SAMPLE_DEPLOY_SCRIPTS["single-ds-v3"].single ?? "",
  );
  const [prefillScriptText, setPrefillScriptText] = useState<string>(
    SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].prefill ?? "",
  );
  const [decodeScriptText, setDecodeScriptText] = useState<string>(
    SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].decode ?? "",
  );
  const [weightTierMode, setWeightTierMode] = useState<WeightTierMode>("auto");
  const [extendedPresetId, setExtendedPresetId] = useState<string>(defaultPreset);
  const [scriptConfigJson, setScriptConfigJson] = useState<string>("");
  const [quantDescJson, setQuantDescJson] = useState<string>("");
  const [scriptQuantOpen, setScriptQuantOpen] = useState<boolean>(false);
  const [staticQuantDescJson, setStaticQuantDescJson] = useState<string>("");
  const [staticQuantOpen, setStaticQuantOpen] = useState<boolean>(false);
  const [draftConfigJson, setDraftConfigJson] = useState<string>("");
  const [draftEditorOpen, setDraftEditorOpen] = useState<boolean>(false);
  const [scriptDraftOpen, setScriptDraftOpen] = useState<boolean>(false);
  const [skeleton, setSkeleton] = useState<QuickModelSkeletonInput>(DEFAULT_SKELETON_INPUT);
  const initialPdStarter = useMemo(() => {
    const token = initialWave4Demo?.id ?? defaultPreset;
    try {
      const resolved = resolveModelFromPreset(token);
      return getSmartPdStarterDefaults(resolved, {
        ...(initialQuery.cardId ? { prefillCardId: initialQuery.cardId } : {}),
        version: initialQuery.version,
      });
    } catch {
      return null;
    }
  }, [initialWave4Demo?.id, defaultPreset, initialQuery.cardId, initialQuery.version]);
  const [pdConnector, setPdConnector] = useState<SupportedPdConnector>(
    () => initialPdStarter?.connector ?? "MooncakeConnectorV1",
  );
  const [pdPrefillInflightTokens, setPdPrefillInflightTokens] = useState<number>(
    () => initialPdStarter?.prefillInflightTokensPerInstance ?? 4096,
  );
  const [pdPrefill, setPdPrefill] = useState<PoolDeployInput>(
    () => initialPdStarter?.prefill ?? createDefaultPdPools(initialQuery.cardId ?? "a3-die64g").prefill,
  );
  const [pdDecode, setPdDecode] = useState<PoolDeployInput>(
    () => initialPdStarter?.decode ?? createDefaultPdPools(initialQuery.cardId ?? "a3-die64g").decode,
  );
  const [smartStarterNote, setSmartStarterNote] = useState<string | null>(null);
  const [autoFixNotice, setAutoFixNotice] = useState<string | null>(null);
  const [pdAutoFixNotice, setPdAutoFixNotice] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const [state, setState] = useState<CalcState>(() =>
    buildCalcStateFromQuery(initialQuery, initialWave4Demo, initialV2Param),
  );
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() =>
    hasAdvancedQueryOverrides(initialQuery, initialV2Param),
  );

  const calcQuerySig = useMemo(
    () => (!embedded && isCalculatorRouteActive ? getCalculatorQuerySignature(searchParams) : ""),
    [embedded, isCalculatorRouteActive, searchParams],
  );
  const lastAppliedQuerySigRef = useRef<string>(calcQuerySig);
  const hasLocalEditsRef = useRef<boolean>(false);
  const pendingSelfUrlClearSigRef = useRef<string | null>(null);
  const prevNavRef = useRef<{
    tab: string;
    panel: string | null;
    calcQuerySig: string;
    locationKey: string | undefined;
  }>({
    tab: isCalculatorRouteActive ? "calculator" : (activeTabParam ?? ""),
    panel: isCalculatorRouteActive ? (searchParams?.get("panel") ?? null) : null,
    calcQuerySig,
    locationKey,
  });

  useEffect(() => {
    if (embedded || !searchParams) return;
    const prev = prevNavRef.current;
    const currentTab = isCalculatorRouteActive ? "calculator" : (activeTabParam ?? "");
    const currentPanel = isCalculatorRouteActive ? (searchParams.get("panel") ?? null) : null;
    const isNewNavigation =
      (locationKey !== undefined && locationKey !== prev.locationKey) ||
      calcQuerySig !== prev.calcQuerySig ||
      prev.tab !== currentTab;

    prevNavRef.current = {
      tab: currentTab,
      panel: currentPanel,
      calcQuerySig,
      locationKey,
    };

    if (!isCalculatorRouteActive) return;

    if (pendingSelfUrlClearSigRef.current !== null && calcQuerySig === pendingSelfUrlClearSigRef.current) {
      pendingSelfUrlClearSigRef.current = null;
      lastAppliedQuerySigRef.current = calcQuerySig;
      return;
    }
    pendingSelfUrlClearSigRef.current = null;

    // In-place navigation on calculator tab from ?panel=reconcile -> ?tab=calculator (no panel) resets to static,
    // while switching ?tab=doctor -> ?tab=calculator preserves user's local draft subMode.
    // Clearing lastAppliedQuerySigRef whenever calculator query params are empty ensures navigating back
    // to ?panel=reconcile or re-opening the same share link replays reliably.
    if (!calcQuerySig) {
      lastAppliedQuerySigRef.current = "";
      if (prev.tab === "calculator" && prev.panel === "reconcile" && currentPanel === null) {
        setSubMode("static");
      }
      return;
    }

    const shouldApplyShareUrl =
      calcQuerySig !== lastAppliedQuerySigRef.current || (isNewNavigation && hasLocalEditsRef.current);
    if (!shouldApplyShareUrl) return;

    lastAppliedQuerySigRef.current = calcQuerySig;
    hasLocalEditsRef.current = false;

    const parsed = parseCalculatorQueryParams(searchParams);
    const customModel = parseCustomModelParam(searchParams);
    const parsedV2 = parseV2ModelRunnerParam(searchParams);
    const hasCalcOverrides = hasNonPanelCalculatorParams(parsed, customModel, parsedV2);

    if (!hasCalcOverrides) {
      if (parsed.topology === "pd" || parsed.topology === "colocated") {
        setTopology(parsed.topology);
        setSmartStarterNote(null);
      }
      if (parsed.subMode === "reconcile" || parsed.subMode === "static" || parsed.subMode === "script") {
        setSubMode(parsed.subMode);
        setSmartStarterNote(null);
      }
      return;
    }

    const matchedWave4 =
      !customModel && parsed.presetId ? WAVE4_DEMO_PRESETS.find((d) => d.id === parsed.presetId) : undefined;

    if (parsed.topology === "pd" || parsed.topology === "colocated") {
      setTopology(parsed.topology);
    }
    setSubMode(parsed.subMode ?? "static");
    setSmartStarterNote(null);
    setAutoFixNotice(null);
    setPdAutoFixNotice(null);
    if (customModel) {
      setUseCustomJson(true);
      setCustomEditorOpen(true);
      setActiveWave4DemoId(null);
      setCustomJsonText(customModel);
    } else if (matchedWave4) {
      setUseCustomJson(true);
      setCustomEditorOpen(false);
      setActiveWave4DemoId(matchedWave4.id);
      setCustomJsonText(JSON.stringify(matchedWave4.config, null, 2));
    } else {
      setUseCustomJson(false);
      setCustomEditorOpen(false);
      setActiveWave4DemoId(null);
      setPresetId(parsed.presetId ? matchInitialPresetId(parsed.presetId) : "qwen3-8b");
    }
    setState(buildCalcStateFromQuery(parsed, matchedWave4, parsedV2));
    setAdvancedOpen(hasAdvancedQueryOverrides(parsed, parsedV2));
    setShareNotice(null);
  }, [embedded, isCalculatorRouteActive, activeTabParam, searchParams, calcQuerySig, locationKey]);

  const lastReconcileSeqRef = useRef<number>(0);
  const lastCalcCfgSeqRef = useRef<number>(0);
  const lastCalcScriptSeqRef = useRef<number>(0);
  const strictReconcileRef = useRef<ReturnType<typeof workbenchHandoffStore.consumeReconcile>>(null);
  const strictCalcCfgRef = useRef<ReturnType<typeof workbenchHandoffStore.consumeCalculatorConfig>>(null);
  const strictCalcScriptRef = useRef<ReturnType<typeof workbenchHandoffStore.consumeCalculatorScript>>(null);

  useEffect(() => {
    if (embedded) return;
    const applyPending = (fromStrictRemount = false) => {
      const freshRecon = workbenchHandoffStore.consumeReconcile(lastReconcileSeqRef.current);
      const payload = freshRecon ?? (fromStrictRemount ? strictReconcileRef.current : null);
      if (payload) {
        if (freshRecon) {
          lastReconcileSeqRef.current = freshRecon.seq;
          strictReconcileRef.current = freshRecon;
        }
        hasLocalEditsRef.current = true;
        setSubMode("reconcile");
        setLogText(payload.logText);
        setActiveTemplateId(null);
        setReconcileHandoffSource(payload.sourceLabel);
        setReconcileHandoffHasStartupLines(payload.hasStartupLines ?? null);
        const validReconTp =
          payload.tpSize !== undefined &&
          Number.isSafeInteger(payload.tpSize) &&
          payload.tpSize >= 1 &&
          payload.tpSize <= 64
            ? payload.tpSize
            : undefined;
        if (payload.cardId || validReconTp !== undefined) {
          setState((prev) => ({
            ...prev,
            ...(payload.cardId ? { cardId: payload.cardId } : {}),
            ...(validReconTp !== undefined ? { tpSize: validReconTp } : {}),
          }));
        }
      }
      const freshCfg = workbenchHandoffStore.consumeCalculatorConfig(lastCalcCfgSeqRef.current);
      const cfgPayload = freshCfg ?? (fromStrictRemount ? strictCalcCfgRef.current : null);
      if (cfgPayload) {
        if (freshCfg) {
          lastCalcCfgSeqRef.current = freshCfg.seq;
          strictCalcCfgRef.current = freshCfg;
        }
        hasLocalEditsRef.current = true;
        setSubMode("static");
        setUseCustomJson(true);
        setCustomEditorOpen(true);
        setActiveWave4DemoId(null);
        setCustomJsonText(cfgPayload.configJsonText);
      }
      const freshScript = workbenchHandoffStore.consumeCalculatorScript(lastCalcScriptSeqRef.current);
      const scriptPayload = freshScript ?? (fromStrictRemount ? strictCalcScriptRef.current : null);
      if (scriptPayload) {
        if (freshScript) {
          lastCalcScriptSeqRef.current = freshScript.seq;
          strictCalcScriptRef.current = freshScript;
        }
        hasLocalEditsRef.current = true;
        setSubMode("script");
        setTopology(scriptPayload.topology);
        setScriptHandoffSource(scriptPayload.sourceLabel);
        if (scriptPayload.configJsonText) {
          setScriptConfigJson(scriptPayload.configJsonText);
          setWeightTierMode("hf-config-json");
        } else {
          setScriptConfigJson("");
          setWeightTierMode("auto");
        }
        const ver = scriptPayload.version ?? "v0.30.0";
        if (scriptPayload.topology === "pd") {
          const pText = scriptPayload.prefillScriptText ?? scriptPayload.scriptText ?? "";
          const dText = scriptPayload.decodeScriptText ?? "";
          setPrefillScriptText(pText);
          setDecodeScriptText(dText);
          const bundle = importDeployScripts({
            mode: "pd",
            prefillText: pText,
            decodeText: dText,
            version: ver,
          });
          if (bundle.detectedConnector) setPdConnector(bundle.detectedConnector);
          if (bundle.prefill) {
            setPdPrefill((prev) => mergeImportedScriptIntoPool(prev, bundle.prefill!, scriptPayload.cardId));
            if (bundle.prefill.matchedPresetId) setExtendedPresetId(bundle.prefill.matchedPresetId);
          }
          if (bundle.decode) {
            setPdDecode((prev) =>
              mergeImportedScriptIntoPool(
                prev,
                bundle.decode!,
                scriptPayload.decodeCardId ?? scriptPayload.cardId,
              ),
            );
          }
          setState((prev) => ({ ...prev, version: ver }));
        } else {
          const sText = scriptPayload.scriptText ?? "";
          setSingleScriptText(sText);
          const bundle = importDeployScripts({ mode: "single", scriptText: sText, version: ver });
          if (bundle.topology === "pd" && bundle.prefill && bundle.decode) {
            setTopology("pd");
            setPrefillScriptText(bundle.prefill.rawText);
            setDecodeScriptText(bundle.decode.rawText);
            if (bundle.detectedConnector) setPdConnector(bundle.detectedConnector);
            setPdPrefill((prev) => mergeImportedScriptIntoPool(prev, bundle.prefill!, scriptPayload.cardId));
            setPdDecode((prev) =>
              mergeImportedScriptIntoPool(
                prev,
                bundle.decode!,
                scriptPayload.decodeCardId ?? scriptPayload.cardId,
              ),
            );
            if (bundle.prefill.matchedPresetId) setExtendedPresetId(bundle.prefill.matchedPresetId);
          } else if (bundle.single) {
            setState((prev) => ({
              ...mergeImportedScriptIntoCalcState(prev, bundle.single!, scriptPayload.cardId),
              version: ver,
            }));
            if (bundle.single.matchedPresetId) setExtendedPresetId(bundle.single.matchedPresetId);
          }
        }
      }
    };
    applyPending(true);
    return workbenchHandoffStore.subscribe(() => applyPending(false));
  }, [embedded]);

  const lastSharedEnvSeqRef = useRef<number>(0);
  const prevCalcEnvRef = useRef<{
    cardId: AscendCalcCardId;
    version: AscendTargetVersion;
    modelPresetId: string;
    tpSize: number;
  }>({
    cardId: state.cardId,
    version: isAscendTargetVersion(state.version) ? state.version : "v0.30.0",
    modelPresetId: activeWave4DemoId ?? presetId,
    tpSize: state.tpSize,
  });

  useEffect(() => {
    if (embedded) return;
    const applyEnvPatch = (isInitialMount: boolean) => {
      const latest = sharedWorkbenchEnvStore.getLastUserPatch();
      if (latest.seq <= lastSharedEnvSeqRef.current) return;
      lastSharedEnvSeqRef.current = latest.seq;
      if (!isInitialMount && latest.source === "calculator") return;
      if (isInitialMount && calcQuerySig) return;
      const env = sharedWorkbenchEnvStore.getState();
      const applyCard = isInitialMount ? latest.touchedKeys.has("cardId") : Boolean(latest.patch.cardId);
      const applyVer = isInitialMount ? latest.touchedKeys.has("version") : Boolean(latest.patch.version);
      const applyModel = isInitialMount
        ? latest.touchedKeys.has("modelPresetId")
        : Boolean(latest.patch.modelPresetId);
      if (!applyCard && !applyVer && !applyModel) return;
      prevCalcEnvRef.current = {
        ...prevCalcEnvRef.current,
        ...(applyCard ? { cardId: env.cardId } : {}),
        ...(applyVer ? { version: env.version } : {}),
        ...(applyModel ? { modelPresetId: env.modelPresetId } : {}),
      };
      if (applyCard || applyVer) {
        setState((prev) => ({
          ...prev,
          ...(applyCard ? { cardId: env.cardId } : {}),
          ...(applyCard && env.cardId === "310p-24g" ? { weightPrecision: "fp16" as const } : {}),
          ...(applyVer ? { version: env.version } : {}),
        }));
      }
      if (applyModel && env.modelPresetId) {
        const wave4 = WAVE4_DEMO_PRESETS.find((d) => d.id === env.modelPresetId);
        if (wave4) {
          setUseCustomJson(true);
          setCustomEditorOpen(false);
          setActiveWave4DemoId(wave4.id);
          setCustomJsonText(JSON.stringify(wave4.config, null, 2));
        } else if (MODEL_PRESETS.some((p) => p.id === env.modelPresetId)) {
          setUseCustomJson(false);
          setCustomEditorOpen(false);
          setActiveWave4DemoId(null);
          setPresetId(env.modelPresetId);
        }
      }
    };
    applyEnvPatch(true);
    return sharedWorkbenchEnvStore.subscribe(() => applyEnvPatch(false));
  }, [embedded, calcQuerySig]);

  useEffect(() => {
    if (embedded || !isCalculatorRouteActive) return;
    const curVer: AscendTargetVersion = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    const curModel = activeWave4DemoId ?? presetId;
    const prev = prevCalcEnvRef.current;
    const envChanged =
      prev.cardId !== state.cardId || prev.version !== curVer || prev.modelPresetId !== curModel;
    const tpChanged = prev.tpSize !== state.tpSize;
    if (!envChanged && !tpChanged) return;
    prevCalcEnvRef.current = {
      cardId: state.cardId,
      version: curVer,
      modelPresetId: curModel,
      tpSize: state.tpSize,
    };
    if (envChanged) {
      sharedWorkbenchEnvStore.applyUserEnvChange(
        {
          ...(prev.cardId !== state.cardId ? { cardId: state.cardId } : {}),
          ...(prev.version !== curVer ? { version: curVer } : {}),
          ...(prev.modelPresetId !== curModel ? { modelPresetId: curModel } : {}),
          tpSize: state.tpSize,
        },
        "calculator",
      );
    } else {
      sharedWorkbenchEnvStore.update({ tpSize: state.tpSize });
    }
  }, [
    embedded,
    isCalculatorRouteActive,
    state.cardId,
    state.version,
    state.tpSize,
    activeWave4DemoId,
    presetId,
  ]);

  const markLocalEdit = (nextSubMode: "static" | "script" | "reconcile" = subMode, pushHistory = false) => {
    hasLocalEditsRef.current = true;
    if (!embedded && isCalculatorRouteActive && !onUpdateSearchParams && onClearCalculatorShareParams) {
      const targetSig = nextSubMode === "static" ? "" : `panel=${nextSubMode}`;
      if (calcQuerySig !== targetSig) {
        pendingSelfUrlClearSigRef.current = targetSig;
        lastAppliedQuerySigRef.current = targetSig;
        onClearCalculatorShareParams(nextSubMode, pushHistory);
      }
    }
  };

  const patchState = (patch: Partial<CalcState>) => {
    markLocalEdit();
    setState((prev) => {
      const next: CalcState = { ...prev, ...patch };
      if (patch.enableEp === false) {
        next.enableSharedExpertDp = undefined;
        next.enableEplb = undefined;
        next.numRedundantExperts = undefined;
      }
      if (next.tpSize <= 1) {
        next.enableSharedExpertDp = undefined;
      }
      if (
        next.dpLocalSize !== undefined &&
        (next.dpLocalSize < 1 ||
          next.dpLocalSize > next.dpSize ||
          next.dpSize % next.dpLocalSize !== 0 ||
          next.dpLocalSize * next.tpSize * next.ppSize * next.pcpSize > getCardMaxRanksPerNode(next.cardId))
      ) {
        next.dpLocalSize = undefined;
      }
      if (patch.maxModelLen !== undefined) {
        next.maxModelLen = Math.min(1_048_576, normalizeCalcInt(patch.maxModelLen, 1, prev.maxModelLen));
        if (!("autoMaxModelLen" in patch)) {
          next.autoMaxModelLen = undefined;
        }
      }
      if (patch.maxNumBatchedTokens !== undefined) {
        next.maxNumBatchedTokens = Math.min(
          1_048_576,
          normalizeCalcInt(patch.maxNumBatchedTokens, 1, prev.maxNumBatchedTokens),
        );
      }
      if (patch.maxNumSeqs !== undefined) {
        next.maxNumSeqs = Math.min(65_536, normalizeCalcInt(patch.maxNumSeqs, 1, prev.maxNumSeqs));
      }
      if (patch.prefillTokens !== undefined) {
        next.prefillTokens = Math.min(
          1_048_576,
          normalizeCalcInt(patch.prefillTokens, 1, prev.prefillTokens),
        );
      }
      if (patch.decodeBatchSize !== undefined) {
        next.decodeBatchSize = Math.min(
          65_536,
          normalizeCalcInt(patch.decodeBatchSize, 1, prev.decodeBatchSize),
        );
      }
      if (patch.decodeContextLen !== undefined) {
        next.decodeContextLen = Math.min(
          1_048_576,
          normalizeCalcInt(patch.decodeContextLen, 1, prev.decodeContextLen),
        );
      }
      if (patch.gpuMemoryUtilization !== undefined && Number.isFinite(patch.gpuMemoryUtilization)) {
        next.gpuMemoryUtilization = Math.min(0.99, Math.max(0.1, patch.gpuMemoryUtilization));
      }
      return next;
    });
  };

  const modelInput = useCustomJson ? customJsonText : presetId;
  const gate = useMemo(
    () => evaluateCalculatorModelGate(modelInput, useCustomJson),
    [modelInput, useCustomJson],
  );

  const importedBundle = useMemo(() => {
    if (mode !== "full" || subMode !== "script") return null;
    const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    if (topology === "pd") {
      return importDeployScripts({
        mode: "pd",
        prefillText: prefillScriptText,
        decodeText: decodeScriptText,
        version: ver,
      });
    }
    return importDeployScripts({
      mode: "single",
      scriptText: singleScriptText,
      version: ver,
    });
  }, [mode, subMode, topology, prefillScriptText, decodeScriptText, singleScriptText, state.version]);

  const scriptModelResolution = useMemo((): {
    resolved: ResolvedModelSource | null;
    error: string | null;
  } => {
    if (mode !== "full" || subMode !== "script") return { resolved: null, error: null };
    return resolveScriptModelSource({
      topology,
      importedBundle,
      weightTierMode,
      extendedPresetId,
      scriptConfigJson,
      quantDescJson,
      skeleton,
    });
  }, [
    mode,
    subMode,
    topology,
    importedBundle,
    weightTierMode,
    extendedPresetId,
    scriptConfigJson,
    quantDescJson,
    skeleton,
  ]);

  const parsedStaticQuantHint = useMemo(
    () => (staticQuantDescJson.trim() ? parseQuantModelDescription(staticQuantDescJson) : null),
    [staticQuantDescJson],
  );
  const parsedDraftConfig = useMemo(
    () => (draftConfigJson.trim() ? parseDraftModelConfigJson(draftConfigJson) : null),
    [draftConfigJson],
  );
  const activeDraftModelSpec = parsedDraftConfig?.ok ? parsedDraftConfig.draft.spec : undefined;
  const activeDraftConfigName = parsedDraftConfig?.ok ? parsedDraftConfig.draft.displayName : null;
  const activeDraftConfigError = parsedDraftConfig && !parsedDraftConfig.ok ? parsedDraftConfig.error : null;

  const activeQuantPrecisionMap = useMemo(() => {
    if (mode === "full" && subMode === "script") {
      return (
        scriptModelResolution.resolved?.quantPrecisionMap ??
        scriptModelResolution.resolved?.quantHint?.precisionMap
      );
    }
    if (useCustomJson && !activeWave4DemoId) {
      return parsedStaticQuantHint?.precisionMap;
    }
    return undefined;
  }, [
    mode,
    subMode,
    scriptModelResolution.resolved,
    useCustomJson,
    activeWave4DemoId,
    parsedStaticQuantHint,
  ]);

  const activeResolvedModel = useMemo((): ResolvedModelSource | null => {
    if (mode === "full" && subMode === "script") {
      return scriptModelResolution.resolved;
    }
    if (!gate.ok || !gate.supportedInWave3) return null;
    const matchedWave4 = activeWave4DemoId
      ? WAVE4_DEMO_PRESETS.find((d) => d.id === activeWave4DemoId)
      : undefined;
    const displayName = matchedWave4
      ? matchedWave4.shortLabel
      : !useCustomJson
        ? (MODEL_PRESETS.find((p) => p.id === presetId)?.name ?? gate.spec.name ?? presetId)
        : gate.spec.name || "自定义模型";
    const isStaticCustom = useCustomJson && !activeWave4DemoId;
    return {
      tier: isStaticCustom ? "hf-config-json" : "preset",
      spec: gate.spec,
      displayName,
      confidence: isStaticCustom ? "exact-config" : "matched-preset",
      presetId: useCustomJson ? (activeWave4DemoId ?? undefined) : presetId,
      ...(isStaticCustom && parsedStaticQuantHint ? { quantHint: parsedStaticQuantHint } : {}),
      ...(isStaticCustom && parsedStaticQuantHint?.precisionMap
        ? { quantPrecisionMap: parsedStaticQuantHint.precisionMap }
        : {}),
      needsWeightConfirmation: false,
    };
  }, [
    mode,
    subMode,
    scriptModelResolution.resolved,
    gate,
    useCustomJson,
    activeWave4DemoId,
    presetId,
    parsedStaticQuantHint,
  ]);

  const activeIsCustomConfigJson =
    mode === "full" && subMode === "script"
      ? scriptModelResolution.resolved?.tier === "hf-config-json"
      : useCustomJson && !activeWave4DemoId;

  const plan = useMemo(() => {
    const activeSpec =
      mode === "full" && subMode === "script"
        ? scriptModelResolution.resolved?.spec
        : gate.ok && gate.supportedInWave3
          ? gate.spec
          : null;
    if (!activeSpec) return null;
    const input: DeployPlanInput = {
      model: activeSpec,
      ...buildDeployViewSharedParams(state),
      ...(activeIsCustomConfigJson ? { isCustomConfigJson: true } : {}),
      ...(activeQuantPrecisionMap ? { quantPrecisionMap: activeQuantPrecisionMap } : {}),
      ...(activeDraftModelSpec ? { draftModelSpec: activeDraftModelSpec } : {}),
    };
    return evaluateDeployPlan(input);
  }, [
    mode,
    subMode,
    scriptModelResolution.resolved,
    gate,
    activeIsCustomConfigJson,
    state,
    activeQuantPrecisionMap,
    activeDraftModelSpec,
  ]);

  const pdReport = useMemo(() => {
    if (mode !== "full" || topology !== "pd" || subMode === "reconcile" || !activeResolvedModel) {
      return null;
    }
    const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    return evaluatePdDeployPlan({
      model: activeResolvedModel,
      version: ver,
      connector: pdConnector,
      prefill: pdPrefill,
      decode: pdDecode,
      prefillInflightTokensPerInstance: pdPrefillInflightTokens,
      ...(activeQuantPrecisionMap ? { quantPrecisionMap: activeQuantPrecisionMap } : {}),
      ...(activeDraftModelSpec ? { draftModelSpec: activeDraftModelSpec } : {}),
    });
  }, [
    mode,
    topology,
    subMode,
    activeResolvedModel,
    state.version,
    pdConnector,
    pdPrefill,
    pdDecode,
    pdPrefillInflightTokens,
    activeQuantPrecisionMap,
    activeDraftModelSpec,
  ]);

  const deployAnalysis = useMemo(() => {
    if (!plan) return undefined;
    let modelRef: string | Record<string, unknown> | undefined;
    if (!useCustomJson) {
      modelRef = presetId;
    } else if (activeWave4DemoId) {
      modelRef = activeWave4DemoId;
    } else {
      try {
        const parsed: unknown = JSON.parse(customJsonText);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          modelRef = parsed as Record<string, unknown>;
        }
      } catch {
        modelRef = undefined;
      }
    }
    if (!modelRef) return undefined;
    return buildDeployViewChatAnalysis(modelRef, state);
  }, [plan, useCustomJson, presetId, activeWave4DemoId, customJsonText, state]);

  const handleApplyTemplate = (tpl: SampleStartupLogTemplate) => {
    markLocalEdit("reconcile");
    setLogText(tpl.logText);
    setActiveTemplateId(tpl.id);
    const rec = tpl.recommendedPlanInput;
    if (typeof rec.model === "string") {
      setUseCustomJson(false);
      setPresetId(matchInitialPresetId(rec.model));
    }
    setState((prev) => ({
      ...prev,
      cardId: rec.cardId,
      weightPrecision: rec.weightPrecision ?? prev.weightPrecision,
      kvCacheDtype: rec.kvCacheDtype ?? prev.kvCacheDtype,
      weightNzMode: rec.weightNzMode ?? 1,
      tpSize: rec.tpSize ?? 1,
      ppSize: rec.ppSize ?? 1,
      dpSize: rec.dpSize ?? 1,
      dpLocalSize: undefined,
      pcpSize: rec.pcpSize ?? 1,
      dcpSize: rec.dcpSize ?? 1,
      enableEp: Boolean(rec.enableEp),
      useV2ModelRunner: rec.useV2ModelRunner,
      gpuMemoryUtilization: rec.gpuMemoryUtilization ?? DEFAULT_GPU_MEMORY_UTILIZATION,
      maxModelLen: rec.maxModelLen ?? 32768,
      maxNumBatchedTokens: rec.maxNumBatchedTokens ?? DEFAULT_MAX_NUM_BATCHED_TOKENS,
      maxNumSeqs: rec.maxNumSeqs ?? DEFAULT_MAX_NUM_SEQS,
      cudagraphMode: rec.cudagraphMode ?? "PIECEWISE",
    }));
  };

  const applySmartStarterForModel = (
    modelArg: string | Record<string, unknown>,
    resolvedForPd: ResolvedModelSource | null,
    nextTopology: "colocated" | "pd" = topology,
  ) => {
    const starter = getSmartColocatedStarterDefaults(modelArg, {
      cardId: state.cardId,
      version: state.version,
      ...(mode !== "full" ? { maxModelLen: state.maxModelLen } : {}),
    });
    patchState({
      cliModelName: undefined,
      cardId: starter.cardId,
      weightPrecision: starter.weightPrecision,
      activationDtype: undefined,
      kvCacheDtype: starter.kvCacheDtype,
      tpSize: starter.tpSize,
      ppSize: starter.ppSize,
      dpSize: starter.dpSize,
      dpLocalSize: undefined,
      pcpSize: starter.pcpSize,
      dcpSize: starter.dcpSize,
      enableEp: starter.enableEp,
      enableSharedExpertDp: undefined,
      enableEplb: undefined,
      numRedundantExperts: undefined,
      gpuMemoryUtilization: starter.gpuMemoryUtilization,
      maxModelLen: starter.maxModelLen,
      autoMaxModelLen: undefined,
      cudagraphMode: starter.cudagraphMode,
      useV2ModelRunner: undefined,
    });
    if (nextTopology === "pd" && subMode === "static" && resolvedForPd) {
      const pdStarter = getSmartPdStarterDefaults(resolvedForPd, {
        version: state.version,
        connector: pdConnector,
      });
      setPdConnector(pdStarter.connector);
      setPdPrefill(sanitizePoolDeployInput(pdStarter.prefill));
      setPdDecode(sanitizePoolDeployInput(pdStarter.decode));
      setPdPrefillInflightTokens(pdStarter.prefillInflightTokensPerInstance);
      setSmartStarterNote(pdStarter.rationale);
    } else {
      setSmartStarterNote(starter.rationale);
    }
  };

  const resetToStandard = () => {
    markLocalEdit();
    setUseCustomJson(false);
    setCustomEditorOpen(false);
    setActiveWave4DemoId(null);
    setPresetId("qwen3-8b");
    setStaticQuantDescJson("");
    setStaticQuantOpen(false);
    setDraftConfigJson("");
    setDraftEditorOpen(false);
    setShareNotice(null);
    setAutoFixNotice(null);
    setPdAutoFixNotice(null);
    applySmartStarterForModel("qwen3-8b", resolveModelFromPreset("qwen3-8b"));
  };

  const applyWave4Demo = (demo: Wave4DemoPreset) => {
    markLocalEdit();
    setCustomJsonText(JSON.stringify(demo.config, null, 2));
    setUseCustomJson(true);
    setCustomEditorOpen(false);
    setActiveWave4DemoId(demo.id);
    setStaticQuantDescJson("");
    setStaticQuantOpen(false);
    setShareNotice(null);
    setAutoFixNotice(null);
    setPdAutoFixNotice(null);
    if (subMode === "reconcile") {
      patchState({ cliModelName: undefined });
      return;
    }
    let resolvedForPd: ResolvedModelSource | null = null;
    try {
      resolvedForPd = resolveModelFromPreset(demo.id);
    } catch {
      const res = resolveModelFromHfConfigJson(JSON.stringify(demo.config));
      resolvedForPd = res.ok ? { ...res.resolved, displayName: demo.shortLabel } : null;
    }
    applySmartStarterForModel(demo.id, resolvedForPd);
  };

  const handleSelectModelFromDropdown = (value: string) => {
    if (value.startsWith("wave4:")) {
      const demo = WAVE4_DEMO_PRESETS.find((d) => d.id === value.slice(6));
      if (demo) applyWave4Demo(demo);
      return;
    }
    const preset = MODEL_PRESETS.find((p) => p.id === value);
    if (!preset) return;
    markLocalEdit();
    setUseCustomJson(false);
    setCustomEditorOpen(false);
    setActiveWave4DemoId(null);
    setPresetId(preset.id);
    setStaticQuantDescJson("");
    setStaticQuantOpen(false);
    setShareNotice(null);
    setAutoFixNotice(null);
    setPdAutoFixNotice(null);
    if (subMode === "reconcile") {
      const nextIsMoe = preset.id === "qwen3-30b-a3b" || preset.id === "qwen3-235b-a22b";
      if (
        !nextIsMoe &&
        (state.enableEp || state.enableSharedExpertDp || state.enableEplb || state.numRedundantExperts)
      ) {
        patchState({
          cliModelName: undefined,
          enableEp: false,
          enableSharedExpertDp: undefined,
          enableEplb: undefined,
          numRedundantExperts: undefined,
        });
      } else if (state.cliModelName !== undefined) {
        patchState({ cliModelName: undefined });
      }
      return;
    }
    applySmartStarterForModel(preset.id, resolveModelFromPreset(preset.id));
  };

  const handleSwitchTopology = (nextTopology: "colocated" | "pd") => {
    if (topology === nextTopology && !(nextTopology === "pd" && subMode === "reconcile")) return;
    const nextSub = nextTopology === "pd" && subMode === "reconcile" ? "static" : subMode;
    markLocalEdit(nextSub);
    if (nextSub !== subMode) setSubMode(nextSub);
    setTopology(nextTopology);
    setAutoFixNotice(null);
    setPdAutoFixNotice(null);
    if (nextTopology === "pd" && nextSub === "static" && activeResolvedModel) {
      const pdStarter = getSmartPdStarterDefaults(activeResolvedModel, {
        version: state.version,
        connector: pdConnector,
      });
      setPdConnector(pdStarter.connector);
      setPdPrefill(sanitizePoolDeployInput(pdStarter.prefill));
      setPdDecode(sanitizePoolDeployInput(pdStarter.decode));
      setPdPrefillInflightTokens(pdStarter.prefillInflightTokensPerInstance);
      setSmartStarterNote(pdStarter.rationale);
    } else {
      setSmartStarterNote(null);
    }
  };

  const canonicalRecommendation = useMemo(
    () =>
      plan &&
      mode === "full" &&
      topology === "colocated" &&
      subMode !== "reconcile" &&
      !isCurrentDeployPlanValid(plan)
        ? resolveCanonicalRecommendedPlan(plan, state, {
            quantPrecisionMap: activeQuantPrecisionMap,
            draftModelSpec: activeDraftModelSpec,
            isCustomConfigJson: activeIsCustomConfigJson,
          })
        : null,
    [
      plan,
      mode,
      topology,
      subMode,
      state,
      activeQuantPrecisionMap,
      activeDraftModelSpec,
      activeIsCustomConfigJson,
    ],
  );

  const colocatedAutoFix = useMemo(() => {
    if (
      !plan ||
      mode !== "full" ||
      topology !== "colocated" ||
      subMode === "reconcile" ||
      isCurrentDeployPlanValid(plan) ||
      canonicalRecommendation !== null
    ) {
      return null;
    }
    return solveMinimalViableColocatedPlan({
      model: plan.spec,
      ...buildDeployViewSharedParams(state),
      ...(activeIsCustomConfigJson ? { isCustomConfigJson: true } : {}),
      ...(activeQuantPrecisionMap ? { quantPrecisionMap: activeQuantPrecisionMap } : {}),
      ...(activeDraftModelSpec ? { draftModelSpec: activeDraftModelSpec } : {}),
    });
  }, [
    plan,
    mode,
    topology,
    subMode,
    canonicalRecommendation,
    state,
    activeIsCustomConfigJson,
    activeQuantPrecisionMap,
    activeDraftModelSpec,
  ]);

  const handleApplyRecommendedPlan = () => {
    if (!plan) return;
    setSmartStarterNote(null);
    if (canonicalRecommendation) {
      patchState(canonicalRecommendation.nextState);
      setAutoFixNotice(`已修成最小可行配比：${canonicalRecommendation.summary}`);
      return;
    }
    if (colocatedAutoFix?.solved && colocatedAutoFix.changed) {
      const p = colocatedAutoFix.patch;
      patchState({
        ...(p.cardId ? { cardId: p.cardId } : {}),
        ...(p.weightPrecision ? { weightPrecision: p.weightPrecision, activationDtype: undefined } : {}),
        ...(p.kvCacheDtype ? { kvCacheDtype: p.kvCacheDtype } : {}),
        ...(p.tpSize !== undefined ? { tpSize: p.tpSize } : {}),
        ...(p.ppSize !== undefined ? { ppSize: p.ppSize } : {}),
        ...(p.dpSize !== undefined ? { dpSize: p.dpSize, dpLocalSize: undefined } : {}),
        ...(p.pcpSize !== undefined ? { pcpSize: p.pcpSize } : {}),
        ...(p.dcpSize !== undefined ? { dcpSize: p.dcpSize } : {}),
        ...(p.enableEp !== undefined ? { enableEp: p.enableEp } : {}),
        ...(p.enableSharedExpertDp !== undefined
          ? { enableSharedExpertDp: p.enableSharedExpertDp || undefined }
          : {}),
        ...(p.enableEplb !== undefined ? { enableEplb: p.enableEplb || undefined } : {}),
        ...(p.numRedundantExperts !== undefined
          ? { numRedundantExperts: p.numRedundantExperts > 0 ? p.numRedundantExperts : undefined }
          : {}),
        ...(p.gpuMemoryUtilization !== undefined ? { gpuMemoryUtilization: p.gpuMemoryUtilization } : {}),
        ...(p.maxModelLen !== undefined ? { maxModelLen: p.maxModelLen, autoMaxModelLen: undefined } : {}),
        ...(p.enforceEager
          ? { cudagraphMode: "NONE" as const }
          : p.cudagraphMode
            ? { cudagraphMode: p.cudagraphMode }
            : {}),
      });
      setAutoFixNotice(colocatedAutoFix.summary);
    }
  };

  const hasPdAnyBlocked = useMemo(() => {
    if (!pdReport) return false;
    const pOom = pdReport.prefillPlan.fourQuestions.q2Capacity.oomStatus;
    const dOom = pdReport.decodePlan.fourQuestions.q2Capacity.oomStatus;
    const pBlocked =
      pdReport.prefillPlan.fourQuestions.q1Fit.verdict === "blocked" ||
      (pOom !== "fits" && pOom !== "tight_budget_oom_risk") ||
      pdReport.prefillPlan.headroomStatus === "overflow";
    const dBlocked =
      pdReport.decodePlan.fourQuestions.q1Fit.verdict === "blocked" ||
      (dOom !== "fits" && dOom !== "tight_budget_oom_risk") ||
      pdReport.decodePlan.headroomStatus === "overflow";
    return pdReport.crossPoolChecks.verdict === "blocked" || pBlocked || dBlocked;
  }, [pdReport]);

  const pdAutoFix = useMemo(() => {
    if (!pdReport || !hasPdAnyBlocked || !activeResolvedModel) return null;
    const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    return solveMinimalViablePdPlan({
      model: activeResolvedModel,
      version: ver,
      connector: pdConnector,
      prefill: pdPrefill,
      decode: pdDecode,
      prefillInflightTokensPerInstance: pdPrefillInflightTokens,
      ...(activeQuantPrecisionMap ? { quantPrecisionMap: activeQuantPrecisionMap } : {}),
      ...(activeDraftModelSpec ? { draftModelSpec: activeDraftModelSpec } : {}),
    });
  }, [
    pdReport,
    hasPdAnyBlocked,
    activeResolvedModel,
    state.version,
    pdConnector,
    pdPrefill,
    pdDecode,
    pdPrefillInflightTokens,
    activeQuantPrecisionMap,
    activeDraftModelSpec,
  ]);

  const handleJumpToReconcile = () => {
    markLocalEdit("reconcile", true);
    setSmartStarterNote(null);
    const syncPlan = buildReconcileJumpSync({
      subMode,
      topology,
      scriptResolved: scriptModelResolution.resolved,
      scriptConfigJson,
      quantDescJson,
      pdPrefill,
      pdDecode,
      pdPrefillHasNotice: pdReport?.prefillPlan.weightBoundaryMetadata.hasAnyNotice,
      pdDecodeHasNotice: pdReport?.decodePlan.weightBoundaryMetadata.hasAnyNotice,
    });
    if (syncPlan.nextStaticQuantDescJson !== undefined) {
      setStaticQuantDescJson(syncPlan.nextStaticQuantDescJson);
    }
    if (syncPlan.modelSync) {
      if (syncPlan.modelSync.kind === "custom") {
        setUseCustomJson(true);
        setActiveWave4DemoId(syncPlan.modelSync.activeWave4DemoId);
        setCustomEditorOpen(false);
        setCustomJsonText(syncPlan.modelSync.customJsonText);
      } else {
        setUseCustomJson(false);
        setActiveWave4DemoId(null);
        setCustomEditorOpen(false);
        setPresetId(syncPlan.modelSync.presetId);
      }
    }
    if (syncPlan.nextTopology) {
      setTopology(syncPlan.nextTopology);
    }
    if (syncPlan.statePatch) {
      setState((prev) => ({ ...prev, ...syncPlan.statePatch }));
    }
    setSubMode("reconcile");
  };

  const handleOpenQuantDesc = () => {
    if (subMode === "script") {
      setWeightTierMode("hf-config-json");
      setScriptQuantOpen(true);
      return;
    }
    setUseCustomJson(true);
    setActiveWave4DemoId(null);
    setCustomEditorOpen(true);
    setStaticQuantOpen(true);
  };

  const handleApplyPdAutoFix = () => {
    if (!pdAutoFix || !pdAutoFix.solved) return;
    markLocalEdit();
    setSmartStarterNote(null);
    setPdConnector(pdAutoFix.connector);
    setPdPrefill(sanitizePoolDeployInput(pdAutoFix.prefill));
    setPdDecode(sanitizePoolDeployInput(pdAutoFix.decode));
    setPdAutoFixNotice(pdAutoFix.summary);
  };

  const applySingleScriptToState = (text: string) => {
    const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    const bundle = importDeployScripts({ mode: "single", scriptText: text, version: ver });
    const targetScript = bundle.single ?? bundle.prefill;
    if (targetScript) {
      setState((prev) => mergeImportedScriptIntoCalcState(prev, targetScript));
      if (targetScript.matchedPresetId) {
        setExtendedPresetId(targetScript.matchedPresetId);
      }
    }
  };

  const handleSingleScriptEdit = (text: string) => {
    markLocalEdit("script");
    const prevRawModel = importedBundle?.single?.rawModelArg ?? importedBundle?.prefill?.rawModelArg ?? null;
    setSingleScriptText(text);
    setWeightTierMode("auto");
    const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    const nextBundle = importDeployScripts({ mode: "single", scriptText: text, version: ver });
    const nextTarget = nextBundle.single ?? nextBundle.prefill;
    if (nextTarget && nextTarget.rawModelArg !== prevRawModel) {
      setScriptConfigJson("");
    }
    if (nextTarget) {
      setState((prev) => mergeImportedScriptIntoCalcState(prev, nextTarget));
      if (nextTarget.matchedPresetId) {
        setExtendedPresetId(nextTarget.matchedPresetId);
      }
    }
  };

  const handlePrefillScriptEdit = (text: string) => {
    markLocalEdit("script");
    const prevRawModel = importedBundle?.prefill?.rawModelArg ?? null;
    setPrefillScriptText(text);
    const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    const bundle = importDeployScripts({
      mode: "pd",
      prefillText: text,
      decodeText: decodeScriptText,
      version: ver,
    });
    if (bundle.detectedConnector) setPdConnector(bundle.detectedConnector);
    if (bundle.prefill) {
      if (bundle.prefill.rawModelArg !== prevRawModel) {
        setScriptConfigJson("");
      }
      setPdPrefill((prev) => mergeImportedScriptIntoPool(prev, bundle.prefill!));
      if (bundle.prefill.matchedPresetId) setExtendedPresetId(bundle.prefill.matchedPresetId);
    }
  };

  const handleDecodeScriptEdit = (text: string) => {
    markLocalEdit("script");
    const prevRawModel = importedBundle?.decode?.rawModelArg ?? null;
    setDecodeScriptText(text);
    const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    const bundle = importDeployScripts({
      mode: "pd",
      prefillText: prefillScriptText,
      decodeText: text,
      version: ver,
    });
    if (bundle.detectedConnector) setPdConnector(bundle.detectedConnector);
    if (bundle.decode) {
      if (!bundle.prefill?.rawModelArg && bundle.decode.rawModelArg !== prevRawModel) {
        setScriptConfigJson("");
      }
      setPdDecode((prev) => mergeImportedScriptIntoPool(prev, bundle.decode!));
      if (!bundle.prefill?.matchedPresetId && bundle.decode.matchedPresetId) {
        setExtendedPresetId(bundle.decode.matchedPresetId);
      }
    }
  };

  const handleSwitchToPdFromAutoSplit = () => {
    if (!importedBundle?.prefill || !importedBundle?.decode) return;
    markLocalEdit("script");
    setTopology("pd");
    setPrefillScriptText(importedBundle.prefill.rawText);
    setDecodeScriptText(importedBundle.decode.rawText);
    if (importedBundle.detectedConnector) setPdConnector(importedBundle.detectedConnector);
    setPdPrefill((prev) => mergeImportedScriptIntoPool(prev, importedBundle.prefill!));
    setPdDecode((prev) => mergeImportedScriptIntoPool(prev, importedBundle.decode!));
    if (importedBundle.prefill.matchedPresetId) {
      setExtendedPresetId(importedBundle.prefill.matchedPresetId);
    }
  };

  const handleLoadSampleScript = (kind: ScriptSampleKind) => {
    const sample = SAMPLE_DEPLOY_SCRIPTS[kind];
    markLocalEdit("script");
    setWeightTierMode("auto");
    setScriptConfigJson("");
    setScriptHandoffSource(null);
    if (kind === "pd-hetero" && sample.prefill && sample.decode) {
      setTopology("pd");
      setPrefillScriptText(sample.prefill);
      setDecodeScriptText(sample.decode);
      const ver = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
      const bundle = importDeployScripts({
        mode: "pd",
        prefillText: sample.prefill,
        decodeText: sample.decode,
        version: ver,
      });
      if (bundle.detectedConnector) setPdConnector(bundle.detectedConnector);
      if (bundle.prefill) {
        setPdPrefill((prev) => ({
          ...mergeImportedScriptIntoPool(prev, bundle.prefill!, "a3-die64g"),
          instanceCount: 1,
        }));
        if (bundle.prefill.matchedPresetId) setExtendedPresetId(bundle.prefill.matchedPresetId);
      }
      if (bundle.decode) {
        setPdDecode((prev) => ({
          ...mergeImportedScriptIntoPool(prev, bundle.decode!, "a2-64g"),
          instanceCount: 2,
        }));
      }
    } else if (sample.single) {
      setTopology("colocated");
      setSingleScriptText(sample.single);
      setScriptConfigJson("");
      applySingleScriptToState(sample.single);
    }
  };

  const handleHandoffPdToDoctor = () => {
    if (!pdReport) return;
    const cmds = buildPdServeCliCommands(pdReport);
    const ver: AscendTargetVersion = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    const pFamily = cardIdToHardwareFamily(pdReport.prefillPlan.card.id);
    const dFamily = cardIdToHardwareFamily(pdReport.decodePlan.card.id);
    const label = `${pdReport.model.displayName} · ${pdReport.clusterTotals.prefillInstances}P(${pdReport.prefillPlan.card.shortName}) → ${pdReport.clusterTotals.decodeInstances}D(${pdReport.decodePlan.card.shortName})`;
    sharedWorkbenchEnvStore.update({
      cardId: pdReport.prefillPlan.card.id,
      hardwareFamily: pFamily,
      version: ver,
      tpSize: pdReport.prefillPlan.inputSummary.tpSize,
      lastCommandText: cmds.prefillCommand,
      lastCommandSource: label,
    });
    workbenchHandoffStore.sendToDoctor({
      topology: "pd",
      commandText: cmds.prefillCommand,
      decodeCommandText: cmds.decodeCommand,
      hardwareFamily: pFamily,
      decodeHardwareFamily: dFamily,
      cardId: pdReport.prefillPlan.card.id,
      weightPrecision: pdReport.prefillPlan.inputSummary.weightPrecision,
      version: ver,
      sourceLabel: label,
      ...(pdReport.model.presetId ? { modelId: pdReport.model.presetId } : {}),
      modelTraitOverride: extractDoctorModelTraitsFromSpec(pdReport.prefillPlan.spec),
    });
    if (onNavigateToDoctor) {
      onNavigateToDoctor();
    } else if (typeof window !== "undefined") {
      window.location.hash = "#/tools?tab=doctor";
    }
  };

  const handleHandoffToDoctor = () => {
    if (!plan) return;
    const currentPlanValid = isCurrentDeployPlanValid(plan);
    const effectivePlan = currentPlanValid ? plan : (canonicalRecommendation?.nextPlan ?? plan);
    const commandText = currentPlanValid
      ? buildCurrentPlanCliHint(plan)
      : (canonicalRecommendation?.cliHint ?? plan.fourQuestions.q4Recommendation.cliHint);
    if (!commandText) return;
    const topoSummary = formatTopologySummaryBadge(effectivePlan.inputSummary);
    const rawModelId = useCustomJson ? (activeWave4DemoId ?? undefined) : presetId;
    const stripAndSanitize = (raw: string): string => {
      const first = sanitizeDiagnosticText(stripTerminalControlSequences(raw)).sanitized;
      const noCtrl = stripDiagnosticControlAndInvisibleChars(first);
      return (noCtrl === first ? first : sanitizeDiagnosticText(noCtrl).sanitized)
        .replace(/[\r\n\t]+/g, " ")
        .trim();
    };
    const safeCommandText = sanitizeDiagnosticText(
      stripTerminalControlSequences(commandText),
    ).sanitized.trim();
    if (!safeCommandText) return;
    const safeModelId = rawModelId ? stripAndSanitize(rawModelId) : undefined;
    const safeSourceSpecName = stripAndSanitize(effectivePlan.spec.name) || "custom-model";
    const safeSourceCardShort = stripAndSanitize(effectivePlan.card.shortName) || effectivePlan.card.id;
    const safeSourceLabel = stripAndSanitize(
      `${safeSourceSpecName} · ${safeSourceCardShort} · ${topoSummary}`,
    );
    sharedWorkbenchEnvStore.update({
      cardId: effectivePlan.card.id,
      hardwareFamily: cardIdToHardwareFamily(effectivePlan.card.id),
      version: isAscendTargetVersion(state.version) ? state.version : "v0.30.0",
      tpSize: state.tpSize,
      lastCommandText: safeCommandText,
      lastCommandSource: safeSourceLabel,
    });
    workbenchHandoffStore.sendToDoctor({
      commandText: safeCommandText,
      hardwareFamily: cardIdToHardwareFamily(effectivePlan.card.id),
      cardId: effectivePlan.card.id,
      weightPrecision: effectivePlan.inputSummary.weightPrecision,
      version: isAscendTargetVersion(state.version) ? state.version : "v0.30.0",
      sourceLabel: safeSourceLabel,
      ...(safeModelId ? { modelId: safeModelId } : {}),
      modelTraitOverride: extractDoctorModelTraitsFromSpec(effectivePlan.spec),
    });
    if (onNavigateToDoctor) {
      onNavigateToDoctor();
    } else if (typeof window !== "undefined") {
      window.location.hash = "#/tools?tab=doctor";
    }
  };

  const customShareGuard = useMemo(
    () => (useCustomJson && !activeWave4DemoId ? serializeCustomModelForShare(customJsonText) : null),
    [useCustomJson, activeWave4DemoId, customJsonText],
  );

  const currentQueryOverrides = useMemo(
    (): CalculatorQueryOverrides => ({
      topology,
      subMode,
      presetId: useCustomJson ? (activeWave4DemoId ?? undefined) : presetId,
      ...(state.cliModelName ? { cliModelName: state.cliModelName } : {}),
      cardId: state.cardId,
      weightPrecision: state.weightPrecision,
      activationDtype: state.activationDtype,
      kvCacheDtype: state.kvCacheDtype,
      weightNzMode: state.weightNzMode,
      blockSize: state.blockSize,
      numSpecTokens: state.numSpecTokens,
      speculativeConfig: state.speculativeConfig,
      tpSize: state.tpSize,
      ppSize: state.ppSize,
      dpSize: state.dpSize,
      dpLocalSize: state.dpLocalSize,
      pcpSize: state.pcpSize,
      dcpSize: state.dcpSize,
      enableEp: state.enableEp,
      ...(state.enableSharedExpertDp ? { enableSharedExpertDp: true } : {}),
      ...(state.enableEplb ? { enableEplb: true } : {}),
      ...(state.numRedundantExperts !== undefined && state.numRedundantExperts > 0
        ? { numRedundantExperts: state.numRedundantExperts }
        : {}),
      gpuMemoryUtilization: state.gpuMemoryUtilization,
      ...(state.autoMaxModelLen
        ? { autoMaxModelLen: state.autoMaxModelLen }
        : { maxModelLen: state.maxModelLen }),
      ...(state.allowLongMaxModelLen ? { allowLongMaxModelLen: true } : {}),
      ...(state.hcclBuffsizeMiB !== undefined ? { hcclBuffsizeMiB: state.hcclBuffsizeMiB } : {}),
      maxNumBatchedTokens: state.maxNumBatchedTokens,
      maxNumSeqs: state.maxNumSeqs,
      cudagraphMode: state.cudagraphMode,
      enforceEager: state.cudagraphMode === "NONE",
      prefillTokens: state.prefillTokens,
      decodeBatchSize: state.decodeBatchSize,
      decodeContextLen: state.decodeContextLen,
      version: isAscendTargetVersion(state.version) ? state.version : "v0.30.0",
    }),
    [topology, subMode, useCustomJson, activeWave4DemoId, presetId, state],
  );

  // Live URL sync in replace mode so refreshing after editing TP / card / precision preserves current plan
  useEffect(() => {
    if (embedded || !isCalculatorRouteActive || !searchParams || !onUpdateSearchParams) return;

    const isAtDefault =
      topology === "colocated" &&
      subMode === "static" &&
      !useCustomJson &&
      presetId === "qwen3-8b" &&
      state.cliModelName === undefined &&
      state.cardId === "a2-64g" &&
      state.weightPrecision === "bf16" &&
      state.activationDtype === undefined &&
      state.kvCacheDtype === "auto" &&
      state.weightNzMode === 1 &&
      state.tpSize === 1 &&
      state.ppSize === 1 &&
      state.dpSize === 1 &&
      state.dpLocalSize === undefined &&
      state.pcpSize === 1 &&
      state.dcpSize === 1 &&
      !state.enableEp &&
      !state.enableSharedExpertDp &&
      !state.enableEplb &&
      !state.numRedundantExperts &&
      state.blockSize === undefined &&
      state.numSpecTokens === undefined &&
      state.speculativeConfig === undefined &&
      Math.abs(state.gpuMemoryUtilization - DEFAULT_GPU_MEMORY_UTILIZATION) < 1e-6 &&
      state.maxModelLen === DEFAULT_MAX_MODEL_LEN &&
      state.autoMaxModelLen === undefined &&
      !state.allowLongMaxModelLen &&
      state.hcclBuffsizeMiB === undefined &&
      state.maxNumBatchedTokens === DEFAULT_MAX_NUM_BATCHED_TOKENS &&
      state.maxNumSeqs === DEFAULT_MAX_NUM_SEQS &&
      state.cudagraphMode === "PIECEWISE" &&
      state.useV2ModelRunner === undefined &&
      state.prefillTokens === DEFAULT_PREFILL_TOKENS &&
      state.decodeBatchSize === DEFAULT_DECODE_BATCH_SIZE &&
      state.decodeContextLen === DEFAULT_DECODE_CONTEXT_LEN &&
      state.version === "v0.30.0";

    if (isAtDefault && !calcQuerySig) return;

    let nextParams: URLSearchParams;
    if (isAtDefault) {
      nextParams = new URLSearchParams(searchParams);
      for (const k of CALCULATOR_SHARE_QUERY_KEYS) nextParams.delete(k);
    } else {
      nextParams = buildCalculatorQueryParams(currentQueryOverrides, searchParams);
      if (state.useV2ModelRunner !== undefined) {
        nextParams.set("v2", state.useV2ModelRunner ? "1" : "0");
      } else {
        nextParams.delete("v2");
      }
      if (customShareGuard?.ok) {
        nextParams.set("customModel", customShareGuard.compact);
      } else if (!useCustomJson || activeWave4DemoId) {
        nextParams.delete("customModel");
      }
    }

    const nextStr = nextParams.toString();
    if (nextStr !== searchParams.toString()) {
      const nextSig = getCalculatorQuerySignature(nextParams);
      pendingSelfUrlClearSigRef.current = nextSig;
      lastAppliedQuerySigRef.current = nextSig;
      onUpdateSearchParams(nextParams, { replace: true });
    }
  }, [
    embedded,
    isCalculatorRouteActive,
    searchParams,
    onUpdateSearchParams,
    calcQuerySig,
    topology,
    subMode,
    useCustomJson,
    activeWave4DemoId,
    presetId,
    state,
    customShareGuard,
    currentQueryOverrides,
  ]);

  const handleCopyShareLink = () => {
    if (customShareGuard && !customShareGuard.ok) {
      setShareNotice(customShareGuard.reason);
      return;
    }
    setShareNotice(null);
    if (typeof window === "undefined") return;
    const shareParams = buildCalculatorQueryParams(currentQueryOverrides, searchParams);
    if (state.useV2ModelRunner !== undefined) {
      shareParams.set("v2", state.useV2ModelRunner ? "1" : "0");
    }
    if (customShareGuard?.ok) {
      shareParams.set("customModel", customShareGuard.compact);
    }
    const url = `${window.location.origin}${window.location.pathname}#/tools?${shareParams.toString()}`;
    void copyTextToClipboard(url).then((copied) => {
      if (copied) {
        setLinkCopied(true);
        setTimeout(() => setLinkCopied(false), 1800);
      } else {
        setLinkCopied(false);
        setShareNotice(`剪贴板不可用，请手动复制链接：${url}`);
      }
    });
  };

  const hardware3dHref = useMemo((): string | null => {
    if (!plan) return "#/hardware?vendor=ascend&level=2";
    if (plan.fourQuestions.q2Capacity.currentTotalCards > MAX_DEPLOY_OVERLAY_RANKS) {
      return null;
    }
    const modelKey = resolveOverlayModelKeyForPlan(
      plan,
      presetId,
      useCustomJson,
      activeWave4DemoId,
      subMode === "script" ? activeResolvedModel?.presetId : undefined,
    );
    const v2 = buildOverlayV2FromSinglePlan(plan, {
      modelKey,
      modelDisplayName: activeResolvedModel?.displayName ?? plan.spec.name,
      ...(subMode === "script" && importedBundle?.single?.extractedParams.visibleDevices
        ? { visibleDevices: importedBundle.single.extractedParams.visibleDevices }
        : {}),
      calc: {
        subMode: subMode === "reconcile" ? "reconcile" : "static",
        ...(state.cliModelName ? { cliModelName: state.cliModelName } : {}),
        weightPrecision: state.weightPrecision,
        ...(state.activationDtype ? { activationDtype: state.activationDtype } : {}),
        kvCacheDtype: state.kvCacheDtype,
        weightNzMode: state.weightNzMode,
        ...(plan.inputSummary.dpLocalSize !== undefined ? { dpLocal: plan.inputSummary.dpLocalSize } : {}),
        pcp: state.pcpSize,
        dcp: state.dcpSize,
        ...(state.enableSharedExpertDp ? { enableSharedExpertDp: true } : {}),
        ...(state.enableEplb ? { enableEplb: true } : {}),
        ...(state.numRedundantExperts !== undefined && state.numRedundantExperts > 0
          ? { numRedundantExperts: state.numRedundantExperts }
          : {}),
        ...(state.blockSize !== undefined ? { blockSize: state.blockSize } : {}),
        ...(state.numSpecTokens !== undefined && state.numSpecTokens > 0
          ? { numSpecTokens: state.numSpecTokens }
          : {}),
        ...(state.speculativeConfig ? { speculativeConfig: state.speculativeConfig } : {}),
        ...(state.autoMaxModelLen
          ? { autoMaxModelLen: state.autoMaxModelLen }
          : { maxModelLen: state.maxModelLen }),
        ...(state.allowLongMaxModelLen ? { allowLongMaxModelLen: true } : {}),
        ...(state.hcclBuffsizeMiB !== undefined ? { hcclBuffsizeMiB: state.hcclBuffsizeMiB } : {}),
        maxNumBatchedTokens: state.maxNumBatchedTokens,
        maxNumSeqs: state.maxNumSeqs,
        cudagraphMode: state.cudagraphMode,
        useV2ModelRunner: state.useV2ModelRunner,
        prefillTokens: state.prefillTokens,
        decodeBatchSize: state.decodeBatchSize,
        decodeContextLen: state.decodeContextLen,
        version: isAscendTargetVersion(state.version) ? state.version : "v0.30.0",
      },
    });
    const customCompact =
      subMode === "script"
        ? (activeResolvedModel?.compactConfigJson ?? null)
        : customShareGuard?.ok
          ? customShareGuard.compact
          : null;
    return buildHardwareDeployHrefV2(v2, searchParams, customCompact);
  }, [
    plan,
    useCustomJson,
    presetId,
    activeWave4DemoId,
    state,
    subMode,
    searchParams,
    customShareGuard,
    activeResolvedModel,
    importedBundle,
  ]);

  const hardware3dPdHref = useMemo((): string | null => {
    if (!pdReport) return null;
    const pRanks = pdReport.clusterTotals.prefillRanksPerInstance;
    const dRanks = pdReport.clusterTotals.decodeRanksPerInstance;
    if (pRanks > MAX_DEPLOY_OVERLAY_RANKS || dRanks > MAX_DEPLOY_OVERLAY_RANKS) return null;
    const modelKey = resolveOverlayModelKeyForPlan(
      pdReport.prefillPlan,
      presetId,
      useCustomJson,
      activeWave4DemoId,
      pdReport.model.presetId,
    );
    const v2 = buildOverlayV2FromPdReport(pdReport, {
      modelKey,
      modelDisplayName: pdReport.model.displayName,
      prefillVisibleDevices: pdPrefill.visibleDevices,
      decodeVisibleDevices: pdDecode.visibleDevices,
    });
    const customCompact =
      pdReport.model.compactConfigJson ?? (customShareGuard?.ok ? customShareGuard.compact : null);
    return buildHardwareDeployHrefV2(v2, searchParams, customCompact);
  }, [
    pdReport,
    presetId,
    useCustomJson,
    activeWave4DemoId,
    pdPrefill.visibleDevices,
    pdDecode.visibleDevices,
    customShareGuard,
    searchParams,
  ]);

  const displayTitle = title ?? "估算要几张卡（部署算账）";

  const selectedModelValue = useCustomJson
    ? activeWave4DemoId
      ? `wave4:${activeWave4DemoId}`
      : "__custom__"
    : presetId;

  const activeArchTag = useMemo(() => {
    const activePlan = topology === "pd" && pdReport ? pdReport.prefillPlan : plan;
    if (!activePlan) return null;
    const parts: string[] = [];
    if (activePlan.wave4Arch.hasMla) parts.push("MLA");
    else if (activePlan.wave4Arch.hasKda) parts.push("KDA");
    else parts.push("GQA");
    if (activePlan.wave4Arch.hasCsa2) parts.push("CSA2");
    if (activePlan.wave4Arch.hasEngram) parts.push("Engram");
    if (activePlan.isMoe) {
      const moeLayer = activePlan.spec.layers.find((l) => l.mlp.kind === "moe");
      const nExp = moeLayer && moeLayer.mlp.kind === "moe" ? moeLayer.mlp.numExperts : null;
      parts.push(nExp ? `MoE ${nExp}E` : "MoE");
    } else {
      parts.push("Dense");
    }
    return parts.join(" · ");
  }, [topology, pdReport, plan]);

  const handleToggleCustomJson = () => {
    markLocalEdit();
    if (useCustomJson && activeWave4DemoId === null && customEditorOpen) {
      setCustomEditorOpen(false);
      return;
    }
    setActiveWave4DemoId(null);
    setUseCustomJson(true);
    setCustomEditorOpen(true);
    setShareNotice(null);
  };

  const modelPickerAndEditorBlock = (
    <div className="wt-calc-control-card">
      <ModelPickerBar
        mode={mode}
        selectedValue={selectedModelValue}
        archTag={activeArchTag}
        useCustomJson={useCustomJson}
        customEditorOpen={customEditorOpen}
        smartNote={smartStarterNote}
        onSelectModel={handleSelectModelFromDropdown}
        onToggleCustomJson={handleToggleCustomJson}
        onResetToStandard={resetToStandard}
      />

      {useCustomJson && customEditorOpen && (
        <div className="wt-editor-card">
          <div className="wt-editor-head">
            <span className="wt-editor-title">
              自定义 HuggingFace config.json（支持 GQA / MoE / MLA / KDA / Engram）
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button
                type="button"
                className="wt-preset-btn"
                style={{ padding: "3px 10px", fontSize: 12 }}
                onClick={() => setCustomEditorOpen(false)}
              >
                收起 JSON
              </button>
              <button
                type="button"
                className="wt-preset-btn"
                style={{ padding: "3px 10px", fontSize: 12 }}
                onClick={resetToStandard}
              >
                恢复内置预设
              </button>
            </div>
          </div>
          <textarea
            className="wt-textarea wt-textarea-compact"
            data-testid="calc-custom-config-input"
            value={customJsonText}
            onChange={(e) => {
              markLocalEdit();
              setActiveWave4DemoId(null);
              setShareNotice(null);
              setCustomJsonText(e.target.value);
              if (state.cliModelName !== undefined) {
                setState((prev) => ({ ...prev, cliModelName: undefined }));
              }
            }}
            placeholder="粘贴 HuggingFace config.json 原文..."
          />
          {!activeWave4DemoId && (
            <div className="wt-editor-subblock">
              <div className="wt-resolver-quant-toggle">
                <button
                  type="button"
                  className="wt-preset-btn"
                  data-testid="calc-custom-quant-toggle"
                  onClick={() => setStaticQuantOpen((v) => !v)}
                >
                  {staticQuantOpen ? "收起" : "可选：粘贴"} quant_model_description.json（逐层混合精度回算）
                </button>
                {parsedStaticQuantHint?.precisionMap ? (
                  <span className="wt-script-chip is-extracted" data-testid="calc-custom-quant-hint">
                    {parsedStaticQuantHint.precisionMap.summary}
                  </span>
                ) : parsedStaticQuantHint ? (
                  <span className="wt-script-chip is-extracted" data-testid="calc-custom-quant-hint">
                    {parsedStaticQuantHint.mixedPrecisionNote}
                  </span>
                ) : null}
              </div>
              {staticQuantOpen && (
                <textarea
                  className="wt-textarea wt-textarea-compact wt-resolver-json-input"
                  data-testid="calc-custom-quant-input"
                  spellCheck={false}
                  value={staticQuantDescJson}
                  onChange={(e) => {
                    markLocalEdit();
                    setStaticQuantDescJson(e.target.value);
                  }}
                  placeholder="可选：粘贴 Ascend ModelSlim 生成的 quant_model_description.json，将按逐层/逐模块精度精确回算权重与 Scale 字节..."
                />
              )}
            </div>
          )}
        </div>
      )}

      {!gate.ok && (
        <div
          className="wt-card"
          data-testid="calc-gate-error"
          role="alert"
          style={{
            borderColor: "var(--color-danger)",
            background: "color-mix(in srgb, var(--color-danger) 8%, var(--color-surface-elevated))",
            color: "var(--color-danger)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <span>{gate.error}</span>
          <button type="button" className="wt-preset-btn" onClick={resetToStandard}>
            切回 Qwen3-8B
          </button>
        </div>
      )}

      {gate.ok && !gate.supportedInWave3 && <Wave3InterceptCard gate={gate} onReset={resetToStandard} />}
    </div>
  );

  const scriptImportBlock = (
    <div className="wt-calc-control-card">
      {scriptHandoffSource && (
        <div className="wt-handoff-banner" data-testid="calc-script-handoff-banner" role="status">
          <span>
            已从「<strong>{scriptHandoffSource}</strong>」带入启动脚本与机型参数，已自动解析并反算显存。
          </span>
          <button type="button" className="wt-preset-btn" onClick={() => setScriptHandoffSource(null)}>
            知道了
          </button>
        </div>
      )}
      <ScriptImportPanel
        topology={topology}
        singleScriptText={singleScriptText}
        prefillScriptText={prefillScriptText}
        decodeScriptText={decodeScriptText}
        onSingleScriptChange={handleSingleScriptEdit}
        onPrefillScriptChange={handlePrefillScriptEdit}
        onDecodeScriptChange={handleDecodeScriptEdit}
        importedBundle={importedBundle}
        onSwitchToPdFromAutoSplit={handleSwitchToPdFromAutoSplit}
        resolvedModel={scriptModelResolution.resolved}
        weightTierMode={weightTierMode}
        onWeightTierModeChange={setWeightTierMode}
        selectedPresetId={
          weightTierMode === "auto" &&
          (topology === "pd"
            ? importedBundle?.prefill?.matchedPresetId
            : importedBundle?.single?.matchedPresetId)
            ? ((topology === "pd"
                ? importedBundle?.prefill?.matchedPresetId
                : importedBundle?.single?.matchedPresetId) ?? extendedPresetId)
            : extendedPresetId
        }
        onSelectExtendedPreset={(nextId) => {
          markLocalEdit("script");
          setWeightTierMode("preset");
          setExtendedPresetId(nextId);
        }}
        customConfigJson={scriptConfigJson}
        onCustomConfigJsonChange={(json) => {
          markLocalEdit("script");
          setScriptConfigJson(json);
        }}
        quantDescJson={quantDescJson}
        onQuantDescJsonChange={(json) => {
          markLocalEdit("script");
          setQuantDescJson(json);
        }}
        quantSectionOpen={scriptQuantOpen}
        onQuantSectionOpenChange={setScriptQuantOpen}
        needsStandaloneDraftConfig={Boolean(
          plan?.weightBoundaryMetadata.standaloneDraftOmitted ||
            pdReport?.decodePlan.weightBoundaryMetadata.standaloneDraftOmitted ||
            plan?.weightAnatomy.specDraftDetail?.mode === "standalone_draft" ||
            pdReport?.decodePlan.weightAnatomy.specDraftDetail?.mode === "standalone_draft",
        )}
        draftConfigJson={draftConfigJson}
        onDraftConfigJsonChange={(json) => {
          markLocalEdit("script");
          setDraftConfigJson(json);
        }}
        draftConfigName={activeDraftConfigName}
        draftConfigError={activeDraftConfigError}
        draftSectionOpen={scriptDraftOpen}
        onDraftSectionOpenChange={setScriptDraftOpen}
        customConfigError={scriptModelResolution.error}
        skeleton={skeleton}
        onSkeletonChange={(nextSkel) => {
          markLocalEdit("script");
          setSkeleton(nextSkel);
        }}
        onLoadSampleScript={handleLoadSampleScript}
      />
    </div>
  );

  return (
    <div
      className={`wt-root wt-calc-root ${embedded ? "wt-root-embedded" : "wt-root-full"}`}
      data-testid="deploy-calculator-view"
      data-mode={mode}
    >
      {embedded ? (
        <>
          <header className="wiki-tool-head">
            <div className="wt-embedded-title-group">
              <strong className="wiki-tool-title">{displayTitle}</strong>
              <span className="wiki-tool-badge">
                {mode === "quick-screen"
                  ? "快速摸底"
                  : mode === "minimal"
                    ? "精简算账"
                    : mode === "full"
                      ? "完整模式"
                      : "部署算账台"}
              </span>
            </div>
            <a className="wt-open-workbench" href="#/tools?tab=calculator">
              打开完整算账工作台 →
            </a>
          </header>
          {summary && <p className="wiki-tool-summary">{summary}</p>}
        </>
      ) : (
        <header className="wt-header wt-calc-header">
          <div className="wt-header-main">
            <div className="wt-title-row">
              <h2 className="wt-title">{displayTitle}</h2>
              <span className="wt-baseline-pill">vllm-ascend {state.version}</span>
              {mode === "full" && (
                <button
                  type="button"
                  className="wt-preset-btn"
                  style={{ padding: "2px 10px", fontSize: 12.5 }}
                  data-testid="calc-copy-share-link"
                  aria-disabled={Boolean(customShareGuard && !customShareGuard.ok)}
                  onClick={handleCopyShareLink}
                >
                  {linkCopied ? "已复制参数链接" : "复制参数链接"}
                </button>
              )}
            </div>
            {(shareNotice || (customShareGuard && !customShareGuard.ok)) && (
              <p
                className="wt-subtitle"
                data-testid="calc-share-notice"
                role="status"
                style={{ color: "var(--color-warning)", fontSize: 13 }}
              >
                {shareNotice ?? (customShareGuard && !customShareGuard.ok ? customShareGuard.reason : "")}
              </p>
            )}
          </div>
          {mode === "full" && (
            <div className="wt-calc-mode-deck" data-testid="calc-mode-deck">
              <div className="wt-segmented" role="tablist" aria-label="算账入口切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={subMode === "static"}
                  data-testid="calc-submode-static"
                  className={`wt-seg-btn${subMode === "static" ? " is-active" : ""}`}
                  onClick={() => {
                    if (subMode === "static") return;
                    markLocalEdit("static", true);
                    setSmartStarterNote(null);
                    setSubMode("static");
                  }}
                >
                  选模型从零算
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={subMode === "script"}
                  data-testid="calc-submode-script"
                  className={`wt-seg-btn${subMode === "script" ? " is-active" : ""}`}
                  onClick={() => {
                    if (subMode === "script") return;
                    markLocalEdit("script", true);
                    setSmartStarterNote(null);
                    setSubMode("script");
                  }}
                >
                  贴部署脚本反算
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={subMode === "reconcile"}
                  data-testid="calc-submode-reconcile"
                  className={`wt-seg-btn${subMode === "reconcile" ? " is-active" : ""}`}
                  onClick={() => {
                    if (subMode === "reconcile") return;
                    markLocalEdit("reconcile", true);
                    setSmartStarterNote(null);
                    setSubMode("reconcile");
                  }}
                >
                  已有日志对账
                </button>
              </div>
              <div className="wt-segmented" role="tablist" aria-label="部署拓扑模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={topology === "colocated"}
                  data-testid="calc-topology-colocated"
                  className={`wt-seg-btn${topology === "colocated" ? " is-active" : ""}`}
                  onClick={() => handleSwitchTopology("colocated")}
                >
                  混部单池
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={topology === "pd"}
                  data-testid="calc-topology-pd"
                  className={`wt-seg-btn${topology === "pd" ? " is-active" : ""}`}
                  onClick={() => handleSwitchTopology("pd")}
                >
                  PD 分离双池
                </button>
              </div>
            </div>
          )}
        </header>
      )}

      {/* A. Full PD Dual-Pool Workbench (42%/58% split inside PdDeployPanel) */}
      {mode === "full" &&
        topology === "pd" &&
        subMode !== "reconcile" &&
        (pdReport ? (
          <PdDeployPanel
            prefill={pdPrefill}
            decode={pdDecode}
            connector={pdConnector}
            prefillInflightTokens={pdPrefillInflightTokens}
            version={isAscendTargetVersion(state.version) ? state.version : "v0.30.0"}
            report={pdReport}
            hardware3dPdHref={hardware3dPdHref}
            leftTopSlot={subMode === "script" ? scriptImportBlock : modelPickerAndEditorBlock}
            onAutoFix={pdAutoFix?.solved ? handleApplyPdAutoFix : undefined}
            autoFixSummary={
              hasPdAnyBlocked
                ? pdAutoFix?.solved
                  ? `可自动修正：${pdAutoFix.changes.slice(0, 4).join(" · ")}`
                  : pdAutoFix?.summary
                : pdAutoFixNotice
            }
            onPrefillPatch={(patch) => {
              markLocalEdit();
              setSmartStarterNote(null);
              setPdAutoFixNotice(null);
              setPdPrefill((prev) => applyPdPoolPatch(prev, patch));
            }}
            onDecodePatch={(patch) => {
              markLocalEdit();
              setSmartStarterNote(null);
              setPdAutoFixNotice(null);
              setPdDecode((prev) => applyPdPoolPatch(prev, patch));
            }}
            onConnectorChange={(c) => {
              markLocalEdit();
              setSmartStarterNote(null);
              setPdAutoFixNotice(null);
              setPdConnector(c);
            }}
            onPrefillInflightTokensChange={(toks) => {
              markLocalEdit();
              setSmartStarterNote(null);
              setPdPrefillInflightTokens(toks);
            }}
            onVersionChange={(v) => {
              setSmartStarterNote(null);
              patchState({ version: v });
            }}
            onHandoffPdToDoctor={handleHandoffPdToDoctor}
            onJumpToReconcile={handleJumpToReconcile}
            onOpenQuantDesc={handleOpenQuantDesc}
            draftConfigJson={draftConfigJson}
            onDraftConfigJsonChange={(json) => {
              markLocalEdit();
              setDraftConfigJson(json);
            }}
            draftConfigOpen={draftEditorOpen}
            onDraftConfigOpenChange={setDraftEditorOpen}
            draftConfigName={activeDraftConfigName}
            draftConfigError={activeDraftConfigError}
          />
        ) : (
          <div className="wt-calc-workbench-split" data-testid="calc-workbench-split">
            <div className="wt-calc-col-left">
              {subMode === "script" ? scriptImportBlock : modelPickerAndEditorBlock}
            </div>
            <div className="wt-calc-col-right">
              <div className="wt-card wt-calc-pending-card" data-testid="calc-pending-model-card">
                <strong>等待解析模型结构后出账</strong>
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--color-ink-muted)" }}>
                  请在左侧点选智能骨架估算、粘贴 HuggingFace <code>config.json</code>
                  ，或选择内置模型预设，右侧将实时生成 P / D 双池显存账目与联检结论。
                </p>
              </div>
            </div>
          </div>
        ))}

      {/* B. Full Colocated Workbench (42%/58% Left-Control / Right-Sticky-View) */}
      {mode === "full" && topology === "colocated" && subMode !== "reconcile" && (
        <>
          <div className="wt-calc-workbench-split" data-testid="calc-workbench-split">
            <div className="wt-calc-col-left" data-testid="calc-col-left">
              {subMode === "script" ? scriptImportBlock : modelPickerAndEditorBlock}
              {plan && (
                <div className="wt-calc-control-card">
                  <CalcControlsBar
                    mode="full"
                    compact
                    state={state}
                    isMoe={plan.isMoe}
                    onPatch={(p) => {
                      setSmartStarterNote(null);
                      setAutoFixNotice(null);
                      patchState(p);
                    }}
                  />
                </div>
              )}
            </div>

            <div className="wt-calc-col-right" data-testid="calc-col-right">
              {plan ? (
                <>
                  {plan.wave4Arch.activeFeatures.length > 0 && (
                    <Wave4ArchActiveBanner
                      arch={plan.wave4Arch}
                      tpSize={plan.inputSummary.tpSize}
                      maxNumSeqs={plan.inputSummary.maxNumSeqs}
                    />
                  )}
                  <DeployVerdictStrip
                    plan={plan}
                    canonicalRecommendation={canonicalRecommendation}
                    colocatedAutoFix={colocatedAutoFix}
                    onApplyRecommended={handleApplyRecommendedPlan}
                    autoFixNotice={autoFixNotice}
                    estimationBadge={
                      activeResolvedModel?.confidence === "skeleton-estimate"
                        ? (activeResolvedModel.estimationBadge ?? "[I] 骨架估算态")
                        : null
                    }
                    estimationModelName={activeResolvedModel?.displayName}
                  />
                  <InlineFitAlertBox plan={plan} />
                  <HbmStackedBar plan={plan} compact />
                  <WeightAnatomyCard plan={plan} compact />
                  <WeightBoundaryNotices
                    boundary={plan.weightBoundaryMetadata}
                    onJumpToReconcile={handleJumpToReconcile}
                    onOpenQuantDesc={handleOpenQuantDesc}
                    draftConfigJson={draftConfigJson}
                    onDraftConfigJsonChange={(json) => {
                      markLocalEdit();
                      setDraftConfigJson(json);
                    }}
                    draftConfigOpen={draftEditorOpen}
                    onDraftConfigOpenChange={setDraftEditorOpen}
                    draftConfigName={activeDraftConfigName}
                    draftConfigError={activeDraftConfigError}
                    standaloneDraftIncluded={plan.weightAnatomy.specDraftDetail?.mode === "standalone_draft"}
                  />
                  <LaunchCommandCard
                    plan={plan}
                    canonicalRecommendation={canonicalRecommendation}
                    hardware3dHref={hardware3dHref}
                    onHandoffToDoctor={handleHandoffToDoctor}
                  />
                </>
              ) : (
                <div className="wt-card wt-calc-pending-card" data-testid="calc-pending-model-card">
                  <strong>等待解析模型结构后出账</strong>
                  <p style={{ margin: 0, fontSize: 13.5, color: "var(--color-ink-muted)" }}>
                    请在左侧点选路径智能骨架估算、粘贴 HuggingFace <code>config.json</code>
                    ，或选择内置模型预设，右侧将实时刷新 7 级 HBM 显存与单卡权重解剖。
                  </p>
                </div>
              )}
            </div>
          </div>

          {plan && (
            <>
              <AdvancedCalcControls
                state={state}
                isMoe={plan.isMoe}
                open={advancedOpen}
                onOpenChange={setAdvancedOpen}
                onPatch={(p) => {
                  setSmartStarterNote(null);
                  setAutoFixNotice(null);
                  patchState(p);
                }}
              />
              <details className="wt-calc-eng-drawer" data-testid="calc-engineering-details">
                <summary className="wt-calc-eng-summary" data-testid="calc-engineering-summary">
                  展开查看 7 级显存推导、HCCL 通信域与 Roofline 工程依据
                </summary>
                <div className="wt-calc-eng-body">
                  <FourQuestionsDetails plan={plan} canonicalRecommendation={canonicalRecommendation} />
                  <SevenStageSection plan={plan} />
                  <section className="wt-section">
                    <div className="wt-section-head">
                      <h3 className="wt-section-title">Roofline 算术强度落点与硬件脊点对照</h3>
                      <span className="wt-section-meta">
                        {Math.abs(
                          plan.roofline.prefillPeakComputeTflops - plan.roofline.decodePeakComputeTflops,
                        ) > 1e-6
                          ? `${plan.card.shortName} · Prefill 脊点 ${plan.roofline.prefillRidgePointFlopsPerByte.toFixed(1)} / Decode 脊点 ${plan.roofline.decodeRidgePointFlopsPerByte.toFixed(1)} FLOP/B`
                          : `${plan.card.shortName} · 脊点 ${plan.roofline.ridgePointFlopsPerByte.toFixed(1)} FLOP/B`}
                      </span>
                    </div>
                    <div className="wt-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <RooflineSvgChart roofline={plan.roofline} />
                      {plan.roofline.notes.map((n) => (
                        <div key={n} style={{ fontSize: 13.5, color: "var(--color-ink-muted)" }}>
                          • {n}
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </details>
            </>
          )}
        </>
      )}

      {/* C. Full Reconcile Mode & Wiki Embedded Modes (quick-screen / minimal) */}
      {(mode !== "full" || subMode === "reconcile") && (
        <>
          {modelPickerAndEditorBlock}

          {plan && (
            <>
              {plan.wave4Arch.activeFeatures.length > 0 && (
                <Wave4ArchActiveBanner
                  arch={plan.wave4Arch}
                  tpSize={plan.inputSummary.tpSize}
                  maxNumSeqs={plan.inputSummary.maxNumSeqs}
                />
              )}

              {mode !== "full" && (
                <CalcControlsBar mode={mode} state={state} isMoe={plan.isMoe} onPatch={patchState} />
              )}

              {mode === "quick-screen" && <QuickScreenBody plan={plan} />}
              {mode === "minimal" && <MinimalRooflineBody plan={plan} />}
              {mode !== "full" && (
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
                  {hardware3dHref ? (
                    <a
                      href={hardware3dHref}
                      className={isCurrentDeployPlanValid(plan) ? "wt-assistant-btn" : "wt-3d-overflow-link"}
                      data-testid="calc-open-3d-hardware"
                      style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}
                    >
                      {formatHardware3dLinkLabel(plan)}
                    </a>
                  ) : (
                    <span
                      className="wt-stat-pill is-warn"
                      data-testid="calc-open-3d-hardware-cap-notice"
                      aria-disabled="true"
                    >
                      3D 透视上限 {MAX_DEPLOY_OVERLAY_RANKS.toLocaleString()} Ranks（当前{" "}
                      {plan.fourQuestions.q2Capacity.currentTotalCards.toLocaleString()} Ranks）
                    </span>
                  )}
                </div>
              )}

              {mode === "full" && subMode === "reconcile" && (
                <>
                  {reconcileHandoffSource && (
                    <div className="wt-handoff-banner" data-testid="reconcile-handoff-banner" role="status">
                      <span>
                        {reconcileHandoffHasStartupLines === false ? (
                          <>
                            已从「<strong>{reconcileHandoffSource}</strong>
                            」带入排障现场文本（未检测到{" "}
                            <code>Model loading took / Available KV cache memory</code> 启动日志行，仅保留 OOM
                            或 <code>/metrics</code>{" "}
                            线索；补贴启动阶段日志即可逐项对账，或切回静态算账按已带入的卡型与 TP 核验余量）。
                          </>
                        ) : (
                          <>
                            已从「<strong>{reconcileHandoffSource}</strong>
                            」带入启动日志与显存快照，可结合上方模型/卡型逐项对账。
                          </>
                        )}
                      </span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {reconcileHandoffHasStartupLines === false && (
                          <button
                            type="button"
                            className="wt-assistant-btn"
                            data-testid="reconcile-fallback-to-static"
                            onClick={() => {
                              setSubMode("static");
                              setReconcileHandoffSource(null);
                              setReconcileHandoffHasStartupLines(null);
                            }}
                          >
                            切回静态算账核验余量
                          </button>
                        )}
                        <button
                          type="button"
                          className="wt-preset-btn"
                          onClick={() => {
                            setReconcileHandoffSource(null);
                            setReconcileHandoffHasStartupLines(null);
                          }}
                        >
                          知道了
                        </button>
                      </div>
                    </div>
                  )}
                  <ReconcileLogSection
                    plan={plan}
                    deployAnalysis={deployAnalysis}
                    hardware3dHref={hardware3dHref}
                    logText={logText}
                    onLogTextChange={(next) => {
                      setLogText(next);
                      setActiveTemplateId(null);
                    }}
                    activeTemplateId={activeTemplateId}
                    onApplyTemplate={handleApplyTemplate}
                  />
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
