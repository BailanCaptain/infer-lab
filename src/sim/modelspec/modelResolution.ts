/**
 * 三阶模型权重解析层（L1 扩展预设库 -> L2 HF config.json + 量化描述 -> L3 最小骨架估算器）。
 * 所有路径均产出统一的 `ResolvedModelSource`（含 `ModelSpec` 与诚实置信度标识），供单池与 PD 双池算账共享。
 */

import { evaluateWave3ModelGate, WAVE4_DEMO_PRESETS, type WeightPrecision } from "./deployCalculator";
import { extractStructuralHfConfig, parseHfConfig } from "./parseHfConfig";
import { getPresetSpec, MODEL_PRESETS } from "./presets";
import type { ModelSpec } from "./types";

export type ModelResolutionTier = "preset" | "hf-config-json" | "quick-skeleton";
export type ModelResolutionConfidence = "exact-config" | "matched-preset" | "skeleton-estimate";

export interface QuickModelSkeletonInput {
  displayName?: string | undefined;
  /** 模型总参数量（单位 B，例如 72 / 671） */
  totalParamsB: number;
  /** MoE 激活参数量（单位 B，可选，用于校核专家宽度） */
  activeParamsB?: number | undefined;
  numLayers: number;
  hiddenSize: number;
  numAttentionHeads: number;
  numKvHeads: number;
  headDim?: number | undefined;
  archKind: "dense" | "moe" | "mla-moe" | "hybrid-kda";
  numExperts?: number | undefined;
  numExpertsPerTok?: number | undefined;
  numSharedExperts?: number | undefined;
  kvLoraRank?: number | undefined;
  qkRopeHeadDim?: number | undefined;
  vocabSize?: number | undefined;
  maxPositionEmbeddings?: number | undefined;
}

export interface QuantDescriptionHint {
  suggestedPrecision?: WeightPrecision | undefined;
  quantizedModuleCount: number;
  floatModuleCount: number;
  mixedPrecisionNote: string;
}

export interface ResolvedModelSource {
  tier: ModelResolutionTier;
  spec: ModelSpec;
  displayName: string;
  /** 明确标注准确度级别，避免把估算伪装成实测 */
  confidence: ModelResolutionConfidence;
  presetId?: string | undefined;
  rawConfigJson?: string | undefined;
  compactConfigJson?: string | undefined;
  skeleton?: QuickModelSkeletonInput | undefined;
  /** 从脚本 --model 路径推断出的原始名称与提示 */
  cliModelHint?: string | undefined;
  /** 可选：从 quant_model_description.json 提取的混合精度说明 */
  quantHint?: QuantDescriptionHint | undefined;
  /** 为 true 时 UI 应醒目提示用户确认或补齐 config.json */
  needsWeightConfirmation: boolean;
}

export interface ExtendedModelPresetItem {
  readonly id: string;
  readonly name: string;
  readonly family: "qwen" | "deepseek" | "glm" | "llama" | "wave4-demo";
  readonly isMoe: boolean;
  readonly hasMla: boolean;
  readonly hasKda: boolean;
  readonly overlayModelKey:
    | "qwen3-0.6b"
    | "qwen3-8b"
    | "qwen3-30b-a3b"
    | "qwen3-32b"
    | "qwen3-235b-a22b"
    | "deepseek-v3-mla"
    | "deepseek-v4-1-flash"
    | "glm-5-3-flash"
    | "hybrid-kda-gqa"
    | "csa2-sparse-mla"
    | "engram-conditional"
    | "custom-dense"
    | "custom-moe"
    | "custom-mla"
    | "custom-kda";
  readonly rawConfig?: Record<string, unknown> | undefined;
  readonly builtinPresetId?: string | undefined;
  readonly wave4DemoId?: string | undefined;
}

