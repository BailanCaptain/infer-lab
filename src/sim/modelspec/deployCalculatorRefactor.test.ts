import { describe, expect, it } from "vitest";
import {
  evaluateDeployPlan,
  getSmartColocatedStarterDefaults,
  solveMinimalViableColocatedPlan,
  type WeightAnatomyBreakdown,
} from "./deployCalculator";
import { resolveEstimatedSkeletonFromPath, resolveModelFromPreset } from "./modelResolution";

function sumHbmAnatomyBuckets(a: WeightAnatomyBreakdown): number {
  return (
    a.attentionBytes +
    a.denseMlpBytes +
    a.routedExpertBytes +
    a.eplbRedundantBytes +
    a.sharedExpertBytes +
    a.embedLmHeadBytes +
    a.normRouterBytes +
    a.quantScaleBytes +
    a.nzPaddingBytes +
    a.engramNpuBytes
  );
}

describe("deployCalculator refactor: EPLB 冗余专家、shared_expert_dp 与 WeightAnatomyBreakdown 守恒", () => {
  it("EPLB 冗余专家准确计入常驻权重与 scale，保持单步激活权重不变，并校验 A2/310P 与整除约束", () => {
    const base = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      dpSize: 2,
      ppSize: 1,
      enableEp: true,
      enableEplb: true,
      numRedundantExperts: 0,
    });
    const withRedundant = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      dpSize: 2,
      ppSize: 1,
      enableEp: true,
      enableEplb: true,
      numRedundantExperts: 16, // (256 + 16) / 16 = 17 slots/rank (+1 extra expert/rank)
    });

    expect(base.weightAnatomy.eplbRedundantBytes).toBe(0);
    expect(withRedundant.weightAnatomy.eplbRedundantBytes).toBeGreaterThan(0);
    // 1 extra expert out of 16 base experts per rank => ~1/16 of routedExpertBytes
    expect(
      withRedundant.weightAnatomy.eplbRedundantBytes / withRedundant.weightAnatomy.routedExpertBytes,
    ).toBeCloseTo(1 / 16, 4);
    expect(withRedundant.stages[2].pointEstimateBytes).toBeGreaterThan(base.stages[2].pointEstimateBytes);
    // Active weight per token for Roofline MUST remain identical (router still picks logical top-k)
    expect(withRedundant.roofline.activeWeightBytesPerRank).toBe(base.roofline.activeWeightBytesPerRank);
    // A3 with divisible redundant experts has no EPLB blockers
    expect(withRedundant.fourQuestions.q1Fit.blockers.some((b) => b.id.startsWith("calc-eplb-"))).toBe(false);

    // Atlas A2 does NOT support redundant experts
    const onA2 = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a2-64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      dpSize: 2,
      enableEp: true,
      enableEplb: true,
      numRedundantExperts: 16,
    });
    expect(
      onA2.fourQuestions.q1Fit.blockers.some((b) => b.id === "calc-eplb-redundant-unsupported-hardware"),
    ).toBe(true);

    // Indivisible (256 + 10) % 16 !== 0 blocked
    const indivisible = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      dpSize: 2,
      enableEp: true,
      enableEplb: true,
      numRedundantExperts: 10,
    });
    expect(
      indivisible.fourQuestions.q1Fit.blockers.some((b) => b.id === "calc-eplb-redundant-indivisible"),
    ).toBe(true);

    // numRedundantExperts > 0 without enableEplb blocked
    const noEplbFlag = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      dpSize: 2,
      enableEp: true,
      enableEplb: false,
      numRedundantExperts: 16,
    });
    expect(
      noEplbFlag.fourQuestions.q1Fit.blockers.some((b) => b.id === "calc-eplb-redundant-without-eplb"),
    ).toBe(true);
  });

  it("enable_shared_expert_dp 仅在 EP=true 且 TP>1 时令共享专家全量复制", () => {
    const sharded = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      enableEp: true,
      enableSharedExpertDp: false,
    });
    const dpReplicated = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      enableEp: true,
      enableSharedExpertDp: true,
    });
    expect(
      dpReplicated.weightAnatomy.sharedExpertBytes / sharded.weightAnatomy.sharedExpertBytes,
    ).toBeCloseTo(8, 3);

    // When EP is off, enable_shared_expert_dp does NOT activate (per domain4CpPd.ts#L768-L770)
    const noEpOff = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      enableEp: false,
      enableSharedExpertDp: false,
    });
    const noEpOn = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      enableEp: false,
      enableSharedExpertDp: true,
    });
    expect(noEpOn.weightAnatomy.sharedExpertBytes).toBe(noEpOff.weightAnatomy.sharedExpertBytes);
  });

  it("WeightAnatomyBreakdown 10 桶 HBM 严格守恒（覆盖 BF16 / 静态 W8A8 / W8A8_DYNAMIC / W4A8 / A5 MXFP8 / A2 FP8反量化 / Engram / PP分段）", () => {
    const cases = [
      {
        model: "qwen3-32b",
        cardId: "a2-64g" as const,
        weightPrecision: "bf16" as const,
        tpSize: 4,
        ppSize: 2,
      },
      {
        model: "qwen3-30b-a3b",
        cardId: "a2-64g" as const,
        weightPrecision: "w8a8" as const,
        tpSize: 4,
        enableEp: true,
      },
      {
        model: "deepseek-v3-mla",
        cardId: "a3-die64g" as const,
        weightPrecision: "w8a8_dynamic" as const,
        tpSize: 8,
        ppSize: 2,
        enableEp: true,
        enableEplb: true,
        numRedundantExperts: 8,
        enableSharedExpertDp: true,
      },
      {
        model: "qwen3-235b-a22b",
        cardId: "a3-die64g" as const,
        weightPrecision: "w4a8" as const,
        tpSize: 8,
        enableEp: true,
      },
      {
        model: "deepseek-v3-mla",
        cardId: "950dt-128g" as const,
        weightPrecision: "fp8_block" as const,
        tpSize: 8,
        enableEp: true,
      },
      { model: "qwen3-32b", cardId: "a2-64g" as const, weightPrecision: "fp8_block" as const, tpSize: 4 },
      {
        model: "engram-conditional",
        cardId: "a2-64g" as const,
        weightPrecision: "bf16" as const,
        tpSize: 2,
        engramCpuOffload: true,
      },
      {
        model: "engram-conditional",
        cardId: "a2-64g" as const,
        weightPrecision: "bf16" as const,
        tpSize: 2,
        engramCpuOffload: false,
      },
      { model: "hybrid-kda-gqa", cardId: "a2-64g" as const, weightPrecision: "bf16" as const, tpSize: 2 },
      {
        model: "csa2-sparse-mla",
        cardId: "a3-die64g" as const,
        weightPrecision: "w8a8_dynamic" as const,
        tpSize: 8,
        enableEp: true,
      },
    ];

    for (const c of cases) {
      const plan = evaluateDeployPlan(c);
      expect(sumHbmAnatomyBuckets(plan.weightAnatomy)).toBe(plan.weightAnatomy.totalPointBytes);
      expect(plan.weightAnatomy.totalPointBytes).toBe(plan.stages[2].pointEstimateBytes);

      for (const slice of plan.fourQuestions.q2Capacity.ppStageSlices ?? []) {
        expect(sumHbmAnatomyBuckets(slice.weightAnatomy)).toBe(slice.weightAnatomy.totalPointBytes);
        expect(slice.weightAnatomy.totalPointBytes).toBe(slice.wPointBytes);
      }
    }

    // Specific checks: A5 MXFP8 splits 1/32 E8M0 scale into quantScaleBytes without double-counting
    const mxfp8Plan = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "950dt-128g",
      weightPrecision: "fp8_block",
      tpSize: 8,
      enableEp: true,
    });
    expect(mxfp8Plan.weightAnatomy.quantScaleBytes).toBeGreaterThan(0);
    expect(sumHbmAnatomyBuckets(mxfp8Plan.weightAnatomy)).toBe(mxfp8Plan.stages[2].pointEstimateBytes);

    // Engram cpu_offload true vs false
    const engramOff = evaluateDeployPlan({
      model: "engram-conditional",
      cardId: "a2-64g",
      weightPrecision: "bf16",
      tpSize: 2,
      engramCpuOffload: true,
    });
    const engramOn = evaluateDeployPlan({
      model: "engram-conditional",
      cardId: "a2-64g",
      weightPrecision: "bf16",
      tpSize: 2,
      engramCpuOffload: false,
    });
    expect(engramOff.weightAnatomy.engramNpuBytes).toBe(0);
    expect(engramOff.weightAnatomy.engramHostDramBytes).toBeGreaterThan(0);
    expect(engramOn.weightAnatomy.engramNpuBytes).toBeGreaterThan(0);
    expect(engramOn.weightAnatomy.engramHostDramBytes).toBe(0);

    // PP=2 on DeepSeek-V3: stage 0 has 3 dense layers + 28 MoE layers + embed_tokens; stage 1 has 0 dense + 30 MoE + lm_head
    const dsPp2 = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a2-64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      ppSize: 2,
      enableEp: true,
    });
    const slices = dsPp2.fourQuestions.q2Capacity.ppStageSlices!;
    expect(slices.length).toBe(2);
    expect(slices[0]!.weightAnatomy.denseMlpBytes).toBeGreaterThan(0);
    expect(slices[1]!.weightAnatomy.denseMlpBytes).toBe(0);
    expect(slices[0]!.wPointBytes).not.toBe(slices[1]!.wPointBytes);
  });

  it("getSmartColocatedStarterDefaults 为主力模型给出可直接启动的合理起步配比（避免 BF16+TP4 满屏爆红）", () => {
    const keyModels = [
      "deepseek-v3-mla",
      "qwen3-235b-a22b",
      "qwen3-32b",
      "qwen3-8b",
      "qwen3-30b-a3b",
      "glm-5-3-flash",
    ] as const;

    for (const modelId of keyModels) {
      const starter = getSmartColocatedStarterDefaults(modelId, { cardId: "a2-64g" });
      const report = evaluateDeployPlan({
        model: modelId,
        cardId: starter.cardId,
        weightPrecision: starter.weightPrecision,
        kvCacheDtype: starter.kvCacheDtype,
        tpSize: starter.tpSize,
        ppSize: starter.ppSize,
        dpSize: starter.dpSize,
        pcpSize: starter.pcpSize,
        dcpSize: starter.dcpSize,
        enableEp: starter.enableEp,
        gpuMemoryUtilization: starter.gpuMemoryUtilization,
        maxModelLen: starter.maxModelLen,
        cudagraphMode: starter.cudagraphMode,
      });
      expect(report.fourQuestions.q1Fit.verdict).not.toBe("blocked");
      expect(report.fourQuestions.q2Capacity.oomStatus).toBe("fits");
      expect(report.headroomStatus).not.toBe("overflow");
    }

    // Specific realism expectations
    const dsStarter = getSmartColocatedStarterDefaults("deepseek-v3-mla", { cardId: "a2-64g" });
    expect(dsStarter.weightPrecision).toBe("w8a8_dynamic");
    expect(dsStarter.enableEp).toBe(true);
    expect(dsStarter.tpSize * dsStarter.ppSize * dsStarter.dpSize).toBeGreaterThanOrEqual(16);

    const qwen235Starter = getSmartColocatedStarterDefaults("qwen3-235b-a22b", { cardId: "a2-64g" });
    expect(qwen235Starter.weightPrecision).toBe("w8a8_dynamic");
    expect(qwen235Starter.enableEp).toBe(true);

    const qwen32Starter = getSmartColocatedStarterDefaults("qwen3-32b", { cardId: "a2-64g" });
    expect(qwen32Starter.weightPrecision).toBe("bf16");
    expect(qwen32Starter.enableEp).toBe(false);

    const qwen8Starter = getSmartColocatedStarterDefaults("qwen3-8b", { cardId: "a2-64g" });
    expect(qwen8Starter.weightPrecision).toBe("bf16");
    expect(qwen8Starter.tpSize).toBe(1);

    // Works with ModelSpec (e.g. extended preset qwen2.5-72b) & constrained cards
    const qwen72 = resolveModelFromPreset("qwen2.5-72b");
    const qwen72Starter = getSmartColocatedStarterDefaults(qwen72.spec, { cardId: "a2-32g" });
    const qwen72Rep = evaluateDeployPlan({
      model: qwen72.spec,
      cardId: qwen72Starter.cardId,
      weightPrecision: qwen72Starter.weightPrecision,
      tpSize: qwen72Starter.tpSize,
      ppSize: qwen72Starter.ppSize,
      dpSize: qwen72Starter.dpSize,
      enableEp: qwen72Starter.enableEp,
      gpuMemoryUtilization: qwen72Starter.gpuMemoryUtilization,
      maxModelLen: qwen72Starter.maxModelLen,
      cudagraphMode: qwen72Starter.cudagraphMode,
    });
    expect(qwen72Rep.fourQuestions.q1Fit.verdict).not.toBe("blocked");
    expect(qwen72Rep.fourQuestions.q2Capacity.oomStatus).toBe("fits");
  });

  it("solveMinimalViableColocatedPlan 一键修复 OOM、310P 阻断与余量溢出，并保留健康配置不变", () => {
    // DeepSeek-V3 BF16 TP=4 EP=off -> severe OOM -> auto-fix solves into feasible W8A8_DYNAMIC + EP=on
    const fixedDs = solveMinimalViableColocatedPlan({
      model: "deepseek-v3-mla",
      cardId: "a2-64g",
      weightPrecision: "bf16",
      tpSize: 4,
      ppSize: 1,
      dpSize: 1,
      enableEp: false,
      gpuMemoryUtilization: 0.92,
      maxModelLen: 32768,
    });
    expect(fixedDs.solved).toBe(true);
    expect(fixedDs.changed).toBe(true);
    expect(fixedDs.report.fourQuestions.q1Fit.verdict).not.toBe("blocked");
    expect(fixedDs.report.fourQuestions.q2Capacity.oomStatus).toBe("fits");
    expect(fixedDs.report.inputSummary.enableEp).toBe(true);
    expect(fixedDs.changes.length).toBeGreaterThan(0);

    // 310P BF16 + PIECEWISE blocked -> fixed to fp16/w8a8sc + NONE
    const fixed310p = solveMinimalViableColocatedPlan({
      model: "qwen3-8b",
      cardId: "310p-24g",
      weightPrecision: "bf16",
      tpSize: 1,
      cudagraphMode: "PIECEWISE",
      gpuMemoryUtilization: 0.95,
      maxModelLen: 8192,
    });
    expect(fixed310p.solved).toBe(true);
    expect(fixed310p.report.fourQuestions.q1Fit.verdict).not.toBe("blocked");
    expect(fixed310p.report.fourQuestions.q2Capacity.oomStatus).toBe("fits");
    expect(fixed310p.report.inputSummary.cudagraphMode).toBe("NONE");

    // Already healthy config -> no-op
    const healthy = solveMinimalViableColocatedPlan({
      model: "qwen3-8b",
      cardId: "a2-64g",
      weightPrecision: "bf16",
      tpSize: 1,
      gpuMemoryUtilization: 0.92,
      maxModelLen: 32768,
    });
    expect(healthy.solved).toBe(true);
    expect(healthy.changed).toBe(false);
  });

  it("Carbon P2 回归：A3/950DT 未对齐 numRedundantExperts 可自动修齐，且 L3 骨架估算权重/KV 证据标签封顶 [I]", () => {
    // P2 #3: DeepSeek-V3 on A3 with unaligned numRedundantExperts (7 and 8 under TP8 DP2 EP=16)
    for (const badRedundant of [7, 8]) {
      const fixedEplb = solveMinimalViableColocatedPlan({
        model: "deepseek-v3-mla",
        cardId: "a3-die64g",
        weightPrecision: "w8a8_dynamic",
        tpSize: 8,
        ppSize: 1,
        dpSize: 2,
        enableEp: true,
        enableEplb: true,
        numRedundantExperts: badRedundant,
        gpuMemoryUtilization: 0.9,
        maxModelLen: 32768,
      });
      expect(fixedEplb.solved).toBe(true);
      expect(fixedEplb.changed).toBe(true);
      expect(fixedEplb.report.fourQuestions.q1Fit.verdict).not.toBe("blocked");
      expect(fixedEplb.report.fourQuestions.q2Capacity.oomStatus).toBe("fits");
      const alignedRed = fixedEplb.report.inputSummary.numRedundantExperts ?? 0;
      const epWorld = fixedEplb.report.inputSummary.epWorldSize;
      expect((256 + alignedRed) % epWorld).toBe(0);
    }

    // P2 #4: L3 skeleton-estimated spec MUST cap WeightAnatomy evidenceTags and Stage 3/6 at "I"
    const skel72 = resolveEstimatedSkeletonFromPath("/mnt/nfs/corp-llm-72b-v2-ckpt")!;
    const skelPlan = evaluateDeployPlan({
      model: skel72.spec,
      cardId: "a2-64g",
      weightPrecision: "w8a8_dynamic",
      weightNzMode: 0, // even with NZ disabled, skeleton estimate MUST NOT claim "D" or "C"
      tpSize: 4,
      gpuMemoryUtilization: 0.9,
      maxModelLen: 16384,
    });
    for (const tag of Object.values(skelPlan.weightAnatomy.evidenceTags)) {
      expect(tag).toBe("I");
    }
    expect(skelPlan.stages[2].evidenceLevel).toBe("I");
    expect(skelPlan.stages[5].evidenceLevel).toBe("I");
  });
});
