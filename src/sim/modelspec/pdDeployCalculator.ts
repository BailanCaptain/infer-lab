/**
 * PD 分离双池联合算账引擎（Prefill 池 + Decode 池）。
 * 共享同一份 `ResolvedModelSource`，独立调用 `evaluateDeployPlan` 核算 P / D 各自 7 级显存，
 * 直接复用 `src/sim/rules/domain4CpPd.ts` 全套 Mooncake/NIXL 跨池硬约束，并精确核算：
 * - 连接器方向与 P 端押块语义（MooncakeConnectorV1 / NixlConnector 为 D 主动拉取 + P 延迟释块；MooncakeLayerwiseConnector 为 P 逐层推送、P 完即释放）
 * - 去重后的单请求跨池 KV 传输量与 `kvHeadMergeRatio = min(TP_P, H_kv) / min(TP_D, H_kv)`（MLA 恒为 1:1）
 * - 全集群逻辑卡 / 物理卡 / 节点数与异构硬件标识。
 */

import { domain4Rules } from "../rules/domain4CpPd";
import {
  type CouplingCheckInput,
  type CudaGraphMode,
  DEFAULT_RULE_VERSION,
  type RuleMatch,
  type RuleVersion,
  VERIFIED_COMMITS,
} from "../rules/types";
import { indexerBytesPerTokenLayer, linearStateBytesPerSeqLayer } from "./analyze";
import {
  buildCurrentPlanCliHint,
  type DeployPlanFinding,
  type DeployPlanReport,
  evaluateDeployPlan,
  GIB,
  type KvCacheDtype,
  MIB,
  type WeightPrecision,
} from "./deployCalculator";
import { type AscendCalcCardId, getCardMaxRanksPerNode } from "./deployCards";
import type { ResolvedModelSource } from "./modelResolution";
import type { SupportedPdConnector } from "./scriptImporter";

export interface PoolDeployInput {
  cardId: AscendCalcCardId;
  /** 该池部署多少个独立实例（如 2P4D 中的 2 和 4） */
  instanceCount: number;
  weightPrecision: WeightPrecision;
  activationDtype?: "bfloat16" | "float16" | undefined;
  kvCacheDtype: KvCacheDtype;
  weightNzMode?: 0 | 1 | 2 | undefined;
  tpSize: number;
  ppSize: number;
  dpSize: number;
  dpLocalSize?: number | undefined;
  pcpSize: number;
  dcpSize: number;
  enableEp: boolean;
  enableSharedExpertDp?: boolean | undefined;
  enableEplb?: boolean | undefined;
  dynamicEplb?: boolean | undefined;
  numRedundantExperts?: number | undefined;
  gpuMemoryUtilization: number;
  maxModelLen: number;
  maxNumBatchedTokens: number;
  maxNumSeqs: number;
  cudagraphMode: CudaGraphMode;
  enforceEager?: boolean | undefined;
  useV2ModelRunner?: boolean | undefined;
  hcclBuffsizeMiB?: number | undefined;
  blockSize?: number | undefined;
  userSpecifiedBlockSize?: boolean | undefined;
  visibleDevices?: readonly number[] | undefined;
}

export interface PdDeployPlanInput {
  model: ResolvedModelSource;
  version?: RuleVersion | undefined;
  connector: SupportedPdConnector;
  prefill: PoolDeployInput;
  decode: PoolDeployInput;
  /** P 端在途押块估算：单实例平均并发在途预填充/等待 D 拉取的 token 总量（可选） */
  prefillInflightTokensPerInstance?: number | undefined;
}

export interface PdCrossPoolChecks {
  verdict: "pass" | "warn" | "blocked";
  tpDivisible: boolean;
  decodePpIsOne: boolean;
  decodePcpIsOne: boolean;
  ppPcpMutexOk: boolean;
  gqaC8Allowed: boolean;
  kvDtypeAligned: boolean;
  blockSizeAligned: boolean;
  findings: readonly DeployPlanFinding[];
}

