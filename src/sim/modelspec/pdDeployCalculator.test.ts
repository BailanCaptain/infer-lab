import { describe, expect, it } from "vitest";
import { resolveModelFromPreset } from "./modelResolution";
import { buildPdServeCliCommands, evaluatePdDeployPlan, type PoolDeployInput } from "./pdDeployCalculator";

function makePool(overrides: Partial<PoolDeployInput> = {}): PoolDeployInput {
  return {
    cardId: "a2-64g",
    instanceCount: 1,
    weightPrecision: "w8a8_dynamic",
    kvCacheDtype: "auto",
    tpSize: 4,
    ppSize: 1,
    dpSize: 1,
    pcpSize: 1,
    dcpSize: 1,
    enableEp: true,
    gpuMemoryUtilization: 0.9,
    maxModelLen: 8192,
    maxNumBatchedTokens: 2048,
    maxNumSeqs: 128,
    cudagraphMode: "PIECEWISE",
    ...overrides,
  };
}

describe("pdDeployCalculator: PD 分离双池算账与跨池联检", () => {
  it("支持异构硬件 (Atlas A3 2P -> Atlas A2 4D) 并精确汇总总逻辑卡/物理卡/节点数", () => {
    const model = resolveModelFromPreset("deepseek-v3-mla");
    const report = evaluatePdDeployPlan({
      model,
      connector: "MooncakeConnectorV1",
      prefill: makePool({
        cardId: "a3-die64g",
        instanceCount: 2,
        tpSize: 8,
        dpSize: 2,
        enableEp: true,
        gpuMemoryUtilization: 0.9,
      }),
      decode: makePool({
        cardId: "a2-64g",
        instanceCount: 4,
        tpSize: 4,
        dpSize: 4,
        enableEp: true,
        gpuMemoryUtilization: 0.92,
      }),
    });

    expect(report.crossPoolChecks.verdict).toBe("pass");
    expect(report.crossPoolChecks.tpDivisible).toBe(true);
    expect(report.crossPoolChecks.decodePpIsOne).toBe(true);
    expect(report.crossPoolChecks.decodePcpIsOne).toBe(true);
    expect(report.crossPoolChecks.ppPcpMutexOk).toBe(true);
    expect(report.clusterTotals.isHeterogeneousHardware).toBe(true);
    // P: 2 instances × 16 ranks (A3: 16 ranks/node, 2 dies/card => 8 phys cards, 1 node per instance)
    expect(report.clusterTotals.prefillTotalRanks).toBe(32);
    expect(report.clusterTotals.prefillTotalPhysicalCards).toBe(16);
    expect(report.clusterTotals.prefillTotalNodes).toBe(2);
    // D: 4 instances × 16 ranks (A2: 8 ranks/node, 1 die/card => 16 phys cards, 2 nodes per instance)
    expect(report.clusterTotals.decodeTotalRanks).toBe(64);
    expect(report.clusterTotals.decodeTotalPhysicalCards).toBe(64);
    expect(report.clusterTotals.decodeTotalNodes).toBe(8);
    expect(report.clusterTotals.totalRanks).toBe(96);
    expect(report.clusterTotals.totalPhysicalCards).toBe(80);
    expect(report.clusterTotals.totalNodes).toBe(10);

    // MLA TP8 -> TP4 MUST have kvHeadMergeRatio = 1 (never 2:1!)
    expect(report.kvHandoffAccounting.kvHeadMergeRatio).toBe(1);
    expect(report.kvHandoffAccounting.transferDirection).toBe("d-pull");
    expect(report.kvHandoffAccounting.prefillHeldWindowGiB).toBeGreaterThan(0);

    const cmds = buildPdServeCliCommands(report);
    expect(cmds.prefillCommand).toContain('"kv_role":"kv_producer"');
    expect(cmds.decodeCommand).toContain('"kv_role":"kv_consumer"');
  });

  it("区分 MooncakeLayerwiseConnector (p-push, 无请求后押块) 与 MooncakeConnectorV1 (d-pull, P 延迟押块)", () => {
    const model = resolveModelFromPreset("qwen3-32b");
    const v1 = evaluatePdDeployPlan({
      model,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ tpSize: 8, enableEp: false }),
      decode: makePool({ tpSize: 4, enableEp: false }),
    });
    const lw = evaluatePdDeployPlan({
      model,
      connector: "MooncakeLayerwiseConnector",
      prefill: makePool({ tpSize: 8, enableEp: false }),
      decode: makePool({ tpSize: 4, enableEp: false }),
    });

    expect(v1.kvHandoffAccounting.transferDirection).toBe("d-pull");
    expect(v1.kvHandoffAccounting.prefillHeldWindowGiB).toBeGreaterThan(0);
    expect(v1.kvHandoffAccounting.handoffMechanismNote).toContain("主动拉取");

    expect(lw.kvHandoffAccounting.transferDirection).toBe("p-push");
    expect(lw.kvHandoffAccounting.prefillHeldWindowGiB).toBe(0);
    expect(lw.kvHandoffAccounting.handoffMechanismNote).toContain("逐层推送");

    // Qwen3-32B has numKvHeads=8: TP_P=8 -> TP_D=4 => min(8,8)/min(4,8) = 2
    expect(v1.kvHandoffAccounting.kvHeadMergeRatio).toBe(2);
  });

  it("跨池硬约束联检：TP_P%TP_D!=0、PP_D>1、PCP_D>1、PP+PCP 互斥、GQA+C8 禁用、kv_dtype/block_size 失配", () => {
    const qwen32 = resolveModelFromPreset("qwen3-32b");

    // TP_P=4, TP_D=8 blocked
    const badTp = evaluatePdDeployPlan({
      model: qwen32,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ tpSize: 4, enableEp: false }),
      decode: makePool({ tpSize: 8, enableEp: false }),
    });
    expect(badTp.crossPoolChecks.verdict).toBe("blocked");
    expect(badTp.crossPoolChecks.tpDivisible).toBe(false);

    // PP_D=2 blocked
    const badDecodePp = evaluatePdDeployPlan({
      model: qwen32,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ tpSize: 4, ppSize: 2, enableEp: false }),
      decode: makePool({ tpSize: 4, ppSize: 2, enableEp: false }),
    });
    expect(badDecodePp.crossPoolChecks.verdict).toBe("blocked");
    expect(badDecodePp.crossPoolChecks.decodePpIsOne).toBe(false);

    // PCP_D=2 blocked & P side PP>1 + PCP>1 mutex blocked
    const badPcp = evaluatePdDeployPlan({
      model: qwen32,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ tpSize: 4, ppSize: 2, pcpSize: 2, enableEp: false, useV2ModelRunner: true }),
      decode: makePool({ tpSize: 4, ppSize: 1, pcpSize: 2, enableEp: false, useV2ModelRunner: true }),
    });
    expect(badPcp.crossPoolChecks.decodePcpIsOne).toBe(false);
    expect(badPcp.crossPoolChecks.ppPcpMutexOk).toBe(false);

    // GQA + int8 (C8) forbidden on MooncakeConnectorV1, allowed on MooncakeLayerwiseConnector
    const badC8 = evaluatePdDeployPlan({
      model: qwen32,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ tpSize: 4, kvCacheDtype: "int8", enableEp: false }),
      decode: makePool({ tpSize: 4, kvCacheDtype: "int8", enableEp: false }),
    });
    expect(badC8.crossPoolChecks.gqaC8Allowed).toBe(false);
    expect(badC8.crossPoolChecks.verdict).toBe("blocked");

    const okC8Layerwise = evaluatePdDeployPlan({
      model: qwen32,
      connector: "MooncakeLayerwiseConnector",
      prefill: makePool({ tpSize: 4, kvCacheDtype: "int8", enableEp: false }),
      decode: makePool({ tpSize: 4, kvCacheDtype: "int8", enableEp: false }),
    });
    expect(okC8Layerwise.crossPoolChecks.gqaC8Allowed).toBe(true);
    expect(okC8Layerwise.crossPoolChecks.verdict).toBe("pass");

    // kv_dtype mismatch + block_size mismatch
    const mismatch = evaluatePdDeployPlan({
      model: qwen32,
      connector: "MooncakeLayerwiseConnector",
      prefill: makePool({
        tpSize: 4,
        kvCacheDtype: "auto",
        blockSize: 128,
        userSpecifiedBlockSize: true,
        enableEp: false,
      }),
      decode: makePool({
        tpSize: 4,
        kvCacheDtype: "int8",
        blockSize: 64,
        userSpecifiedBlockSize: true,
        enableEp: false,
      }),
    });
    expect(mismatch.crossPoolChecks.kvDtypeAligned).toBe(false);
    expect(mismatch.crossPoolChecks.blockSizeAligned).toBe(false);
    expect(mismatch.crossPoolChecks.verdict).toBe("blocked");
  });

  it("跨池单请求 KV 传输量对 TP 复制头去重，且 GQA KV 复制场景 kvHeadMergeRatio=1", () => {
    // Qwen3-30B-A3B has numKvHeads=4: TP_P=8 replicates KV heads 2x, TP_D=4 has 1 head/rank
    const qwen30b = resolveModelFromPreset("qwen3-30b-a3b");
    const rTp8 = evaluatePdDeployPlan({
      model: qwen30b,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ tpSize: 8 }),
      decode: makePool({ tpSize: 4 }),
    });
    const rTp4 = evaluatePdDeployPlan({
      model: qwen30b,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ tpSize: 4 }),
      decode: makePool({ tpSize: 4 }),
    });
    // Unique KV transfer size MUST NOT double when TP_P increases from 4 to 8
    expect(rTp8.kvHandoffAccounting.singleReqTransferMiBAtMaxLen).toBeCloseTo(
      rTp4.kvHandoffAccounting.singleReqTransferMiBAtMaxLen,
      4,
    );
    expect(rTp8.kvHandoffAccounting.kvHeadMergeRatio).toBe(1);
  });

  it("P2 回归：MLA int8 保留 rope 2B、MLA mxfp8 回退 2B，且识别 auto 下 BF16 与 FP16 异构失配", () => {
    const ds = resolveModelFromPreset("deepseek-v3-mla");
    const mlaInt8 = evaluatePdDeployPlan({
      model: ds,
      connector: "MooncakeLayerwiseConnector",
      prefill: makePool({ tpSize: 8, kvCacheDtype: "int8" }),
      decode: makePool({ tpSize: 4, kvCacheDtype: "int8" }),
    });
    // 61 layers × (512 * 1 + 64 * 2) = 61 * 640 = 39040 B/tok (NOT 61 * 576)
    expect(mlaInt8.kvHandoffAccounting.kvBytesPerTokenGlobal).toBe(61 * 640);

    const mlaMxfp8 = evaluatePdDeployPlan({
      model: ds,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ cardId: "950dt-128g", tpSize: 8, kvCacheDtype: "mxfp8" }),
      decode: makePool({ cardId: "950dt-128g", tpSize: 4, kvCacheDtype: "mxfp8" }),
    });
    // MLA falls back to 2 B/elem under mxfp8: 61 × (512 + 64) × 2 = 70272 B/tok
    expect(mlaMxfp8.kvHandoffAccounting.kvBytesPerTokenGlobal).toBe(61 * 576 * 2);

    // "auto" on A2 (BF16) vs "auto" on 310P (FP16) MUST flag kvDtypeAligned = false
    const qwen8 = resolveModelFromPreset("qwen3-8b");
    const autoMismatch = evaluatePdDeployPlan({
      model: qwen8,
      connector: "MooncakeConnectorV1",
      prefill: makePool({
        cardId: "a2-64g",
        weightPrecision: "bf16",
        kvCacheDtype: "auto",
        tpSize: 4,
        enableEp: false,
      }),
      decode: makePool({
        cardId: "310p-24g",
        weightPrecision: "fp16",
        kvCacheDtype: "auto",
        tpSize: 2,
        enableEp: false,
      }),
    });
    expect(autoMismatch.crossPoolChecks.kvDtypeAligned).toBe(false);
    expect(autoMismatch.crossPoolChecks.verdict).toBe("blocked");
  });

  it("Gate 2 P1/P2 回归：纯 MLA 允许 TP_P=4 -> TP_D=8、混合 MLA+KDA 阻断，且 DeepSeek-V3 PD 命令输出规范模型名", () => {
    const ds = resolveModelFromPreset("deepseek-v3-mla");
    const pureMla = evaluatePdDeployPlan({
      model: ds,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ cardId: "a3-die64g", tpSize: 4, dpSize: 2, enableEp: true }),
      decode: makePool({ cardId: "a2-64g", tpSize: 8, dpSize: 2, enableEp: true }),
    });
    expect(pureMla.crossPoolChecks.tpDivisible).toBe(true);
    expect(pureMla.crossPoolChecks.verdict).toBe("pass");

    const cmds = buildPdServeCliCommands(pureMla);
    expect(cmds.prefillCommand).toContain("deepseek-ai/DeepSeek-V3");
    expect(cmds.decodeCommand).toContain("deepseek-ai/DeepSeek-V3");
    expect(cmds.prefillCommand).not.toContain("DeepseekV3ForCausalLM");

    // Hybrid MLA + KDA (GLM-5.3-Flash): TP_P=4 -> TP_D=8 MUST be blocked
    const glm53 = resolveModelFromPreset("glm-5-3-flash");
    const hybridMlaKda = evaluatePdDeployPlan({
      model: glm53,
      connector: "MooncakeConnectorV1",
      prefill: makePool({ cardId: "a3-die64g", tpSize: 4, dpSize: 2, enableEp: true }),
      decode: makePool({ cardId: "a2-64g", tpSize: 8, dpSize: 2, enableEp: true }),
    });
    expect(hybridMlaKda.crossPoolChecks.tpDivisible).toBe(false);
    expect(hybridMlaKda.crossPoolChecks.verdict).toBe("blocked");
  });
});
