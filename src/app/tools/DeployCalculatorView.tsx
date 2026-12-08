import { useEffect, useMemo, useRef, useState } from "react";
import { inferEffectiveSpeculativeMethod } from "../../sim/doctor/cliParser";
import {
  ASCEND_CALC_CARDS,
  type AscendCalcCardId,
  buildCurrentPlanCliHint,
  DEFAULT_GPU_MEMORY_UTILIZATION,
  DEFAULT_MAX_NUM_BATCHED_TOKENS,
  DEFAULT_MAX_NUM_SEQS,
  type DeployPlanInput,
  type DeployPlanReport,
  evaluateDeployPlan,
  extractDoctorModelTraitsFromSpec,
  getCardMaxRanksPerNode,
  getSmartColocatedStarterDefaults,
  type KvCacheDtype,
  solveMinimalViableColocatedPlan,
  WAVE4_DEMO_PRESETS,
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
  SAMPLE_ASCEND_STARTUP_LOGS,
  type SampleStartupLogTemplate,
} from "../../sim/modelspec/startupLogParser";
import type { ParetoPlanCandidate, ParetoSolverResult } from "../../sim/pareto/types";
import {
  type AscendTargetVersion,
  type CudaGraphMode,
  isAscendTargetVersion,
  type RuleVersion,
} from "../../sim/rules/types";
import {
  buildHardwareDeployHrefV2,
  buildOverlayV2FromPdReport,
  buildOverlayV2FromSinglePlan,
  type DeployOverlayModelKey,
  MAX_DEPLOY_OVERLAY_RANKS,
} from "../model/hardwareDeployOverlay";
import {
  type CalcState,
  type CanonicalRecommendationWeightOptions,
  type CanonicalRecommendedPlan,
  formatHardware3dLinkLabel,
  formatHumanPrecisionLabel,
  formatRecommendedParallelSummary,
  formatTopologySummaryBadge,
  isCurrentDeployPlanValid,
  isHardOverflowOrBlocked,
  resolveCanonicalRecommendedPlan,
  selectContextualPrincipleWikiIds,
} from "./calc/CalcRecommendationEngine";
import {
  buildReconcileAssistantAttachment,
  DEMO_HUMAN_LABELS,
  DeployVerdictStrip,
  FourQuestionsDetails,
  InlineFitAlertBox,
  LaunchCommandCard,
  ReconcileLogSection,
  SevenStageSection,
} from "./calc/CalcVerdictAndReconcile";
import {
  HbmStackedBar,
  MinimalRooflineBody,
  matchInitialPresetId,
  matchWave4ByToken,
  QuickScreenBody,
  RooflineSvgChart,
  Wave3InterceptCard,
  Wave4ArchActiveBanner,
} from "./calc/CalcVisualCharts";
import { ParetoSolverPanel } from "./calc/ParetoSolverPanel";
import { PdDeployPanel } from "./calc/PdDeployPanel";
import {
  SAMPLE_DEPLOY_SCRIPTS,
  ScriptImportPanel,
  type ScriptSampleKind,
  type WeightTierMode,
} from "./calc/ScriptImportPanel";
import { WeightAnatomyCard, WeightBoundaryNotices } from "./calc/WeightAnatomyCard";
import { sharedWorkbenchEnvStore } from "./workbenchContext";
import {
  buildCalculatorQueryParams,
  buildDeployViewChatAnalysis,
  buildDeployViewSharedParams,
  type CalculatorQueryOverrides,
  cardIdToHardwareFamily,
  copyTextToClipboard,
  type DeployCalculatorHandoffState,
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
  buildReconcileAssistantAttachment,
  type CalcState,
  type CanonicalRecommendationWeightOptions,
  type CanonicalRecommendedPlan,
  type DeployCalculatorHandoffState,
  evaluateCalculatorModelGate,
  formatHardware3dLinkLabel,
  formatHumanPrecisionLabel,
  formatRecommendedParallelSummary,
  formatTopologySummaryBadge,
  isCurrentDeployPlanValid,
  isHardOverflowOrBlocked,
  parseCustomModelParam,
  resolveCanonicalRecommendedPlan,
  selectContextualPrincipleWikiIds,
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
  const [plannerMode, setPlannerMode] = useState<"forward" | "pareto">(() =>
    !embedded && searchParams?.get("panel") === "pareto" ? "pareto" : "forward",
  );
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
      if (searchParams.get("panel") === "pareto") {
        setPlannerMode("pareto");
        return;
      }
      if (parsed.topology === "pd" || parsed.topology === "colocated") {
        setTopology(parsed.topology);
        setSmartStarterNote(null);
      }
      if (parsed.subMode === "reconcile" || parsed.subMode === "static" || parsed.subMode === "script") {
        setPlannerMode("forward");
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
    setPlannerMode("forward");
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
        setPlannerMode("forward");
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
        setPlannerMode("forward");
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
        setPlannerMode("forward");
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
    const epCount = state.enableEp ? state.tpSize * state.dpSize : null;
    if (envChanged) {
      sharedWorkbenchEnvStore.applyUserEnvChange(
        {
          ...(prev.cardId !== state.cardId ? { cardId: state.cardId } : {}),
          ...(prev.version !== curVer ? { version: curVer } : {}),
          ...(prev.modelPresetId !== curModel ? { modelPresetId: curModel } : {}),
          tpSize: state.tpSize,
          ppSize: state.ppSize,
          dpSize: state.dpSize,
          epSize: epCount,
        },
        "calculator",
      );
    } else {
      sharedWorkbenchEnvStore.update({
        tpSize: state.tpSize,
        ppSize: state.ppSize,
        dpSize: state.dpSize,
        epSize: epCount,
      });
    }
  }, [
    embedded,
    isCalculatorRouteActive,
    state.cardId,
    state.version,
    state.tpSize,
    state.ppSize,
    state.dpSize,
    state.enableEp,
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

  const handleHandoffParetoToDoctor = (
    selectedPlan: ParetoPlanCandidate,
    solverResult: ParetoSolverResult,
  ) => {
    const ver: AscendTargetVersion = isAscendTargetVersion(state.version) ? state.version : "v0.30.0";
    const cardId = solverResult.input.hardwareId;
    const family = cardIdToHardwareFamily(cardId);
    const label = `Pareto · ${solverResult.input.modelName} · ${selectedPlan.topology.label}`;
    const isPd =
      selectedPlan.topology.mode === "disaggregated_pd" &&
      Boolean(selectedPlan.cli.prefillCommand && selectedPlan.cli.decodeCommand);
    const tpSize = isPd
      ? (selectedPlan.topology.prefillTp ?? selectedPlan.topology.tpSize)
      : selectedPlan.topology.tpSize;
    const ppSize = isPd ? (selectedPlan.topology.prefillPp ?? 1) : selectedPlan.topology.ppSize;
    const dpSize = isPd ? (selectedPlan.topology.prefillDp ?? 1) : selectedPlan.topology.dpSize;
    const epSize = selectedPlan.topology.epEnabled ? tpSize * dpSize : null;
    const primaryCmd = isPd
      ? (selectedPlan.cli.prefillCommand ?? selectedPlan.cli.primaryCommand)
      : selectedPlan.cli.primaryCommand;

    sharedWorkbenchEnvStore.update({
      cardId,
      hardwareFamily: family,
      version: ver,
      tpSize,
      ppSize,
      dpSize,
      epSize,
      lastCommandText: primaryCmd,
      lastCommandSource: label,
    });
    workbenchHandoffStore.sendToDoctor({
      ...(isPd
        ? {
            topology: "pd" as const,
            commandText: selectedPlan.cli.prefillCommand ?? primaryCmd,
            decodeCommandText: selectedPlan.cli.decodeCommand,
            decodeHardwareFamily: family,
          }
        : {
            commandText: primaryCmd,
          }),
      hardwareFamily: family,
      cardId,
      weightPrecision: selectedPlan.topology.weightPrecision,
      version: ver,
      sourceLabel: label,
      ...(solverResult.resolvedModel.presetId ? { modelId: solverResult.resolvedModel.presetId } : {}),
      modelTraitOverride: extractDoctorModelTraitsFromSpec(solverResult.resolvedModel.spec),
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
        <>
          <h2 className="sr-only">{displayTitle}</h2>
          <div className="wt-sub-strip wt-calc-sub-strip" data-testid="calc-mode-deck">
            {mode === "full" && (
              <div className="wt-sub-strip-left">
                <div className="wt-hairline-tabs" role="tablist" aria-label="算账入口切换">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={plannerMode === "forward" && subMode === "static"}
                    data-testid="calc-submode-static"
                    className={`wt-hairline-tab${plannerMode === "forward" && subMode === "static" ? " is-active" : ""}`}
                    onClick={() => {
                      setPlannerMode("forward");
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
                    aria-selected={plannerMode === "forward" && subMode === "script"}
                    data-testid="calc-submode-script"
                    className={`wt-hairline-tab${plannerMode === "forward" && subMode === "script" ? " is-active" : ""}`}
                    onClick={() => {
                      setPlannerMode("forward");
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
                    aria-selected={plannerMode === "forward" && subMode === "reconcile"}
                    data-testid="calc-submode-reconcile"
                    className={`wt-hairline-tab${plannerMode === "forward" && subMode === "reconcile" ? " is-active" : ""}`}
                    onClick={() => {
                      setPlannerMode("forward");
                      if (subMode === "reconcile") return;
                      markLocalEdit("reconcile", true);
                      setSmartStarterNote(null);
                      setSubMode("reconcile");
                    }}
                  >
                    已有日志对账
                  </button>
                  <span className="wt-sub-strip-divider" aria-hidden="true" />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={plannerMode === "pareto"}
                    data-testid="calc-mode-pareto"
                    className={`wt-hairline-tab is-pareto${plannerMode === "pareto" ? " is-active" : ""}`}
                    onClick={() => setPlannerMode("pareto")}
                  >
                    按 SLA 自动配参 (Pareto)
                  </button>
                </div>
                {plannerMode === "forward" && (
                  <>
                    <span className="wt-sub-strip-divider" aria-hidden="true" />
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
                  </>
                )}
              </div>
            )}
            <div className="wt-sub-strip-right">
              <span className="wt-baseline-pill">vllm-ascend {state.version}</span>
              {mode === "full" && (
                <button
                  type="button"
                  className="wt-preset-btn"
                  data-testid="calc-copy-share-link"
                  aria-disabled={Boolean(customShareGuard && !customShareGuard.ok)}
                  onClick={handleCopyShareLink}
                >
                  {linkCopied ? "已复制参数链接" : "复制参数链接"}
                </button>
              )}
            </div>
          </div>
          {(shareNotice || (customShareGuard && !customShareGuard.ok)) && (
            <div className="wt-handoff-banner" data-testid="calc-share-notice" role="status">
              <span style={{ color: "var(--color-warning)" }}>
                {shareNotice ?? (customShareGuard && !customShareGuard.ok ? customShareGuard.reason : "")}
              </span>
            </div>
          )}
        </>
      )}

      {/* 0. Reverse SLA -> Pareto Solver Panel */}
      {mode === "full" && plannerMode === "pareto" && (
        <ParetoSolverPanel
          initialModelId={useCustomJson ? "qwen3-30b-a3b" : presetId}
          resolvedCustomModel={useCustomJson ? (activeResolvedModel ?? undefined) : undefined}
          initialHardwareId={state.cardId}
          initialMaxModelLen={state.maxModelLen}
          version={isAscendTargetVersion(state.version) ? state.version : "v0.30.0"}
          onHandoffPlanToDoctor={handleHandoffParetoToDoctor}
          onSyncSelection={(nextModelId, nextCardId) => {
            if (!useCustomJson && nextModelId !== presetId) setPresetId(nextModelId);
            if (nextCardId !== state.cardId) patchState({ cardId: nextCardId });
          }}
        />
      )}

      {/* A. Full PD Dual-Pool Workbench (42%/58% split inside PdDeployPanel) */}
      {mode === "full" &&
        plannerMode === "forward" &&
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
      {mode === "full" &&
        plannerMode === "forward" &&
        topology === "colocated" &&
        subMode !== "reconcile" && (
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
                      standaloneDraftIncluded={
                        plan.weightAnatomy.specDraftDetail?.mode === "standalone_draft"
                      }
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
      {(mode !== "full" || (plannerMode === "forward" && subMode === "reconcile")) && (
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