export interface PdKvHandoffAccounting {
  /** 连接器传输方向语义：MooncakeV1 / Nixl 为 D 主动拉取（d-pull），MooncakeLayerwise 为 P 逐层推送（p-push） */
  transferDirection: "d-pull" | "p-push";
  /** KV 头合并比：MLA 为 1；GQA/MHA/MQA 为 min(TP_P, H_kv) / min(TP_D, H_kv) */
  kvHeadMergeRatio: number;
  /** 去重后的全模型单 token 唯一 KV 字节数（不含 TP 复制份，含全 PP 层与稀疏索引器） */
  kvBytesPerTokenGlobal: number;
  /** 混合线性注意力（KDA 等）每请求全层唯一固定递推态字节数 */
  fixedLinearStateBytesGlobal: number;
  /** P 端单卡延迟归还押块占用估算（GiB；MooncakeLayerwise 为 0） */
  prefillHeldWindowGiB: number;
  /** P 端单卡 KV 池扣除在途押块后的剩余余量（GiB，负值表示在途押块超池） */
  prefillPoolMarginAfterHoldGiB: number;
  /** 单条满长请求跨实例唯一 KV（+ 线性递推态）网络传输载荷（MiB） */
  singleReqTransferMiBAtMaxLen: number;
  /** 面向 UI 与 3D 走廊的准确机制说明 */
  handoffMechanismNote: string;
}

export interface PdClusterTotals {
  prefillInstances: number;
  decodeInstances: number;
  prefillRanksPerInstance: number;
  decodeRanksPerInstance: number;
  prefillNodesPerInstance: number;
  decodeNodesPerInstance: number;
  prefillTotalRanks: number;
  decodeTotalRanks: number;
  prefillTotalPhysicalCards: number;
  decodeTotalPhysicalCards: number;
  prefillTotalNodes: number;
  decodeTotalNodes: number;
  totalRanks: number;
  totalPhysicalCards: number;
  totalNodes: number;
  isHeterogeneousHardware: boolean;
}

export interface PdDeployPlanReport {
  model: ResolvedModelSource;
  version: RuleVersion;
  connector: SupportedPdConnector;
  prefillPlan: DeployPlanReport;
  decodePlan: DeployPlanReport;
  crossPoolChecks: PdCrossPoolChecks;
  kvHandoffAccounting: PdKvHandoffAccounting;
  clusterTotals: PdClusterTotals;
}

function getDomain4Rule(id: string) {
  return domain4Rules.find((r) => r.id === id);
}

function ruleMatchToPlanFinding(match: RuleMatch): DeployPlanFinding {
  return {
    id: match.ruleId,
    severity: match.judgment === "error" ? "error" : "warn",
    title: match.title,
    message: match.message,
    ...(match.remediation ? { remediation: match.remediation } : {}),
    sources: match.sources,
  };
}

function resolveEffectiveAutoFloatDtype(plan: DeployPlanReport): "float16" | "bfloat16" {
  const s = plan.inputSummary;
  if (
    s.activationDtype === "float16" ||
    plan.card.family === "310P" ||
    s.weightPrecision === "fp16" ||
    s.weightPrecision === "w8a8sc_310p"
  ) {
    return "float16";
  }
  if (s.activationDtype === "bfloat16" || s.weightPrecision === "bf16") {
    return "bfloat16";
  }
  return plan.spec.dtype === "float16" ? "float16" : "bfloat16";
}

function resolveEffectiveKvDtypeLabel(plan: DeployPlanReport): "float16" | "bfloat16" | "int8" | "mxfp8" {
  const kd = plan.inputSummary.kvCacheDtype;
  if (kd === "int8") return "int8";
  if (kd === "mxfp8") {
    // Per deployCalculator.ts#L4693: MLA falls back to 2B float when mxfp8 KV is requested
    return plan.wave4Arch.hasMla ? resolveEffectiveAutoFloatDtype(plan) : "mxfp8";
  }
  return resolveEffectiveAutoFloatDtype(plan);
}

function resolveKvElemBytesForPool(plan: DeployPlanReport): number {
  const eff = resolveEffectiveKvDtypeLabel(plan);
  if (eff === "int8") return 1;
  if (eff === "mxfp8") return 33 / 32;
  return 2;
}

