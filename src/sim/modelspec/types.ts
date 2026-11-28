/**
 * ModelSpec：从 HuggingFace config.json 归一化得到的模型结构描述。
 * 它是全站唯一的形状来源：教学章时间轴、画面图元、工作台数字都从它派生。
 */

export type AttentionKind = "mha" | "gqa" | "mqa" | "mla" | "linear_kda" | "dsa";

export interface AttentionSpec {
  kind: AttentionKind;
  numHeads: number;
  numKvHeads: number;
  headDim: number;
  /** Qwen3 系列在 RoPE 前对 q/k 做 per-head RMSNorm */
  qkNorm: boolean;
  bias: boolean;
  ropeTheta: number;
  /** MLA 专用（Wave 4 解锁） */
  qLoraRank?: number;
  kvLoraRank?: number;
  qkRopeHeadDim?: number;
  qkNopeHeadDim?: number;
  vHeadDim?: number;
  /** CSA2 / DSA 稀疏索引器专用（Wave 4 解锁） */
  sparseTopK?: number;
  indexHeadDim?: number;
  indexNumHeads?: number;
  indexerKvDtype?: string;
  indexerKvElemBytes?: number;
  indexerQuantEnabled?: boolean;
  /** GLM-5.3-Flash KPool 索引器压缩率（tokens_per_state，默认 1） */
  indexKpool?: number;
  /** DeepSeek-V4.1 CED/YOCO 跨层共享主 KV 与压缩比（vllm_ascend/models/deepseek_v41） */
  kvSourceLayer?: number;
  isKvSource?: boolean;
  kvCompressRatio?: number;
  isCandidateSource?: boolean;
  kvHeadDim?: number;
  slidingWindow?: number;
  /** KDA / 线性注意力递推状态专用（Wave 4 解锁） */
  linearNumKeyHeads?: number;
  linearNumValueHeads?: number;
  linearKeyHeadDim?: number;
  linearValueHeadDim?: number;
  linearConvKernelDim?: number;
  linearStateDtypeBytes?: number;
  linearConvDtypeBytes?: number;
}

export interface EngramSpec {
  enabled: boolean;
  vocabSize: number;
  hiddenSize: number;
  layerIds: number[];
  cpuOffload?: boolean;
  dpSharedMemory: boolean;
  etpSize?: number;
  dtypeBytes: number;
}

export type MlpSpec =
  | { kind: "dense"; intermediate: number; act: string }
  | {
      kind: "moe";
      numExperts: number;
      topK: number;
      moeIntermediate: number;
      numSharedExperts: number;
      sharedIntermediate: number;
      normTopkProb: boolean;
      act: string;
    };

export interface LayerSpec {
  index: number;
  attention: AttentionSpec;
  mlp: MlpSpec;
}

export type Dtype = "bfloat16" | "float16" | "float32" | "int8" | "fp8";

export interface ModelStartupConfigError {
  id: string;
  title: string;
  message: string;
  remediation: string;
  source: string;
}

export interface ModelSpec {
  id: string;
  name: string;
  modelType: string;
  architectures: string[];
  hidden: number;
  numLayers: number;
  numAttentionHeads?: number;
  vocab: number;
  tieWordEmbeddings: boolean;
  rmsNormEps: number;
  dtype: Dtype;
  /** 权重每参数字节（按 dtype；量化模型在 M2 扩展为分模块） */
  bytesPerParam: number;
  initializerRange: number;
  maxPosition: number;
  /** 经 vLLM _get_and_verify_max_len 推导后的最大上下文上限（含 linear/dynamic 等未预乘 factor，YaRN/LongRoPE 不重复乘） */
  derivedMaxPosition?: number | undefined;
  /** vLLM --max-model-len auto / -1 的默认起始上限（LongRoPE 下取 original_max_position_embeddings，其余取 derivedMaxPosition） */
  autoDefaultMaxPosition?: number | undefined;
  /** config.json 顶层或 text_config 声明的 model_max_length（供 --max-model-len 校验优先级使用） */
  modelMaxLength?: number | undefined;
  /** 是否声明了 rope_scaling（如 YaRN / Dynamic NTK）以允许超过原始 max_position_embeddings */
  hasRopeScaling?: boolean;
  /** 模型自带 config.py 在冷启动初始化时直接抛出的不合法/未实现配置项 */
  startupConfigErrors?: readonly ModelStartupConfigError[];
  /** 逐层描述，支持异构模型（不同层不同注意力/MLP 类型） */
  layers: LayerSpec[];
  /** MTP / NextN 预测层数 */
  numMtpLayers: number;
  /** Engram 外挂条件记忆配置（Wave 4 解锁） */
  engram?: EngramSpec;
  /** config 中存在但解析器未使用的字段，页面上显式列出 */
  unrecognized: string[];
  source: { url?: string; note?: string };
}

export const DTYPE_BYTES: Record<Dtype, number> = {
  bfloat16: 2,
  float16: 2,
  float32: 4,
  int8: 1,
  fp8: 1,
};

/** 便捷派生 */
export function attnQDim(a: AttentionSpec): number {
  return a.numHeads * a.headDim;
}
export function attnKvDim(a: AttentionSpec): number {
  return a.numKvHeads * a.headDim;
}
