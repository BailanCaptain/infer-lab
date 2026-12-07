import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  Layers,
  ShieldAlert,
  Sparkles,
  Zap,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { fmtBytes } from "../../../sim/modelspec/analyze";
import {
  ASCEND_CALC_CARDS,
  type AscendCalcCardId,
  type DeployPlanReport,
  GIB,
  type KvCacheDtype,
  type WeightBoundaryMetadata,
  type WeightPrecision,
} from "../../../sim/modelspec/deployCalculator";
import {
  buildPdServeCliCommands,
  type PdDeployPlanReport,
  type PoolDeployInput,
} from "../../../sim/modelspec/pdDeployCalculator";
import type { SupportedPdConnector } from "../../../sim/modelspec/scriptImporter";
import type { AscendTargetVersion, CudaGraphMode } from "../../../sim/rules/types";
import { ToolDeepLinkById } from "../ToolDeepLinkChip";
import { copyTextToClipboard } from "../workbenchHandoff";
import { WeightAnatomyCard, WeightBoundaryNotices } from "./WeightAnatomyCard";

export interface PdDeployPanelProps {
  prefill: PoolDeployInput;
  decode: PoolDeployInput;
  connector: SupportedPdConnector;
  prefillInflightTokens: number;
  version: AscendTargetVersion;
  report: PdDeployPlanReport;
  hardware3dPdHref: string | null;
  leftTopSlot?: ReactNode | undefined;
  onAutoFix?: (() => void) | undefined;
  autoFixSummary?: string | null | undefined;
  onPrefillPatch: (patch: Partial<PoolDeployInput>) => void;
  onDecodePatch: (patch: Partial<PoolDeployInput>) => void;
  onConnectorChange: (connector: SupportedPdConnector) => void;
  onPrefillInflightTokensChange: (tokens: number) => void;
  onVersionChange: (version: AscendTargetVersion) => void;
  onHandoffPdToDoctor: () => void;
  onJumpToReconcile?: (() => void) | undefined;
  onOpenQuantDesc?: (() => void) | undefined;
  draftConfigJson?: string | undefined;
  onDraftConfigJsonChange?: ((json: string) => void) | undefined;
  draftConfigOpen?: boolean | undefined;
  onDraftConfigOpenChange?: ((open: boolean) => void) | undefined;
  draftConfigName?: string | null | undefined;
  draftConfigError?: string | null | undefined;
}

const PD_PRECISION_OPTIONS: readonly { value: WeightPrecision; label: string }[] = [
  { value: "bf16", label: "BF16 (2B)" },
  { value: "fp16", label: "FP16 (2B)" },
  { value: "w8a8", label: "W8A8 静态" },
  { value: "w8a8_dynamic", label: "W8A8 动态" },
  { value: "w4a8", label: "W4A8" },
  { value: "fp8_block", label: "FP8_BLOCK" },
  { value: "w8a8sc_310p", label: "W8A8SC (310P)" },
];

const PD_CUDAGRAPH_OPTIONS: readonly CudaGraphMode[] = [
  "PIECEWISE",
  "FULL_DECODE_ONLY",
  "FULL_AND_PIECEWISE",
  "FULL",
  "NONE",
];

const PARALLEL_CHOICES = [1, 2, 4, 8, 16] as const;

function fmtGiB(bytes: number): string {
  return `${(bytes / GIB).toFixed(2)} GiB`;
}

function fmtGiBRange(low: number, high: number): string {
  if (Math.abs(high - low) < 1024 * 1024) return fmtGiB(low);
  return `[${(low / GIB).toFixed(2)}, ${(high / GIB).toFixed(2)}] GiB`;
}

function formatMergeRatioBadge(ratio: number, isMla: boolean): string {
  if (isMla || Math.abs(ratio - 1) < 1e-6) return "1:1（不合并）";
  if (ratio > 1) {
    const clean = Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(2);
    return `${clean}:1 合并`;
  }
  const inv = 1 / Math.max(1e-6, ratio);
  const cleanInv = Number.isInteger(inv) ? String(inv) : inv.toFixed(2);
  return `1:${cleanInv} 拆分`;
}

