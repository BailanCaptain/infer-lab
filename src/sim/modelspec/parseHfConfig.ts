/**
 * HuggingFace config.json → ModelSpec。
 * 首批支持：qwen3 / qwen3_moe（以及结构相同的 qwen2 / llama）。
 * 未支持的 model_type 抛出带说明的错误；已支持类型中未使用的字段记录到 unrecognized。
 *
 * 字段语义来源 [S]：
 * - transformers Qwen3Config / Qwen3MoeConfig 文档与 modeling_qwen3*.py
 *   https://huggingface.co/docs/transformers/model_doc/qwen3
 *   https://huggingface.co/docs/transformers/model_doc/qwen3_moe
 */
import {
  type AttentionSpec,
  type BundledDsparkSpec,
  DTYPE_BYTES,
  type Dtype,
  type EngramSpec,
  type LayerSpec,
  type MlpSpec,
  type ModelSpec,
} from "./types";

type Json = Record<string, unknown>;

export class UnsupportedModelError extends Error {
  constructor(
    public readonly modelType: string,
    public readonly architectures: string[],
  ) {
    super(
      `暂不支持的 model_type：${modelType}（${architectures.join(", ")}）。当前支持 qwen3 / qwen3_moe / qwen2 / llama / mistral / mixtral / deepseek_v2 / deepseek_v3 / deepseek_v4 / glm4_moe_lite / kimi_linear / qwen3_next 等架构。`,
    );
  }
}

const SUPPORTED_DENSE = new Set(["qwen3", "qwen2", "llama", "mistral", "gemma2", "gemma", "internlm2", "yi"]);

const SUPPORTED_MOE = new Set(["qwen3_moe", "qwen2_moe", "mixtral"]);

const SUPPORTED_MLA = new Set(["deepseek_v2", "deepseek_v3", "deepseek_v4", "deepseek_v41", "glm4_moe_lite"]);

const SUPPORTED_KDA = new Set(["kimi_linear", "qwen3_next", "linear_kda", "kda", "bailing_moe_v3"]);

const SUPPORTED_DRAFT = new Set([
  "qwen3_dspark",
  "qwen3_dflash",
  "dspark",
  "dflash",
  "dflash2",
  "eagle",
  "eagle3",
  "llama_eagle",
  "llama_eagle3",
  "glm5_dspark",
  "deepseek_v41_dspark",
]);

const SUPPORTED = new Set([
  ...SUPPORTED_DENSE,
  ...SUPPORTED_MOE,
  ...SUPPORTED_MLA,
  ...SUPPORTED_KDA,
  ...SUPPORTED_DRAFT,
]);

function isTruthyFlag(v: unknown): boolean {
  if (v === undefined || v === null || v === false) return false;
  if (typeof v === "number") return v > 0;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    return s.length > 0 && s !== "false" && s !== "none" && s !== "0";
  }
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v as Record<string, unknown>).length > 0;
  return true;
}

function isLinearLayerTypeName(name: unknown): boolean {
  return typeof name === "string" && /(linear|kda|gdn|deltanet)/i.test(name);
}

function parseElemBytes(raw: unknown, fallback: number): number {
  if (typeof raw !== "string") return fallback;
  const s = raw.trim().toLowerCase();
  if (s === "int8" || s === "fp8" || s === "float8" || s === "e4m3" || s === "uint8" || s === "c8") return 1;
  if (s === "bfloat16" || s === "bf16" || s === "float16" || s === "fp16") return 2;
  if (s === "float32" || s === "fp32") return 4;
  return fallback;
}

function isPlainJsonObject(v: unknown): v is Json {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/** 有些多模态 config 把语言模型放在 text_config 里，并在顶层携带 vision_config / visual / vision_tower */
function unwrapTextConfig(raw: Json): { cfg: Json; nested: boolean; visionConfigOmitted: boolean } {
  const visionConfigOmitted =
    isPlainJsonObject(raw.vision_config) ||
    isPlainJsonObject(raw.visual) ||
    isPlainJsonObject(raw.vision_tower);
  const tc = raw.text_config;
  if (isPlainJsonObject(tc)) return { cfg: tc, nested: true, visionConfigOmitted };
  return { cfg: raw, nested: false, visionConfigOmitted };
}

function parseOptionalBoolValue(v: unknown): boolean | undefined {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "true" || s === "1") return true;
    if (s === "false" || s === "0") return false;
  }
  return undefined;
}

function extractBundledDsparkObject(cfg: Json, root: Json): Json | null {
  const direct = [cfg.dspark_config, cfg.dspark, root.dspark_config, root.dspark];
  for (const candidate of direct) {
    if (isPlainJsonObject(candidate)) return candidate;
  }
  for (const draftCandidate of [cfg.draft_config, root.draft_config]) {
    if (!isPlainJsonObject(draftCandidate)) continue;
    const method =
      typeof draftCandidate.method === "string" ? draftCandidate.method.trim().toLowerCase() : "";
    const hasDsparkMarker =
      method === "dspark" ||
      "markov_rank" in draftCandidate ||
      "enable_markov_head" in draftCandidate ||
      "enable_confidence_head" in draftCandidate ||
      "dspark_markov_rank" in draftCandidate;
    if (hasDsparkMarker) return draftCandidate;
  }
  return null;
}

export const HF_CONFIG_LIMITS = {
  num_hidden_layers: [1, 512] as const,
  vocab_size: [1, 2_000_000] as const,
  hidden_size: [1, 65_536] as const,
  intermediate_size: [1, 262_144] as const,
  moe_intermediate_size: [1, 262_144] as const,
  num_experts: [1, 4_096] as const,
  num_attention_heads: [1, 512] as const,
  num_key_value_heads: [1, 512] as const,
} as const;

export function assertBoundedInt(value: number, key: string, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`config 字段 ${key} 超出安全整数范围 [${min}, ${max}]（收到 ${String(value)}）`);
  }
  return value;
}

function parseStrictIntArray(
  rawVal: unknown,
  key: string,
  min: number,
  max: number,
  opts: { nonEmpty?: boolean; minLength?: number } = {},
): number[] {
  if (!Array.isArray(rawVal)) {
    throw new Error(`config 字段 ${key} 必须是整数数组（收到 ${typeof rawVal}）`);
  }
  if (opts.nonEmpty && rawVal.length === 0) {
    throw new Error(`config 字段 ${key} 不能为空数组`);
  }
  if (opts.minLength !== undefined && rawVal.length < opts.minLength) {
    throw new Error(`config 字段 ${key} 长度不足（至少需要 ${opts.minLength} 项，收到 ${rawVal.length} 项）`);
  }
  return rawVal.map((el, idx) => {
    if (typeof el !== "number" || !Number.isSafeInteger(el) || el < min || el > max) {
      throw new Error(
        `config 字段 ${key}[${idx}] 必须是 [${min}, ${max}] 内的安全整数（收到 ${typeof el}: ${String(el)}）`,
      );
    }
    return el;
  });
}

function num(cfg: Json, key: string, used: Set<string>, fallback?: number): number {
  used.add(key);
  const v = cfg[key];
  if (v === undefined || v === null) {
    if (fallback !== undefined) return fallback;
    throw new Error(`config 缺少数值字段 ${key}`);
  }
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new Error(`config 字段 ${key} 必须是有限数字（收到 ${typeof v}: ${String(v)}）`);
  }
  return v;
}
function bool(cfg: Json, key: string, used: Set<string>, fallback: boolean): boolean {
  used.add(key);
  const v = cfg[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== "boolean") {
    throw new Error(`config 字段 ${key} 必须是布尔值（收到 ${typeof v}）`);
  }
  return v;
}
function str(cfg: Json, key: string, used: Set<string>, fallback: string): string {
  used.add(key);
  const v = cfg[key];
  if (v === undefined || v === null) return fallback;
  if (typeof v !== "string") {
    throw new Error(`config 字段 ${key} 必须是字符串（收到 ${typeof v}）`);
  }
  return v;
}

function parseDtype(s: string): Dtype {
  if (s in DTYPE_BYTES) return s as Dtype;
  return "bfloat16";
}

export interface ParseOptions {
  id?: string;
  name?: string;
  sourceUrl?: string;
}