function computeUniqueGlobalKvBytes(plan: DeployPlanReport): {
  kvBytesPerTokenGlobal: number;
  fixedLinearStateBytesGlobal: number;
  numKvHeads: number;
  numAttentionHeads: number;
} {
  const spec = plan.spec;
  const kvElemBytes = resolveKvElemBytesForPool(plan);
  const ropeElemBytes = Math.max(2, kvElemBytes);
  const usesA5CedAbi = plan.card.family === "A5";
  let kvBytesPerTokenGlobal = 0;
  let fixedLinearStateBytesGlobal = 0;
  let primaryNumKvHeads = 1;
  let primaryNumAttnHeads = spec.numAttentionHeads ?? 1;
  let foundAttn = false;

  for (const layer of spec.layers) {
    const a = layer.attention;
    if (!foundAttn && a.kind !== "linear_kda") {
      primaryNumKvHeads = a.numKvHeads;
      primaryNumAttnHeads = a.numHeads;
      foundAttn = true;
    }
    if (a.kind === "linear_kda") {
      fixedLinearStateBytesGlobal += linearStateBytesPerSeqLayer(a).totalBytes;
      continue;
    }
    // DeepSeek-V4.1 CED/YOCO hardware-fixed cache ABI (deployCalculator.ts#L1190-L1208)
    if (a.isKvSource !== undefined) {
      if (a.isKvSource) {
        const kvWidth = a.kvHeadDim ?? a.kvLoraRank ?? 512;
        const mlaStateBytes = usesA5CedAbi
          ? Math.floor(kvWidth / 2) + Math.floor(kvWidth / 16) * 2
          : kvWidth * 2;
        const idxDim = a.indexHeadDim ?? 128;
        const idxStateBytes = usesA5CedAbi ? Math.floor(idxDim / 2) + Math.floor(idxDim / 32) : idxDim + 2;
        const ratio = Math.max(1, a.kvCompressRatio ?? 1);
        kvBytesPerTokenGlobal += (mlaStateBytes + idxStateBytes) / ratio;
      }
      continue;
    }
    if (a.kind === "mla" || (a.kind === "dsa" && a.kvLoraRank !== undefined)) {
      const kvLora = a.kvLoraRank ?? 512;
      const qkRope = a.qkRopeHeadDim ?? 64;
      // Per deployCalculator.ts#L1152-L1153: qk_rope stays >= 2 B/elem even under int8/c8 KV cache
      const latentPerTok = kvLora * kvElemBytes + qkRope * ropeElemBytes;
      const indexerPerTok = a.kind === "dsa" ? indexerBytesPerTokenLayer(a) : 0;
      kvBytesPerTokenGlobal += latentPerTok + indexerPerTok;
    } else {
      kvBytesPerTokenGlobal += 2 * a.numKvHeads * a.headDim * kvElemBytes;
    }
  }

  return {
    kvBytesPerTokenGlobal,
    fixedLinearStateBytesGlobal,
    numKvHeads: primaryNumKvHeads,
    numAttentionHeads: primaryNumAttnHeads,
  };
}

function computePoolNodesPerInstance(pool: PoolDeployInput, ranksPerInstance: number): number {
  const cardMax = getCardMaxRanksPerNode(pool.cardId);
  const perNodeCap =
    pool.dpLocalSize !== undefined && pool.dpLocalSize >= 1
      ? Math.min(cardMax, pool.dpLocalSize * pool.tpSize * pool.ppSize * pool.pcpSize)
      : cardMax;
  return Math.max(1, Math.ceil(ranksPerInstance / Math.max(1, perNodeCap)));
}

/**
 * 评估 PD 分离双池部署方案（共享模型真源 + 独立双池 7 级显存 + 跨池规则联检 + KV 交接与集群总账）。
 */
