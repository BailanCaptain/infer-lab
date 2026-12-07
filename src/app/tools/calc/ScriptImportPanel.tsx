import { Check, ClipboardCopy, FileJson, Layers, Terminal, Upload, Wand2, Zap } from "lucide-react";
import { type DragEvent, useState } from "react";
import { inferEffectiveSpeculativeMethod } from "../../../sim/doctor/cliParser";
import {
  EXTENDED_MODEL_PRESETS,
  inferSkeletonFromModelPath,
  type QuickModelSkeletonInput,
  type ResolvedModelSource,
} from "../../../sim/modelspec/modelResolution";
import type { ImportedScriptBundle, ImportedSingleScript } from "../../../sim/modelspec/scriptImporter";
import { copyTextToClipboard } from "../workbenchHandoff";

export type ScriptSampleKind = "single-ds-v3" | "single-unknown" | "pd-hetero";
export type WeightTierMode = "auto" | "preset" | "hf-config-json" | "quick-skeleton";

export interface ScriptImportPanelProps {
  topology: "colocated" | "pd";
  singleScriptText: string;
  prefillScriptText: string;
  decodeScriptText: string;
  onSingleScriptChange: (text: string) => void;
  onPrefillScriptChange: (text: string) => void;
  onDecodeScriptChange: (text: string) => void;
  importedBundle: ImportedScriptBundle | null;
  onSwitchToPdFromAutoSplit: () => void;
  resolvedModel: ResolvedModelSource | null;
  weightTierMode: WeightTierMode;
  onWeightTierModeChange: (tier: WeightTierMode) => void;
  selectedPresetId: string;
  onSelectExtendedPreset: (presetId: string) => void;
  customConfigJson: string;
  onCustomConfigJsonChange: (json: string) => void;
  quantDescJson: string;
  onQuantDescJsonChange: (json: string) => void;
  customConfigError: string | null;
  skeleton: QuickModelSkeletonInput;
  onSkeletonChange: (next: QuickModelSkeletonInput) => void;
  onLoadSampleScript: (kind: ScriptSampleKind) => void;
  quantSectionOpen?: boolean | undefined;
  onQuantSectionOpenChange?: ((open: boolean) => void) | undefined;
  needsStandaloneDraftConfig?: boolean | undefined;
  draftConfigJson?: string | undefined;
  onDraftConfigJsonChange?: ((json: string) => void) | undefined;
  draftConfigName?: string | null | undefined;
  draftConfigError?: string | null | undefined;
  draftSectionOpen?: boolean | undefined;
  onDraftSectionOpenChange?: ((open: boolean) => void) | undefined;
}

export const SAMPLE_DEPLOY_SCRIPTS: Readonly<
  Record<ScriptSampleKind, { label: string; single?: string; prefill?: string; decode?: string }>
> = {
  "single-ds-v3": {
    label: "DeepSeek-V3 多机 16 卡脚本",
    single: `export HCCL_BUFFSIZE=512
vllm serve /models/DeepSeek-V3-W8A8_DYNAMIC \\
  --tensor-parallel-size 8 \\
  --pipeline-parallel-size 2 \\
  --enable-expert-parallel \\
  --quantization ascend \\
  --gpu-memory-utilization 0.90 \\
  --max-model-len 32768 \\
  --compilation-config '{"cudagraph_mode":"PIECEWISE"}'`,
  },
  "single-unknown": {
    label: "未知内网路径 72B 样例（一键猜骨架）",
    single: `export HCCL_BUFFSIZE=256
vllm serve /mnt/nfs/corp-llm-72b-v2-ckpt \\
  -tp 4 \\
  --quantization w8a8_dynamic \\
  --gpu-memory-utilization 0.90 \\
  --max-model-len 16384 \\
  --enable-lora`,
  },
  "pd-hetero": {
    label: "PD 异构双脚本（A3 1P → A2 2D）",
    prefill: `export HCCL_BUFFSIZE=512
vllm serve /models/Qwen3-30B-A3B-W8A8 \\
  -tp 8 \\
  --enable-expert-parallel \\
  --quantization ascend \\
  --gpu-memory-utilization 0.90 \\
  --max-model-len 32768 \\
  --kv-transfer-config '{"kv_connector":"MooncakeConnectorV1","kv_role":"kv_producer","kv_port":30000,"kv_connector_extra_config":{"prefill":{"tp_size":8,"dp_size":1},"decode":{"tp_size":4,"dp_size":1}}}'`,
    decode: `export HCCL_BUFFSIZE=512
vllm serve /models/Qwen3-30B-A3B-W8A8 \\
  -tp 4 \\
  --enable-expert-parallel \\
  --quantization ascend \\
  --gpu-memory-utilization 0.92 \\
  --max-model-len 32768 \\
  --kv-transfer-config '{"kv_connector":"MooncakeConnectorV1","kv_role":"kv_consumer","kv_port":30000,"kv_connector_extra_config":{"prefill":{"tp_size":8,"dp_size":1},"decode":{"tp_size":4,"dp_size":1}}}'`,
  },
};