export function parseHfConfig(raw: unknown, opts: ParseOptions = {}): ModelSpec {
  if (!raw || typeof raw !== "object") throw new Error("config 不是 JSON 对象");
  const root = raw as Json;
  const { cfg, nested, visionConfigOmitted } = unwrapTextConfig(root);
  const isMultimodalTextOnly = nested || visionConfigOmitted;
  const used = new Set<string>();
  if (visionConfigOmitted && !nested) {
    used.add("vision_config");
    used.add("visual");
    used.add("vision_tower");
  }
  const architectures = Array.isArray(root.architectures)
    ? (root.architectures as unknown[]).filter((a): a is string => typeof a === "string")
    : [];
  const modelType = str(cfg, "model_type", used, str(root, "model_type", new Set(), "unknown"));
  const modelTypeLower = modelType.toLowerCase();
  const isGlm5NextArch = modelTypeLower === "glm5_next" || modelTypeLower === "glm5_next_text";

  // Detect Wave 4 architecture flags (MLA / CSA2 / KDA / Engram)
  const hasExplicitMlaRank = cfg.kv_lora_rank !== undefined && cfg.kv_lora_rank !== null;
  const glmMlaNope = cfg.mla_use_nope !== undefined ? cfg.mla_use_nope : (cfg.mla_nope ?? true);
  const hasMlaFlag = isGlm5NextArch
    ? cfg.q_lora_rank !== null ||
      cfg.kv_lora_rank !== null ||
      cfg.qk_nope_head_dim !== null ||
      cfg.qk_rope_head_dim !== null ||
      cfg.v_head_dim !== null ||
      glmMlaNope === true
    : SUPPORTED_MLA.has(modelTypeLower) || hasExplicitMlaRank;
  const hasCsa2Flag = isGlm5NextArch
    ? cfg.index_topk !== undefined && cfg.index_topk !== null
    : isTruthyFlag(cfg.index_topk) ||
      isTruthyFlag(cfg.dsa) ||
      isTruthyFlag(cfg.csa2) ||
      isTruthyFlag(cfg.use_csa2) ||
      isTruthyFlag(cfg.cross_stage_attention) ||
      isTruthyFlag(cfg.uses_sfa_sparse) ||
      modelTypeLower === "deepseek_v4" ||
      modelTypeLower === "deepseek_v41" ||
      modelTypeLower.includes("csa2");
  const rawLayerTypes = Array.isArray(cfg.layer_types) ? (cfg.layer_types as unknown[]) : null;
  const rawLinearAttnCfg =
    cfg.linear_attn_config &&
    typeof cfg.linear_attn_config === "object" &&
    !Array.isArray(cfg.linear_attn_config)
      ? (cfg.linear_attn_config as Json)
      : null;
  const hasKdaFlag = isGlm5NextArch
    ? Boolean(rawLayerTypes?.some((t) => t === "linear_attention"))
    : SUPPORTED_KDA.has(modelTypeLower) ||
      rawLinearAttnCfg !== null ||
      cfg.linear_head_dim !== undefined ||
      cfg.linear_num_heads !== undefined ||
      isTruthyFlag(cfg.kda) ||
      isTruthyFlag(cfg.linear_kda) ||
      isTruthyFlag(cfg.kimi_linear) ||
      isTruthyFlag(cfg.use_kda) ||
      rawLayerTypes?.some(isLinearLayerTypeName) ||
      (typeof cfg.hybrid_override_pattern === "string" &&
        /(linear|kda|gdn)/i.test(cfg.hybrid_override_pattern));
  const hasEngramFlag =
    isTruthyFlag(cfg.use_engram) ||
    isTruthyFlag(cfg.engram) ||
    isTruthyFlag(cfg.engram_layers) ||
    isTruthyFlag(cfg.engram_layer_ids) ||
    isTruthyFlag(cfg.engram_config) ||
    isTruthyFlag(cfg.engram_vocab_size) ||
    modelTypeLower.includes("engram");

  const isWave4Arch = hasMlaFlag || hasCsa2Flag || hasKdaFlag || hasEngramFlag;
  if (!SUPPORTED.has(modelTypeLower) && !isWave4Arch) {
    throw new UnsupportedModelError(modelType, architectures);
  }

  const hidden = assertBoundedInt(
    num(cfg, "hidden_size", used, isGlm5NextArch && cfg.hidden_size === undefined ? 4096 : undefined),
    "hidden_size",
    ...HF_CONFIG_LIMITS.hidden_size,
  );
  const numLayers = assertBoundedInt(
    num(
      cfg,
      "num_hidden_layers",
      used,
      isGlm5NextArch && cfg.num_hidden_layers === undefined ? 45 : undefined,
    ),
    "num_hidden_layers",
    ...HF_CONFIG_LIMITS.num_hidden_layers,
  );
  const numHeads = assertBoundedInt(
    num(
      cfg,
      "num_attention_heads",
      used,
      isGlm5NextArch && cfg.num_attention_heads === undefined ? 64 : undefined,
    ),
    "num_attention_heads",
    ...HF_CONFIG_LIMITS.num_attention_heads,
  );
  const numKvHeadsRaw = assertBoundedInt(
    num(cfg, "num_key_value_heads", used, numHeads),
    "num_key_value_heads",
    ...HF_CONFIG_LIMITS.num_key_value_heads,
  );
  const vocabFallback =
    isGlm5NextArch && cfg.vocab_size === undefined
      ? 154880
      : SUPPORTED_DRAFT.has(modelTypeLower) &&
          cfg.vocab_size === undefined &&
          typeof cfg.draft_vocab_size === "number"
        ? num(cfg, "draft_vocab_size", used)
        : undefined;
  const vocab = assertBoundedInt(
    num(cfg, "vocab_size", used, vocabFallback),
    "vocab_size",
    ...HF_CONFIG_LIMITS.vocab_size,
  );
  const dtypeStr = str(cfg, "torch_dtype", used, str(cfg, "dtype", used, "bfloat16"));
  const dtype = parseDtype(dtypeStr);
  const dtypeBytes = DTYPE_BYTES[dtype];

  const rawExpertKey =
    cfg.n_routed_experts !== undefined && cfg.n_routed_experts !== null
      ? "n_routed_experts"
      : !isGlm5NextArch && cfg.num_experts !== undefined && cfg.num_experts !== null
        ? "num_experts"
        : !isGlm5NextArch && cfg.num_local_experts !== undefined && cfg.num_local_experts !== null
          ? "num_local_experts"
          : undefined;
  const rawExpertVal =
    rawExpertKey !== undefined
      ? num(cfg, rawExpertKey, used)
      : isGlm5NextArch && cfg.n_routed_experts === undefined
        ? 288
        : undefined;
  if (rawExpertVal !== undefined) {
    assertBoundedInt(rawExpertVal, rawExpertKey ?? "n_routed_experts", 0, HF_CONFIG_LIMITS.num_experts[1]);
  }
  const hasRoutedExperts = rawExpertVal !== undefined && rawExpertVal > 0;
  const isMoeType = isGlm5NextArch
    ? cfg.n_routed_experts !== null
    : SUPPORTED_MOE.has(modelTypeLower) || hasRoutedExperts;
  const moeIntermediateRaw =
    cfg.moe_intermediate_size !== undefined && cfg.moe_intermediate_size !== null
      ? assertBoundedInt(
          num(cfg, "moe_intermediate_size", used),
          "moe_intermediate_size",
          ...HF_CONFIG_LIMITS.moe_intermediate_size,
        )
      : isGlm5NextArch && cfg.moe_intermediate_size === undefined
        ? 2048
        : undefined;
  const intermediateFallback = isGlm5NextArch
    ? 12288
    : isMoeType && moeIntermediateRaw !== undefined
      ? moeIntermediateRaw
      : isWave4Arch
        ? Math.round(hidden * 4)
        : undefined;
  const intermediate = assertBoundedInt(
    num(cfg, "intermediate_size", used, intermediateFallback),
    "intermediate_size",
    ...HF_CONFIG_LIMITS.intermediate_size,
  );

  const ropeTheta = num(cfg, "rope_theta", used, 10000);
  if (ropeTheta <= 0) {
    throw new Error(`config 字段 rope_theta 必须为正数（收到 ${String(ropeTheta)}）`);
  }
  const attentionBias = bool(cfg, "attention_bias", used, modelTypeLower === "qwen2");
  const qkNorm = bool(
    cfg,
    "qk_norm",
    used,
    modelTypeLower === "qwen3" ||
      modelTypeLower === "qwen3_moe" ||
      modelTypeLower === "qwen3_next" ||
      modelTypeLower === "qwen3_dspark" ||
      modelTypeLower === "qwen3_dflash",
  );

  // Resolve architecture-specific head dimensions BEFORE validating generic `head_dim`
  // so `head_dim: 0` sentinels (e.g. Glm5Next official config) succeed when MLA/KDA dims are explicit.
  used.add("head_dim");
  used.add("linear_attn_config");
  const rawHeadDimValue = cfg.head_dim;
  const defaultHeadDim = Math.max(1, Math.floor(hidden / numHeads));
  const requireGenericHeadDim = (): number => {
    if (rawHeadDimValue === undefined || rawHeadDimValue === null) {
      return assertBoundedInt(defaultHeadDim, "head_dim", 1, 8192);
    }
    if (typeof rawHeadDimValue !== "number") {
      throw new Error("config 缺少数值字段 head_dim");
    }
    return assertBoundedInt(rawHeadDimValue, "head_dim", 1, 8192);
  };
  if (rawHeadDimValue !== undefined && rawHeadDimValue !== null) {
    if (typeof rawHeadDimValue !== "number") {
      throw new Error("config 缺少数值字段 head_dim");
    }
    // Reject negative / float / >8192 immediately; allow 0 sentinel only if arch dims cover all layers
    assertBoundedInt(rawHeadDimValue, "head_dim", 0, 8192);
  }

  let fullAttention: AttentionSpec;
  if (hasMlaFlag || hasCsa2Flag) {
    const kvLoraRank = hasMlaFlag
      ? assertBoundedInt(num(cfg, "kv_lora_rank", used, 512), "kv_lora_rank", 1, 65_536)
      : undefined;
    const qLoraRankRaw = cfg.q_lora_rank;
    used.add("q_lora_rank");
    const qLoraRank =
      qLoraRankRaw === undefined
        ? isGlm5NextArch
          ? 1536
          : undefined
        : qLoraRankRaw === null
          ? undefined
          : assertBoundedInt(num(cfg, "q_lora_rank", used), "q_lora_rank", 1, 65_536);
    const qkRopeHeadDim = hasMlaFlag
      ? assertBoundedInt(
          num(cfg, "qk_rope_head_dim", used, isGlm5NextArch ? 0 : 64),
          "qk_rope_head_dim",
          0,
          8192,
        )
      : undefined;
    const qkNopeHeadDim = hasMlaFlag
      ? assertBoundedInt(
          num(cfg, "qk_nope_head_dim", used, isGlm5NextArch ? 256 : 128),
          "qk_nope_head_dim",
          1,
          8192,
        )
      : undefined;
    const vHeadDim = hasMlaFlag
      ? assertBoundedInt(num(cfg, "v_head_dim", used, isGlm5NextArch ? 256 : 128), "v_head_dim", 1, 8192)
      : undefined;

    const sparseTopK = hasCsa2Flag
      ? assertBoundedInt(num(cfg, "index_topk", used, 2048), "index_topk", isGlm5NextArch ? 0 : 1, 1_048_576)
      : undefined;
    const indexHeadDim = hasCsa2Flag
      ? assertBoundedInt(num(cfg, "index_head_dim", used, 128), "index_head_dim", 1, 8192)
      : undefined;
    const indexNumHeads = hasCsa2Flag
      ? assertBoundedInt(
          cfg.index_n_heads !== undefined && cfg.index_n_heads !== null
            ? num(cfg, "index_n_heads", used)
            : num(cfg, "index_num_heads", used, 64),
          "index_n_heads",
          1,
          4096,
        )
      : undefined;
    used.add("index_n_heads");
    used.add("index_num_heads");
    used.add("index_kpool");
    used.add("index_kpool_compress");
    const isGlm5Next = modelTypeLower === "glm5_next" || modelTypeLower === "glm5_next_text";
    const indexKpoolRaw =
      hasCsa2Flag && cfg.index_kpool !== undefined && cfg.index_kpool !== null
        ? assertBoundedInt(num(cfg, "index_kpool", used), "index_kpool", 1, 1024)
        : hasCsa2Flag && isGlm5Next && cfg.index_kpool === undefined
          ? 4
          : undefined;
    const rawKpoolCompress = cfg.index_kpool_compress;
    if (
      rawKpoolCompress !== undefined &&
      rawKpoolCompress !== null &&
      typeof rawKpoolCompress !== "boolean"
    ) {
      throw new Error(`config 字段 index_kpool_compress 必须是布尔值（收到 ${typeof rawKpoolCompress}）`);
    }
    const indexKpoolCompress =
      indexKpoolRaw !== undefined
        ? rawKpoolCompress === undefined
          ? true
          : rawKpoolCompress === true
        : false;
    const indexKpool = indexKpoolRaw !== undefined && indexKpoolCompress ? indexKpoolRaw : undefined;
    used.add("indexer_kv_dtype");
    used.add("indexer_cache_dtype");
    used.add("indexer_quant");
    used.add("use_indexer_quant");
    used.add("lightning_indexer_quant");
    used.add("enable_indexer_quant");
    const rawIndexerDtype = cfg.indexer_kv_dtype ?? cfg.indexer_cache_dtype;
    const indexerKvDtype =
      hasCsa2Flag && typeof rawIndexerDtype === "string" && rawIndexerDtype.trim().length > 0
        ? rawIndexerDtype.trim().toLowerCase()
        : undefined;
    const rawIndexerQuant =
      cfg.lightning_indexer_quant ?? cfg.indexer_quant ?? cfg.use_indexer_quant ?? cfg.enable_indexer_quant;
    const parsedIndexerQuant =
      typeof rawIndexerQuant === "boolean"
        ? rawIndexerQuant
        : typeof rawIndexerQuant === "number"
          ? rawIndexerQuant !== 0
          : typeof rawIndexerQuant === "string"
            ? rawIndexerQuant.trim().toLowerCase() === "true" || rawIndexerQuant.trim() === "1"
            : undefined;
    const defaultIndexerFloatBytes = dtypeBytes >= 2 ? dtypeBytes : 2;
    const indexerKvElemBytes = hasCsa2Flag
      ? indexerKvDtype !== undefined
        ? parseElemBytes(indexerKvDtype, defaultIndexerFloatBytes)
        : parsedIndexerQuant === true
          ? 1
          : defaultIndexerFloatBytes
      : undefined;
    const indexerQuantEnabled = hasCsa2Flag
      ? parsedIndexerQuant !== undefined
        ? parsedIndexerQuant
        : (indexerKvElemBytes ?? defaultIndexerFloatBytes) <= 1
      : undefined;

    const headDim = hasMlaFlag ? (qkNopeHeadDim ?? 128) + (qkRopeHeadDim ?? 64) : requireGenericHeadDim();
    const effectiveKvHeads = hasMlaFlag ? 1 : numKvHeadsRaw;

    fullAttention = {
      kind: hasCsa2Flag ? "dsa" : "mla",
      numHeads,
      numKvHeads: effectiveKvHeads,
      headDim,
      qkNorm,
      bias: attentionBias,
      ropeTheta,
      ...(qLoraRank !== undefined ? { qLoraRank } : {}),
      ...(kvLoraRank !== undefined ? { kvLoraRank } : {}),
      ...(qkRopeHeadDim !== undefined ? { qkRopeHeadDim } : {}),
      ...(qkNopeHeadDim !== undefined ? { qkNopeHeadDim } : {}),
      ...(vHeadDim !== undefined ? { vHeadDim } : {}),
      ...(sparseTopK !== undefined ? { sparseTopK } : {}),
      ...(indexHeadDim !== undefined ? { indexHeadDim } : {}),
      ...(indexNumHeads !== undefined ? { indexNumHeads } : {}),
      ...(indexerKvDtype !== undefined ? { indexerKvDtype } : {}),
      ...(indexerKvElemBytes !== undefined ? { indexerKvElemBytes } : {}),
      ...(indexerQuantEnabled !== undefined ? { indexerQuantEnabled } : {}),
      ...(indexKpool !== undefined ? { indexKpool } : {}),
    };
  } else {
    if (numHeads % numKvHeadsRaw !== 0) {
      throw new Error(
        `config 字段 num_attention_heads (${numHeads}) 必须能被 num_key_value_heads (${numKvHeadsRaw}) 整除`,
      );
    }
    const nonMlaHeadDim = rawHeadDimValue === 0 && hasKdaFlag ? defaultHeadDim : requireGenericHeadDim();
    fullAttention = {
      kind: numKvHeadsRaw === numHeads ? "mha" : numKvHeadsRaw === 1 ? "mqa" : "gqa",
      numHeads,
      numKvHeads: numKvHeadsRaw,
      headDim: nonMlaHeadDim,
      qkNorm,
      bias: attentionBias,
      ropeTheta,
    };
  }

  // Resolve GLM-5.3 KDA parameters (config.py#L66-L70, L108-L114: flattened linear_* folded with non-empty linear_attn_config)
  const hasNonEmptyLinearCfg = rawLinearAttnCfg !== null && Object.keys(rawLinearAttnCfg).length > 0;
  const rawGlmLinearHeadDim =
    hasNonEmptyLinearCfg && "head_dim" in rawLinearAttnCfg && rawLinearAttnCfg.head_dim !== undefined
      ? rawLinearAttnCfg.head_dim
      : cfg.linear_head_dim !== undefined
        ? cfg.linear_head_dim
        : 128;
  const rawGlmLinearNumHeads =
    hasNonEmptyLinearCfg && "num_heads" in rawLinearAttnCfg && rawLinearAttnCfg.num_heads !== undefined
      ? rawLinearAttnCfg.num_heads
      : cfg.linear_num_heads !== undefined
        ? cfg.linear_num_heads
        : 64;
  const rawGlmLinearConvDim =
    hasNonEmptyLinearCfg &&
    "short_conv_kernel_size" in rawLinearAttnCfg &&
    rawLinearAttnCfg.short_conv_kernel_size !== undefined
      ? rawLinearAttnCfg.short_conv_kernel_size
      : cfg.linear_conv_kernel_dim !== undefined
        ? cfg.linear_conv_kernel_dim
        : 4;
  const rawGlmLinearLowerBound =
    hasNonEmptyLinearCfg &&
    "gate_lower_bound" in rawLinearAttnCfg &&
    rawLinearAttnCfg.gate_lower_bound !== undefined
      ? rawLinearAttnCfg.gate_lower_bound
      : cfg.linear_lower_bound !== undefined
        ? cfg.linear_lower_bound
        : -5.0;
  used.add("linear_head_dim");
  used.add("linear_num_heads");
  used.add("linear_lower_bound");

  // Build linear/KDA attention spec when hybrid or pure linear
  let linearAttention: AttentionSpec | null = null;
  if (hasKdaFlag) {
    if (isGlm5NextArch) {
      const safeGlmHeads =
        typeof rawGlmLinearNumHeads === "number" &&
        Number.isSafeInteger(rawGlmLinearNumHeads) &&
        rawGlmLinearNumHeads >= 1 &&
        rawGlmLinearNumHeads <= 65536
          ? rawGlmLinearNumHeads
          : 64;
      const safeGlmHeadDim =
        typeof rawGlmLinearHeadDim === "number" &&
        Number.isSafeInteger(rawGlmLinearHeadDim) &&
        rawGlmLinearHeadDim >= 1 &&
        rawGlmLinearHeadDim <= 8192
          ? rawGlmLinearHeadDim
          : 128;
      const safeGlmConvDim =
        typeof rawGlmLinearConvDim === "number" &&
        Number.isSafeInteger(rawGlmLinearConvDim) &&
        rawGlmLinearConvDim >= 1 &&
        rawGlmLinearConvDim <= 256
          ? rawGlmLinearConvDim
          : 4;
      used.add("linear_conv_kernel_dim");
      linearAttention = {
        kind: "linear_kda",
        numHeads: safeGlmHeads,
        numKvHeads: safeGlmHeads,
        headDim: safeGlmHeadDim,
        qkNorm: false,
        bias: attentionBias,
        ropeTheta,
        linearNumKeyHeads: safeGlmHeads,
        linearNumValueHeads: safeGlmHeads,
        linearKeyHeadDim: safeGlmHeadDim,
        linearValueHeadDim: safeGlmHeadDim,
        linearConvKernelDim: safeGlmConvDim,
        linearStateDtypeBytes: 4,
        linearConvDtypeBytes: dtypeBytes,
      };
    } else {
      const linCfgHeads =
        rawLinearAttnCfg?.num_heads !== undefined && rawLinearAttnCfg?.num_heads !== null
          ? num(rawLinearAttnCfg, "num_heads", new Set())
          : cfg.linear_num_heads !== undefined && cfg.linear_num_heads !== null
            ? num(cfg, "linear_num_heads", used)
            : undefined;
      const linCfgHeadDim =
        rawLinearAttnCfg?.head_dim !== undefined && rawLinearAttnCfg?.head_dim !== null
          ? num(rawLinearAttnCfg, "head_dim", new Set())
          : cfg.linear_head_dim !== undefined && cfg.linear_head_dim !== null
            ? num(cfg, "linear_head_dim", used)
            : undefined;
      const linCfgConv =
        rawLinearAttnCfg?.short_conv_kernel_size !== undefined &&
        rawLinearAttnCfg?.short_conv_kernel_size !== null
          ? num(rawLinearAttnCfg, "short_conv_kernel_size", new Set())
          : undefined;
      const linearNumKeyHeads = assertBoundedInt(
        cfg.linear_num_key_heads !== undefined && cfg.linear_num_key_heads !== null
          ? num(cfg, "linear_num_key_heads", used)
          : cfg.num_k_heads !== undefined && cfg.num_k_heads !== null
            ? num(cfg, "num_k_heads", used)
            : (linCfgHeads ?? numHeads),
        "linear_num_key_heads",
        1,
        4096,
      );
      const linearNumValueHeads = assertBoundedInt(
        cfg.linear_num_value_heads !== undefined && cfg.linear_num_value_heads !== null
          ? num(cfg, "linear_num_value_heads", used)
          : cfg.num_v_heads !== undefined && cfg.num_v_heads !== null
            ? num(cfg, "num_v_heads", used)
            : (linCfgHeads ?? numHeads),
        "linear_num_value_heads",
        1,
        4096,
      );
      const linearKeyHeadDim = assertBoundedInt(
        cfg.linear_key_head_dim !== undefined && cfg.linear_key_head_dim !== null
          ? num(cfg, "linear_key_head_dim", used)
          : cfg.head_k_dim !== undefined && cfg.head_k_dim !== null
            ? num(cfg, "head_k_dim", used)
            : (linCfgHeadDim ?? requireGenericHeadDim()),
        "linear_key_head_dim",
        1,
        8192,
      );
      const linearValueHeadDim = assertBoundedInt(
        cfg.linear_value_head_dim !== undefined && cfg.linear_value_head_dim !== null
          ? num(cfg, "linear_value_head_dim", used)
          : cfg.head_v_dim !== undefined && cfg.head_v_dim !== null
            ? num(cfg, "head_v_dim", used)
            : (linCfgHeadDim ?? requireGenericHeadDim()),
        "linear_value_head_dim",
        1,
        8192,
      );
      const linearConvKernelDim = assertBoundedInt(
        linCfgConv !== undefined
          ? linCfgConv
          : cfg.linear_conv_kernel_dim !== undefined && cfg.linear_conv_kernel_dim !== null
            ? num(cfg, "linear_conv_kernel_dim", used)
            : num(cfg, "conv_kernel_size", used, 4),
        "linear_conv_kernel_dim",
        1,
        256,
      );
      used.add("linear_num_key_heads");
      used.add("linear_num_value_heads");
      used.add("linear_key_head_dim");
      used.add("linear_value_head_dim");
      used.add("num_k_heads");
      used.add("num_v_heads");
      used.add("head_k_dim");
      used.add("head_v_dim");
      used.add("linear_conv_kernel_dim");
      used.add("conv_kernel_size");
      used.add("linear_state_dtype");
      used.add("mamba_ssm_cache_dtype");
      const linearStateDtypeBytes = parseElemBytes(cfg.linear_state_dtype ?? cfg.mamba_ssm_cache_dtype, 4);

      linearAttention = {
        kind: "linear_kda",
        numHeads: linearNumValueHeads,
        numKvHeads: linearNumKeyHeads,
        headDim: linearValueHeadDim,
        qkNorm: false,
        bias: attentionBias,
        ropeTheta,
        linearNumKeyHeads,
        linearNumValueHeads,
        linearKeyHeadDim,
        linearValueHeadDim,
        linearConvKernelDim,
        linearStateDtypeBytes,
        linearConvDtypeBytes: dtypeBytes,
      };
    }
  }

  const hasExplicitFullAttnInterval =
    cfg.full_attention_interval !== undefined && cfg.full_attention_interval !== null;
  const fullAttnInterval = hasExplicitFullAttnInterval
    ? assertBoundedInt(num(cfg, "full_attention_interval", used), "full_attention_interval", 0, 512)
    : num(cfg, "full_attention_interval", used, 4);
  used.add("layer_types");
  used.add("hybrid_override_pattern");
  const rawOverrideTokens =
    typeof cfg.hybrid_override_pattern === "string" && cfg.hybrid_override_pattern.trim().length > 0
      ? (() => {
          const pat = cfg.hybrid_override_pattern.trim();
          return pat.includes(",") || /\s/.test(pat) ? pat.split(/[\s,]+/).filter(Boolean) : Array.from(pat);
        })()
      : null;
  const isAllLinear = bool(cfg, "all_linear", used, false) || fullAttnInterval === 0;

  if (cfg.layer_types !== undefined && cfg.layer_types !== null) {
    if (
      !Array.isArray(cfg.layer_types) ||
      (!isGlm5NextArch && cfg.layer_types.length === 0) ||
      cfg.layer_types.some((t) => typeof t !== "string" || t.trim().length === 0)
    ) {
      throw new Error("config 字段 layer_types 必须是非空字符串数组");
    }
  }
  if (cfg.index_source_layer_ids !== undefined && cfg.index_source_layer_ids !== null) {
    parseStrictIntArray(cfg.index_source_layer_ids, "index_source_layer_ids", 0, numLayers - 1, {
      nonEmpty: true,
    });
  }

  // DeepSeek-V4.1 CED/YOCO cross-layer shared KV topology (kv_source_layer_ids + compress_ratios)
  const rawKvSources =
    cfg.kv_source_layer_ids !== undefined && cfg.kv_source_layer_ids !== null
      ? parseStrictIntArray(cfg.kv_source_layer_ids, "kv_source_layer_ids", 0, numLayers - 1, {
          nonEmpty: true,
        })
      : modelTypeLower === "deepseek_v41" && numLayers === 40
        ? [2, 8, 14, 20]
        : null;
  const cedKvSources =
    rawKvSources && rawKvSources.length > 0 ? Array.from(new Set(rawKvSources)).sort((a, b) => a - b) : null;
  const cedKvSourceSet = cedKvSources ? new Set(cedKvSources) : null;
  const validatedCompressRatios =
    cfg.compress_ratios !== undefined && cfg.compress_ratios !== null
      ? parseStrictIntArray(cfg.compress_ratios, "compress_ratios", 0, 4096, { minLength: numLayers })
      : null;
  const cedRatios = cedKvSources
    ? Array.from({ length: numLayers }, (_, idx) => {
        if (validatedCompressRatios && idx < validatedCompressRatios.length) {
          return validatedCompressRatios[idx]!;
        }
        if (idx < cedKvSources[0]!) return 0;
        const lastComp2 = cedKvSources.length >= 4 ? cedKvSources[cedKvSources.length - 1]! : numLayers;
        return idx < lastComp2 ? 2 : 1;
      })
    : null;
  const cedCandidateSource =
    cedKvSources !== null
      ? cfg.candidate_source_layer_id !== undefined && cfg.candidate_source_layer_id !== null
        ? assertBoundedInt(
            num(cfg, "candidate_source_layer_id", used),
            "candidate_source_layer_id",
            0,
            numLayers - 1,
          )
        : cedKvSources[cedKvSources.length - 1]!
      : undefined;
  const cedSlidingWindow =
    cedKvSources !== null
      ? cfg.sliding_window !== undefined && cfg.sliding_window !== null
        ? assertBoundedInt(num(cfg, "sliding_window", used), "sliding_window", 1, 1_048_576)
        : 128
      : undefined;
  const cedKvHeadDim =
    cedKvSources !== null
      ? typeof rawHeadDimValue === "number" && rawHeadDimValue > 0
        ? rawHeadDimValue
        : (fullAttention.kvLoraRank ?? 512)
      : undefined;

  if (cfg.mlp_layer_types !== undefined && cfg.mlp_layer_types !== null) {
    if (
      !Array.isArray(cfg.mlp_layer_types) ||
      (!isGlm5NextArch && cfg.mlp_layer_types.length === 0) ||
      cfg.mlp_layer_types.some(
        (t) =>
          typeof t !== "string" ||
          (!isGlm5NextArch && !["dense", "sparse", "moe", "mlp"].includes(t.trim().toLowerCase())),
      )
    ) {
      throw new Error('config 字段 mlp_layer_types 必须是由 "dense" / "sparse" 组成的非空字符串数组');
    }
  }
  const rawGlmMlpLayerTypes =
    isGlm5NextArch && Array.isArray(cfg.mlp_layer_types) ? (cfg.mlp_layer_types as string[]) : null;
  const rawMlpLayerTypes =
    !isGlm5NextArch && Array.isArray(cfg.mlp_layer_types)
      ? (cfg.mlp_layer_types as string[]).map((t) => t.trim().toLowerCase())
      : null;

  const baseAttentionForLayer = (layerIdx: number): AttentionSpec => {
    if (!linearAttention) return fullAttention;
    if (isGlm5NextArch) {
      // vllm_ascend/models/glm5next/config.py#L240-L245: is_kda_layer checks layer_idx < len(layer_types) without modulo wrap
      return rawLayerTypes !== null &&
        layerIdx < rawLayerTypes.length &&
        rawLayerTypes[layerIdx] === "linear_attention"
        ? linearAttention
        : fullAttention;
    }
    if (rawLayerTypes && rawLayerTypes.length > 0) {
      const entry = rawLayerTypes[layerIdx % rawLayerTypes.length];
      return isLinearLayerTypeName(entry) ? linearAttention : fullAttention;
    }
    if (rawOverrideTokens && rawOverrideTokens.length > 0) {
      const tok = rawOverrideTokens[layerIdx % rawOverrideTokens.length]!.toLowerCase();
      return tok === "m" || tok === "l" || isLinearLayerTypeName(tok) ? linearAttention : fullAttention;
    }
    if (isAllLinear) return linearAttention;
    return (layerIdx + 1) % fullAttnInterval === 0 ? fullAttention : linearAttention;
  };
  const attentionForLayer = (layerIdx: number): AttentionSpec => {
    const base = baseAttentionForLayer(layerIdx);
    if (!cedKvSources || !cedKvSourceSet || !cedRatios || base.kind === "linear_kda") return base;
    const ratio = cedRatios[layerIdx] ?? 1;
    let srcLayer: number | undefined;
    if (ratio > 0) {
      for (let s = cedKvSources.length - 1; s >= 0; s -= 1) {
        if (cedKvSources[s]! <= layerIdx) {
          srcLayer = cedKvSources[s]!;
          break;
        }
      }
    }
    return {
      ...base,
      isKvSource: cedKvSourceSet.has(layerIdx),
      kvCompressRatio: ratio,
      ...(srcLayer !== undefined ? { kvSourceLayer: srcLayer } : {}),
      ...(cedCandidateSource === layerIdx ? { isCandidateSource: true } : {}),
      ...(cedKvHeadDim !== undefined ? { kvHeadDim: cedKvHeadDim } : {}),
      ...(cedSlidingWindow !== undefined ? { slidingWindow: cedSlidingWindow } : {}),
    };
  };
  // If `head_dim: 0` was passed without MLA and at least one layer resolves to fullAttention, reject it
  if (rawHeadDimValue === 0 && !hasMlaFlag) {
    const anyFullAttnLayer = Array.from({ length: numLayers }, (_, i) => attentionForLayer(i)).some(
      (a) => a.kind !== "linear_kda",
    );
    if (anyFullAttnLayer) {
      requireGenericHeadDim();
    }
  }

  const act = str(cfg, "hidden_act", used, str(cfg, "hidden_activation", used, "silu"));

  // MLP：支持 qwen3_moe / qwen2_moe / mixtral / deepseek_v2/v3/v4 MoE（含 first_k_dense_replace / n_routed_experts / n_shared_experts）
  let layers: LayerSpec[];
  let glmMoeExpertCountRaw: number | undefined;
  let glmMoeTopKRaw: unknown;
  if (isMoeType) {
    const expertKey =
      cfg.n_routed_experts !== undefined && cfg.n_routed_experts !== null
        ? "n_routed_experts"
        : !isGlm5NextArch && cfg.num_experts !== undefined && cfg.num_experts !== null
          ? "num_experts"
          : !isGlm5NextArch && cfg.num_local_experts !== undefined && cfg.num_local_experts !== null
            ? "num_local_experts"
            : "n_routed_experts";
    const parsedExperts = assertBoundedInt(
      num(cfg, expertKey, used, isGlm5NextArch && cfg.n_routed_experts === undefined ? 288 : undefined),
      expertKey,
      isGlm5NextArch ? 0 : HF_CONFIG_LIMITS.num_experts[0],
      HF_CONFIG_LIMITS.num_experts[1],
    );
    glmMoeExpertCountRaw = parsedExperts;
    const numExperts = isGlm5NextArch ? Math.max(1, parsedExperts) : parsedExperts;
    used.add("n_routed_experts");
    used.add("num_experts");
    used.add("num_local_experts");
    used.add("num_selected_experts");
    used.add("num_experts_per_token");
    used.add("num_experts_per_tok");
    glmMoeTopKRaw =
      "num_experts_per_tok" in cfg && cfg.num_experts_per_tok !== undefined
        ? cfg.num_experts_per_tok
        : cfg.num_experts_per_token !== undefined
          ? cfg.num_experts_per_token
          : 7;
    const topK = isGlm5NextArch
      ? typeof glmMoeTopKRaw === "number" && Number.isSafeInteger(glmMoeTopKRaw) && glmMoeTopKRaw >= 1
        ? Math.min(numExperts, glmMoeTopKRaw)
        : Math.min(numExperts, 7)
      : assertBoundedInt(
          cfg.num_experts_per_tok !== undefined && cfg.num_experts_per_tok !== null
            ? num(cfg, "num_experts_per_tok", used)
            : cfg.num_experts_per_token !== undefined && cfg.num_experts_per_token !== null
              ? num(cfg, "num_experts_per_token", used)
              : num(cfg, "num_selected_experts", used, Math.min(8, numExperts)),
          "num_experts_per_tok",
          1,
          numExperts,
        );
    const moeIntermediate = assertBoundedInt(
      num(
        cfg,
        "moe_intermediate_size",
        used,
        modelTypeLower === "mixtral" ? intermediate : isGlm5NextArch ? 2048 : undefined,
      ),
      "moe_intermediate_size",
      ...HF_CONFIG_LIMITS.moe_intermediate_size,
    );
    const sharedIntermediateRaw = assertBoundedInt(
      num(cfg, "shared_expert_intermediate_size", used, 0),
      "shared_expert_intermediate_size",
      0,
      HF_CONFIG_LIMITS.intermediate_size[1],
    );
    const numSharedRaw = assertBoundedInt(
      !isGlm5NextArch && cfg.num_shared_experts !== undefined && cfg.num_shared_experts !== null
        ? num(cfg, "num_shared_experts", used)
        : cfg.n_shared_experts !== undefined && cfg.n_shared_experts !== null
          ? num(cfg, "n_shared_experts", used)
          : isGlm5NextArch && cfg.n_shared_experts === undefined
            ? 1
            : sharedIntermediateRaw > 0
              ? 1
              : 0,
      "num_shared_experts",
      0,
      1024,
    );
    used.add("num_shared_experts");
    used.add("n_shared_experts");
    const numSharedExperts = Math.max(0, numSharedRaw);
    const sharedIntermediate =
      numSharedExperts > 0 ? (sharedIntermediateRaw > 0 ? sharedIntermediateRaw : moeIntermediate) : 0;
    const normTopkProb = bool(cfg, "norm_topk_prob", used, isGlm5NextArch);
    used.add("decoder_sparse_step");
    used.add("moe_layer_freq");
    const hasZeroBasedMoeLayerFreq =
      !isGlm5NextArch &&
      cfg.moe_layer_freq !== undefined &&
      cfg.moe_layer_freq !== null &&
      cfg.decoder_sparse_step === undefined;
    const sparseStep = isGlm5NextArch
      ? 1
      : assertBoundedInt(
          num(cfg, "decoder_sparse_step", used, num(cfg, "moe_layer_freq", used, 1)),
          "decoder_sparse_step",
          1,
          512,
        );
    used.add("first_k_dense_replace");
    const firstKDenseReplace =
      isGlm5NextArch && cfg.first_k_dense_replace === null
        ? 0
        : assertBoundedInt(num(cfg, "first_k_dense_replace", used, 0), "first_k_dense_replace", 0, 512);
    used.add("mlp_only_layers");
    const mlpOnly = new Set(
      !isGlm5NextArch && cfg.mlp_only_layers !== undefined && cfg.mlp_only_layers !== null
        ? parseStrictIntArray(cfg.mlp_only_layers, "mlp_only_layers", 0, numLayers - 1)
        : [],
    );
    const moe: MlpSpec = {
      kind: "moe",
      numExperts,
      topK,
      moeIntermediate,
      numSharedExperts,
      sharedIntermediate,
      normTopkProb,
      act,
    };
    const dense: MlpSpec = { kind: "dense", intermediate, act };
    layers = Array.from({ length: numLayers }, (_, i) => {
      let isMoeLayer: boolean;
      if (isGlm5NextArch) {
        if (rawGlmMlpLayerTypes !== null) {
          const mlpType =
            i < rawGlmMlpLayerTypes.length
              ? rawGlmMlpLayerTypes[i]!
              : rawGlmMlpLayerTypes.length > 0
                ? rawGlmMlpLayerTypes[rawGlmMlpLayerTypes.length - 1]!
                : "sparse";
          isMoeLayer = mlpType === "sparse";
        } else if (cfg.first_k_dense_replace === null) {
          isMoeLayer = true;
        } else {
          isMoeLayer = i >= firstKDenseReplace;
        }
      } else if (rawMlpLayerTypes !== null) {
        const mlpType =
          i < rawMlpLayerTypes.length
            ? rawMlpLayerTypes[i]!
            : rawMlpLayerTypes.length > 0
              ? rawMlpLayerTypes[rawMlpLayerTypes.length - 1]!
              : "sparse";
        isMoeLayer = !mlpOnly.has(i) && numExperts > 0 && (mlpType === "sparse" || mlpType === "moe");
      } else {
        // DeepSeek moe_layer_freq uses 0-based i % freq == 0; Qwen decoder_sparse_step uses (i+1) % step == 0
        isMoeLayer =
          i >= firstKDenseReplace &&
          !mlpOnly.has(i) &&
          numExperts > 0 &&
          (hasZeroBasedMoeLayerFreq ? i % sparseStep === 0 : (i + 1) % sparseStep === 0);
      }
      return {
        index: i,
        attention: attentionForLayer(i),
        mlp: isMoeLayer ? moe : dense,
      };
    });
  } else {
    const dense: MlpSpec = { kind: "dense", intermediate, act };
    layers = Array.from({ length: numLayers }, (_, i) => ({
      index: i,
      attention: attentionForLayer(i),
      mlp: dense,
    }));
  }

  // Engram conditional memory parsing
  let engram: EngramSpec | undefined;
  if (hasEngramFlag) {
    const ec =
      cfg.engram_config && typeof cfg.engram_config === "object" && !Array.isArray(cfg.engram_config)
        ? (cfg.engram_config as Json)
        : cfg.engram && typeof cfg.engram === "object" && !Array.isArray(cfg.engram)
          ? (cfg.engram as Json)
          : {};
    used.add("engram");
    used.add("use_engram");
    used.add("engram_config");
    used.add("engram_vocab_size");
    used.add("engram_hidden_size");
    used.add("engram_layers");
    used.add("engram_layer_ids");
    used.add("engram_cpu_offload");
    used.add("cpu_offload");
    used.add("engram_dp_shared_memory");
    used.add("etp_size");
    used.add("engram_tp_size");

    const parseOptionalBool = (v: unknown): boolean | undefined => {
      if (typeof v === "boolean") return v;
      if (typeof v === "number") return v !== 0;
      if (typeof v === "string") {
        const s = v.trim().toLowerCase();
        if (s === "true" || s === "1") return true;
        if (s === "false" || s === "0") return false;
      }
      return undefined;
    };

    const rawLayers = cfg.engram_layers ?? cfg.engram_layer_ids ?? ec.engram_layers ?? ec.layer_ids;
    const layerIds = Array.isArray(rawLayers)
      ? parseStrictIntArray(rawLayers, "engram_layers", 0, numLayers - 1, { nonEmpty: true })
      : rawLayers !== undefined && rawLayers !== null
        ? (() => {
            if (typeof rawLayers !== "number") {
              throw new Error(`config 字段 engram_layers 必须是整数数组或正整数（收到 ${typeof rawLayers}）`);
            }
            const cnt = assertBoundedInt(rawLayers, "engram_layers", 1, numLayers);
            return Array.from({ length: cnt }, (_, idx) => idx);
          })()
        : [1, Math.min(15, Math.max(0, numLayers - 1))];
    const engramVocabSize =
      cfg.engram_vocab_size !== undefined && cfg.engram_vocab_size !== null
        ? assertBoundedInt(num(cfg, "engram_vocab_size", used), "engram_vocab_size", 1, 100_000_000)
        : ec.vocab_size !== undefined && ec.vocab_size !== null
          ? assertBoundedInt(num(ec, "vocab_size", new Set()), "engram.vocab_size", 1, 100_000_000)
          : Math.max(vocab * 8, 1_000_000);
    const engramHiddenSize =
      cfg.engram_hidden_size !== undefined && cfg.engram_hidden_size !== null
        ? assertBoundedInt(num(cfg, "engram_hidden_size", used), "engram_hidden_size", 1, 65_536)
        : ec.hidden_size !== undefined && ec.hidden_size !== null
          ? assertBoundedInt(num(ec, "hidden_size", new Set()), "engram.hidden_size", 1, 65_536)
          : Math.min(hidden, 1280);
    const dpSharedMemory = parseOptionalBool(cfg.engram_dp_shared_memory ?? ec.dp_shared_memory) ?? false;
    const rawCpuOffload =
      cfg.engram_cpu_offload ?? cfg.cpu_offload ?? ec.cpu_offload ?? ec.engram_cpu_offload;
    // Upstream vllm/config/engram.py defaults cpu_offload=True
    const cpuOffload = parseOptionalBool(rawCpuOffload) ?? true;
    const rawEtp = cfg.etp_size ?? cfg.engram_tp_size ?? ec.etp_size;
    const etpSize = typeof rawEtp === "number" && rawEtp >= 1 ? Math.round(rawEtp) : undefined;
    engram = {
      enabled: true,
      vocabSize: engramVocabSize,
      hiddenSize: engramHiddenSize,
      layerIds: layerIds.length > 0 ? layerIds : [1],
      cpuOffload,
      dpSharedMemory,
      ...(etpSize !== undefined ? { etpSize } : {}),
      dtypeBytes,
    };
  }

  const numMtpLayers =
    isGlm5NextArch && cfg.num_nextn_predict_layers === undefined
      ? 1
      : num(cfg, "num_nextn_predict_layers", used, 0);

  // Bundled DSpark draft layer parsing (e.g. DeepSeek-V4.1-Flash 3-layer DSpark or explicit dspark_config / dspark_* keys)
  let bundledDspark: BundledDsparkSpec | undefined;
  const isStandaloneDraftModel = SUPPORTED_DRAFT.has(modelTypeLower);
  const dsparkObj = extractBundledDsparkObject(cfg, root);
  const hasExplicitFlatDspark =
    !isStandaloneDraftModel &&
    [
      cfg.num_dspark_layers,
      cfg.dspark_num_hidden_layers,
      cfg.dspark_layers,
      cfg.dspark_max_draft_tokens,
      cfg.dspark_num_speculative_tokens,
      cfg.dspark_hidden_size,
      cfg.dspark_intermediate_size,
      cfg.dspark_moe_intermediate_size,
      cfg.dspark_n_routed_experts,
      cfg.dspark_num_experts,
      cfg.dspark_markov_rank,
    ].some((v) => v !== undefined && v !== null);
  const dsparkExplicitlyDisabled =
    cfg.dspark === false ||
    root.dspark === false ||
    cfg.dspark_config === null ||
    root.dspark_config === null ||
    cfg.num_dspark_layers === 0 ||
    cfg.dspark_num_hidden_layers === 0 ||
    cfg.dspark_layers === 0 ||
    dsparkObj?.num_hidden_layers === 0 ||
    dsparkObj?.num_layers === 0 ||
    dsparkObj?.enabled === false;
  const hasExplicitDspark = !dsparkExplicitlyDisabled && (dsparkObj !== null || hasExplicitFlatDspark);
  const isDefaultDeepseekV41Dspark =
    !dsparkExplicitlyDisabled && !isStandaloneDraftModel && modelTypeLower === "deepseek_v41";

  if (hasExplicitDspark || isDefaultDeepseekV41Dspark) {
    const readDsparkNum = (
      objKeys: readonly string[],
      flatKeys: readonly string[],
      label: string,
      min: number,
      max: number,
      fallback: number,
    ): { value: number; declared: boolean } => {
      if (dsparkObj) {
        for (const k of objKeys) {
          const v = dsparkObj[k];
          if (v !== undefined && v !== null) {
            if (typeof v !== "number" || !Number.isFinite(v)) {
              throw new Error(`config 字段 ${label} 必须是有限数字（收到 ${typeof v}: ${String(v)}）`);
            }
            return { value: assertBoundedInt(v, label, min, max), declared: true };
          }
        }
      }
      for (const k of flatKeys) {
        used.add(k);
        const v = cfg[k];
        if (v !== undefined && v !== null) {
          if (typeof v !== "number" || !Number.isFinite(v)) {
            throw new Error(`config 字段 ${k} 必须是有限数字（收到 ${typeof v}: ${String(v)}）`);
          }
          return { value: assertBoundedInt(v, k, min, max), declared: true };
        }
      }
      return { value: fallback, declared: false };
    };
    const readDsparkBool = (
      objKeys: readonly string[],
      flatKeys: readonly string[],
      fallback: boolean,
    ): { value: boolean; declared: boolean } => {
      if (dsparkObj) {
        for (const k of objKeys) {
          const parsed = parseOptionalBoolValue(dsparkObj[k]);
          if (parsed !== undefined) return { value: parsed, declared: true };
        }
      }
      for (const k of flatKeys) {
        used.add(k);
        const parsed = parseOptionalBoolValue(cfg[k]);
        if (parsed !== undefined) return { value: parsed, declared: true };
      }
      return { value: fallback, declared: false };
    };

    const draftLayersParsed = readDsparkNum(
      ["num_hidden_layers", "num_layers", "num_dspark_layers"],
      ["num_dspark_layers", "dspark_num_hidden_layers", "dspark_layers"],
      "num_dspark_layers",
      1,
      64,
      3,
    );
    const maxDraftTokensParsed = readDsparkNum(
      ["max_draft_tokens", "num_speculative_tokens"],
      ["dspark_max_draft_tokens", "dspark_num_speculative_tokens"],
      "dspark_max_draft_tokens",
      1,
      64,
      5,
    );
    const draftHiddenParsed = readDsparkNum(
      ["hidden_size"],
      ["dspark_hidden_size"],
      "dspark_hidden_size",
      1,
      HF_CONFIG_LIMITS.hidden_size[1],
      hidden,
    );
    const draftHidden = draftHiddenParsed.value;
    const lastMainLayer = layers[layers.length - 1]!;
    const draftNumHeadsParsed = readDsparkNum(
      ["num_attention_heads"],
      ["dspark_num_attention_heads"],
      "dspark_num_attention_heads",
      1,
      HF_CONFIG_LIMITS.num_attention_heads[1],
      lastMainLayer.attention.numHeads,
    );
    const draftNumKvHeadsParsed = readDsparkNum(
      ["num_key_value_heads"],
      ["dspark_num_key_value_heads"],
      "dspark_num_key_value_heads",
      1,
      HF_CONFIG_LIMITS.num_key_value_heads[1],
      lastMainLayer.attention.numKvHeads,
    );
    const draftHeadDimParsed = readDsparkNum(
      ["head_dim"],
      ["dspark_head_dim"],
      "dspark_head_dim",
      1,
      8192,
      lastMainLayer.attention.headDim,
    );

    const hasExplicitDraftAttn =
      draftNumHeadsParsed.declared || draftNumKvHeadsParsed.declared || draftHeadDimParsed.declared;
    let draftAttention: AttentionSpec;
    if (hasExplicitDraftAttn && lastMainLayer.attention.kvLoraRank === undefined) {
      const dHeads = draftNumHeadsParsed.value;
      const dKvHeads = draftNumKvHeadsParsed.value;
      if (dHeads % dKvHeads !== 0) {
        throw new Error(
          `config 字段 dspark_num_attention_heads (${dHeads}) 必须能被 dspark_num_key_value_heads (${dKvHeads}) 整除`,
        );
      }
      draftAttention = {
        kind: dKvHeads === dHeads ? "mha" : dKvHeads === 1 ? "mqa" : "gqa",
        numHeads: dHeads,
        numKvHeads: dKvHeads,
        headDim: draftHeadDimParsed.value,
        qkNorm: lastMainLayer.attention.qkNorm,
        bias: lastMainLayer.attention.bias,
        ropeTheta: lastMainLayer.attention.ropeTheta,
      };
    } else {
      const {
        isKvSource: _ignoredSrc,
        kvSourceLayer: _ignoredLayer,
        isCandidateSource: _ignoredCand,
        ...cleanMainAttn
      } = lastMainLayer.attention;
      draftAttention = {
        ...cleanMainAttn,
        ...(draftNumHeadsParsed.declared ? { numHeads: draftNumHeadsParsed.value } : {}),
        ...(draftNumKvHeadsParsed.declared ? { numKvHeads: draftNumKvHeadsParsed.value } : {}),
        ...(draftHeadDimParsed.declared ? { headDim: draftHeadDimParsed.value } : {}),
      };
    }

    const draftExpertsParsed = readDsparkNum(
      ["n_routed_experts", "num_experts", "num_local_experts"],
      ["dspark_n_routed_experts", "dspark_num_experts"],
      "dspark_n_routed_experts",
      0,
      HF_CONFIG_LIMITS.num_experts[1],
      0,
    );
    let draftMlp: MlpSpec;
    if (draftExpertsParsed.declared && draftExpertsParsed.value > 0) {
      const dExperts = draftExpertsParsed.value;
      const dTopK = readDsparkNum(
        ["num_experts_per_tok", "num_experts_per_token"],
        ["dspark_num_experts_per_tok", "dspark_num_experts_per_token"],
        "dspark_num_experts_per_tok",
        1,
        dExperts,
        Math.min(6, dExperts),
      ).value;
      const fallbackMoeInter =
        lastMainLayer.mlp.kind === "moe"
          ? lastMainLayer.mlp.moeIntermediate
          : Math.max(256, Math.round(draftHidden / 2));
      const dMoeInter = readDsparkNum(
        ["moe_intermediate_size"],
        ["dspark_moe_intermediate_size"],
        "dspark_moe_intermediate_size",
        1,
        HF_CONFIG_LIMITS.moe_intermediate_size[1],
        fallbackMoeInter,
      ).value;
      const dSharedInterRaw = readDsparkNum(
        ["shared_expert_intermediate_size"],
        ["dspark_shared_expert_intermediate_size"],
        "dspark_shared_expert_intermediate_size",
        0,
        HF_CONFIG_LIMITS.intermediate_size[1],
        0,
      ).value;
      const dNumShared = readDsparkNum(
        ["n_shared_experts", "num_shared_experts"],
        ["dspark_n_shared_experts", "dspark_num_shared_experts"],
        "dspark_n_shared_experts",
        0,
        1024,
        dSharedInterRaw > 0 ? 1 : 0,
      ).value;
      const dSharedInter = dNumShared > 0 ? (dSharedInterRaw > 0 ? dSharedInterRaw : dMoeInter) : 0;
      draftMlp = {
        kind: "moe",
        numExperts: dExperts,
        topK: dTopK,
        moeIntermediate: dMoeInter,
        numSharedExperts: dNumShared,
        sharedIntermediate: dSharedInter,
        normTopkProb: lastMainLayer.mlp.kind === "moe" ? lastMainLayer.mlp.normTopkProb : false,
        act,
      };
    } else {
      const dInter = readDsparkNum(
        ["intermediate_size"],
        ["dspark_intermediate_size"],
        "dspark_intermediate_size",
        1,
        HF_CONFIG_LIMITS.intermediate_size[1],
        intermediate,
      ).value;
      draftMlp = { kind: "dense", intermediate: dInter, act };
    }

    const sharesEmbedTokens = readDsparkBool(
      ["shares_embed_tokens", "tie_embed_tokens"],
      ["dspark_shares_embed_tokens"],
      true,
    ).value;
    const sharesLmHead = readDsparkBool(
      ["shares_lm_head", "tie_lm_head"],
      ["dspark_shares_lm_head"],
      true,
    ).value;
    const draftVocab = readDsparkNum(
      ["vocab_size", "draft_vocab_size"],
      ["dspark_vocab_size", "draft_vocab_size"],
      "dspark_vocab_size",
      1,
      HF_CONFIG_LIMITS.vocab_size[1],
      vocab,
    ).value;

    const markovEnabled = readDsparkBool(
      ["enable_markov_head", "has_markov_head"],
      ["dspark_enable_markov_head"],
      true,
    ).value;
    const markovRankParsed = readDsparkNum(
      ["markov_rank", "dspark_markov_rank"],
      ["dspark_markov_rank", "markov_rank"],
      "dspark_markov_rank",
      1,
      16384,
      128,
    );
    const confEnabledParsed = readDsparkBool(
      ["enable_confidence_head", "has_confidence_head"],
      ["dspark_enable_confidence_head", "enable_confidence_head"],
      true,
    );
    const confHiddenParsed = readDsparkNum(
      ["confidence_head_hidden_size", "confidence_hidden_size"],
      ["dspark_confidence_hidden_size", "confidence_head_hidden_size"],
      "dspark_confidence_hidden_size",
      0,
      16384,
      0,
    );

    const evidenceLevel: "C" | "D" | "I" =
      hasExplicitDspark && draftLayersParsed.declared && markovRankParsed.declared ? "C" : "D";
    const mlpLabel =
      draftMlp.kind === "moe"
        ? `MoE(${draftMlp.numExperts}E/top-${draftMlp.topK}, I=${draftMlp.moeIntermediate})`
        : `Dense(I=${draftMlp.intermediate})`;
    const sourceNote = hasExplicitDspark
      ? `由 config.json 声明的 ${draftLayersParsed.value} 层打包 DSpark 草稿（单轮最多 ${maxDraftTokensParsed.value} 候选，${mlpLabel}；${sharesEmbedTokens && sharesLmHead ? "共享主干 embed/lm_head" : "含独立词表投影"}；MarkovHead r=${markovRankParsed.value}${markovRankParsed.declared ? "" : " 默认低秩估算"} 跨 TP 复制）。`
      : `按 DeepSeek-V4.1-Flash 公开结构补全 ${draftLayersParsed.value} 层内置 DSpark 草稿（单轮最多 ${maxDraftTokensParsed.value} 候选，不计入主干 ${numLayers} 层；共享主干 embed/lm_head，MarkovHead r=${markovRankParsed.value} 跨 TP 复制，置信头驱动动态验证预算）。`;

    bundledDspark = {
      numLayers: draftLayersParsed.value,
      maxDraftTokens: maxDraftTokensParsed.value,
      hidden: draftHidden,
      attention: draftAttention,
      mlp: draftMlp,
      sharesEmbedTokens,
      sharesLmHead,
      vocabSize: draftVocab,
      markovHead: {
        enabled: markovEnabled,
        rank: markovRankParsed.value,
        rankDeclared: markovRankParsed.declared,
        vocabSize: draftVocab,
        replicatedAcrossTp: true,
      },
      confidenceHead: {
        enabled: confEnabledParsed.value,
        hiddenDim: confHiddenParsed.value,
        inputIncludesMarkovEmbed: markovEnabled,
        declared: confEnabledParsed.declared || confHiddenParsed.declared,
      },
      declaredInConfig: hasExplicitDspark,
      evidenceLevel,
      sourceNote,
    };
  }

  // 已知但不影响形状/参数量的字段，避免误报为未识别
  for (const k of [
    "architectures",
    "attention_dropout",
    "bos_token_id",
    "eos_token_id",
    "pad_token_id",
    "max_window_layers",
    "sliding_window",
    "use_sliding_window",
    "use_cache",
    "transformers_version",
    "rope_scaling",
    "output_router_logits",
    "router_aux_loss_coef",
    "router_jitter_noise",
    "hidden_activation",
    "query_pre_attn_scalar",
    "final_logit_softcapping",
    "attn_logit_softcapping",
    "cache_implementation",
    "pretraining_tp",
    "mlp_bias",
    "quantization_config",
    "routed_scaling_factor",
    "scoring_func",
    "topk_method",
    "n_group",
    "topk_group",
    "ep_size",
    "aux_loss_alpha",
    "seq_aux",
    "csa2",
    "use_csa2",
    "cross_stage_attention",
    "uses_sfa_sparse",
    "dsa",
    "kda",
    "linear_kda",
    "kimi_linear",
    "use_kda",
    "hc_eps",
    "hc_mult",
    "hc_sinkhorn_iters",
    "mhc",
    "mla_use_nope",
    "mlp_layer_types",
    "moe_router_dtype",
    "qk_head_dim",
    "swiglu_limit",
    "index_kpool",
    "index_kpool_always_select_tail",
    "index_kpool_compress",
    "index_dsa_use_layernorm",
    "index_share_for_mtp_iteration",
    "indexer_rope_interleave",
    "indexer_types",
    "hres_vwnstyle",
    "mhc_no_norm_weight",
    "mhc_num_residual_streams",
    "mhc_tau",
    "mhc_sinkhorn_iterations",
    "mhc_post_mult_value",
    "mla_nope",
    "logit_scale",
    "kv_source_layer_ids",
    "index_source_layer_ids",
    "candidate_source_layer_id",
    "candidate_topk_blocks",
    "candidate_block_size",
    "compress_ratios",
    "o_lora_rank",
    "o_groups",
    "compress_rope_theta",
    "engram_pad_token_id",
    "dspark",
    "dspark_config",
    "draft_config",
    "num_dspark_layers",
    "dspark_num_hidden_layers",
    "dspark_layers",
    "dspark_max_draft_tokens",
    "dspark_num_speculative_tokens",
    "dspark_hidden_size",
    "dspark_num_attention_heads",
    "dspark_num_key_value_heads",
    "dspark_head_dim",
    "dspark_intermediate_size",
    "dspark_moe_intermediate_size",
    "dspark_n_routed_experts",
    "dspark_num_experts",
    "dspark_num_experts_per_tok",
    "dspark_num_experts_per_token",
    "dspark_n_shared_experts",
    "dspark_num_shared_experts",
    "dspark_shared_expert_intermediate_size",
    "dspark_enable_markov_head",
    "dspark_markov_rank",
    "markov_rank",
    "dspark_vocab_size",
    "draft_vocab_size",
    "dspark_enable_confidence_head",
    "enable_confidence_head",
    "dspark_confidence_hidden_size",
    "confidence_head_hidden_size",
    "dspark_shares_embed_tokens",
    "dspark_shares_lm_head",
  ])
    used.add(k);

  const startupConfigErrors: NonNullable<ModelSpec["startupConfigErrors"]>[number][] = [];
  if (modelTypeLower === "glm5_next" || modelTypeLower === "glm5_next_text") {
    const glmCfgSrc = "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/config.py#L110-L158";
    if (cfg.index_topk !== undefined && cfg.index_topk !== null) {
      const dsaUseLayernorm = cfg.index_dsa_use_layernorm === undefined ? true : cfg.index_dsa_use_layernorm;
      if (dsaUseLayernorm !== true) {
        startupConfigErrors.push({
          id: "calc-glm-dsa-layernorm-required",
          title: "GLM-5.3 稀疏索引器要求 index_dsa_use_layernorm=true",
          message:
            "Glm5NextTextConfig 校验：启用 index_topk 时要求 index_dsa_use_layernorm=True，否则冷启动直接抛 NotImplementedError。",
          remediation: "将 index_dsa_use_layernorm 设为 true 或移除该覆盖项。",
          source: glmCfgSrc,
        });
      }
      const kpoolCompress = cfg.index_kpool_compress === undefined ? true : cfg.index_kpool_compress;
      if (kpoolCompress !== true || cfg.index_kpool === null) {
        startupConfigErrors.push({
          id: "calc-glm-kpool-compress-required",
          title: "GLM-5.3 稀疏索引器要求 index_kpool_compress=true 且 index_kpool 非空",
          message:
            "Glm5NextTextConfig / Glm5NextModel 校验：启用 index_topk 时要求 index_kpool_compress=True 且模型级缓冲区 index_kpool 不能为 null，否则冷启动直接失败。",
          remediation:
            "将 index_kpool_compress 设为 true 并为 index_kpool 指定正整数（默认 4），或将 index_topk 设为 null。",
          source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L561-L568",
        });
      }
      const kpoolSelectTail =
        cfg.index_kpool_always_select_tail === undefined ? true : cfg.index_kpool_always_select_tail;
      if (kpoolSelectTail !== true) {
        startupConfigErrors.push({
          id: "calc-glm-kpool-select-tail-required",
          title: "GLM-5.3 稀疏索引器要求 index_kpool_always_select_tail=true",
          message:
            "Glm5NextTextConfig 校验：启用 index_topk 时要求 index_kpool_always_select_tail=True，否则冷启动直接抛 NotImplementedError。",
          remediation: "将 index_kpool_always_select_tail 设为 true 或移除该覆盖项。",
          source: glmCfgSrc,
        });
      }
    }
    const mhcEnabled = cfg.mhc === undefined ? true : Boolean(cfg.mhc);
    if (mhcEnabled) {
      const hresVwnstyle = cfg.hres_vwnstyle === undefined ? true : cfg.hres_vwnstyle;
      if (hresVwnstyle !== true) {
        startupConfigErrors.push({
          id: "calc-glm-mhc-hres-vwnstyle-required",
          title: "GLM-5.3 mHC 要求 hres_vwnstyle=true",
          message:
            "Glm5NextTextConfig 校验：mhc 开启时要求 hres_vwnstyle=True，否则冷启动直接抛 NotImplementedError。",
          remediation: "将 hres_vwnstyle 设为 true 或关闭 mhc。",
          source: glmCfgSrc,
        });
      }
      if (
        cfg.mhc_no_norm_weight !== undefined &&
        cfg.mhc_no_norm_weight !== null &&
        cfg.mhc_no_norm_weight !== false
      ) {
        startupConfigErrors.push({
          id: "calc-glm-mhc-no-norm-weight-unsupported",
          title: "GLM-5.3 mHC 要求 mhc_no_norm_weight=false",
          message:
            "Glm5NextTextConfig 校验：mhc 开启时要求 mhc_no_norm_weight=False，否则冷启动直接抛 NotImplementedError。",
          remediation: "将 mhc_no_norm_weight 设为 false 或移除该覆盖项。",
          source: glmCfgSrc,
        });
      }
    }
    const rawScoringFunc = cfg.scoring_func === undefined ? "sigmoid" : cfg.scoring_func;
    if (rawScoringFunc !== "softmax" && rawScoringFunc !== "sigmoid") {
      startupConfigErrors.push({
        id: "calc-glm-scoring-func-invalid",
        title: "GLM-5.3 MoE 路由仅支持 sigmoid 或 softmax",
        message: `Glm5NextTextConfig 断言失败：scoring_func=${String(rawScoringFunc)} 不在 ("softmax", "sigmoid") 允许集合内。`,
        remediation: '将 scoring_func 设为 "sigmoid"（默认）或 "softmax"。',
        source: glmCfgSrc,
      });
    }
    const rawGlmHiddenAct = cfg.hidden_act === undefined ? "silu" : cfg.hidden_act;
    if (rawGlmHiddenAct !== "silu") {
      startupConfigErrors.push({
        id: "calc-glm-hidden-act-silu-only",
        title: "GLM-5.3 MLP / MoE 仅支持 silu 激活函数",
        message: `Glm5NextMLP / Glm5NextMoE 校验：hidden_act=${String(rawGlmHiddenAct)} 不受支持，当前仅支持 "silu"。`,
        remediation: '将 hidden_act 恢复为 "silu"。',
        source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L125-L165",
      });
    }
    const hasGlmMlaLayer = layers.some((l) => l.attention.kind !== "linear_kda");
    const hasGlmDenseLayer = layers.some((l) => l.mlp.kind === "dense");
    const hasGlmMoeLayer = layers.some((l) => l.mlp.kind === "moe");
    if (cfg.rms_norm_eps === null) {
      startupConfigErrors.push({
        id: "calc-glm-rms-norm-eps-required",
        title: "GLM-5.3 RMSNorm 要求非空 rms_norm_eps",
        message: "Glm5NextDecoderLayer 校验：rms_norm_eps 不能为 null。",
        remediation: "将 rms_norm_eps 恢复为正浮点数（默认 1e-5）。",
        source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L343",
      });
    }
    if (hasGlmDenseLayer && cfg.intermediate_size === null) {
      startupConfigErrors.push({
        id: "calc-glm-dense-intermediate-required",
        title: "GLM-5.3 稠密 MLP 层要求非空 intermediate_size",
        message:
          "Glm5NextMLP 校验：存在稠密 MLP 层（如前 3 层 dense）时，intermediate_size=null 会直接导致线性投影初始化失败。",
        remediation: "将 intermediate_size 恢复为正整数（默认 12288）或移除 null 覆盖。",
        source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L335-L342",
      });
    }
    if (hasGlmMoeLayer) {
      if (glmMoeExpertCountRaw === undefined || glmMoeExpertCountRaw < 1) {
        startupConfigErrors.push({
          id: "calc-glm-moe-experts-invalid",
          title: "GLM-5.3 稀疏 MoE 层要求 n_routed_experts >= 1",
          message: `Glm5NextMoE 校验：存在 sparse 层且 n_routed_experts=${String(glmMoeExpertCountRaw ?? cfg.n_routed_experts)} <= 0，路由器与专家组无法构造。`,
          remediation: "将 n_routed_experts 设为正整数（默认 288），或设为 null 切换为全稠密模型。",
          source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L168-L216",
        });
      } else if (
        typeof glmMoeTopKRaw !== "number" ||
        !Number.isSafeInteger(glmMoeTopKRaw) ||
        glmMoeTopKRaw < 1 ||
        glmMoeTopKRaw > glmMoeExpertCountRaw
      ) {
        startupConfigErrors.push({
          id: "calc-glm-moe-topk-invalid",
          title: "GLM-5.3 MoE 激活专家数 num_experts_per_tok 越界或为空",
          message: `Glm5NextMoE 校验：num_experts_per_token=${String(glmMoeTopKRaw)} 不满足 1 <= top_k <= n_routed_experts (${glmMoeExpertCountRaw})。`,
          remediation: `显式设置满足 1 <= num_experts_per_tok <= ${glmMoeExpertCountRaw} 的正整数。`,
          source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L196-L216",
        });
      }
      if (cfg.moe_intermediate_size === null) {
        startupConfigErrors.push({
          id: "calc-glm-moe-intermediate-required",
          title: "GLM-5.3 稀疏 MoE 层要求非空 moe_intermediate_size",
          message: "Glm5NextMoE 校验：存在 sparse 层时 moe_intermediate_size 不能为 null。",
          remediation: "将 moe_intermediate_size 恢复为正整数（默认 2048）或移除 null 覆盖。",
          source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L180-L205",
        });
      }
    }
    if (
      hasGlmMlaLayer &&
      cfg.index_topk !== undefined &&
      cfg.index_topk !== null &&
      (cfg.index_n_heads === undefined ||
        cfg.index_n_heads === null ||
        cfg.index_head_dim === undefined ||
        cfg.index_head_dim === null ||
        cfg.q_lora_rank === null)
    ) {
      startupConfigErrors.push({
        id: "calc-glm-indexer-dims-required",
        title: "GLM-5.3 稀疏索引器要求显式非空 index_n_heads / index_head_dim / q_lora_rank",
        message:
          "Glm5NextAttention / Indexer 断言失败：存在 MLA 层且启用 index_topk 时，index_n_heads、index_head_dim、q_lora_rank 不能缺失或为 null。",
        remediation:
          "为稀疏索引器补充有效的整数维度（如 index_n_heads=32, index_head_dim=128, q_lora_rank=1536）。",
        source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/attention.py#L254-L265",
      });
    }
    if (
      hasGlmMlaLayer &&
      cfg.index_topk !== undefined &&
      cfg.index_topk !== null &&
      (typeof cfg.index_topk !== "number" || !Number.isSafeInteger(cfg.index_topk) || cfg.index_topk < 1)
    ) {
      startupConfigErrors.push({
        id: "calc-glm-indexer-topk-positive",
        title: "GLM-5.3 稀疏索引器要求正整数 index_topk",
        message: `Glm5Next Indexer / KPool 校验：index_topk=${String(cfg.index_topk)} 非法（非 null 时会启用稀疏索引器，要求正整数且可被 index_kpool 整除）。`,
        remediation: "将 index_topk 设为正整数（如 2048），或设为 null 关闭稀疏索引器。",
        source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/attention.py#L258",
      });
    }
    if (
      hasGlmMlaLayer &&
      (cfg.v_head_dim === null ||
        cfg.kv_lora_rank === null ||
        cfg.qk_nope_head_dim === null ||
        cfg.qk_rope_head_dim === null)
    ) {
      startupConfigErrors.push({
        id: "calc-glm-mla-dims-required",
        title: "GLM-5.3 MLA 层要求非空 v_head_dim / kv_lora_rank / qk_*_head_dim",
        message:
          "Glm5NextDecoderLayer 断言失败：存在 MLA 注意力层时，v_head_dim、kv_lora_rank、qk_nope_head_dim 与 qk_rope_head_dim 不能为 null。",
        remediation:
          "为 MLA 注意力恢复有效维度（如 kv_lora_rank=512, v_head_dim=256, qk_nope_head_dim=256, qk_rope_head_dim=0）。",
        source: "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/model.py#L304-L305",
      });
    }
    if (layers.some((l) => l.attention.kind === "linear_kda")) {
      const glmKdaSrc = "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/kda.py#L148-L162";
      if (
        typeof rawGlmLinearNumHeads !== "number" ||
        !Number.isSafeInteger(rawGlmLinearNumHeads) ||
        rawGlmLinearNumHeads < 1 ||
        rawGlmLinearNumHeads > 65536
      ) {
        startupConfigErrors.push({
          id: "calc-glm-kda-num-heads-invalid",
          title: "GLM-5.3 KDA linear_num_heads 必须为正整数",
          message: `Glm5NextLinearAttention 校验：linear_num_heads=${String(rawGlmLinearNumHeads)} 非法或为空，冷启动直接报错。`,
          remediation: "将 linear_attn_config.num_heads（或 linear_num_heads）设为正整数（默认 64）。",
          source: glmKdaSrc,
        });
      }
      if (rawGlmLinearHeadDim !== 128) {
        startupConfigErrors.push({
          id: "calc-glm-kda-head-dim-128",
          title: "GLM-5.3 AscendC KDA 要求 head_dim=128",
          message: `Glm5NextLinearAttention 校验：linear_head_dim=${String(rawGlmLinearHeadDim)}，GLM AscendC KDA 算子固定要求 head_dim=128。`,
          remediation: "将 linear_attn_config.head_dim（或 linear_head_dim）设为 128。",
          source: glmKdaSrc,
        });
      }
      if (
        typeof rawGlmLinearConvDim !== "number" ||
        !Number.isInteger(rawGlmLinearConvDim) ||
        rawGlmLinearConvDim < 2 ||
        rawGlmLinearConvDim > 4
      ) {
        startupConfigErrors.push({
          id: "calc-glm-kda-conv-kernel-bounds",
          title: "GLM-5.3 KDA 因果卷积核宽度须在 [2, 4] 范围内",
          message: `Glm5NextLinearAttention 校验：linear_conv_kernel_dim=${String(rawGlmLinearConvDim)} 不在 [2, 4] 闭区间内，冷启动直接抛 ValueError。`,
          remediation: "将 short_conv_kernel_size / linear_conv_kernel_dim 设为 2..4（配合 MTP 时须为 4）。",
          source: glmKdaSrc,
        });
      }
      if (
        typeof rawGlmLinearLowerBound !== "number" ||
        !Number.isFinite(rawGlmLinearLowerBound) ||
        rawGlmLinearLowerBound < -5 ||
        rawGlmLinearLowerBound >= 0
      ) {
        startupConfigErrors.push({
          id: "calc-glm-kda-lower-bound",
          title: "GLM-5.3 KDA 门控下界须在 [-5, 0) 半开区间内",
          message: `Glm5NextLinearAttention 校验：linear_lower_bound=${String(rawGlmLinearLowerBound)} 不满足 -5 <= linear_lower_bound < 0，冷启动直接抛 ValueError。`,
          remediation: "将 gate_lower_bound / linear_lower_bound 设为 [-5, 0) 内的负数（默认 -5.0）。",
          source: glmKdaSrc,
        });
      }
    }
  }

  used.add("rope_scaling");
  used.add("rope_parameters");
  used.add("original_max_position_embeddings");
  used.add("model_max_length");
  used.add("n_positions");
  used.add("max_seq_len");
  used.add("seq_length");
  const rawRopeParams = cfg.rope_parameters;
  const rawRopeScaling = cfg.rope_scaling;
  const pushRopeStartupError = (
    nonGlmId: string,
    title: string,
    message: string,
    remediation: string,
    source: string,
  ): void => {
    const id = isGlm5NextArch ? "calc-glm-invalid-rope-params" : nonGlmId;
    if (startupConfigErrors.some((e) => e.id === id)) return;
    startupConfigErrors.push({
      id,
      title: isGlm5NextArch ? `GLM-5.3 RoPE 配置非法：${title}` : title,
      message,
      remediation,
      source: isGlm5NextArch
        ? "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/attention.py#L232-L265"
        : source,
    });
  };
  const isPlainObj = (v: unknown): v is Json => Boolean(v) && typeof v === "object" && !Array.isArray(v);
  const isNestedRopeMap = (obj: Json): boolean => {
    const keys = Object.keys(obj);
    if (keys.length === 0 || Object.hasOwn(obj, "rope_type") || Object.hasOwn(obj, "type")) return false;
    if (keys.some((k) => ROPE_SCALING_SUBCONFIG_KEYS.has(k))) return false;
    return Object.values(obj).every((v) => v === null || isPlainObj(v));
  };
  const patchLegacyRopeType = (rt: string): string =>
    rt === "su" ? "longrope" : rt === "mrope" ? "default" : rt === "telechat3-yarn" ? "yarn" : rt;
  const glmRequiresNonNullRope =
    isGlm5NextArch &&
    layers.some((l) => l.attention.kind !== "linear_kda") &&
    ((fullAttention.qkRopeHeadDim ?? 0) > 0 || (cfg.index_topk !== undefined && cfg.index_topk !== null));
  const effectiveRopeDictSource = rawRopeParams !== undefined ? rawRopeParams : rawRopeScaling;
  if (glmRequiresNonNullRope && effectiveRopeDictSource === null) {
    pushRopeStartupError(
      "calc-rope-parameters-invalid",
      "RoPE 参数对象不能为 null",
      "Glm5NextAttention / Indexer 断言失败：启用 MLA RoPE 或稀疏索引器时 rope_parameters 不能为 null。",
      "恢复合法的 rope_parameters 字典对象（如 rope_type='default', partial_rotary_factor=0.5）。",
      "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/attention.py#L235-L265",
    );
  }
  const validateSingleRopeSubdict = (ropeRec: Json, checkRotarySlice: boolean): void => {
    const hasRopeTypeKey = ropeRec.rope_type !== undefined && ropeRec.rope_type !== null;
    const hasLegacyTypeKey = ropeRec.type !== undefined && ropeRec.type !== null;
    if (
      (hasRopeTypeKey && typeof ropeRec.rope_type !== "string") ||
      (hasLegacyTypeKey && typeof ropeRec.type !== "string")
    ) {
      pushRopeStartupError(
        "calc-rope-parameters-invalid",
        "RoPE rope_type 必须为字符串",
        "patch_rope_parameters 校验：rope_type / type 必须为字符串。",
        "将 rope_type 设为合法字符串（如 'default'、'linear'、'yarn'）。",
        "vllm@ced6857a:vllm/transformers_utils/config.py#L575-L607",
      );
      return;
    }
    if (
      hasRopeTypeKey &&
      hasLegacyTypeKey &&
      patchLegacyRopeType(ropeRec.rope_type as string) !== patchLegacyRopeType(ropeRec.type as string)
    ) {
      pushRopeStartupError(
        "calc-rope-parameters-invalid",
        "RoPE rope_type 与 type 冲突",
        `patch_rope_parameters 校验：同时提供且不一致的 rope_type=${String(ropeRec.rope_type)} 与 type=${String(ropeRec.type)}。`,
        "统一 rope_type 与 type，或仅保留 rope_type。",
        "vllm@ced6857a:vllm/transformers_utils/config.py#L575-L580",
      );
      return;
    }
    const rawRt =
      (ropeRec.rope_type as string | undefined) ?? (ropeRec.type as string | undefined) ?? "default";
    if (
      rawRt === "mrope" &&
      !Array.isArray(ropeRec.mrope_section) &&
      !Array.isArray(ropeRec.xdrope_section)
    ) {
      pushRopeStartupError(
        "calc-rope-parameters-invalid",
        "mrope 缺少 mrope_section / xdrope_section",
        "patch_rope_parameters 校验：rope_type='mrope' 时必须提供 mrope_section 或 xdrope_section。",
        "补充合法的 mrope_section 整数数组或将 rope_type 改为 'default'。",
        "vllm@ced6857a:vllm/transformers_utils/config.py#L596-L600",
      );
    }
    if (Object.hasOwn(ropeRec, "factor") && ropeRec.factor !== undefined && ropeRec.factor !== null) {
      const f = ropeRec.factor;
      if (typeof f !== "number" || !Number.isFinite(f) || f <= 0) {
        pushRopeStartupError(
          "calc-rope-parameters-invalid",
          "RoPE scaling factor 必须为正数",
          `_get_and_verify_max_len 校验：factor=${String(f)} 非法，必须为大于 0 的有限浮点数。`,
          "将 rope_parameters.factor 设为大于 0 的数值（如 2.0），或移除该字段。",
          "vllm@ced6857a:vllm/config/model.py#L2476-L2480",
        );
      }
    } else if (
      isGlm5NextArch &&
      patchLegacyRopeType(rawRt) !== "default" &&
      ropeRec.apply_yarn_scaling !== false
    ) {
      pushRopeStartupError(
        "calc-glm-invalid-rope-params",
        "非 default RoPE 缺少 factor",
        `Glm5NextAttention 校验：rope_type=${rawRt} 且启用 YaRN 缩放时必须提供正数 factor。`,
        "补充正数 factor 或将 rope_type 设为 'default'。",
        "vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/attention.py#L244-L262",
      );
    }
    if (!checkRotarySlice) return;
    const rawRopeDim = ropeRec.rope_dim;
    const hasTruthyRopeDim =
      rawRopeDim !== undefined &&
      rawRopeDim !== null &&
      rawRopeDim !== 0 &&
      rawRopeDim !== false &&
      rawRopeDim !== "";
    if (
      hasTruthyRopeDim &&
      (typeof rawRopeDim !== "number" || !Number.isSafeInteger(rawRopeDim) || rawRopeDim < 0)
    ) {
      pushRopeStartupError(
        "calc-rope-dim-invalid",
        "RoPE rope_dim 必须为正整数",
        `get_rope 校验：rope_dim=${String(rawRopeDim)} 非法，冷启动初始化旋转位置编码将直接失败。`,
        "将 rope_dim 设为合法正整数或移除该字段。",
        "vllm@ced6857a:vllm/model_executor/layers/rotary_embedding/__init__.py#L65-L72",
      );
    } else if (
      !hasTruthyRopeDim &&
      Object.hasOwn(ropeRec, "partial_rotary_factor") &&
      ropeRec.partial_rotary_factor !== undefined
    ) {
      const prf = ropeRec.partial_rotary_factor;
      if (typeof prf !== "number" || !Number.isFinite(prf) || prf <= 0 || prf > 1) {
        pushRopeStartupError(
          "calc-rope-partial-rotary-factor-invalid",
          "RoPE partial_rotary_factor 须满足 0 < partial_rotary_factor <= 1",
          `get_rope 校验：partial_rotary_factor=${String(prf)} 超出 (0.0, 1.0] 允许区间，vLLM 启动即抛出 ValueError。`,
          "将 partial_rotary_factor 设为 (0.0, 1.0] 内的浮点数（默认 1.0），或移除该字段。",
          "vllm@ced6857a:vllm/model_executor/layers/rotary_embedding/__init__.py#L68-L71",
        );
      }
    }
  };

  const checkRotarySlice = isGlm5NextArch || layers.some((l) => l.attention.kind !== "linear_kda");
  const ropeDictsForScaling: Json[] = [];
  if (effectiveRopeDictSource !== undefined && effectiveRopeDictSource !== null) {
    if (!isPlainObj(effectiveRopeDictSource)) {
      pushRopeStartupError(
        "calc-rope-parameters-invalid",
        "RoPE 参数对象类型非法",
        `get_rope 校验：rope_parameters / rope_scaling 必须为 JSON 对象或 null（收到 ${Array.isArray(effectiveRopeDictSource) ? "array" : typeof effectiveRopeDictSource}）。`,
        "将 rope_parameters / rope_scaling 恢复为合法字典对象或移除该字段。",
        "vllm@ced6857a:vllm/model_executor/layers/rotary_embedding/__init__.py#L43-L72",
      );
    } else if (isNestedRopeMap(effectiveRopeDictSource)) {
      for (const sub of Object.values(effectiveRopeDictSource)) {
        if (isPlainObj(sub)) {
          validateSingleRopeSubdict(sub, checkRotarySlice);
          ropeDictsForScaling.push(sub);
        }
      }
    } else {
      validateSingleRopeSubdict(effectiveRopeDictSource, checkRotarySlice);
      ropeDictsForScaling.push(effectiveRopeDictSource);
    }
  }

  const ropeParamsIsExtendedScaling = ropeDictsForScaling.some((rp) => {
    const rType =
      typeof rp.rope_type === "string" ? rp.rope_type : typeof rp.type === "string" ? rp.type : "default";
    return (
      (patchLegacyRopeType(rType) !== "default" && rType.length > 0) ||
      (typeof rp.factor === "number" && rp.factor > 1)
    );
  });
  const hasRopeScaling = isPlainObj(cfg.rope_scaling) || ropeParamsIsExtendedScaling;
  const maxLenPossibleKeys = [
    "max_position_embeddings",
    "n_positions",
    "max_seq_len",
    "seq_length",
    "model_max_length",
    "max_target_positions",
    "max_sequence_length",
    "max_seq_length",
    "seq_len",
  ] as const;
  let minCandidateMaxPos = Number.POSITIVE_INFINITY;
  for (const k of maxLenPossibleKeys) {
    if (cfg[k] !== undefined && cfg[k] !== null) {
      const candidate = assertBoundedInt(num(cfg, k, used), k, 1, 100_000_000);
      if (candidate < minCandidateMaxPos) minCandidateMaxPos = candidate;
    }
  }
  if (cfg.model_max_length !== undefined && cfg.model_max_length !== null) {
    const tmpMaxLen = assertBoundedInt(
      num(cfg, "model_max_length", used),
      "model_max_length",
      1,
      100_000_000,
    );
    if (tmpMaxLen > 0) minCandidateMaxPos = tmpMaxLen;
  }
  const baseMaxPosition = Number.isFinite(minCandidateMaxPos)
    ? minCandidateMaxPos
    : num(
        cfg,
        "max_position_embeddings",
        used,
        isGlm5NextArch && cfg.max_position_embeddings === undefined ? 1_048_576 : 32768,
      );
  const origMaxPosTop =
    cfg.original_max_position_embeddings !== undefined && cfg.original_max_position_embeddings !== null
      ? assertBoundedInt(
          num(cfg, "original_max_position_embeddings", used),
          "original_max_position_embeddings",
          1,
          100_000_000,
        )
      : undefined;
  const rawModelMaxLen =
    cfg.model_max_length !== undefined ? cfg.model_max_length : nested ? root.model_max_length : undefined;
  const modelMaxLength =
    rawModelMaxLen !== undefined && rawModelMaxLen !== null
      ? assertBoundedInt(
          typeof rawModelMaxLen === "number" ? rawModelMaxLen : Number.NaN,
          "model_max_length",
          1,
          100_000_000,
        )
      : undefined;
  let scalingFactor: number | null = 1.0;
  let hasLongRope = false;
  let origMaxPosSub: number | undefined;
  if (!modelTypeLower.includes("gemma3") && ropeDictsForScaling.length > 0) {
    for (const rp of ropeDictsForScaling) {
      const rawRt =
        typeof rp.rope_type === "string" ? rp.rope_type : typeof rp.type === "string" ? rp.type : "default";
      const patchedRt = patchLegacyRopeType(rawRt);
      if (patchedRt === "longrope") {
        hasLongRope = true;
        if (
          origMaxPosSub === undefined &&
          typeof rp.original_max_position_embeddings === "number" &&
          Number.isSafeInteger(rp.original_max_position_embeddings) &&
          rp.original_max_position_embeddings >= 1
        ) {
          origMaxPosSub = rp.original_max_position_embeddings;
        }
      }
      if (
        !ALREADY_SCALED_ROPE_TYPES.has(patchedRt) &&
        Object.hasOwn(rp, "factor") &&
        rp.factor !== undefined
      ) {
        if (rp.factor === null) {
          scalingFactor = null;
        } else if (typeof rp.factor === "number" && Number.isFinite(rp.factor) && rp.factor > 0) {
          scalingFactor = rp.factor;
        }
      }
    }
    if (scalingFactor === null) scalingFactor = 1.0;
  }
  const derivedMaxPosition = Math.max(1, Math.floor(baseMaxPosition * scalingFactor));
  const autoDefaultMaxPosition = hasLongRope
    ? (origMaxPosTop ?? origMaxPosSub ?? derivedMaxPosition)
    : derivedMaxPosition;
  const maxPosition = hasLongRope ? autoDefaultMaxPosition : baseMaxPosition;

  const spec: ModelSpec = {
    id: opts.id ?? `${modelType}-${hidden}-${numLayers}`,
    name: opts.name ?? architectures[0] ?? modelType,
    modelType,
    architectures,
    hidden,
    numLayers,
    numAttentionHeads: numHeads,
    ...(hasRopeScaling ? { hasRopeScaling: true } : {}),
    ...(startupConfigErrors.length > 0 ? { startupConfigErrors } : {}),
    vocab,
    tieWordEmbeddings: bool(
      cfg,
      "tie_word_embeddings",
      used,
      bool(root, "tie_word_embeddings", new Set(), false),
    ),
    rmsNormEps: num(
      cfg,
      "rms_norm_eps",
      used,
      isGlm5NextArch && cfg.rms_norm_eps === undefined ? 1e-5 : 1e-6,
    ),
    dtype,
    bytesPerParam: dtypeBytes,
    initializerRange: num(cfg, "initializer_range", used, 0.02),
    maxPosition,
    derivedMaxPosition,
    autoDefaultMaxPosition,
    ...(modelMaxLength !== undefined ? { modelMaxLength } : {}),
    layers,
    numMtpLayers,
    ...(bundledDspark ? { bundledDspark } : {}),
    ...(engram ? { engram } : {}),
    ...(isMultimodalTextOnly ? { isMultimodalTextOnly: true } : {}),
    ...(visionConfigOmitted ? { visionConfigOmitted: true } : {}),
    unrecognized: Object.keys(cfg).filter((k) => !used.has(k)),
    source: opts.sourceUrl ? { url: opts.sourceUrl } : nested ? { note: "text_config 嵌套" } : {},
  };
  return spec;
}

