import { describe, expect, it } from "vitest";
import { evaluateDeployPlan, type WeightAnatomyBreakdown } from "./deployCalculator";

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
});
