import { describe, expect, it } from "vitest";
import { parseVllmServeCommand } from "../../sim/doctor/cliParser";
import { runPdConfigDoctor, runSingleConfigDoctor } from "../../sim/doctor/configDoctor";
import { analyzeSingleUpgradeRadar } from "../../sim/doctor/upgradeRadar";
import {
  buildCurrentPlanCliHint,
  evaluateDeployPlan,
  WAVE4_DEMO_PRESETS,
} from "../../sim/modelspec/deployCalculator";
import { parseHfConfig } from "../../sim/modelspec/parseHfConfig";
import { parseAscendStartupLog, reconcileStartupLog } from "../../sim/modelspec/startupLogParser";
import { analyzeTroubleshootInput } from "../../sim/troubleshoot/logAnalyzer";
import { judgeWarGameSubmission } from "../../sim/wargame/judge";
import { getWarGameScenario } from "../../sim/wargame/scenarios";
import { lazyWeight, weightAt } from "../../sim/weights";
import {
  buildCalculatorReturnToFromDeploy,
  buildHardwareDeployHrefFromCommand,
  computeHardwareNodeSlotLayout,
  parseHardwareDeployOverlay,
} from "../model/hardwareDeployOverlay";

function extractDeployPayload(href: string | null) {
  expect(href).not.toBeNull();
  const qs = href!.slice(href!.indexOf("?") + 1);
  const params = new URLSearchParams(qs);
  const parsed = parseHardwareDeployOverlay(params.get("deploy"));
  expect(parsed).not.toBeNull();
  return parsed!;
}