const EXTRA_MAINSTREAM_PRESETS: readonly ExtendedModelPresetItem[] = [
  {
    id: "qwen3-14b",
    name: "Qwen3-14B",
    family: "qwen",
    isMoe: false,
    hasMla: false,
    hasKda: false,
    overlayModelKey: "custom-dense",
    rawConfig: {
      architectures: ["Qwen3ForCausalLM"],
      model_type: "qwen3",
      hidden_size: 5120,
      num_hidden_layers: 40,
      num_attention_heads: 40,
      num_key_value_heads: 8,
      head_dim: 128,
      intermediate_size: 17408,
      vocab_size: 151936,
      max_position_embeddings: 40960,
      tie_word_embeddings: false,
      attention_bias: false,
      rms_norm_eps: 1e-6,
      rope_theta: 1000000,
      torch_dtype: "bfloat16",
    },
  },
  {
    id: "qwen2.5-7b",
    name: "Qwen2.5-7B",
    family: "qwen",
    isMoe: false,
    hasMla: false,
    hasKda: false,
    overlayModelKey: "custom-dense",
    rawConfig: {
      architectures: ["Qwen2ForCausalLM"],
      model_type: "qwen2",
      hidden_size: 3584,
      num_hidden_layers: 28,
      num_attention_heads: 28,
      num_key_value_heads: 4,
      head_dim: 128,
      intermediate_size: 18944,
      vocab_size: 152064,
      max_position_embeddings: 32768,
      tie_word_embeddings: false,
      attention_bias: true,
      rms_norm_eps: 1e-6,
      rope_theta: 1000000,
      torch_dtype: "bfloat16",
    },
  },
  {
    id: "qwen2.5-32b",
    name: "Qwen2.5-32B",
    family: "qwen",
    isMoe: false,
    hasMla: false,
    hasKda: false,
    overlayModelKey: "custom-dense",
    rawConfig: {
      architectures: ["Qwen2ForCausalLM"],
      model_type: "qwen2",
      hidden_size: 5120,
      num_hidden_layers: 64,
      num_attention_heads: 40,
      num_key_value_heads: 8,
      head_dim: 128,
      intermediate_size: 27648,
      vocab_size: 152064,
      max_position_embeddings: 32768,
      tie_word_embeddings: false,
      attention_bias: true,
      rms_norm_eps: 1e-6,
      rope_theta: 1000000,
      torch_dtype: "bfloat16",
    },
  },
  {
    id: "qwen2.5-72b",
    name: "Qwen2.5-72B",
    family: "qwen",
    isMoe: false,
    hasMla: false,
    hasKda: false,
    overlayModelKey: "custom-dense",
    rawConfig: {
      architectures: ["Qwen2ForCausalLM"],
      model_type: "qwen2",
      hidden_size: 8192,
      num_hidden_layers: 80,
      num_attention_heads: 64,
      num_key_value_heads: 8,
      head_dim: 128,
      intermediate_size: 29568,
      vocab_size: 152064,
      max_position_embeddings: 32768,
      tie_word_embeddings: false,
      attention_bias: true,
      rms_norm_eps: 1e-5,
      rope_theta: 1000000,
      torch_dtype: "bfloat16",
    },
  },
  {
    id: "deepseek-r1-distill-qwen-32b",
    name: "DeepSeek-R1-Distill-Qwen-32B",
    family: "deepseek",
    isMoe: false,
    hasMla: false,
    hasKda: false,
    overlayModelKey: "custom-dense",
    rawConfig: {
      architectures: ["Qwen2ForCausalLM"],
      model_type: "qwen2",
      hidden_size: 5120,
      num_hidden_layers: 64,
      num_attention_heads: 40,
      num_key_value_heads: 8,
      head_dim: 128,
      intermediate_size: 27648,
      vocab_size: 152064,
      max_position_embeddings: 131072,
      tie_word_embeddings: false,
      attention_bias: true,
      rms_norm_eps: 1e-5,
      rope_theta: 1000000,
      torch_dtype: "bfloat16",
    },
  },
  {
    id: "llama3.1-8b",
    name: "Llama-3.1-8B",
    family: "llama",
    isMoe: false,
    hasMla: false,
    hasKda: false,
    overlayModelKey: "custom-dense",
    rawConfig: {
      architectures: ["LlamaForCausalLM"],
      model_type: "llama",
      hidden_size: 4096,
      num_hidden_layers: 32,
      num_attention_heads: 32,
      num_key_value_heads: 8,
      head_dim: 128,
      intermediate_size: 14336,
      vocab_size: 128256,
      max_position_embeddings: 131072,
      tie_word_embeddings: false,
      attention_bias: false,
      rms_norm_eps: 1e-5,
      rope_theta: 500000,
      torch_dtype: "bfloat16",
    },
  },
  {
    id: "llama3.1-70b",
    name: "Llama-3.1-70B",
    family: "llama",
    isMoe: false,
    hasMla: false,
    hasKda: false,
    overlayModelKey: "custom-dense",
    rawConfig: {
      architectures: ["LlamaForCausalLM"],
      model_type: "llama",
      hidden_size: 8192,
      num_hidden_layers: 80,
      num_attention_heads: 64,
      num_key_value_heads: 8,
      head_dim: 128,
      intermediate_size: 28672,
      vocab_size: 128256,
      max_position_embeddings: 131072,
      tie_word_embeddings: false,
      attention_bias: false,
      rms_norm_eps: 1e-5,
      rope_theta: 500000,
      torch_dtype: "bfloat16",
    },
  },
];