const STRUCTURAL_SCALAR_KEYS = new Set<string>([
  "model_type",
  "hidden_size",
  "num_hidden_layers",
  "num_attention_heads",
  "num_key_value_heads",
  "vocab_size",
  "torch_dtype",
  "dtype",
  "intermediate_size",
  "moe_intermediate_size",
  "rope_theta",
  "attention_bias",
  "qk_norm",
  "head_dim",
  "mla",
  "kv_lora_rank",
  "q_lora_rank",
  "qk_rope_head_dim",
  "qk_nope_head_dim",
  "v_head_dim",
  "index_topk",
  "index_head_dim",
  "index_n_heads",
  "index_num_heads",
  "index_kpool",
  "index_kpool_compress",
  "index_kpool_always_select_tail",
  "index_dsa_use_layernorm",
  "mhc",
  "hres_vwnstyle",
  "mhc_no_norm_weight",
  "scoring_func",
  "candidate_source_layer_id",
  "candidate_topk_blocks",
  "candidate_block_size",
  "o_lora_rank",
  "o_groups",
  "indexer_kv_dtype",
  "indexer_cache_dtype",
  "indexer_quant",
  "use_indexer_quant",
  "lightning_indexer_quant",
  "enable_indexer_quant",
  "dsa",
  "csa2",
  "use_csa2",
  "cross_stage_attention",
  "uses_sfa_sparse",
  "kda",
  "linear_kda",
  "kimi_linear",
  "use_kda",
  "hybrid_override_pattern",
  "linear_head_dim",
  "linear_num_heads",
  "linear_lower_bound",
  "linear_num_key_heads",
  "num_k_heads",
  "linear_num_value_heads",
  "num_v_heads",
  "linear_key_head_dim",
  "head_k_dim",
  "linear_value_head_dim",
  "head_v_dim",
  "linear_conv_kernel_dim",
  "conv_kernel_size",
  "linear_state_dtype",
  "mamba_ssm_cache_dtype",
  "full_attention_interval",
  "all_linear",
  "hidden_act",
  "hidden_activation",
  "n_routed_experts",
  "num_experts",
  "num_local_experts",
  "num_experts_per_tok",
  "num_experts_per_token",
  "num_selected_experts",
  "shared_expert_intermediate_size",
  "num_shared_experts",
  "n_shared_experts",
  "norm_topk_prob",
  "decoder_sparse_step",
  "moe_layer_freq",
  "first_k_dense_replace",
  "use_engram",
  "engram_vocab_size",
  "engram_hidden_size",
  "engram_cpu_offload",
  "cpu_offload",
  "engram_dp_shared_memory",
  "etp_size",
  "engram_tp_size",
  "num_nextn_predict_layers",
  "num_dspark_layers",
  "dspark_num_hidden_layers",
  "dspark_layers",
  "dspark_max_draft_tokens",
  "dspark_num_speculative_tokens",
  "dspark_hidden_size",
  "dspark_num_attention_heads",
  "dspark_num_key_value_heads",
  "dspark_head_dim",
  "dspark_intermediate_size",
  "dspark_moe_intermediate_size",
  "dspark_n_routed_experts",
  "dspark_num_experts",
  "dspark_num_experts_per_tok",
  "dspark_num_experts_per_token",
  "dspark_n_shared_experts",
  "dspark_num_shared_experts",
  "dspark_shared_expert_intermediate_size",
  "dspark_enable_markov_head",
  "dspark_markov_rank",
  "markov_rank",
  "dspark_vocab_size",
  "draft_vocab_size",
  "dspark_enable_confidence_head",
  "enable_confidence_head",
  "dspark_confidence_hidden_size",
  "confidence_head_hidden_size",
  "dspark_shares_embed_tokens",
  "dspark_shares_lm_head",
  "tie_word_embeddings",
  "rms_norm_eps",
  "initializer_range",
  "max_position_embeddings",
  "original_max_position_embeddings",
  "model_max_length",
  "n_positions",
  "max_seq_len",
  "seq_length",
  "max_target_positions",
  "max_sequence_length",
  "max_seq_length",
  "seq_len",
  "sliding_window",
  "use_sliding_window",
  "max_window_layers",
]);