describe("GPT-6.2-Astra Cross-Workbench Audit Regressions (P1 & P2)", () => {
  it("P1-1 & P1-9: validates maxModelLen <= maxPosition, batchedTokens >= maxSeqs, GQA divisibility, and finite inputs", () => {
    const overCtx = evaluateDeployPlan({
      model: "Qwen3-8B",
      cardId: "a2-64g",
      tpSize: 4,
      maxModelLen: 131072,
    });
    expect(overCtx.fourQuestions.q1Fit.verdict).toBe("blocked");
    expect(
      overCtx.fourQuestions.q1Fit.blockers.some((b) => b.id === "calc-max-model-len-exceeds-pos-embeddings"),
    ).toBe(true);

    const badBatch = evaluateDeployPlan({
      model: "Qwen3-8B",
      cardId: "a2-64g",
      tpSize: 1,
      maxNumBatchedTokens: 256,
      maxNumSeqs: 512,
    });
    expect(badBatch.fourQuestions.q1Fit.verdict).toBe("blocked");
    expect(
      badBatch.fourQuestions.q1Fit.blockers.some((b) => b.id === "calc-batched-tokens-lt-max-seqs"),
    ).toBe(true);

    const nanUtil = evaluateDeployPlan({
      model: "Qwen3-8B",
      cardId: "a2-64g",
      gpuMemoryUtilization: Number.NaN,
    });
    expect(nanUtil.fourQuestions.q1Fit.verdict).toBe("blocked");
    expect(Number.isFinite(nanUtil.fourQuestions.q2Capacity.kvPoolPointBytes)).toBe(true);

    expect(() =>
      parseHfConfig({
        model_type: "qwen3",
        hidden_size: 4096,
        num_hidden_layers: 2,
        num_attention_heads: 32,
        num_key_value_heads: 3,
        head_dim: 128,
        intermediate_size: 12288,
        vocab_size: 151936,
      }),
    ).toThrow(/整除/);

    expect(() =>
      parseHfConfig({
        model_type: "qwen3",
        hidden_size: 4096,
        num_hidden_layers: 2,
        num_attention_heads: 32,
        num_key_value_heads: 8,
        head_dim: -128,
        intermediate_size: 12288,
        vocab_size: 151936,
      }),
    ).toThrow(/head_dim/);

    const sc2 = getWarGameScenario("910b3-u090-aclgraph-oom");
    const badCase2 = `${sc2.initialCommand.replace("0.95", "0.88")} --max-num-batched-tokens 128 --max-num-seqs 512`;
    expect(
      judgeWarGameSubmission({
        scenarioId: "910b3-u090-aclgraph-oom",
        selectedOptionId: "C",
        commandText: badCase2,
      }).passed,
    ).toBe(false);
  });

  it("P1-2 & P1-3: preserves exact cardId (a2-32g) and weightPrecision (w8a8 / w4a8 / fp8_block) across CLI -> 3D handoff", () => {
    const planA2_32 = evaluateDeployPlan({
      model: "Qwen3-8B",
      cardId: "a2-32g",
      weightPrecision: "bf16",
      tpSize: 1,
      maxModelLen: 4096,
      gpuMemoryUtilization: 0.92,
    });
    const cliA2 = buildCurrentPlanCliHint(planA2_32);
    const p32 = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(cliA2, {
        cardId: "a2-32g",
        hardwareFamily: "A2",
        allowBlocked: true,
      }),
    );
    expect(p32.cardId).toBe("a2-32g");
    expect(p32.cardGiB).toBe(32);

    const planStaticW8 = evaluateDeployPlan({
      model: "Qwen3-30B-A3B",
      cardId: "a2-64g",
      weightPrecision: "w8a8",
      tpSize: 4,
      enableEp: true,
      maxModelLen: 4096,
    });
    const pStaticW8 = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(buildCurrentPlanCliHint(planStaticW8), {
        cardId: "a2-64g",
        weightPrecisionOverride: "w8a8",
        allowBlocked: true,
      }),
    );
    expect(pStaticW8.calc?.weightPrecision).toBe("w8a8");
    expect(pStaticW8.weightGiB).toBeCloseTo(planStaticW8.stages[2].pointEstimateBytes / 1024 ** 3, 2);

    const planFp8 = evaluateDeployPlan({
      model: "Qwen3-8B",
      cardId: "950dt-128g",
      weightPrecision: "fp8_block",
      tpSize: 4,
      maxModelLen: 4096,
    });
    const cliFp8 = buildCurrentPlanCliHint(planFp8);
    expect(cliFp8).toContain("--quantization fp8");
    const pFp8 = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(cliFp8, { hardwareFamily: "A5", allowBlocked: true }),
    );
    expect(pFp8.calc?.weightPrecision).toBe("fp8_block");
  });

  it("P1-4, P1-5, P1-6 & P1-8: detects PD checkpoint mismatch, bills MLA INT8 at 640 B, accounts shared_expert_dp, and 0-indexes DeepSeek moe_layer_freq", () => {
    const kvP = `'{"kv_connector":"MooncakeConnectorV1","kv_role":"kv_producer","kv_connector_extra_config":{"prefill":{"tp_size":1,"dp_size":1},"decode":{"tp_size":1,"dp_size":1,"pp_size":1}}}'`;
    const kvD = kvP.replace("kv_producer", "kv_consumer");
    const pdMismatch = runPdConfigDoctor(
      `vllm serve Qwen/Qwen3-8B -tp 1 --kv-transfer-config ${kvP}`,
      `vllm serve Qwen/Qwen3-32B -tp 1 --kv-transfer-config ${kvD}`,
      { hardwareFamily: "A2", decodeHardwareFamily: "A2", version: "v0.30.0" },
    );
    expect(pdMismatch.hasBlockers).toBe(true);
    expect(pdMismatch.errors.some((e) => e.id === "pd-model-checkpoint-mismatch")).toBe(true);

    const mlaC8 = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      tpSize: 8,
      ppSize: 2,
      enableEp: true,
      weightPrecision: "w8a8_dynamic",
      kvCacheDtype: "int8",
    });
    expect(mlaC8.wave4Arch.mla?.latentBytesPerTokenPerLayer).toBe(640);

    const pSharded = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(
        `vllm serve deepseek-ai/DeepSeek-V3 -tp 8 -pp 2 --enable-expert-parallel --quantization ascend --max-model-len 4096`,
        { hardwareFamily: "A3", allowBlocked: true },
      ),
    );
    const pReplicated = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(
        `vllm serve deepseek-ai/DeepSeek-V3 -tp 8 -pp 2 --enable-expert-parallel --quantization ascend --max-model-len 4096 --additional-config '{"enable_shared_expert_dp":true}'`,
        { hardwareFamily: "A3", allowBlocked: true },
      ),
    );
    expect(pReplicated.weightGiB).toBeGreaterThan(pSharded.weightGiB + 1.0);

    const dsBase = WAVE4_DEMO_PRESETS.find((d) => d.id === "deepseek-v3-mla")!.config;
    const dsFreq2 = parseHfConfig({
      ...dsBase,
      model_type: "deepseek_v2",
      num_hidden_layers: 4,
      first_k_dense_replace: 1,
      moe_layer_freq: 2,
    });
    expect(dsFreq2.layers.map((l) => l.mlp.kind)).toEqual(["dense", "dense", "moe", "dense"]);
  });

  it("P2 fixes: HCCL_BUFFSIZE, throughput parity, auto maxModelLen, visibleDevices slot 3, UTC offsets, global_rank, 64-bit lazyWeight, and CASE-05 bounds", () => {
    const lowBuff = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(
        "HCCL_BUFFSIZE=200 vllm serve Qwen/Qwen3-30B-A3B -tp 4 --enable-expert-parallel --quantization ascend",
        { hardwareFamily: "A2", allowBlocked: true },
      ),
    );
    const highBuff = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(
        "HCCL_BUFFSIZE=1024 vllm serve Qwen/Qwen3-30B-A3B -tp 4 --enable-expert-parallel --quantization ascend",
        { hardwareFamily: "A2", allowBlocked: true },
      ),
    );
    expect(highBuff.runtimeGiB).toBeGreaterThan(lowBuff.runtimeGiB + 0.4);

    const thrImplicit = extractDeployPayload(
      buildHardwareDeployHrefFromCommand("vllm serve Qwen/Qwen3-8B --performance-mode throughput", {
        hardwareFamily: "A5",
      }),
    );
    const thrExplicit = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(
        "vllm serve Qwen/Qwen3-8B --max-num-batched-tokens 4096 --max-num-seqs 512",
        { hardwareFamily: "A5" },
      ),
    );
    expect(thrImplicit.kvGiB).toBe(thrExplicit.kvGiB);

    const autoLen = extractDeployPayload(
      buildHardwareDeployHrefFromCommand(
        "ASCEND_RT_VISIBLE_DEVICES=6,7 vllm serve Qwen/Qwen3-8B -tp 2 --max-model-len auto --block-size 64",
        { hardwareFamily: "A3" },
      ),
    );
    expect(autoLen.calc?.maxModelLen).toBeUndefined();
    expect(autoLen.calc?.blockSize).toBe(64);
    expect(buildCalculatorReturnToFromDeploy(autoLen)).toContain("bs=64");
    const slotLayout = computeHardwareNodeSlotLayout(autoLen);
    expect(slotLayout.slots[0]?.active).toBe(false);
    expect(slotLayout.slots[3]?.active).toBe(true);

    const radar = analyzeSingleUpgradeRadar(
      parseVllmServeCommand('VLLM_ASCEND_ENABLE_NZ=0 vllm serve Qwen/Qwen3-8B --compilation-config "$GRAPH"'),
      { fromVersion: "v0.23.0", toVersion: "v0.30.0" },
    );
    expect(radar.recommendedSingleCommand).toContain("--compilation-config");

    const ckptOnly = reconcileStartupLog(
      evaluateDeployPlan({ model: "Qwen3-8B", cardId: "a2-64g", tpSize: 4 }),
      parseAscendStartupLog("Checkpoint size: 16 GiB"),
    );
    expect(ckptOnly.byKey.weights.status).toBe("missing");

    const utcDiag = analyzeTroubleshootInput(
      [
        "2026-05-01T10:00:00+08:00 (Worker_TP0 pid=510) global_rank=5 RuntimeError: NPU out of memory",
        "2026-05-01T03:00:00+00:00 [Rank 1] EI0006 Notify wait execute timeout",
      ].join("\n"),
    );
    expect(utcDiag.firstFaultVerdict.rank).toBe(5);
    expect(utcDiag.firstFaultVerdict.timelineEvents?.find((e) => e.rank === 1)?.kind).toBe(
      "confirmed-cascade",
    );

    const bigW = lazyWeight("embedding", [262144, 32768], ["vocab", "hidden"], 0.02);
    expect(weightAt(bigW, 0, 0)).not.toBe(weightAt(bigW, 131072, 0));

    const sc5 = getWarGameScenario("exit-137-cgroup-sigkill");
    const badDevs5 = sc5.initialCommand
      .replace("CUDA_VISIBLE_DEVICES=0,1,2,3", "ASCEND_RT_VISIBLE_DEVICES=16,17,18,19")
      .replace("--shm-size=64m", "--shm-size=16g")
      .replace("--memory=32g", "--memory=128g");
    expect(
      judgeWarGameSubmission({
        scenarioId: "exit-137-cgroup-sigkill",
        selectedOptionId: "B",
        commandText: badDevs5,
      }).passed,
    ).toBe(false);

    const singleEagerOverride = runSingleConfigDoctor(
      `vllm serve Qwen/Qwen3-8B --enforce-eager --compilation-config '{"cudagraph_mode":"FULL_AND_PIECEWISE"}'`,
      { mode: "full", hardwareFamily: "A2", version: "v0.30.0" },
    );
    expect(singleEagerOverride.effectiveInput.cudagraphMode).toBe("NONE");
  });
});