export function evaluatePdDeployPlan(input: PdDeployPlanInput): PdDeployPlanReport {
  const version = input.version ?? DEFAULT_RULE_VERSION;
  const evalPool = (pool: PoolDeployInput): DeployPlanReport =>
    evaluateDeployPlan({
      model: input.model.spec,
      ...(input.model.cliModelHint ? { cliModelName: input.model.cliModelHint } : {}),
      cardId: pool.cardId,
      version,
      weightPrecision: pool.weightPrecision,
      ...(pool.activationDtype ? { activationDtype: pool.activationDtype } : {}),
      kvCacheDtype: pool.kvCacheDtype,
      ...(pool.weightNzMode !== undefined ? { weightNzMode: pool.weightNzMode } : {}),
      tpSize: pool.tpSize,
      ppSize: pool.ppSize,
      dpSize: pool.dpSize,
      ...(pool.dpLocalSize !== undefined ? { dpLocalSize: pool.dpLocalSize } : {}),
      pcpSize: pool.pcpSize,
      dcpSize: pool.dcpSize,
      enableEp: pool.enableEp,
      ...(pool.enableSharedExpertDp !== undefined ? { enableSharedExpertDp: pool.enableSharedExpertDp } : {}),
      ...(pool.enableEplb !== undefined ? { enableEplb: pool.enableEplb } : {}),
      ...(pool.dynamicEplb !== undefined ? { dynamicEplb: pool.dynamicEplb } : {}),
      ...(pool.numRedundantExperts !== undefined && pool.numRedundantExperts > 0
        ? { numRedundantExperts: pool.numRedundantExperts }
        : {}),
      gpuMemoryUtilization: pool.gpuMemoryUtilization,
      maxModelLen: pool.maxModelLen,
      maxNumBatchedTokens: pool.maxNumBatchedTokens,
      maxNumSeqs: pool.maxNumSeqs,
      cudagraphMode: pool.cudagraphMode,
      ...(pool.enforceEager !== undefined ? { enforceEager: pool.enforceEager } : {}),
      ...(pool.useV2ModelRunner !== undefined ? { useV2ModelRunner: pool.useV2ModelRunner } : {}),
      ...(pool.hcclBuffsizeMiB !== undefined ? { hcclBuffsizeMiB: pool.hcclBuffsizeMiB } : {}),
      ...(pool.blockSize !== undefined ? { blockSize: pool.blockSize } : {}),
      ...(pool.userSpecifiedBlockSize ? { userSpecifiedBlockSize: true } : {}),
    });

  const prefillPlan = evalPool(input.prefill);
  const decodePlan = evalPool(input.decode);

  const pS = prefillPlan.inputSummary;
  const dS = decodePlan.inputSummary;
  const globalKv = computeUniqueGlobalKvBytes(prefillPlan);
  const hasMla = prefillPlan.wave4Arch.hasMla;
  const hasCsa2 = prefillPlan.wave4Arch.hasCsa2;
  const hasKda = prefillPlan.wave4Arch.hasKda;

  const findings: DeployPlanFinding[] = [];
  const pushRuleMatch = (ruleId: string, ci: CouplingCheckInput): boolean => {
    const rule = getDomain4Rule(ruleId);
    if (!rule) return false;
    const match = rule.evaluate(ci, version);
    if (match) {
      findings.push(ruleMatchToPlanFinding(match));
      return true;
    }
    return false;
  };

  // 1. TP_P % TP_D == 0 (Mooncake): per mooncake-connector.md#L147-L148 & pd-disaggregation.md#L261,
  // pure MLA (hasMla && !hasKda) replicates single latent head across TP and does NOT require TP_P % TP_D == 0;
  // non-MLA (GQA/MHA/MQA) and Hybrid MLA+KDA/Mamba (mooncake_connector.py#L4041) DO enforce TP_P % TP_D == 0.
  const requiresMooncakeTpDivisible = !hasMla || hasKda;
  const tpBlocked = requiresMooncakeTpDivisible
    ? pushRuleMatch("d4-mooncake-tp-p-divisible-tp-d", {
        kvConnector: input.connector,
        prefillTpSize: pS.tpSize,
        decodeTpSize: dS.tpSize,
      })
    : false;
  const tpDivisible = !tpBlocked;

  // 2. Decode PP == 1 (Mooncake)
  const decodePpBlocked = pushRuleMatch("d4-mooncake-decode-pp-eq-1", {
    kvConnector: input.connector,
    kvRole: "kv_consumer",
    ppSize: dS.ppSize,
  });
  const decodePpIsOne = !decodePpBlocked;

  // 3. Decode PCP == 1 (Mooncake)
  const decodePcpBlocked = pushRuleMatch("d4-mooncake-decode-pcp-eq-1", {
    kvConnector: input.connector,
    kvRole: "kv_consumer",
    pcpSize: dS.pcpSize,
  });
  const decodePcpIsOne = !decodePcpBlocked;

  // 4. PP > 1 && PCP > 1 mutex on P or D (Mooncake)
  const pPpPcpBlocked = pushRuleMatch("d4-mooncake-pp-pcp-mutex", {
    kvConnector: input.connector,
    kvRole: "kv_producer",
    ppSize: pS.ppSize,
    pcpSize: pS.pcpSize,
  });
  const dPpPcpBlocked =
    !pPpPcpBlocked &&
    pushRuleMatch("d4-mooncake-pp-pcp-mutex", {
      kvConnector: input.connector,
      kvRole: "kv_consumer",
      ppSize: dS.ppSize,
      pcpSize: dS.pcpSize,
    });
  const ppPcpMutexOk = !pPpPcpBlocked && !dPpPcpBlocked;

  // 5. Mooncake non-layerwise GQA + C8 (int8) KV forbidden
  const eitherC8 = pS.kvCacheDtype === "int8" || dS.kvCacheDtype === "int8";
  const gqaC8Blocked = eitherC8
    ? pushRuleMatch("d4-mooncake-gqa-c8-forbidden", {
        kvConnector: input.connector,
        enableC8Quant: true,
        useMla: hasMla,
        usesSfaSparse: hasCsa2,
        numAttentionHeads: globalKv.numAttentionHeads,
        numKvHeads: globalKv.numKvHeads,
      })
    : false;
  const gqaC8Allowed = !gqaC8Blocked;

  // 6. Effective KV cache dtype alignment between P & D (catches BF16 vs FP16 even when both request "auto")
  const pEffKvDtype = resolveEffectiveKvDtypeLabel(prefillPlan);
  const dEffKvDtype = resolveEffectiveKvDtypeLabel(decodePlan);
  const kvDtypeAligned = pEffKvDtype === dEffKvDtype;
  if (!kvDtypeAligned) {
    findings.push({
      id: "pd-kv-cache-dtype-mismatch",
      severity: "error",
      title: "Prefill 与 Decode 的生效 KV Cache 精度不一致",
      message: `Prefill 生效 KV 精度为 '${pEffKvDtype}'（配置 '${pS.kvCacheDtype}'），Decode 生效 KV 精度为 '${dEffKvDtype}'（配置 '${dS.kvCacheDtype}'），跨实例 KV 布局字节格式不兼容。`,
      remediation: "统一 P / D 两侧的 --kv-cache-dtype 与激活精度（如统一 BF16 或 FP16）。",
      sources: [
        "wiki:pd-disaggregation",
        `vllm-ascend@${VERIFIED_COMMITS.vllmAscendV030}:vllm_ascend/distributed/kv_transfer/kv_p2p/mooncake_connector.py#L2212`,
      ],
    });
  }

  // 7. Effective block_size alignment between P & D
  const blockSizeAligned = pS.effectiveBlockSize === dS.effectiveBlockSize;
  if (!blockSizeAligned) {
    findings.push({
      id: "pd-block-size-mismatch",
      severity: "error",
      title: "Prefill 与 Decode 的生效 block_size 不一致",
      message: `Prefill 生效 block_size=${pS.effectiveBlockSize}，Decode 生效 block_size=${dS.effectiveBlockSize}，分页块大小不同会导致跨实例块号映射错位。`,
      remediation: "在 P / D 两侧显式统一 --block-size（常规 128，MXFP8 需为 512 倍数）。",
      sources: [
        "wiki:pd-disaggregation",
        `vllm-ascend@${VERIFIED_COMMITS.vllmAscendV030}:vllm_ascend/distributed/kv_transfer/kv_p2p/mooncake_connector.py#L2212`,
      ],
    });
  }

  // 8. NixlConnector note on Ascend
  if (input.connector === "NixlConnector") {
    findings.push({
      id: "pd-nixl-ascend-note",
      severity: "warn",
      title: "NixlConnector 为上游通用/CUDA 拉取路径（30s 动态心跳租约）",
      message:
        "昇腾生产集群默认主力连接器为 MooncakeConnectorV1 / MooncakeLayerwiseConnector；NixlConnector 采用 30s 初始租约 + 5s 心跳续约（20s 续约窗口），请确认部署环境已启用对应传输后端。",
      sources: ["wiki:pd-disaggregation"],
    });
  }

  const hasCrossError = findings.some((f) => f.severity === "error");
  const hasCrossWarn = findings.some((f) => f.severity === "warn");
  const crossVerdict: "pass" | "warn" | "blocked" = hasCrossError
    ? "blocked"
    : hasCrossWarn
      ? "warn"
      : "pass";

  // KV Handoff Accounting
  const isLayerwise = input.connector === "MooncakeLayerwiseConnector";
  const transferDirection: "d-pull" | "p-push" = isLayerwise ? "p-push" : "d-pull";

  // Per mooncake-connector.md#L138-L148:
  // MLA replicates single latent head across TP => 1:1; GQA merges min(TP_P, H_kv) / min(TP_D, H_kv)
  const kvHeadMergeRatio = hasMla
    ? 1
    : Math.min(pS.tpSize, Math.max(1, globalKv.numKvHeads)) /
      Math.max(1, Math.min(dS.tpSize, Math.max(1, globalKv.numKvHeads)));

  const transferMaxLen = Math.min(pS.maxModelLen, dS.maxModelLen);
  const singleReqTransferMiBAtMaxLen =
    (globalKv.kvBytesPerTokenGlobal * transferMaxLen + globalKv.fixedLinearStateBytesGlobal) / MIB;

  const inflightTokens = Math.max(
    0,
    input.prefillInflightTokensPerInstance ?? Math.min(pS.maxNumBatchedTokens, pS.maxModelLen),
  );
  const pVirtualBlockTokens = pS.effectiveBlockSize * Math.max(1, pS.dcpSize);
  const pKvBytesPerBlock = prefillPlan.fourQuestions.q2Capacity.kvBytesPerBlock;
  const prefillHeldWindowGiB =
    isLayerwise || pKvBytesPerBlock <= 0 || inflightTokens <= 0
      ? 0
      : (Math.ceil(inflightTokens / Math.max(1, pVirtualBlockTokens)) * pKvBytesPerBlock) / GIB;
  const prefillKvPoolPointGiB = prefillPlan.fourQuestions.q2Capacity.kvPoolPointBytes / GIB;
  const prefillPoolMarginAfterHoldGiB = prefillKvPoolPointGiB - prefillHeldWindowGiB;

  const handoffMechanismNote = isLayerwise
    ? "MooncakeLayerwiseConnector（P 逐层推送）：D 端在 Prefill 启动前预分配目的块，P 端算完每层立即向 D 推送，单请求 P 端完成后立即释放源块（无请求后延迟押块）。"
    : input.connector === "NixlConnector"
      ? "NixlConnector（D 主动拉取 + 30s 动态心跳租约）：P 端完成后延迟归还源块，D 端约每 5s 发心跳续约（20s 续约窗口）并批量拉取，读完回报后 P 释放源块。"
      : "MooncakeConnectorV1（D 主动拉取 + P 延迟释块）：P 端算完提示词后延迟归还源块（失联兜底超时 480s），D 端持地址簿批量直读显存并回报完成后 P 才释放源块。";

  // Cluster totals
  const prefillInstances = Math.max(1, Math.trunc(input.prefill.instanceCount));
  const decodeInstances = Math.max(1, Math.trunc(input.decode.instanceCount));
  const prefillRanksPerInstance = pS.tpSize * pS.ppSize * pS.dpSize * pS.pcpSize;
  const decodeRanksPerInstance = dS.tpSize * dS.ppSize * dS.dpSize * dS.pcpSize;
  const prefillNodesPerInstance = computePoolNodesPerInstance(input.prefill, prefillRanksPerInstance);
  const decodeNodesPerInstance = computePoolNodesPerInstance(input.decode, decodeRanksPerInstance);
  const prefillTotalRanks = prefillInstances * prefillRanksPerInstance;
  const decodeTotalRanks = decodeInstances * decodeRanksPerInstance;
  const prefillTotalPhysicalCards =
    prefillInstances * Math.ceil(prefillRanksPerInstance / prefillPlan.card.diesPerPhysicalCard);
  const decodeTotalPhysicalCards =
    decodeInstances * Math.ceil(decodeRanksPerInstance / decodePlan.card.diesPerPhysicalCard);
  const prefillTotalNodes = prefillInstances * prefillNodesPerInstance;
  const decodeTotalNodes = decodeInstances * decodeNodesPerInstance;

  return {
    model: input.model,
    version,
    connector: input.connector,
    prefillPlan,
    decodePlan,
    crossPoolChecks: {
      verdict: crossVerdict,
      tpDivisible,
      decodePpIsOne,
      decodePcpIsOne,
      ppPcpMutexOk,
      gqaC8Allowed,
      kvDtypeAligned,
      blockSizeAligned,
      findings,
    },
    kvHandoffAccounting: {
      transferDirection,
      kvHeadMergeRatio,
      kvBytesPerTokenGlobal: globalKv.kvBytesPerTokenGlobal,
      fixedLinearStateBytesGlobal: globalKv.fixedLinearStateBytesGlobal,
      prefillHeldWindowGiB,
      prefillPoolMarginAfterHoldGiB,
      singleReqTransferMiBAtMaxLen,
      handoffMechanismNote,
    },
    clusterTotals: {
      prefillInstances,
      decodeInstances,
      prefillRanksPerInstance,
      decodeRanksPerInstance,
      prefillNodesPerInstance,
      decodeNodesPerInstance,
      prefillTotalRanks,
      decodeTotalRanks,
      prefillTotalPhysicalCards,
      decodeTotalPhysicalCards,
      prefillTotalNodes,
      decodeTotalNodes,
      totalRanks: prefillTotalRanks + decodeTotalRanks,
      totalPhysicalCards: prefillTotalPhysicalCards + decodeTotalPhysicalCards,
      totalNodes: prefillTotalNodes + decodeTotalNodes,
      isHeterogeneousHardware: input.prefill.cardId !== input.decode.cardId,
    },
  };
}