const STRUCTURAL_INT_ARRAY_KEYS = new Set<string>([
  "mlp_only_layers",
  "engram_layers",
  "engram_layer_ids",
  "kv_source_layer_ids",
  "index_source_layer_ids",
  "compress_ratios",
]);
const ENGRAM_SUBCONFIG_KEYS = new Set<string>([
  "enabled",
  "vocab_size",
  "hidden_size",
  "engram_layers",
  "layer_ids",
  "cpu_offload",
  "engram_cpu_offload",
  "dp_shared_memory",
  "etp_size",
]);
const QUANT_SUBCONFIG_KEYS = new Set<string>([
  "quant_method",
  "bits",
  "group_size",
  "activation_scheme",
  "fmt",
  "weight_block_size",
  "is_checkpoint_fp8_serialized",
]);
const DSPARK_SUBCONFIG_KEYS = new Set<string>([
  "enabled",
  "method",
  "num_hidden_layers",
  "num_layers",
  "num_dspark_layers",
  "max_draft_tokens",
  "num_speculative_tokens",
  "hidden_size",
  "num_attention_heads",
  "num_key_value_heads",
  "head_dim",
  "intermediate_size",
  "moe_intermediate_size",
  "n_routed_experts",
  "num_experts",
  "num_local_experts",
  "num_experts_per_tok",
  "num_experts_per_token",
  "n_shared_experts",
  "num_shared_experts",
  "shared_expert_intermediate_size",
  "shares_embed_tokens",
  "tie_embed_tokens",
  "shares_lm_head",
  "tie_lm_head",
  "vocab_size",
  "draft_vocab_size",
  "enable_markov_head",
  "has_markov_head",
  "markov_rank",
  "dspark_markov_rank",
  "enable_confidence_head",
  "has_confidence_head",
  "confidence_head_hidden_size",
  "confidence_hidden_size",
]);