function summarizeExtractedChips(script: ImportedSingleScript | undefined): string[] {
  if (!script) return [];
  const p = script.extractedParams;
  const chips: string[] = [];
  if (p.tpSize !== undefined) chips.push(`TP=${p.tpSize}`);
  if (p.ppSize !== undefined && p.ppSize > 1) chips.push(`PP=${p.ppSize}`);
  if (p.dpSize !== undefined && p.dpSize > 1) chips.push(`DP=${p.dpSize}`);
  if (p.pcpSize !== undefined && p.pcpSize > 1) chips.push(`PCP=${p.pcpSize}`);
  if (p.dcpSize !== undefined && p.dcpSize > 1) chips.push(`DCP=${p.dcpSize}`);
  if (p.enableEp) chips.push("EP=开");
  if (p.enableSharedExpertDp) chips.push("shared_expert_dp");
  if (p.enableEplb) {
    chips.push(p.numRedundantExperts ? `EPLB(+${p.numRedundantExperts})` : "EPLB");
  }
  if (p.weightPrecision) chips.push(`精度=${p.weightPrecision}`);
  if (p.kvCacheDtype && p.kvCacheDtype !== "auto") chips.push(`KV=${p.kvCacheDtype}`);
  if (p.gpuMemoryUtilization !== undefined) chips.push(`u=${p.gpuMemoryUtilization.toFixed(2)}`);
  if (p.maxModelLen !== undefined) chips.push(`max_len=${p.maxModelLen}`);
  if (p.autoMaxModelLen) chips.push(`max_len=${p.autoMaxModelLen}`);
  if (p.hcclBuffsizeMiB !== undefined) chips.push(`HCCL=${p.hcclBuffsizeMiB}MiB`);
  if (p.cudagraphMode) chips.push(`图=${p.cudagraphMode}`);
  if (p.enforceEager) chips.push("Eager");
  if (p.kvConnector) chips.push(p.kvConnector);
  if (p.speculativeConfig || (p.numSpecTokens !== undefined && p.numSpecTokens > 0)) {
    const methodRaw = p.speculativeConfig
      ? inferEffectiveSpeculativeMethod(p.speculativeConfig).trim()
      : "mtp";
    const kRaw = p.numSpecTokens ?? p.speculativeConfig?.num_speculative_tokens;
    const kLabel = typeof kRaw === "number" && kRaw > 0 ? `×${kRaw}` : "";
    chips.push(`投机=${methodRaw || "spec"}${kLabel}`);
  }
  if (p.suggestedCardId) chips.push(`推断机型=${p.suggestedCardId}`);
  return chips;
}