export const EXTENDED_MODEL_PRESETS: readonly ExtendedModelPresetItem[] = [
  ...MODEL_PRESETS.map((p) => {
    const id = p.id as "qwen3-0.6b" | "qwen3-8b" | "qwen3-30b-a3b" | "qwen3-32b" | "qwen3-235b-a22b";
    const isMoe = id === "qwen3-30b-a3b" || id === "qwen3-235b-a22b";
    return {
      id,
      name: p.name,
      family: "qwen" as const,
      isMoe,
      hasMla: false,
      hasKda: false,
      overlayModelKey: id,
      builtinPresetId: p.id,
    };
  }),
  ...WAVE4_DEMO_PRESETS.map((w) => ({
    id: w.id,
    name: w.shortLabel,
    family: w.id.startsWith("deepseek")
      ? ("deepseek" as const)
      : w.id.startsWith("glm")
        ? ("glm" as const)
        : ("wave4-demo" as const),
    isMoe:
      w.id === "deepseek-v3-mla" ||
      w.id === "deepseek-v4-1-flash" ||
      w.id === "glm-5-3-flash" ||
      w.id === "csa2-sparse-mla",
    hasMla: w.features.includes("MLA"),
    hasKda: w.features.includes("KDA"),
    overlayModelKey: w.id,
    wave4DemoId: w.id,
  })),
  ...EXTRA_MAINSTREAM_PRESETS,
];

const NEUTRAL_PATH_LEAF_RE =
  /^(?:snapshots|[0-9a-f]{7,64}|main|master|latest|v\d+(?:\.\d+)*|checkpoint(?:[-_]\d+)?|step[-_]\d+|epoch[-_]\d+|weights|safetensors|pytorch|hf|model|models|instruct|chat|base)$/i;

/**
 * L1 扩展匹配：从 CLI `--model` 路径或模型名匹配扩展预设库。
 * 拒绝 `<placeholder>`、`$VAR` 未展开变量及多模态 VL/Audio/Omni（提示用户通过 L2 config.json 补齐）。
 */