function cleanDsparkSubdict(obj: Json): Json {
  const cleanDspark: Json = {};
  for (const [dk, dv] of Object.entries(obj)) {
    if (!DSPARK_SUBCONFIG_KEYS.has(dk)) continue;
    if (dv === null || isSafePrimitive(dv)) cleanDspark[dk] = dv;
  }
  return cleanDspark;
}

function isSafePrimitive(val: unknown): val is string | number | boolean {
  if (typeof val === "boolean") return true;
  if (typeof val === "number") return Number.isFinite(val);
  if (typeof val === "string") return val.length <= 120;
  return false;
}

const STRUCTURAL_TRUTHY_FLAG_KEYS = new Set<string>([
  "dsa",
  "csa2",
  "use_csa2",
  "cross_stage_attention",
  "uses_sfa_sparse",
  "kda",
  "linear_kda",
  "kimi_linear",
  "use_kda",
  "use_engram",
]);

const ALREADY_SCALED_ROPE_TYPES = new Set<string>([
  "su",
  "longrope",
  "llama3",
  "yarn",
  "deepseek_yarn",
  "deepseek_llama_scaling",
]);

const ROPE_SCALING_SUBCONFIG_KEYS = new Set<string>([
  "type",
  "rope_type",
  "factor",
  "original_max_position_embeddings",
  "beta_fast",
  "beta_slow",
  "mscale",
  "mscale_all_dim",
  "rope_dim",
  "rope_theta",
  "partial_rotary_factor",
  "apply_yarn_scaling",
  "mrope_section",
  "xdrope_section",
  "mrope_interleaved",
  "low_freq_factor",
  "high_freq_factor",
  "alpha",
  "max_trained_positions",
  "attention_factor",
  "attn_factor",
  "extrapolation_factor",
]);