/**
 * 一键生成带 `--kv-transfer-config` 的 Prefill (`kv_producer`) 与 Decode (`kv_consumer`) 启动命令。
 */
export function buildPdServeCliCommands(report: PdDeployPlanReport): {
  prefillCommand: string;
  decodeCommand: string;
} {
  const pS = report.prefillPlan.inputSummary;
  const dS = report.decodePlan.inputSummary;
  const extraConfig = {
    prefill: { dp_size: pS.dpSize, tp_size: pS.tpSize },
    decode: { dp_size: dS.dpSize, tp_size: dS.tpSize },
  };
  const pTransfer = JSON.stringify({
    kv_connector: report.connector,
    kv_role: "kv_producer",
    kv_port: 30000,
    kv_connector_extra_config: extraConfig,
  });
  const dTransfer = JSON.stringify({
    kv_connector: report.connector,
    kv_role: "kv_consumer",
    kv_port: 31000,
    kv_connector_extra_config: extraConfig,
  });
  return {
    prefillCommand: `${buildCurrentPlanCliHint(report.prefillPlan)} --port 8100 --kv-transfer-config '${pTransfer}'`,
    decodeCommand: `${buildCurrentPlanCliHint(report.decodePlan)} --port 8200 --kv-transfer-config '${dTransfer}'`,
  };
}