export function matchExtendedPresetId(modelText: string | null | undefined): string | null {
  if (!modelText) return null;
  const trimmed = modelText.trim();
  if (!trimmed || trimmed.includes("<") || trimmed.includes(">") || trimmed.includes("$")) return null;
  const lower = trimmed.toLowerCase();

  // Direct ID match first
  const exact = EXTENDED_MODEL_PRESETS.find(
    (p) => p.id.toLowerCase() === lower || p.name.toLowerCase() === lower,
  );
  if (exact) return exact.id;

  // Reject multimodal / embedding / reranker models so users supply real config.json
  if (/(?:^|[^a-z0-9])(?:vl|audio|omni|embedding|reranker|whisper|vit)(?:$|[^a-z0-9])/.test(lower)) {
    return null;
  }

  const segments = lower.split(/[\\/]+/).filter(Boolean);
  if (segments.length === 0) return null;
  let seg = segments[segments.length - 1]!;
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    if (!NEUTRAL_PATH_LEAF_RE.test(segments[i]!)) {
      seg = segments[i]!;
      break;
    }
  }

  // DeepSeek-R1-Distill-Qwen-32B must be checked BEFORE generic DeepSeek-R1 / Qwen-32B
  if (/deepseek[-_.\s]?r1[-_.\s]?distill[-_.\s]?qwen[-_.\s]?32b(?![0-9a-z])/.test(seg)) {
    return "deepseek-r1-distill-qwen-32b";
  }
  if (/(?:^|[^a-z0-9])(?:distill|distilled|lite|coder[-_.\s]?v2)(?:$|[^a-z0-9])/.test(seg)) {
    return null;
  }

  // Qwen3 family
  if (/(?:^|[^a-z0-9])qwen3[-_.\s]?0\.6b(?![0-9a-z])/.test(seg)) return "qwen3-0.6b";
  if (/(?:^|[^a-z0-9])qwen3[-_.\s]?8b(?![0-9a-z])/.test(seg)) return "qwen3-8b";
  if (/(?:^|[^a-z0-9])qwen3[-_.\s]?14b(?![0-9a-z])/.test(seg)) return "qwen3-14b";
  if (/(?:^|[^a-z0-9])qwen3[-_.\s]?30b[-_.\s]?a3b(?![0-9a-z])/.test(seg)) return "qwen3-30b-a3b";
  if (/(?:^|[^a-z0-9])qwen3[-_.\s]?32b(?![0-9a-z])/.test(seg)) return "qwen3-32b";
  if (/(?:^|[^a-z0-9])qwen3[-_.\s]?235b[-_.\s]?a22b(?![0-9a-z])/.test(seg)) return "qwen3-235b-a22b";

  // Qwen2.5 family
  if (/(?:^|[^a-z0-9])qwen2\.5[-_.\s]?72b(?![0-9a-z])/.test(seg)) return "qwen2.5-72b";
  if (/(?:^|[^a-z0-9])qwen2\.5[-_.\s]?32b(?![0-9a-z])/.test(seg)) return "qwen2.5-32b";
  if (/(?:^|[^a-z0-9])qwen2\.5[-_.\s]?7b(?![0-9a-z])/.test(seg)) return "qwen2.5-7b";

  // Llama 3.1 / 3.3 family
  if (/(?:^|[^a-z0-9])llama[-_.\s]?3(?:\.[123])?[-_.\s]?70b(?![0-9a-z])/.test(seg)) return "llama3.1-70b";
  if (/(?:^|[^a-z0-9])llama[-_.\s]?3(?:\.[12])?[-_.\s]?8b(?![0-9a-z])/.test(seg)) return "llama3.1-8b";

  // DeepSeek family (also accept HF architecture class names like DeepseekV3ForCausalLM)
  if (
    /(?:^|[^a-z0-9])deepseek[-_.\s]?v4(?:\.\d+)?[-_.\s]?flash(?![0-9a-z])/.test(seg) ||
    seg === "deepseekv41forcausallm"
  ) {
    return "deepseek-v4-1-flash";
  }
  if (
    /(?:^|[^a-z0-9])deepseek[-_.\s]?v4(?:\.\d+)?(?![0-9a-z])/.test(seg) ||
    seg === "deepseekv4forcausallm"
  ) {
    return "csa2-sparse-mla";
  }
  if (
    seg === "deepseekv3forcausallm" ||
    (!/(?:qwen|llama|deepseek[-_.\s]?(?:v2|v4|v3\.2))/.test(seg) &&
      /(?:^|[^a-z0-9])deepseek[-_.\s]?(?:v3(?:\.1)?|r1)(?![0-9a-z.])/.test(seg))
  ) {
    return "deepseek-v3-mla";
  }

  // GLM-5.3-Flash
  if (
    seg === "glm5nextforconditionalgeneration" ||
    /(?:^|[^a-z0-9])(?:glm[-_.\s]?5[-_.]3(?:[-_.\s]?flash)?|glm5[-_]?next(?:[-_]text)?)(?![0-9a-z])/.test(seg)
  ) {
    return "glm-5-3-flash";
  }

  return null;
}

/**
 * 解析可选的 Ascend ModelSlim `quant_model_description.json`（或量化描述 JSON），提取混合精度提示。
 */