function cleanRopeSubdict(obj: Json): Json {
  const cleanRope: Json = {};
  for (const [rk, rv] of Object.entries(obj)) {
    if (!ROPE_SCALING_SUBCONFIG_KEYS.has(rk)) continue;
    if (rv === null || isSafePrimitive(rv)) {
      cleanRope[rk] = rv;
    } else if (
      (rk === "mrope_section" || rk === "xdrope_section") &&
      Array.isArray(rv) &&
      rv.length <= 16 &&
      rv.every((x) => Number.isSafeInteger(x))
    ) {
      cleanRope[rk] = [...rv];
    }
  }
  return cleanRope;
}

function pickStructuralScope(scope: Json): Json {
  const out: Json = {};
  for (const [key, val] of Object.entries(scope)) {
    if (key === "architectures" && Array.isArray(val)) {
      const archs = val
        .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80)
        .slice(0, 8);
      if (archs.length > 0) out.architectures = archs;
    } else if (STRUCTURAL_TRUTHY_FLAG_KEYS.has(key)) {
      if (val === null || isSafePrimitive(val)) {
        out[key] = val;
      } else if (val !== undefined) {
        out[key] = isTruthyFlag(val);
      }
    } else if (STRUCTURAL_SCALAR_KEYS.has(key) && (val === null || isSafePrimitive(val))) {
      out[key] = val;
    } else if (key === "layer_types" || key === "mlp_layer_types") {
      if (val === null) {
        out[key] = null;
      } else if (Array.isArray(val)) {
        out[key] = val.filter((x): x is string => typeof x === "string" && x.length <= 64).slice(0, 512);
      }
    } else if (STRUCTURAL_INT_ARRAY_KEYS.has(key)) {
      if (val === null) {
        out[key] = null;
      } else if (Array.isArray(val)) {
        const rawInts = val.filter((x): x is number => Number.isSafeInteger(x));
        const ints = (key === "compress_ratios" ? rawInts : Array.from(new Set(rawInts))).slice(0, 512);
        if (ints.length > 0) out[key] = ints;
        else if (isTruthyFlag(val) && (key === "engram_layers" || key === "engram_layer_ids")) {
          out[key] = [1];
        }
      } else if (typeof val === "number" && Number.isFinite(val)) {
        out[key] = val;
      } else if (isTruthyFlag(val) && (key === "engram_layers" || key === "engram_layer_ids")) {
        out[key] = [1];
      }
    } else if (key === "rope_scaling" || key === "rope_parameters") {
      if (val === null || isSafePrimitive(val)) {
        out[key] = val;
      } else if (Array.isArray(val)) {
        out[key] = [];
      } else if (val && typeof val === "object") {
        const ropeObj = val as Json;
        const rKeys = Object.keys(ropeObj);
        const isNested =
          rKeys.length > 0 &&
          !Object.hasOwn(ropeObj, "rope_type") &&
          !Object.hasOwn(ropeObj, "type") &&
          !rKeys.some((k) => ROPE_SCALING_SUBCONFIG_KEYS.has(k)) &&
          Object.values(ropeObj).every(
            (v) => v === null || (Boolean(v) && typeof v === "object" && !Array.isArray(v)),
          );
        if (isNested) {
          const nestedOut: Json = {};
          for (const [lk, lv] of Object.entries(ropeObj).slice(0, 16)) {
            if (lk.length > 64) continue;
            nestedOut[lk] = lv === null ? null : cleanRopeSubdict(lv as Json);
          }
          if (Object.keys(nestedOut).length > 0) out[key] = nestedOut;
        } else {
          const cleanRope = cleanRopeSubdict(ropeObj);
          if (Object.keys(cleanRope).length > 0) {
            out[key] = cleanRope;
          } else if (key === "rope_scaling") {
            out.rope_scaling = { rope_type: "custom" };
          } else {
            out.rope_parameters = {};
          }
        }
      }
    } else if (key === "engram_config" || key === "engram") {
      if (val === null || typeof val === "boolean") {
        out[key] = val;
      } else if (val && typeof val === "object" && !Array.isArray(val)) {
        const cleanSub: Json = {};
        for (const [sk, sv] of Object.entries(val as Json)) {
          if (!ENGRAM_SUBCONFIG_KEYS.has(sk)) continue;
          if (sv === null || isSafePrimitive(sv)) cleanSub[sk] = sv;
          else if (Array.isArray(sv)) {
            const subInts = Array.from(new Set(sv.filter((x): x is number => Number.isSafeInteger(x)))).slice(
              0,
              512,
            );
            cleanSub[sk] = subInts;
          }
        }
        if (Object.keys(cleanSub).length > 0) out[key] = cleanSub;
        else if (isTruthyFlag(val)) out[key] = key === "engram" ? true : { enabled: true };
      } else if (isTruthyFlag(val)) {
        out[key] = key === "engram" ? true : { enabled: true };
      }
    } else if (key === "linear_attn_config") {
      if (val === null) {
        out.linear_attn_config = null;
      } else if (val && typeof val === "object" && !Array.isArray(val)) {
        const cleanLin: Json = {};
        for (const [lk, lv] of Object.entries(val as Json)) {
          if (
            lk === "num_heads" ||
            lk === "head_dim" ||
            lk === "short_conv_kernel_size" ||
            lk === "gate_lower_bound"
          ) {
            if (lv === null || isSafePrimitive(lv)) cleanLin[lk] = lv;
          }
        }
        if (Object.keys(cleanLin).length > 0) out.linear_attn_config = cleanLin;
      }
    } else if (key === "quantization_config") {
      if (val === null) {
        out.quantization_config = null;
      } else if (val && typeof val === "object" && !Array.isArray(val)) {
        const cleanQuant: Json = {};
        for (const [qk, qv] of Object.entries(val as Json)) {
          if (!QUANT_SUBCONFIG_KEYS.has(qk)) continue;
          if (qv === null || isSafePrimitive(qv)) cleanQuant[qk] = qv;
          else if (Array.isArray(qv) && qv.length <= 8 && qv.every((x) => Number.isFinite(x))) {
            cleanQuant[qk] = qv;
          }
        }
        if (Object.keys(cleanQuant).length > 0) out.quantization_config = cleanQuant;
      }
    } else if (key === "dspark_config" || key === "dspark" || key === "draft_config") {
      if (val === null || typeof val === "boolean") {
        if (key !== "draft_config") out[key] = val;
      } else if (isPlainJsonObject(val)) {
        const cleanDspark = cleanDsparkSubdict(val);
        if (Object.keys(cleanDspark).length > 0) out[key] = cleanDspark;
      }
    }
  }
  return out;
}