function CompactPoolHbmBar({
  plan,
  poolRole,
  extraNote,
}: {
  plan: DeployPlanReport;
  poolRole: "prefill" | "decode";
  extraNote: string;
}) {
  const total = Math.max(1, plan.totalHbmBytes);
  const wBytes = plan.stages[2].pointEstimateBytes;
  const actBytes = plan.stages[3].pointEstimateBytes;
  const nonTorchBytes = plan.stages[4].pointEstimateBytes;
  const kvBytes = plan.stages[5].pointEstimateBytes;
  const aclBytes = plan.stages[6].pointEstimateBytes;
  const uPct = Math.min(100, (plan.requestedBytes / total) * 100);
  const segs = [
    { id: "w", label: "权重", bytes: wBytes, color: "var(--color-weight)" },
    { id: "act", label: "试跑激活", bytes: actBytes, color: "var(--color-accent)" },
    { id: "nt", label: "非Torch/HCCL", bytes: nonTorchBytes, color: "var(--color-comm)" },
    { id: "kv", label: "可用 KV 池", bytes: kvBytes, color: "var(--color-kv)" },
  ];
  const oom = plan.fourQuestions.q2Capacity.oomStatus;
  const isOverflow =
    (oom !== "fits" && oom !== "tight_budget_oom_risk") || plan.headroomStatus === "overflow";

  return (
    <div className="wt-pd-hbm-box" data-testid={`pd-${poolRole}-hbm-bar`}>
      <div className="wt-pd-hbm-head">
        <strong>
          {poolRole === "prefill" ? "Prefill 单卡 HBM" : "Decode 单卡 HBM"}（{plan.card.hbmGiB} GiB · u=
          {plan.inputSummary.gpuMemoryUtilization.toFixed(2)}）
        </strong>
        <span
          className={isOverflow ? "wt-verdict-value is-danger" : "wt-verdict-value is-token"}
          style={{ fontSize: 13 }}
        >
          {isOverflow ? "超预算 / OOM" : oom === "tight_budget_oom_risk" ? "偏紧" : "装得下 ✓"}
        </span>
      </div>
      <div className="wt-pd-hbm-track">
        {segs.map((s) => {
          const pct = Math.min(100, Math.max(0, (s.bytes / total) * 100));
          if (pct <= 0.25) return null;
          return (
            <div
              key={s.id}
              title={`${s.label}: ${fmtGiB(s.bytes)}`}
              style={{ width: `${pct}%`, background: s.color, transition: "width 180ms ease" }}
            />
          );
        })}
        <div
          title={`Stage 7 录图+150M: ${fmtGiB(aclBytes)}`}
          style={{
            position: "absolute",
            left: `${uPct}%`,
            top: 0,
            bottom: 0,
            width: `${Math.min(100 - uPct, (aclBytes / total) * 100)}%`,
            background:
              plan.headroomStatus === "overflow"
                ? "var(--color-danger)"
                : "repeating-linear-gradient(45deg, var(--color-token), var(--color-token) 4px, var(--color-token-soft) 4px, var(--color-token-soft) 8px)",
          }}
        />
        <div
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
      <div className="wt-pd-hbm-legend">
        {segs.map((s) => (
          <span key={s.id} className="wt-pd-hbm-leg-item">
            <span className="wt-anatomy-swatch" style={{ background: s.color }} />
            <span>
              {s.label} <strong className="mono">{fmtGiB(s.bytes)}</strong>
            </span>
          </span>
        ))}
      </div>
      <div className="wt-pd-hbm-note">{extraNote}</div>
    </div>
  );
}