function buildSafeCatCommand(rawModelPath: string | null | undefined): string {
  const clean = (rawModelPath ?? "/path/to/model")
    .trim()
    .replace(/['"`\r\n;|$&<>]/g, "")
    .replace(/\/+$/, "");
  return `cat "${clean || "/path/to/model"}/config.json"`;
}

export function ScriptImportPanel({
  topology,
  singleScriptText,
  prefillScriptText,
  decodeScriptText,
  onSingleScriptChange,
  onPrefillScriptChange,
  onDecodeScriptChange,
  importedBundle,
  onSwitchToPdFromAutoSplit,
  resolvedModel,
  weightTierMode,
  onWeightTierModeChange,
  selectedPresetId,
  onSelectExtendedPreset,
  customConfigJson,
  onCustomConfigJsonChange,
  quantDescJson,
  onQuantDescJsonChange,
  customConfigError,
  skeleton,
  onSkeletonChange,
  onLoadSampleScript,
  quantSectionOpen,
  onQuantSectionOpenChange,
  needsStandaloneDraftConfig = false,
  draftConfigJson = "",
  onDraftConfigJsonChange,
  draftConfigName,
  draftConfigError,
  draftSectionOpen,
  onDraftSectionOpenChange,
}: ScriptImportPanelProps) {
  const [catCopied, setCatCopied] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [localQuantOpen, setLocalQuantOpen] = useState(false);
  const [localDraftOpen, setLocalDraftOpen] = useState(false);

  const isQuantOpen = quantSectionOpen ?? localQuantOpen;
  const setQuantOpen = (next: boolean) => {
    setLocalQuantOpen(next);
    onQuantSectionOpenChange?.(next);
  };
  const isDraftOpen = draftSectionOpen ?? localDraftOpen;
  const setDraftOpen = (next: boolean) => {
    setLocalDraftOpen(next);
    onDraftSectionOpenChange?.(next);
  };

  const primaryScript =
    topology === "pd"
      ? (importedBundle?.prefill ?? importedBundle?.decode)
      : (importedBundle?.single ?? importedBundle?.prefill);

  const rawModelPath = primaryScript?.rawModelArg ?? null;
  const catCommand = buildSafeCatCommand(rawModelPath);
  const pathGuess =
    !primaryScript?.matchedPresetId && rawModelPath ? inferSkeletonFromModelPath(rawModelPath) : null;

  const activeEffectiveTier: "preset" | "hf-config-json" | "quick-skeleton" =
    weightTierMode !== "auto"
      ? weightTierMode
      : primaryScript?.matchedPresetId
        ? "preset"
        : rawModelPath
          ? "hf-config-json"
          : "preset";

  const handleApplyPathGuess = () => {
    if (!pathGuess) return;
    onSkeletonChange(pathGuess.skeleton);
    onWeightTierModeChange("quick-skeleton");
  };

  const extractedList =
    topology === "pd"
      ? [
          ...summarizeExtractedChips(importedBundle?.prefill).map((c) => `P:${c}`),
          ...summarizeExtractedChips(importedBundle?.decode).map((c) => `D:${c}`),
        ]
      : summarizeExtractedChips(primaryScript);

  const unmappedFlags = Array.from(
    new Set([
      ...(importedBundle?.single?.unmappedFlags ?? []),
      ...(importedBundle?.prefill?.unmappedFlags ?? []),
      ...(importedBundle?.decode?.unmappedFlags ?? []),
    ]),
  );
  const unresolvedVars = Array.from(
    new Set([
      ...(importedBundle?.single?.unresolvedEnvVars ?? []),
      ...(importedBundle?.prefill?.unresolvedEnvVars ?? []),
      ...(importedBundle?.decode?.unresolvedEnvVars ?? []),
    ]),
  );
  const parseWarnings = Array.from(
    new Set([
      ...(importedBundle?.single?.parseWarnings ?? []),
      ...(importedBundle?.prefill?.parseWarnings ?? []),
      ...(importedBundle?.decode?.parseWarnings ?? []),
    ]),
  );

  const handleCopyCat = () => {
    void copyTextToClipboard(catCommand).then((ok) => {
      if (ok) {
        setCatCopied(true);
        setTimeout(() => setCatCopied(false), 1800);
      }
    });
  };

  const handleDropConfig = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) return;
    void file.text().then((text) => {
      if (file.name.toLowerCase().includes("quant")) {
        onQuantDescJsonChange(text);
        setQuantOpen(true);
      } else {
        onWeightTierModeChange("hf-config-json");
        onCustomConfigJsonChange(text);
      }
    });
  };

  return (
    <div className="wt-script-panel" data-testid="calc-script-import-panel">
      {/* Sample Script Bar */}
      <div className="wt-presets">
        <span className="wt-presets-label">
          <Terminal size={13} style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }} />
          快速载入部署脚本样例：
        </span>
        {(["single-ds-v3", "single-unknown", "pd-hetero"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className="wt-preset-btn"
            data-testid={`calc-script-sample-${kind}`}
            onClick={() => onLoadSampleScript(kind)}
          >
            {SAMPLE_DEPLOY_SCRIPTS[kind].label}
          </button>
        ))}
      </div>

      {/* Script Editor(s) */}
      {topology === "pd" ? (
        <div className="wt-editor-grid wt-editor-grid-pd">
          <div className="wt-editor-card">
            <div className="wt-editor-head">
              <span className="wt-editor-title">Prefill 部署脚本</span>
              <span className="wt-editor-role is-prefill">kv_producer</span>
            </div>
            <textarea
              className="wt-textarea wt-textarea-compact"
              data-testid="calc-script-prefill-input"
              spellCheck={false}
              value={prefillScriptText}
              onChange={(e) => onPrefillScriptChange(e.target.value)}
              placeholder="粘贴 Prefill 实例的 export + vllm serve 启动脚本..."
            />
          </div>
          <div className="wt-editor-card">
            <div className="wt-editor-head">
              <span className="wt-editor-title">Decode 部署脚本</span>
              <span className="wt-editor-role is-decode">kv_consumer</span>
            </div>
            <textarea
              className="wt-textarea wt-textarea-compact"
              data-testid="calc-script-decode-input"
              spellCheck={false}
              value={decodeScriptText}
              onChange={(e) => onDecodeScriptChange(e.target.value)}
              placeholder="粘贴 Decode 实例的 export + vllm serve 启动脚本..."
            />
          </div>
        </div>
      ) : (
        <div className="wt-editor-card">
          <div className="wt-editor-head">
            <span className="wt-editor-title">
              粘贴 vllm serve 部署脚本（支持多行续行、export 环境变量，也支持一次贴入 P+D 双条命令自动识别）
            </span>
            <span className="wt-editor-role">
              {primaryScript?.detectedRole === "prefill"
                ? "识别为 kv_producer"
                : primaryScript?.detectedRole === "decode"
                  ? "识别为 kv_consumer"
                  : "实时解析反算"}
            </span>
          </div>
          <textarea
            className="wt-textarea wt-textarea-compact"
            data-testid="calc-script-single-input"
            spellCheck={false}
            value={singleScriptText}
            onChange={(e) => onSingleScriptChange(e.target.value)}
            placeholder="例如：export HCCL_BUFFSIZE=512&#10;vllm serve /models/DeepSeek-V3 -tp 8 -pp 2 --enable-expert-parallel --quantization ascend --gpu-memory-utilization 0.90"
          />
        </div>
      )}

      {/* Auto-Split P+D Banner */}
      {topology === "colocated" && importedBundle?.autoSplitFromSinglePaste && (
        <div className="wt-handoff-banner" data-testid="calc-script-autosplit-banner" role="status">
          <span>
            检测到粘贴文本中包含 <strong>2 条 vllm serve 命令</strong>，已按{" "}
            <code className="wt-code-inline">kv_role</code> 自动识别为 Prefill + Decode 双池配置。
          </span>
          <button
            type="button"
            className="wt-assistant-btn"
            data-testid="calc-script-switch-pd"
            onClick={onSwitchToPdFromAutoSplit}
          >
            切到 PD 分离双池视图 →
          </button>
        </div>
      )}

      {/* Extraction Feedback Strip */}
      {(extractedList.length > 0 ||
        unmappedFlags.length > 0 ||
        unresolvedVars.length > 0 ||
        parseWarnings.length > 0) && (
        <div className="wt-script-feedback" data-testid="calc-script-feedback">
          {extractedList.length > 0 && (
            <div className="wt-script-chip-row">
              <span className="wt-script-chip-label">已提取并回填：</span>
              {extractedList.map((chip) => (
                <span key={chip} className="wt-script-chip is-extracted">
                  {chip}
                </span>
              ))}
            </div>
          )}
          {(unmappedFlags.length > 0 || unresolvedVars.length > 0) && (
            <div className="wt-script-chip-row">
              <span className="wt-script-chip-label">未映射（不阻断算账）：</span>
              {unmappedFlags.map((flag) => (
                <span key={flag} className="wt-script-chip is-unmapped">
                  {flag}
                </span>
              ))}
              {unresolvedVars.map((v) => (
                <span key={v} className="wt-script-chip is-unmapped">
                  未展开变量 {v}
                </span>
              ))}
            </div>
          )}
          {parseWarnings.length > 0 && (
            <div className="wt-script-warnings">
              {parseWarnings.map((w) => (
                <div key={w}>• {w}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3-Tier Model Weight Resolver Card */}
      <div
        className={`wt-resolver-card${activeEffectiveTier === "preset" && resolvedModel?.confidence === "matched-preset" ? " is-matched" : activeEffectiveTier === "quick-skeleton" ? " is-skeleton" : " is-needs-config"}`}
        data-testid="calc-weight-resolver"
      >
        <div className="wt-resolver-head">
          <div className="wt-resolver-status">
            {activeEffectiveTier === "preset" && resolvedModel ? (
              <>
                <span className="wt-resolver-badge is-l1">
                  <Check size={12} aria-hidden="true" />
                  L1 命中内置权重结构
                </span>
                <strong>{resolvedModel.displayName}</strong>
                {rawModelPath && (
                  <code className="wt-code-inline" title="脚本中的 --model 参数">
                    {rawModelPath}
                  </code>
                )}
              </>
            ) : activeEffectiveTier === "hf-config-json" ? (
              <>
                <span className="wt-resolver-badge is-l2">
                  <FileJson size={12} aria-hidden="true" />
                  L2 补齐 config.json
                </span>
                <strong>
                  {rawModelPath
                    ? `路径 ${rawModelPath} 未命中内置库，请贴入模型 config.json`
                    : "自定义 HuggingFace config.json 精确解析"}
                </strong>
              </>
            ) : (
              <>
                <span className="wt-resolver-badge is-l3">
                  <Wand2 size={12} aria-hidden="true" />
                  L3 骨架估算 [I]
                </span>
                <strong>{resolvedModel?.displayName ?? "无 config.json 时手填最小架构参数估算"}</strong>
              </>
            )}
          </div>

          <div className="wt-segmented wt-resolver-tier-switch" role="tablist" aria-label="模型权重来源层级">
            <button
              type="button"
              role="tab"
              aria-selected={activeEffectiveTier === "preset"}
              data-testid="calc-resolver-tier-l1"
              className={`wt-seg-btn${activeEffectiveTier === "preset" ? " is-active" : ""}`}
              onClick={() => onWeightTierModeChange("preset")}
            >
              L1 内置预设
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeEffectiveTier === "hf-config-json"}
              data-testid="calc-resolver-tier-l2"
              className={`wt-seg-btn${activeEffectiveTier === "hf-config-json" ? " is-active" : ""}`}
              onClick={() => onWeightTierModeChange("hf-config-json")}
            >
              L2 贴 config.json
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeEffectiveTier === "quick-skeleton"}
              data-testid="calc-resolver-tier-l3"
              className={`wt-seg-btn${activeEffectiveTier === "quick-skeleton" ? " is-active" : ""}`}
              onClick={() => onWeightTierModeChange("quick-skeleton")}
            >
              L3 骨架手填
            </button>
          </div>
        </div>

        {/* L1 Body */}
        {activeEffectiveTier === "preset" && (
          <div className="wt-resolver-l1-row">
            <label className="wt-field" style={{ minWidth: 260 }}>
              <span className="wt-field-label">
                <Layers size={12} style={{ display: "inline", verticalAlign: "-1px", marginRight: 4 }} />
                扩展模型权重库（{EXTENDED_MODEL_PRESETS.length} 个主流开源架构）
              </span>
              <select
                className="wt-select"
                data-testid="calc-resolver-preset-select"
                value={selectedPresetId}
                onChange={(e) => onSelectExtendedPreset(e.target.value)}
              >
                {EXTENDED_MODEL_PRESETS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.hasMla ? " · MLA" : item.hasKda ? " · KDA" : item.isMoe ? " · MoE" : " · Dense"}
                  </option>
                ))}
              </select>
            </label>
            <p className="wt-resolver-note">
              已按该架构真实层数、头数、专家数与维度计算单卡权重和 KV；若内网微调/裁剪过层数或词表，可切到{" "}
              <strong>L2 贴 config.json</strong> 精确覆盖。
            </p>
          </div>
        )}

        {/* Zero-Friction Smart Path-Clue Skeleton Callout (amber) */}
        {pathGuess &&
          activeEffectiveTier === "hf-config-json" &&
          resolvedModel?.confidence !== "exact-config" && (
            <section
              className="wt-resolver-guess-callout"
              data-testid="calc-resolver-guess-callout"
              aria-label="路径线索智能估算"
            >
              <div className="wt-resolver-guess-head">
                <span className="wt-resolver-badge is-l2">{pathGuess.evidenceTag} 估算态</span>
                <strong className="wt-resolver-guess-title">
                  路径未命中内置库，但识别到线索「{pathGuess.shortLabel}」
                </strong>
              </div>
              <div className="wt-resolver-guess-clues">
                {pathGuess.detectedClues.map((clue) => (
                  <span key={clue} className="wt-script-chip is-extracted">
                    {clue}
                  </span>
                ))}
              </div>
              <p className="wt-resolver-guess-desc">
                无需先上服务器拉配置，点一下即可按 <strong>{pathGuess.shortLabel}</strong> 近似骨架立即出账（
                {pathGuess.evidenceTag} 估算态，非精确权重结构）；需要零误差复核时再复制下方命令补齐{" "}
                <code>config.json</code>。
              </p>
              <div className="wt-resolver-guess-actions">
                <button
                  type="button"
                  className="wt-assistant-btn wt-resolver-guess-primary"
                  data-testid="calc-resolver-guess-apply"
                  onClick={handleApplyPathGuess}
                >
                  <Zap size={13} aria-hidden="true" />
                  <span>一键按 {pathGuess.shortLabel} 近似骨架先出账（估算态）</span>
                </button>
                <button
                  type="button"
                  className="wt-preset-btn"
                  data-testid="calc-resolver-guess-copy-cat"
                  onClick={handleCopyCat}
                >
                  <ClipboardCopy size={13} aria-hidden="true" />
                  <span>{catCopied ? "已复制 cat 命令" : `复制 ${catCommand}`}</span>
                </button>
              </div>
            </section>
          )}

        {/* L2 Body */}
        {activeEffectiveTier === "hf-config-json" && (
          <section
            aria-label="拖入或粘贴 config.json 区域"
            className={`wt-resolver-l2-body${dragActive ? " is-drag-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDropConfig}
          >
            <div className="wt-resolver-cat-bar">
              <span className="wt-resolver-cat-label">在服务器上执行并复制输出：</span>
              <code className="wt-resolver-cat-code" data-testid="calc-resolver-cat-cmd">
                {catCommand}
              </code>
              <button
                type="button"
                className="wt-preset-btn"
                data-testid="calc-resolver-copy-cat"
                onClick={handleCopyCat}
              >
                <ClipboardCopy size={13} aria-hidden="true" />
                <span>{catCopied ? "已复制命令" : "复制 cat 命令"}</span>
              </button>
            </div>

            <div className="wt-resolver-drop-hint">
              <Upload size={14} aria-hidden="true" />
              <span>
                直接拖拽本地 config.json / quant_model_description.json 到此区域，或在下方粘贴 JSON 原文
              </span>
            </div>

            <textarea
              className="wt-textarea wt-textarea-compact wt-resolver-json-input"
              data-testid="calc-resolver-config-json"
              spellCheck={false}
              value={customConfigJson}
              onChange={(e) => onCustomConfigJsonChange(e.target.value)}
              placeholder="粘贴 HuggingFace config.json（包含 hidden_size / num_hidden_layers / num_attention_heads / num_key_value_heads / vocab_size 等）..."
            />

            {customConfigError && customConfigJson.trim().length > 0 && (
              <div className="wt-resolver-error" data-testid="calc-resolver-config-error" role="alert">
                {customConfigError}
              </div>
            )}

            <div className="wt-resolver-quant-toggle">
              <button
                type="button"
                className="wt-preset-btn"
                data-testid="calc-resolver-quant-toggle"
                onClick={() => setQuantOpen(!isQuantOpen)}
              >
                {isQuantOpen ? "收起" : "可选：粘贴"} quant_model_description.json（逐层混合精度回算）
              </button>
              {resolvedModel?.quantPrecisionMap ? (
                <span className="wt-script-chip is-extracted" data-testid="calc-resolver-quant-hint">
                  {resolvedModel.quantPrecisionMap.summary}
                </span>
              ) : resolvedModel?.quantHint ? (
                <span className="wt-script-chip is-extracted" data-testid="calc-resolver-quant-hint">
                  {resolvedModel.quantHint.mixedPrecisionNote}
                </span>
              ) : null}
            </div>

            {isQuantOpen && (
              <textarea
                className="wt-textarea wt-textarea-compact wt-resolver-json-input"
                data-testid="calc-resolver-quant-json"
                spellCheck={false}
                value={quantDescJson}
                onChange={(e) => onQuantDescJsonChange(e.target.value)}
                placeholder="可选：粘贴 Ascend ModelSlim 生成的 quant_model_description.json，用于逐层回算保留浮点层与 Scale 字节差额..."
              />
            )}
          </section>
        )}

        {/* L3 Body */}
        {activeEffectiveTier === "quick-skeleton" && (
          <div className="wt-resolver-l3-body" data-testid="calc-resolver-skeleton-form">
            <div className="wt-resolver-l3-notice">
              <div>
                <strong>[I] 骨架估算模式（估算态）：</strong>手边暂无 <code>config.json</code>{" "}
                时，按总参数量与注意力/专家骨架反推等效模型结构；适合快速摸底卡数，上线前仍建议贴入真实{" "}
                <code>config.json</code> 精确覆盖。
              </div>
              {rawModelPath && (
                <div className="wt-resolver-guess-actions" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    data-testid="calc-resolver-l3-copy-cat"
                    onClick={handleCopyCat}
                  >
                    <ClipboardCopy size={13} aria-hidden="true" />
                    <span>{catCopied ? "已复制 cat 命令" : `复制 ${catCommand}`}</span>
                  </button>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    onClick={() => onWeightTierModeChange("hf-config-json")}
                  >
                    已有 config.json？切回 L2 精确覆盖
                  </button>
                </div>
              )}
            </div>
            <div className="wt-advanced-row">
              <label className="wt-field" style={{ minWidth: 150 }}>
                <span className="wt-field-label">架构类型</span>
                <select
                  className="wt-select"
                  data-testid="calc-skeleton-arch"
                  value={skeleton.archKind}
                  onChange={(e) =>
                    onSkeletonChange({
                      ...skeleton,
                      archKind: e.target.value as QuickModelSkeletonInput["archKind"],
                    })
                  }
                >
                  <option value="dense">Dense GQA（稠密）</option>
                  <option value="moe">Standard MoE（稀疏专家）</option>
                  <option value="mla-moe">MLA + MoE（DeepSeek 类）</option>
                  <option value="hybrid-kda">Hybrid KDA（线性+全注意）</option>
                </select>
              </label>

              <label className="wt-field" style={{ minWidth: 112 }}>
                <span className="wt-field-label">总参数量 (B)</span>
                <input
                  className="wt-input"
                  data-testid="calc-skeleton-params"
                  type="number"
                  min={0.5}
                  max={4000}
                  step={1}
                  value={skeleton.totalParamsB}
                  onChange={(e) =>
                    onSkeletonChange({
                      ...skeleton,
                      totalParamsB: Math.max(0.5, Number(e.target.value) || 72),
                    })
                  }
                />
              </label>

              <label className="wt-field" style={{ minWidth: 96 }}>
                <span className="wt-field-label">层数 L</span>
                <input
                  className="wt-input"
                  data-testid="calc-skeleton-layers"
                  type="number"
                  min={1}
                  max={512}
                  value={skeleton.numLayers}
                  onChange={(e) =>
                    onSkeletonChange({
                      ...skeleton,
                      numLayers: Math.max(1, Math.trunc(Number(e.target.value) || 64)),
                    })
                  }
                />
              </label>

              <label className="wt-field" style={{ minWidth: 110 }}>
                <span className="wt-field-label">hidden_size</span>
                <input
                  className="wt-input"
                  data-testid="calc-skeleton-hidden"
                  type="number"
                  min={256}
                  max={65536}
                  step={128}
                  value={skeleton.hiddenSize}
                  onChange={(e) =>
                    onSkeletonChange({
                      ...skeleton,
                      hiddenSize: Math.max(256, Math.trunc(Number(e.target.value) || 8192)),
                    })
                  }
                />
              </label>

              <label className="wt-field" style={{ minWidth: 96 }}>
                <span className="wt-field-label">Q 头数</span>
                <input
                  className="wt-input"
                  type="number"
                  min={1}
                  max={512}
                  value={skeleton.numAttentionHeads}
                  onChange={(e) =>
                    onSkeletonChange({
                      ...skeleton,
                      numAttentionHeads: Math.max(1, Math.trunc(Number(e.target.value) || 64)),
                    })
                  }
                />
              </label>

              <label className="wt-field" style={{ minWidth: 96 }}>
                <span className="wt-field-label">KV 头数</span>
                <input
                  className="wt-input"
                  type="number"
                  min={1}
                  max={512}
                  value={skeleton.numKvHeads}
                  onChange={(e) =>
                    onSkeletonChange({
                      ...skeleton,
                      numKvHeads: Math.max(1, Math.trunc(Number(e.target.value) || 8)),
                    })
                  }
                />
              </label>

              {(skeleton.archKind === "moe" || skeleton.archKind === "mla-moe") && (
                <>
                  <label className="wt-field" style={{ minWidth: 96 }}>
                    <span className="wt-field-label">总专家数</span>
                    <input
                      className="wt-input"
                      type="number"
                      min={2}
                      max={1024}
                      value={skeleton.numExperts ?? 128}
                      onChange={(e) =>
                        onSkeletonChange({
                          ...skeleton,
                          numExperts: Math.max(2, Math.trunc(Number(e.target.value) || 128)),
                        })
                      }
                    />
                  </label>
                  <label className="wt-field" style={{ minWidth: 90 }}>
                    <span className="wt-field-label">Top-K</span>
                    <input
                      className="wt-input"
                      type="number"
                      min={1}
                      max={64}
                      value={skeleton.numExpertsPerTok ?? 8}
                      onChange={(e) =>
                        onSkeletonChange({
                          ...skeleton,
                          numExpertsPerTok: Math.max(1, Math.trunc(Number(e.target.value) || 8)),
                        })
                      }
                    />
                  </label>
                </>
              )}

              {skeleton.archKind === "mla-moe" && (
                <>
                  <label className="wt-field" style={{ minWidth: 112 }}>
                    <span className="wt-field-label">kv_lora_rank</span>
                    <input
                      className="wt-input"
                      type="number"
                      min={128}
                      max={4096}
                      step={64}
                      value={skeleton.kvLoraRank ?? 512}
                      onChange={(e) =>
                        onSkeletonChange({
                          ...skeleton,
                          kvLoraRank: Math.max(128, Math.trunc(Number(e.target.value) || 512)),
                        })
                      }
                    />
                  </label>
                  <label className="wt-field" style={{ minWidth: 120 }}>
                    <span className="wt-field-label">qk_rope_dim</span>
                    <input
                      className="wt-input"
                      type="number"
                      min={0}
                      max={512}
                      step={16}
                      value={skeleton.qkRopeHeadDim ?? 64}
                      onChange={(e) =>
                        onSkeletonChange({
                          ...skeleton,
                          qkRopeHeadDim: Math.max(0, Math.trunc(Number(e.target.value) || 64)),
                        })
                      }
                    />
                  </label>
                </>
              )}
            </div>
          </div>
        )}

        {/* Optional Standalone Draft Model config.json (only when independent draft is active or pasted) */}
        {(needsStandaloneDraftConfig || draftConfigJson.trim().length > 0) && onDraftConfigJsonChange && (
          <div className="wt-resolver-draft-box" data-testid="calc-script-draft-section">
            <div className="wt-resolver-quant-toggle">
              <button
                type="button"
                className="wt-preset-btn"
                data-testid="calc-script-draft-toggle"
                onClick={() => setDraftOpen(!isDraftOpen)}
              >
                {isDraftOpen ? "收起" : "可选：粘贴"}独立草稿模型 config.json（计入单卡权重）
              </button>
              {draftConfigName && (
                <span className="wt-script-chip is-extracted" data-testid="calc-script-draft-loaded">
                  已载入草稿：{draftConfigName}
                </span>
              )}
              {draftConfigJson.trim().length > 0 && (
                <button
                  type="button"
                  className="wt-preset-btn"
                  data-testid="calc-script-draft-clear"
                  onClick={() => onDraftConfigJsonChange("")}
                >
                  清除草稿
                </button>
              )}
            </div>
            {isDraftOpen && (
              <>
                <textarea
                  className="wt-textarea wt-textarea-compact wt-resolver-json-input"
                  data-testid="calc-script-draft-json"
                  spellCheck={false}
                  value={draftConfigJson}
                  onChange={(e) => onDraftConfigJsonChange(e.target.value)}
                  placeholder="可选：粘贴独立草稿模型（DSpark / Eagle3 / Draft Model）的 config.json，将自动解析并计入单卡 HBM 权重总账..."
                />
                {draftConfigError && draftConfigJson.trim().length > 0 && (
                  <div className="wt-resolver-error" data-testid="calc-script-draft-error" role="alert">
                    {draftConfigError}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