/**
 * 提取仅含模型结构与量化维度的最小安全 HF 配置对象，剥离 token / _name_or_path 等无关或敏感字段。
 * 调用方在持久化（localStorage）或写入分享链接（customModel）前必须经过此白名单归一化。
 */
export function extractStructuralHfConfig(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("config 不是 JSON 对象");
  }
  // Ensure the input is a valid, supported HF config first
  const origSpec = parseHfConfig(raw);
  const root = raw as Json;
  const { cfg, nested, visionConfigOmitted } = unwrapTextConfig(root);
  const result: Json = !nested
    ? (() => {
        const flat = pickStructuralScope(cfg);
        if (visionConfigOmitted) flat.vision_config = {};
        return flat;
      })()
    : (() => {
        const top: Json = {};
        if (typeof root.model_type === "string" && root.model_type.length <= 80) {
          top.model_type = root.model_type;
        }
        if (Array.isArray(root.architectures)) {
          const archs = root.architectures
            .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80)
            .slice(0, 8);
          if (archs.length > 0) top.architectures = archs;
        }
        if (typeof root.tie_word_embeddings === "boolean" || root.tie_word_embeddings === null) {
          top.tie_word_embeddings = root.tie_word_embeddings;
        }
        if (typeof root.model_max_length === "number" && Number.isFinite(root.model_max_length)) {
          top.model_max_length = root.model_max_length;
        }
        if (visionConfigOmitted) {
          top.vision_config = {};
        }
        for (const topDsparkKey of ["dspark_config", "dspark", "draft_config"] as const) {
          const dv = root[topDsparkKey];
          if ((dv === null || typeof dv === "boolean") && topDsparkKey !== "draft_config") {
            top[topDsparkKey] = dv;
          } else if (isPlainJsonObject(dv)) {
            const cleanSub = cleanDsparkSubdict(dv);
            if (Object.keys(cleanSub).length > 0) top[topDsparkKey] = cleanSub;
          }
        }
        top.text_config = pickStructuralScope(cfg);
        return top;
      })();
  const cleanSpec = parseHfConfig(result);
  const origErrors = (origSpec.startupConfigErrors ?? []).map((e) => e.id).join("|");
  const cleanErrors = (cleanSpec.startupConfigErrors ?? []).map((e) => e.id).join("|");
  if (origErrors !== cleanErrors) {
    throw new Error("config 含非标量或超长启动校验字段，无法无损压缩进分享链接");
  }
  const canonicalSpecSnapshot = (s: ModelSpec) => ({
    modelType: s.modelType,
    hidden: s.hidden,
    numLayers: s.numLayers,
    numAttentionHeads: s.numAttentionHeads,
    hasRopeScaling: Boolean(s.hasRopeScaling),
    vocab: s.vocab,
    tieWordEmbeddings: s.tieWordEmbeddings,
    rmsNormEps: s.rmsNormEps,
    dtype: s.dtype,
    bytesPerParam: s.bytesPerParam,
    maxPosition: s.maxPosition,
    derivedMaxPosition: s.derivedMaxPosition ?? s.maxPosition,
    autoDefaultMaxPosition: s.autoDefaultMaxPosition ?? s.derivedMaxPosition ?? s.maxPosition,
    modelMaxLength: s.modelMaxLength ?? null,
    numMtpLayers: s.numMtpLayers,
    bundledDspark: s.bundledDspark ?? null,
    engram: s.engram ?? null,
    isMultimodalTextOnly: Boolean(s.isMultimodalTextOnly),
    visionConfigOmitted: Boolean(s.visionConfigOmitted),
    layers: s.layers,
  });
  if (JSON.stringify(canonicalSpecSnapshot(origSpec)) !== JSON.stringify(canonicalSpecSnapshot(cleanSpec))) {
    throw new Error("config 层级结构超过分享链接可无损表达的范围");
  }
  return result;
}