function PoolConfigCard({
  poolRole,
  pool,
  plan,
  isMoe,
  onPatch,
}: {
  poolRole: "prefill" | "decode";
  pool: PoolDeployInput;
  plan: DeployPlanReport;
  isMoe: boolean;
  onPatch: (patch: Partial<PoolDeployInput>) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const isP = poolRole === "prefill";
  const ranksPerInstance = pool.tpSize * pool.ppSize * pool.dpSize * pool.pcpSize;
  const totalRanks = ranksPerInstance * pool.instanceCount;
  const tpChoices = Array.from(new Set([...PARALLEL_CHOICES, pool.tpSize])).sort((a, b) => a - b);

  return (
    <div
      className={`wt-pd-pool-card ${isP ? "is-prefill" : "is-decode"}`}
      data-testid={`pd-pool-card-${poolRole}`}
    >
      <div className="wt-pd-pool-head">
        <div className="wt-pd-pool-title-wrap">
          <span className={`wt-editor-role ${isP ? "is-prefill" : "is-decode"}`}>
            {isP ? "kv_producer" : "kv_consumer"}
          </span>
          <strong className="wt-pd-pool-title">
            {isP ? "Prefill 池（首字计算）" : "Decode 池（稳态生成）"}
          </strong>
        </div>
        <div className="wt-pd-replica-pill">
          <span>实例数</span>
          <input
            type="number"
            className="wt-pd-replica-input mono"
            data-testid={`pd-${poolRole}-instances`}
            min={1}
            max={64}
            value={pool.instanceCount}
            aria-label={isP ? "Prefill 实例数" : "Decode 实例数"}
            onChange={(e) =>
              onPatch({ instanceCount: Math.max(1, Math.min(64, Math.trunc(Number(e.target.value) || 1))) })
            }
          />
          <strong className="mono">
            {pool.instanceCount}
            {isP ? "P" : "D"}
          </strong>
        </div>
      </div>

      <div className="wt-pd-pool-row">
        <label className="wt-field" style={{ flex: "1 1 200px" }}>
          <span className="wt-field-label">
            <Cpu size={12} style={{ display: "inline", verticalAlign: "-1px", marginRight: 4 }} />
            硬件卡型（支持 P/D 异构混搭）
          </span>
          <select
            className="wt-select"
            data-testid={`pd-${poolRole}-card`}
            value={pool.cardId}
            onChange={(e) => {
              const nextCard = e.target.value as AscendCalcCardId;
              onPatch({
                cardId: nextCard,
                ...(nextCard === "310p-24g" ? { weightPrecision: "fp16", cudagraphMode: "NONE" } : {}),
              });
            }}
          >
            {ASCEND_CALC_CARDS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="wt-field" style={{ flex: "1 1 135px" }}>
          <span className="wt-field-label">权重精度</span>
          <select
            className="wt-select"
            data-testid={`pd-${poolRole}-precision`}
            value={pool.weightPrecision}
            onChange={(e) => onPatch({ weightPrecision: e.target.value as WeightPrecision })}
          >
            {PD_PRECISION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="wt-pd-parallel-grid">
        <label className="wt-field" style={{ minWidth: 0 }}>
          <span className="wt-field-label">TP</span>
          <select
            className="wt-select"
            data-testid={`pd-${poolRole}-tp`}
            value={pool.tpSize}
            onChange={(e) => {
              const nextTp = Number(e.target.value);
              onPatch({
                tpSize: nextTp,
                ...(nextTp <= 1 ? { enableSharedExpertDp: undefined } : {}),
              });
            }}
          >
            {tpChoices.map((n) => (
              <option key={n} value={n}>
                TP={n}
              </option>
            ))}
          </select>
        </label>

        <label className="wt-field" style={{ minWidth: 0 }}>
          <span className="wt-field-label">PP</span>
          <select
            className="wt-select"
            data-testid={`pd-${poolRole}-pp`}
            value={pool.ppSize}
            onChange={(e) => onPatch({ ppSize: Number(e.target.value) })}
          >
            {[1, 2, 4, 8].map((n) => (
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
            data-testid={`pd-${poolRole}-dp`}
            value={pool.dpSize}
            onChange={(e) => onPatch({ dpSize: Number(e.target.value) })}
          >
            {[1, 2, 4, 8, 16].map((n) => (
              <option key={n} value={n}>
                DP={n}
              </option>
            ))}
          </select>
        </label>

        <label className="wt-field" style={{ minWidth: 0 }}>
          <span className="wt-field-label">PCP</span>
          <select
            className="wt-select"
            data-testid={`pd-${poolRole}-pcp`}
            value={pool.pcpSize}
            onChange={(e) => onPatch({ pcpSize: Number(e.target.value) })}
          >
            {[1, 2, 4].map((n) => (
              <option key={n} value={n}>
                PCP={n}
              </option>
            ))}
          </select>
        </label>

        <label className="wt-field" style={{ minWidth: 0 }}>
          <span className="wt-field-label">DCP</span>
          <select
            className="wt-select"
            data-testid={`pd-${poolRole}-dcp`}
            value={pool.dcpSize}
            onChange={(e) => onPatch({ dcpSize: Number(e.target.value) })}
          >
            {[1, 2, 4].map((n) => (
              <option key={n} value={n}>
                DCP={n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="wt-pd-pool-row">
        <label className="wt-field" style={{ flex: "1 1 110px" }}>
          <span className="wt-field-label">上下文长度</span>
          <input
            className="wt-input"
            type="number"
            min={512}
            max={1048576}
            step={1024}
            value={pool.maxModelLen}
            onChange={(e) =>
              onPatch({ maxModelLen: Math.max(512, Math.min(1_048_576, Number(e.target.value) || 32768)) })
            }
          />
        </label>

        <label className="wt-field" style={{ flex: "1 1 115px" }}>
          <span className="wt-field-label">预算 u = {pool.gpuMemoryUtilization.toFixed(2)}</span>
          <input
            type="range"
            min={0.7}
            max={0.98}
            step={0.01}
            value={pool.gpuMemoryUtilization}
            onChange={(e) => onPatch({ gpuMemoryUtilization: Number(e.target.value) || 0.9 })}
            style={{ accentColor: isP ? "var(--color-kv)" : "var(--color-token)", height: 36 }}
          />
        </label>

        <label className="wt-field" style={{ flex: "0 1 110px" }}>
          <span className="wt-field-label">KV 精度</span>
          <select
            className="wt-select"
            data-testid={`pd-${poolRole}-kv`}
            value={pool.kvCacheDtype}
            onChange={(e) => onPatch({ kvCacheDtype: e.target.value as KvCacheDtype })}
          >
            <option value="auto">auto</option>
            <option value="int8">int8 (C8)</option>
            <option value="mxfp8">mxfp8 (A5)</option>
          </select>
        </label>

        {isMoe && (
          <label className="wt-checkbox-label" style={{ alignSelf: "flex-end" }}>
            <input
              type="checkbox"
              checked={pool.enableEp}
              onChange={(e) =>
                onPatch({
                  enableEp: e.target.checked,
                  ...(!e.target.checked
                    ? {
                        enableSharedExpertDp: undefined,
                        enableEplb: undefined,
                        numRedundantExperts: undefined,
                      }
                    : {}),
                })
              }
            />
            <span>EP</span>
          </label>
        )}
      </div>

      <div className="wt-pd-pool-foot">
        <span className="mono" style={{ fontSize: 12.5, color: "var(--color-ink-muted)" }}>
          单实例 {ranksPerInstance} 逻辑卡 · 本池共 <strong>{totalRanks}</strong> 逻辑卡（
          {plan.card.shortName}）
        </span>
        <button
          type="button"
          className="wt-preset-btn"
          style={{ padding: "2px 9px", fontSize: 12 }}
          onClick={() => setMoreOpen((v) => !v)}
        >
          {moreOpen ? "收起细项" : "图模式 / EPLB / 批上限"}
        </button>
      </div>

      {moreOpen && (
        <div className="wt-pd-pool-more">
          <label className="wt-field" style={{ minWidth: 145 }}>
            <span className="wt-field-label">cudagraph_mode</span>
            <select
              className="wt-select"
              value={pool.cudagraphMode}
              onChange={(e) => onPatch({ cudagraphMode: e.target.value as CudaGraphMode })}
            >
              {PD_CUDAGRAPH_OPTIONS.map((cg) => (
                <option key={cg} value={cg}>
                  {cg}
                </option>
              ))}
            </select>
          </label>
          <label className="wt-field" style={{ minWidth: 120 }}>
            <span className="wt-field-label">max_batched_tokens</span>
            <input
              className="wt-input"
              type="number"
              min={128}
              max={1048576}
              step={512}
              value={pool.maxNumBatchedTokens}
              onChange={(e) =>
                onPatch({ maxNumBatchedTokens: Math.max(128, Number(e.target.value) || 2048) })
              }
            />
          </label>
          <label className="wt-field" style={{ minWidth: 96 }}>
            <span className="wt-field-label">max_num_seqs</span>
            <input
              className="wt-input"
              type="number"
              min={1}
              max={65536}
              value={pool.maxNumSeqs}
              onChange={(e) => onPatch({ maxNumSeqs: Math.max(1, Number(e.target.value) || 256) })}
            />
          </label>
          {isMoe && pool.enableEp && (
            <>
              <label
                className="wt-checkbox-label"
                title={pool.tpSize <= 1 ? "仅在 EP=开 且 TP>1 时生效" : "每卡全量复制共享专家以省 TP 归约"}
              >
                <input
                  type="checkbox"
                  disabled={pool.tpSize <= 1}
                  checked={pool.tpSize > 1 && Boolean(pool.enableSharedExpertDp)}
                  onChange={(e) => onPatch({ enableSharedExpertDp: e.target.checked || undefined })}
                />
                <span>shared_expert_dp{pool.tpSize <= 1 ? " (需TP>1)" : ""}</span>
              </label>
              <label className="wt-checkbox-label">
                <input
                  type="checkbox"
                  checked={Boolean(pool.enableEplb)}
                  onChange={(e) =>
                    onPatch({
                      enableEplb: e.target.checked,
                      ...(!e.target.checked ? { numRedundantExperts: undefined } : {}),
                    })
                  }
                />
                <span>EPLB</span>
              </label>
              {pool.enableEplb && (
                <label className="wt-field" style={{ minWidth: 100 }}>
                  <span className="wt-field-label">冗余专家数</span>
                  <input
                    className="wt-input"
                    type="number"
                    min={0}
                    max={512}
                    value={pool.numRedundantExperts ?? 0}
                    onChange={(e) =>
                      onPatch({ numRedundantExperts: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })
                    }
                  />
                </label>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function PdDeployPanel({
  prefill,
  decode,
  connector,
  prefillInflightTokens,
  version,
  report,
  hardware3dPdHref,
  leftTopSlot,
  onAutoFix,
  autoFixSummary,
  onPrefillPatch,
  onDecodePatch,
  onConnectorChange,
  onPrefillInflightTokensChange,
  onVersionChange,
  onHandoffPdToDoctor,
  onJumpToReconcile,
  onOpenQuantDesc,
  draftConfigJson,
  onDraftConfigJsonChange,
  draftConfigOpen,
  onDraftConfigOpenChange,
  draftConfigName,
  draftConfigError,
}: PdDeployPanelProps) {
  const [copiedKey, setCopiedKey] = useState<"all" | "prefill" | "decode" | null>(null);
  const { prefillPlan, decodePlan, crossPoolChecks, kvHandoffAccounting, clusterTotals } = report;

  const mergedPdBoundary = useMemo((): WeightBoundaryMetadata => {
    const pb = prefillPlan.weightBoundaryMetadata;
    const db = decodePlan.weightBoundaryMetadata;
    const standaloneDraftOmitted = db.standaloneDraftOmitted ?? pb.standaloneDraftOmitted;
    const uniformQuantAssumed = db.uniformQuantAssumed ?? pb.uniformQuantAssumed;
    const multimodalTextOnly = db.multimodalTextOnly ?? pb.multimodalTextOnly;
    const unrecognizedFields = db.unrecognizedFields ?? pb.unrecognizedFields;
    return {
      ...(standaloneDraftOmitted ? { standaloneDraftOmitted } : {}),
      ...(uniformQuantAssumed ? { uniformQuantAssumed } : {}),
      ...(multimodalTextOnly ? { multimodalTextOnly } : {}),
      ...(unrecognizedFields ? { unrecognizedFields } : {}),
      hasAnyNotice: Boolean(
        standaloneDraftOmitted || uniformQuantAssumed || multimodalTextOnly || unrecognizedFields,
      ),
    };
  }, [prefillPlan.weightBoundaryMetadata, decodePlan.weightBoundaryMetadata]);
  const pdHasStandaloneDraftIncluded =
    decodePlan.weightAnatomy.specDraftDetail?.mode === "standalone_draft" ||
    prefillPlan.weightAnatomy.specDraftDetail?.mode === "standalone_draft";

  const cliPair = useMemo(() => buildPdServeCliCommands(report), [report]);
  const isMoe = prefillPlan.isMoe;
  const isMla = prefillPlan.wave4Arch.hasMla;

  const pOom = prefillPlan.fourQuestions.q2Capacity.oomStatus;
  const dOom = decodePlan.fourQuestions.q2Capacity.oomStatus;
  const pBlocked =
    prefillPlan.fourQuestions.q1Fit.verdict === "blocked" ||
    (pOom !== "fits" && pOom !== "tight_budget_oom_risk") ||
    prefillPlan.headroomStatus === "overflow";
  const dBlocked =
    decodePlan.fourQuestions.q1Fit.verdict === "blocked" ||
    (dOom !== "fits" && dOom !== "tight_budget_oom_risk") ||
    decodePlan.headroomStatus === "overflow";
  const crossBlocked = crossPoolChecks.verdict === "blocked";
  const hasAnyBlocked = crossBlocked || pBlocked || dBlocked;
  const hasAnyWarn =
    !hasAnyBlocked &&
    (crossPoolChecks.verdict === "warn" ||
      prefillPlan.fourQuestions.q1Fit.verdict === "warn" ||
      decodePlan.fourQuestions.q1Fit.verdict === "warn" ||
      pOom === "tight_budget_oom_risk" ||
      dOom === "tight_budget_oom_risk" ||
      kvHandoffAccounting.prefillPoolMarginAfterHoldGiB < 0);

  const verdictTone = hasAnyBlocked ? "is-blocked" : hasAnyWarn ? "is-warn" : "is-pass";
  const verdictLabel = crossBlocked
    ? "跨池规则阻断"
    : pBlocked && dBlocked
      ? "P / D 双池均超预算"
      : pBlocked
        ? "Prefill 池超预算或阻塞"
        : dBlocked
          ? "Decode 池超预算或阻塞"
          : hasAnyWarn
            ? "可部署（有告警/余量提示）"
            : "双池可部署 ✓";

  const copyCommand = (kind: "all" | "prefill" | "decode") => {
    const text =
      kind === "prefill"
        ? cliPair.prefillCommand
        : kind === "decode"
          ? cliPair.decodeCommand
          : `# Prefill (kv_producer)\n${cliPair.prefillCommand}\n\n# Decode (kv_consumer)\n${cliPair.decodeCommand}`;
    void copyTextToClipboard(text).then((ok) => {
      if (ok) {
        setCopiedKey(kind);
        setTimeout(() => setCopiedKey(null), 1800);
      }
    });
  };

  const isPureMla = isMla && !prefillPlan.wave4Arch.hasKda;
  const checkBadges: readonly { label: string; ok: boolean }[] =
    connector === "NixlConnector"
      ? [
          { label: "NIXL 30s 动态心跳租约（无 Mooncake TP/PP 硬限）", ok: true },
          { label: "KV 精度对齐", ok: crossPoolChecks.kvDtypeAligned },
          { label: "block_size 对齐", ok: crossPoolChecks.blockSizeAligned },
        ]
      : [
          {
            label: isPureMla ? "MLA 1:1 免 TP 整除" : `TP_P(${prefill.tpSize}) % TP_D(${decode.tpSize}) == 0`,
            ok: isPureMla ? true : crossPoolChecks.tpDivisible,
          },
          { label: `PP_D=${decode.ppSize} (需=1)`, ok: crossPoolChecks.decodePpIsOne },
          { label: `PCP_D=${decode.pcpSize} (需=1)`, ok: crossPoolChecks.decodePcpIsOne },
          { label: "PP/PCP 互斥", ok: crossPoolChecks.ppPcpMutexOk },
          { label: "KV 精度对齐", ok: crossPoolChecks.kvDtypeAligned },
          { label: "block_size 对齐", ok: crossPoolChecks.blockSizeAligned },
          { label: "GQA+C8 兼容", ok: crossPoolChecks.gqaC8Allowed },
        ];

  const directionBadge =
    kvHandoffAccounting.transferDirection === "p-push"
      ? "P 逐层推送 → D（P 完即释块）"
      : "D 主动拉取 ← P（P 延迟释块）";

  const pExtraNote =
    kvHandoffAccounting.transferDirection === "p-push"
      ? `逐层推送无请求后延迟押块（在途押块 0.00 GiB）；可用 KV 池 ${fmtGiBRange(prefillPlan.fourQuestions.q2Capacity.kvPoolLowBytes, prefillPlan.fourQuestions.q2Capacity.kvPoolHighBytes)}`
      : `在途押块估算 ${kvHandoffAccounting.prefillHeldWindowGiB.toFixed(2)} GiB → 扣押块后余量 ${kvHandoffAccounting.prefillPoolMarginAfterHoldGiB.toFixed(2)} GiB`;

  const dExtraNote = `稳态可用 KV 池 ${fmtGiBRange(decodePlan.fourQuestions.q2Capacity.kvPoolLowBytes, decodePlan.fourQuestions.q2Capacity.kvPoolHighBytes)} · 单实例满长并发 [${decodePlan.fourQuestions.q2Capacity.maxConcurrencyRange[0].toFixed(1)}x, ${decodePlan.fourQuestions.q2Capacity.maxConcurrencyRange[1].toFixed(1)}x]（${clusterTotals.decodeInstances}D 合计约 ${(decodePlan.fourQuestions.q2Capacity.maxConcurrencyRange[0] * clusterTotals.decodeInstances).toFixed(1)}x–${(decodePlan.fourQuestions.q2Capacity.maxConcurrencyRange[1] * clusterTotals.decodeInstances).toFixed(1)}x）`;

  return (
    <div className="wt-pd-workspace wt-calc-workbench-split" data-testid="calc-pd-panel">
      {/* LEFT COLUMN (42%): Model/Script slot + Connector + P/D Pool Cards */}
      <div className="wt-calc-col-left" data-testid="pd-col-left">
        {leftTopSlot}

        {/* 1. Connector & Global PD Settings Bar */}
        <div className="wt-pd-connector-bar">
          <div className="wt-pd-connector-controls">
            <label className="wt-field" style={{ flex: "1 1 210px", minWidth: 0 }}>
              <span className="wt-field-label">
                <ArrowRightLeft
                  size={12}
                  style={{ display: "inline", verticalAlign: "-1px", marginRight: 4 }}
                />
                跨池 KV 传输连接器
              </span>
              <select
                className="wt-select"
                data-testid="pd-connector-select"
                value={connector}
                onChange={(e) => onConnectorChange(e.target.value as SupportedPdConnector)}
              >
                <option value="MooncakeConnectorV1">MooncakeConnectorV1（D 拉取 · P 延迟释块）</option>
                <option value="MooncakeLayerwiseConnector">MooncakeLayerwiseConnector（P 逐层推送）</option>
                <option value="NixlConnector">NixlConnector（D 拉取 · 30s 动态租约）</option>
              </select>
            </label>

            <label className="wt-field" style={{ flex: "0 1 118px", minWidth: 108 }}>
              <span className="wt-field-label">规则基线</span>
              <select
                className="wt-select"
                value={version}
                onChange={(e) => onVersionChange(e.target.value as AscendTargetVersion)}
              >
                <option value="v0.30.0">v0.30.0</option>
                <option value="v0.32.0rc">v0.32.0rc</option>
                <option value="v0.34.0">v0.34.0</option>
                <option value="main">main</option>
              </select>
            </label>

            {kvHandoffAccounting.transferDirection === "d-pull" ? (
              <label className="wt-field" style={{ flex: "1 1 160px", minWidth: 0 }}>
                <span className="wt-field-label">P 端单实例在途押块 tokens</span>
                <input
                  className="wt-input"
                  type="number"
                  min={0}
                  max={1048576}
                  step={1024}
                  value={prefillInflightTokens}
                  onChange={(e) =>
                    onPrefillInflightTokensChange(
                      Math.max(0, Math.min(1_048_576, Number(e.target.value) || 0)),
                    )
                  }
                />
              </label>
            ) : (
              <div className="wt-pd-layerwise-pill" data-testid="pd-layerwise-zero-hold-pill">
                <Sparkles size={13} aria-hidden="true" />
                <span>逐层推送模式：D 端预分配目标块，P 端算完即释放（在途押块 = 0 GiB）</span>
              </div>
            )}
          </div>
        </div>

        {/* 2. Stacked Prefill & Decode Pool Cards */}
        <div className="wt-pd-pools-stack">
          <PoolConfigCard
            poolRole="prefill"
            pool={prefill}
            plan={prefillPlan}
            isMoe={isMoe}
            onPatch={onPrefillPatch}
          />
          <PoolConfigCard
            poolRole="decode"
            pool={decode}
            plan={decodePlan}
            isMoe={isMoe}
            onPatch={onDecodePatch}
          />
        </div>
      </div>

      {/* RIGHT COLUMN (58%, sticky): Live PD Verdict + AutoFix + HBM / Anatomy + Dual CLI */}
      <div className="wt-calc-col-right" data-testid="pd-col-right">
        {/* 3. Elevated PD Bento Verdict Header */}
        <div
          className={`wt-verdict-strip wt-pd-verdict ${verdictTone}`}
          data-testid="pd-verdict-strip"
          role="status"
        >
          <div className="wt-verdict-item">
            <span className="wt-verdict-label">PD 双池联检结论</span>
            <span
              className={`wt-verdict-value ${hasAnyBlocked ? "is-danger" : hasAnyWarn ? "is-warning" : "is-token"}`}
            >
              {verdictLabel}
            </span>
            <span className="wt-verdict-sub">
              {clusterTotals.isHeterogeneousHardware
                ? `异构双池：${prefillPlan.card.shortName} → ${decodePlan.card.shortName}`
                : `同构双池：${prefillPlan.card.shortName}`}{" "}
              · {clusterTotals.prefillInstances}P{clusterTotals.decodeInstances}D
            </span>
          </div>

          <div className="wt-verdict-item">
            <span className="wt-verdict-label">全集群总机数 / 总逻辑卡</span>
            <span className="wt-verdict-value" data-testid="pd-cluster-totals">
              {clusterTotals.totalNodes} 机 / {clusterTotals.totalRanks} 逻辑卡
            </span>
            <span className="wt-verdict-sub">
              P: {clusterTotals.prefillTotalNodes}机({clusterTotals.prefillTotalRanks}卡) + D:{" "}
              {clusterTotals.decodeTotalNodes}机({clusterTotals.decodeTotalRanks}卡) · 共{" "}
              {clusterTotals.totalPhysicalCards} 物理卡
            </span>
          </div>

          <div className="wt-verdict-item">
            <span className="wt-verdict-label">跨池 KV 交接与头映射</span>
            <span className="wt-verdict-value is-token">
              {kvHandoffAccounting.singleReqTransferMiBAtMaxLen.toFixed(1)} MiB / 请求
            </span>
            <span className="wt-verdict-sub">
              头映射 {formatMergeRatioBadge(kvHandoffAccounting.kvHeadMergeRatio, isMla)} · {directionBadge}
            </span>
          </div>

          <div className="wt-verdict-item">
            <span className="wt-verdict-label">单 token 全局去重 KV / 并发</span>
            <span className="wt-verdict-value">
              {fmtBytes(kvHandoffAccounting.kvBytesPerTokenGlobal)}/tok
            </span>
            <span className="wt-verdict-sub">
              D 单实例满长 [{decodePlan.fourQuestions.q2Capacity.maxConcurrencyRange[0].toFixed(1)}x,{" "}
              {decodePlan.fourQuestions.q2Capacity.maxConcurrencyRange[1].toFixed(1)}x]
            </span>
          </div>

          {report.model.confidence === "skeleton-estimate" && (
            <div className="wt-verdict-estimate-badge" data-testid="pd-verdict-estimate-badge">
              <span className="wt-verdict-estimate-pill">
                {report.model.estimationBadge ?? "[I] 骨架估算态"}
              </span>
              <span>当前按近似骨架（{report.model.displayName}）出账，补齐 config.json 后可零误差复核。</span>
            </div>
          )}

          {hasAnyBlocked && onAutoFix && (
            <div className="wt-verdict-cta-bar" data-testid="pd-verdict-autofix-bar">
              <span style={{ fontSize: 13, color: "var(--color-ink)" }}>
                {autoFixSummary ??
                  "当前 P/D 双池存在 OOM 或跨池规则阻断，可一键修成满足显存与规则联检的最小可行配比："}
              </span>
              <button
                type="button"
                className="wt-assistant-btn wt-autofix-btn"
                data-testid="pd-apply-autofix"
                onClick={onAutoFix}
              >
                <Zap size={13} aria-hidden="true" />
                <span>一键修成最小可行配比</span>
              </button>
            </div>
          )}

          {!hasAnyBlocked && autoFixSummary && (
            <div className="wt-verdict-cta-bar is-applied" data-testid="pd-autofix-notice">
              <span style={{ fontSize: 12.5, color: "var(--color-token)", fontWeight: 600 }}>
                {autoFixSummary}
              </span>
            </div>
          )}

          <div className="wt-pd-verdict-actions">
            {hardware3dPdHref ? (
              <a
                href={hardware3dPdHref}
                className={hasAnyBlocked ? "wt-3d-overflow-link" : "wt-assistant-btn"}
                data-testid="calc-open-3d-pd-overview"
                style={{ textDecoration: "none" }}
              >
                {hasAnyBlocked
                  ? `去 3D 查看 PD 异常阻断态 (${clusterTotals.prefillInstances}P${clusterTotals.decodeInstances}D) →`
                  : `在 3D 看 PD 双池全景 (${clusterTotals.prefillInstances}P${clusterTotals.decodeInstances}D) →`}
              </a>
            ) : (
              <span className="wt-stat-pill is-warn">PD 单池卡数超过 3D 透视上限</span>
            )}
            <button
              type="button"
              className="wt-preset-btn"
              data-testid="calc-pd-handoff-to-doctor"
              onClick={onHandoffPdToDoctor}
            >
              送去配置体检（P+D 联检）→
            </button>
            <button type="button" className="wt-preset-btn" onClick={() => copyCommand("all")}>
              <ClipboardCopy size={13} aria-hidden="true" />
              <span>{copiedKey === "all" ? "已复制 P+D 双命令" : "复制 P+D 双命令"}</span>
            </button>
          </div>
        </div>

        {/* 4. Cross-Pool Check Chips, Mechanism Note & Findings */}
        <div className="wt-pd-checks-row" data-testid="pd-cross-pool-checks">
          {checkBadges.map((chk) => (
            <span key={chk.label} className={`wt-pd-check-chip ${chk.ok ? "is-ok" : "is-fail"}`}>
              {chk.ok ? "✓" : "✕"} {chk.label}
            </span>
          ))}
        </div>

        {crossPoolChecks.findings.length > 0 && (
          <div className="wt-findings-list" data-testid="pd-cross-findings">
            {crossPoolChecks.findings.map((f) => (
              <article
                key={f.id}
                className={`wt-finding-card ${f.severity === "error" ? "is-error" : "is-warn"}`}
              >
                <div className="wt-finding-head">
                  <span className={`wt-badge-judgment ${f.severity === "error" ? "is-error" : "is-warn"}`}>
                    {f.severity === "error" ? "跨池硬阻断" : "跨池告警"}
                  </span>
                  <h4 className="wt-finding-title">{f.title}</h4>
                </div>
                <p className="wt-finding-msg">{f.message}</p>
                {f.remediation && (
                  <p className="wt-finding-remediation">
                    <strong>建议修复：</strong>
                    {f.remediation}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}

        {/* 5. P vs D HBM Bars + Weight Anatomy Comparison */}
        <div className="wt-pd-compare-grid">
          <div className="wt-pd-compare-col">
            <CompactPoolHbmBar plan={prefillPlan} poolRole="prefill" extraNote={pExtraNote} />
            <WeightAnatomyCard
              plan={prefillPlan}
              title="Prefill 单卡模块级权重解剖"
              compact
              testId="pd-prefill-weight-anatomy"
            />
          </div>
          <div className="wt-pd-compare-col">
            <CompactPoolHbmBar plan={decodePlan} poolRole="decode" extraNote={dExtraNote} />
            <WeightAnatomyCard
              plan={decodePlan}
              title="Decode 单卡模块级权重解剖"
              compact
              testId="pd-decode-weight-anatomy"
            />
          </div>
        </div>

        <WeightBoundaryNotices
          boundary={mergedPdBoundary}
          onJumpToReconcile={onJumpToReconcile}
          onOpenQuantDesc={onOpenQuantDesc}
          draftConfigJson={draftConfigJson}
          onDraftConfigJsonChange={onDraftConfigJsonChange}
          draftConfigOpen={draftConfigOpen}
          onDraftConfigOpenChange={onDraftConfigOpenChange}
          draftConfigName={draftConfigName}
          draftConfigError={draftConfigError}
          standaloneDraftIncluded={pdHasStandaloneDraftIncluded}
          testId="pd-boundary-notices"
        />

        <div className="wt-pd-mechanism-bar" data-testid="pd-mechanism-note">
          {hasAnyBlocked ? (
            <ShieldAlert
              size={16}
              style={{ color: "var(--color-danger)", flexShrink: 0 }}
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              size={16}
              style={{ color: "var(--color-token)", flexShrink: 0 }}
              aria-hidden="true"
            />
          )}
          <div className="wt-pd-mechanism-copy">
            <span>{kvHandoffAccounting.handoffMechanismNote}</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              <ToolDeepLinkById pageId="pd-disaggregation" />
              <ToolDeepLinkById pageId="mooncake-connector" />
            </div>
          </div>
        </div>

        {/* 6. Generated Dual CLI Commands */}
        <section className="wt-section">
          <div className="wt-section-head">
            <h3 className="wt-section-title">
              <Layers size={15} style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />
              生成的 P / D 双端启动命令（含 --kv-transfer-config）
            </h3>
          </div>
          <div className="wt-editor-grid wt-editor-grid-pd">
            <div className="wt-editor-card">
              <div className="wt-editor-head">
                <span className="wt-editor-title">Prefill 启动命令</span>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="wt-editor-role is-prefill">kv_producer</span>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    style={{ padding: "2px 9px", fontSize: 12 }}
                    onClick={() => copyCommand("prefill")}
                  >
                    {copiedKey === "prefill" ? "已复制" : "复制"}
                  </button>
                </div>
              </div>
              <pre className="wt-pd-cli-pre" data-testid="pd-generated-prefill-cli">
                {cliPair.prefillCommand}
              </pre>
            </div>
            <div className="wt-editor-card">
              <div className="wt-editor-head">
                <span className="wt-editor-title">Decode 启动命令</span>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="wt-editor-role is-decode">kv_consumer</span>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    style={{ padding: "2px 9px", fontSize: 12 }}
                    onClick={() => copyCommand("decode")}
                  >
                    {copiedKey === "decode" ? "已复制" : "复制"}
                  </button>
                </div>
              </div>
              <pre className="wt-pd-cli-pre" data-testid="pd-generated-decode-cli">
                {cliPair.decodeCommand}
              </pre>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