export function parseQuantModelDescription(rawJson: string): QuantDescriptionHint | null {
  const trimmed = rawJson.trim();
  if (!trimmed || !trimmed.startsWith("{")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  let quantCount = 0;
  let floatCount = 0;
  const quantKinds = new Set<string>();
  const modelQuantType = typeof obj.model_quant_type === "string" ? obj.model_quant_type.toUpperCase() : "";
  if (modelQuantType) quantKinds.add(modelQuantType);

  for (const [key, val] of Object.entries(obj)) {
    if (key === "model_quant_type" || key === "version" || key === "group_size") continue;
    if (typeof val !== "string") continue;
    const upper = val.trim().toUpperCase();
    if (upper === "FLOAT" || upper === "BF16" || upper === "FP16") {
      floatCount += 1;
    } else if (upper.length > 0) {
      quantCount += 1;
      quantKinds.add(upper);
    }
  }

  let suggestedPrecision: WeightPrecision | undefined;
  if ([...quantKinds].some((k) => k.includes("W4A8"))) {
    suggestedPrecision = "w4a8";
  } else if ([...quantKinds].some((k) => k.includes("W8A8SC"))) {
    suggestedPrecision = "w8a8sc_310p";
  } else if ([...quantKinds].some((k) => k.includes("W8A8_DYNAMIC") || k.includes("W8A8S"))) {
    suggestedPrecision = "w8a8_dynamic";
  } else if ([...quantKinds].some((k) => k.includes("W8A8"))) {
    suggestedPrecision = "w8a8";
  } else if ([...quantKinds].some((k) => k.includes("FP8"))) {
    suggestedPrecision = "fp8_block";
  }

  const kindsStr = quantKinds.size > 0 ? [...quantKinds].slice(0, 4).join(" / ") : "未知";
  const mixedPrecisionNote =
    floatCount > 0 && quantCount > 0
      ? `检测到混合精度量化描述（${kindsStr}）：${quantCount} 个量化层 + ${floatCount} 个保留浮点层（如 lm_head/router/首尾敏感层）；实际权重会略高于纯全量化估算。`
      : quantCount > 0 || modelQuantType
        ? `检测到量化描述（${kindsStr}，共 ${quantCount} 个量化条目）。`
        : "未在量化描述 JSON 中识别到逐层精度条目，沿用当前选定权重精度。";

  return {
    ...(suggestedPrecision ? { suggestedPrecision } : {}),
    quantizedModuleCount: quantCount,
    floatModuleCount: floatCount,
    mixedPrecisionNote,
  };
}

const PRESET_CANONICAL_CLI_MODELS: Readonly<Record<string, string>> = {
  "qwen3-0.6b": "Qwen/Qwen3-0.6B",
  "qwen3-8b": "Qwen/Qwen3-8B",
  "qwen3-14b": "Qwen/Qwen3-14B",
  "qwen3-30b-a3b": "Qwen/Qwen3-30B-A3B",
  "qwen3-32b": "Qwen/Qwen3-32B",
  "qwen3-235b-a22b": "Qwen/Qwen3-235B-A22B",
  "qwen2.5-7b": "Qwen/Qwen2.5-7B-Instruct",
  "qwen2.5-32b": "Qwen/Qwen2.5-32B-Instruct",
  "qwen2.5-72b": "Qwen/Qwen2.5-72B-Instruct",
  "deepseek-r1-distill-qwen-32b": "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B",
  "llama3.1-8b": "meta-llama/Llama-3.1-8B-Instruct",
  "llama3.1-70b": "meta-llama/Llama-3.1-70B-Instruct",
  "deepseek-v3-mla": "deepseek-ai/DeepSeek-V3",
  "deepseek-v4-1-flash": "deepseek-ai/DeepSeek-V4.1-Flash",
  "glm-5-3-flash": "zai-org/GLM-5.3-Flash",
  "csa2-sparse-mla": "deepseek-ai/DeepSeek-V4",
};

/**
 * L1 解析：按预设 ID 返回 `ResolvedModelSource`。
 */
export function resolveModelFromPreset(
  presetId: string,
  cliModelHint?: string | undefined,
): ResolvedModelSource {
  const item = EXTENDED_MODEL_PRESETS.find((p) => p.id === presetId);
  if (!item) {
    throw new Error(`未知扩展模型预设：${presetId}`);
  }
  let spec: ModelSpec;
  let compactConfigJson: string | undefined;
  if (item.builtinPresetId) {
    spec = getPresetSpec(item.builtinPresetId);
  } else if (item.wave4DemoId) {
    const gate = evaluateWave3ModelGate(item.wave4DemoId);
    if (!gate.ok || !gate.supportedInWave3) {
      throw new Error(`无法加载 Wave 4 预设：${item.wave4DemoId}`);
    }
    spec = gate.spec;
  } else if (item.rawConfig) {
    spec = parseHfConfig(item.rawConfig, { id: item.id, name: item.name });
    compactConfigJson = JSON.stringify(extractStructuralHfConfig(item.rawConfig));
  } else {
    throw new Error(`预设 ${presetId} 缺少配置定义`);
  }

  const resolvedCliHint = cliModelHint ?? PRESET_CANONICAL_CLI_MODELS[item.id];
  return {
    tier: "preset",
    spec,
    displayName: item.name,
    confidence: "matched-preset",
    presetId: item.id,
    ...(compactConfigJson ? { compactConfigJson } : {}),
    ...(resolvedCliHint ? { cliModelHint: resolvedCliHint } : {}),
    needsWeightConfirmation: false,
  };
}

/**
 * L2 解析：从用户粘贴/拖入的 HuggingFace `config.json`（及可选 `quant_model_description.json`）构造精确 `ResolvedModelSource`。
 */
export function resolveModelFromHfConfigJson(
  rawConfigJson: string,
  options?: {
    displayName?: string | undefined;
    cliModelHint?: string | undefined;
    quantDescriptionJson?: string | undefined;
  },
): { ok: true; resolved: ResolvedModelSource } | { ok: false; error: string } {
  const trimmed = rawConfigJson.trim();
  if (!trimmed) return { ok: false, error: "config.json 内容为空" };
  let parsedObj: unknown;
  try {
    parsedObj = JSON.parse(trimmed);
  } catch (err) {
    return {
      ok: false,
      error: `config.json 不是合法 JSON：${err instanceof Error ? err.message : String(err)}`,
    };
  }
  const gate = evaluateWave3ModelGate(parsedObj as Record<string, unknown>);
  if (!gate.ok) return { ok: false, error: gate.error };
  if (!gate.supportedInWave3) return { ok: false, error: gate.reason };

  const compact = JSON.stringify(extractStructuralHfConfig(parsedObj));
  const quantHint = options?.quantDescriptionJson
    ? (parseQuantModelDescription(options.quantDescriptionJson) ?? undefined)
    : undefined;
  const displayName =
    options?.displayName?.trim() || options?.cliModelHint?.trim() || gate.spec.name || gate.spec.modelType;

  return {
    ok: true,
    resolved: {
      tier: "hf-config-json",
      spec: { ...gate.spec, name: displayName },
      displayName,
      confidence: "exact-config",
      rawConfigJson: trimmed,
      compactConfigJson: compact,
      ...(options?.cliModelHint ? { cliModelHint: options.cliModelHint } : {}),
      ...(quantHint ? { quantHint } : {}),
      needsWeightConfirmation: false,
    },
  };
}

function roundUpToMultiple(v: number, mult: number, minVal: number): number {
  return Math.max(minVal, Math.round(v / mult) * mult);
}

/**
 * L3 兜底解析：仅凭最小架构骨架（总参 / 层数 / hidden / 注意力头 / KV 头 / 架构形态）反推等效 `ModelSpec`。
 * 明确标注 `confidence: "skeleton-estimate"` 与 `needsWeightConfirmation: true`。
 */
export function resolveModelFromQuickSkeleton(
  input: QuickModelSkeletonInput,
  cliModelHint?: string | undefined,
): ResolvedModelSource {
  const numLayers = Math.max(1, Math.min(512, Math.trunc(input.numLayers)));
  const hiddenSize = Math.max(256, Math.min(65_536, roundUpToMultiple(input.hiddenSize, 64, 256)));
  const numAttentionHeads = Math.max(1, Math.min(512, Math.trunc(input.numAttentionHeads)));
  const numKvHeads = Math.max(1, Math.min(numAttentionHeads, Math.trunc(input.numKvHeads)));
  const headDim = Math.max(
    32,
    Math.min(512, Math.trunc(input.headDim ?? Math.max(64, Math.floor(hiddenSize / numAttentionHeads)))),
  );
  const vocabSize = Math.max(1000, Math.min(2_000_000, Math.trunc(input.vocabSize ?? 151936)));
  const maxPos = Math.max(1024, Math.min(1_048_576, Math.trunc(input.maxPositionEmbeddings ?? 32768)));
  const totalParams = Math.max(0.1, input.totalParamsB) * 1e9;
  const embedParams = 2 * vocabSize * hiddenSize;

  let rawConfig: Record<string, unknown>;
  const displayName =
    input.displayName?.trim() ||
    cliModelHint?.trim() ||
    `骨架估算 · ${input.totalParamsB}B (${input.archKind})`;

  if (input.archKind === "mla-moe") {
    const kvLora = Math.max(128, Math.trunc(input.kvLoraRank ?? 512));
    const qkRope = Math.max(0, Math.trunc(input.qkRopeHeadDim ?? 64));
    const qLora = Math.min(hiddenSize, 1536);
    const qkNope = 128;
    const vDim = 128;
    const topK = Math.max(1, Math.min(64, Math.trunc(input.numExpertsPerTok ?? 8)));
    const numShared = Math.max(0, Math.min(8, Math.trunc(input.numSharedExperts ?? 1)));
    const attnPerLayer =
      hiddenSize * qLora +
      qLora * numAttentionHeads * (qkNope + qkRope) +
      hiddenSize * (kvLora + qkRope) +
      kvLora * numAttentionHeads * (qkNope + vDim) +
      numAttentionHeads * vDim * hiddenSize;
    // Derive numExperts from activeParamsB when caller supplies activeParamsB without explicit numExperts
    let numExperts: number;
    if (input.numExperts !== undefined) {
      numExperts = Math.max(2, Math.min(1024, Math.trunc(input.numExperts)));
    } else if (
      input.activeParamsB !== undefined &&
      input.activeParamsB > 0 &&
      input.activeParamsB < input.totalParamsB
    ) {
      const totalFfn = Math.max(1, (totalParams - embedParams) / numLayers - attnPerLayer);
      const activeFfn = Math.max(1, (input.activeParamsB * 1e9 - embedParams) / numLayers - attnPerLayer);
      const ratio = totalFfn / activeFfn;
      numExperts = Math.max(
        topK * 2,
        Math.min(1024, roundUpToMultiple(ratio * (topK + numShared) - numShared, 8, 16)),
      );
    } else {
      numExperts = 256;
    }
    const clampedTopK = Math.min(numExperts, topK);
    const remainingPerLayer = Math.max(
      0,
      (totalParams - embedParams) / numLayers - attnPerLayer - hiddenSize * numExperts,
    );
    const effectiveExpertUnits = numExperts + numShared;
    const derivedMoeI = roundUpToMultiple(
      remainingPerLayer / Math.max(1, 3 * hiddenSize * effectiveExpertUnits),
      128,
      512,
    );
    rawConfig = {
      model_type: "deepseek_v3",
      architectures: ["DeepseekV3ForCausalLM"],
      hidden_size: hiddenSize,
      num_hidden_layers: numLayers,
      num_attention_heads: numAttentionHeads,
      num_key_value_heads: numAttentionHeads,
      kv_lora_rank: kvLora,
      q_lora_rank: qLora,
      qk_nope_head_dim: qkNope,
      qk_rope_head_dim: qkRope,
      v_head_dim: vDim,
      intermediate_size: roundUpToMultiple(hiddenSize * 2.5, 256, 2048),
      moe_intermediate_size: derivedMoeI,
      n_routed_experts: numExperts,
      num_experts_per_tok: clampedTopK,
      n_shared_experts: numShared,
      first_k_dense_replace: 0,
      vocab_size: vocabSize,
      max_position_embeddings: maxPos,
      tie_word_embeddings: false,
      torch_dtype: "bfloat16",
    };
  } else if (input.archKind === "moe") {
    const topK = Math.max(1, Math.min(64, Math.trunc(input.numExpertsPerTok ?? 8)));
    const qDim = numAttentionHeads * headDim;
    const kvDim = numKvHeads * headDim;
    const attnPerLayer = hiddenSize * (qDim + 2 * kvDim) + qDim * hiddenSize;
    let numExperts: number;
    if (input.numExperts !== undefined) {
      numExperts = Math.max(2, Math.min(1024, Math.trunc(input.numExperts)));
    } else if (
      input.activeParamsB !== undefined &&
      input.activeParamsB > 0 &&
      input.activeParamsB < input.totalParamsB
    ) {
      const totalFfn = Math.max(1, (totalParams - embedParams) / numLayers - attnPerLayer);
      const activeFfn = Math.max(1, (input.activeParamsB * 1e9 - embedParams) / numLayers - attnPerLayer);
      numExperts = Math.max(
        topK * 2,
        Math.min(1024, roundUpToMultiple((totalFfn / activeFfn) * topK, 8, 16)),
      );
    } else {
      numExperts = 128;
    }
    const clampedTopK = Math.min(numExperts, topK);
    const remainingPerLayer = Math.max(
      0,
      (totalParams - embedParams) / numLayers - attnPerLayer - hiddenSize * numExperts,
    );
    const derivedMoeI = roundUpToMultiple(
      remainingPerLayer / Math.max(1, 3 * hiddenSize * numExperts),
      128,
      512,
    );
    rawConfig = {
      model_type: "qwen3_moe",
      architectures: ["Qwen3MoeForCausalLM"],
      hidden_size: hiddenSize,
      num_hidden_layers: numLayers,
      num_attention_heads: numAttentionHeads,
      num_key_value_heads: numKvHeads,
      head_dim: headDim,
      intermediate_size: derivedMoeI * 4,
      moe_intermediate_size: derivedMoeI,
      num_experts: numExperts,
      num_experts_per_tok: clampedTopK,
      decoder_sparse_step: 1,
      mlp_only_layers: [],
      vocab_size: vocabSize,
      max_position_embeddings: maxPos,
      tie_word_embeddings: false,
      torch_dtype: "bfloat16",
    };
  } else if (input.archKind === "hybrid-kda") {
    const qDim = numAttentionHeads * headDim;
    const kvDim = numKvHeads * headDim;
    const attnPerLayer = hiddenSize * (qDim + 2 * kvDim) + qDim * hiddenSize;
    const remainingPerLayer = Math.max(0, (totalParams - embedParams) / numLayers - attnPerLayer);
    const derivedI = roundUpToMultiple(remainingPerLayer / Math.max(1, 3 * hiddenSize), 256, 1024);
    rawConfig = {
      model_type: "kimi_linear",
      architectures: ["KimiLinearForCausalLM"],
      hidden_size: hiddenSize,
      num_hidden_layers: numLayers,
      num_attention_heads: numAttentionHeads,
      num_key_value_heads: numKvHeads,
      head_dim: headDim,
      intermediate_size: derivedI,
      linear_kda: true,
      linear_num_key_heads: numAttentionHeads,
      linear_num_value_heads: numAttentionHeads,
      linear_key_head_dim: headDim,
      linear_value_head_dim: headDim,
      linear_conv_kernel_dim: 4,
      layer_types: ["linear_kda", "linear_kda", "linear_kda", "full_attention"],
      vocab_size: vocabSize,
      max_position_embeddings: maxPos,
      tie_word_embeddings: false,
      torch_dtype: "bfloat16",
    };
  } else {
    const qDim = numAttentionHeads * headDim;
    const kvDim = numKvHeads * headDim;
    const attnPerLayer = hiddenSize * (qDim + 2 * kvDim) + qDim * hiddenSize;
    const remainingPerLayer = Math.max(0, (totalParams - embedParams) / numLayers - attnPerLayer);
    const derivedI = roundUpToMultiple(remainingPerLayer / Math.max(1, 3 * hiddenSize), 256, 1024);
    rawConfig = {
      model_type: "qwen3",
      architectures: ["Qwen3ForCausalLM"],
      hidden_size: hiddenSize,
      num_hidden_layers: numLayers,
      num_attention_heads: numAttentionHeads,
      num_key_value_heads: numKvHeads,
      head_dim: headDim,
      intermediate_size: derivedI,
      vocab_size: vocabSize,
      max_position_embeddings: maxPos,
      tie_word_embeddings: false,
      torch_dtype: "bfloat16",
    };
  }

  const spec = parseHfConfig(rawConfig, {
    id: `skeleton-${input.archKind}`,
    name: displayName,
  });
  const compactConfigJson = JSON.stringify(extractStructuralHfConfig(rawConfig));

  return {
    tier: "quick-skeleton",
    spec,
    displayName,
    confidence: "skeleton-estimate",
    compactConfigJson,
    skeleton: input,
    ...(cliModelHint ? { cliModelHint } : {}),
    needsWeightConfirmation: true,
  };
}

/**
 * 根据模型名提示自动尝试 L1 预设解析；未命中则返回 null，由 UI 展示 L2 config.json 补齐槽或 L3 骨架估算。
 */
export function tryResolveModelFromHint(modelHint: string | null | undefined): ResolvedModelSource | null {
  const presetId = matchExtendedPresetId(modelHint);
  if (!presetId) return null;
  return resolveModelFromPreset(presetId, modelHint ?? undefined);
}
