import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { evaluateDeployPlan } from "../../../sim/modelspec/deployCalculator";
import {
  inferSkeletonFromModelPath,
  parseDraftModelConfigJson,
  parseQuantModelDescription,
  resolveModelFromHfConfigJson,
  resolveModelFromPreset,
  resolveModelFromQuickSkeleton,
} from "../../../sim/modelspec/modelResolution";
import { evaluatePdDeployPlan } from "../../../sim/modelspec/pdDeployCalculator";
import { importDeployScripts } from "../../../sim/modelspec/scriptImporter";
import {
  buildHardwareDeployHrefV2,
  buildOverlayV2FromPdReport,
  isHardwareDeployOverlayV2,
  parseHardwareDeployOverlayAny,
} from "../../model/hardwareDeployOverlay";
import { ConfigDoctorView } from "../ConfigDoctorView";
import {
  buildReconcileJumpSync,
  DeployCalculatorView,
  isCurrentDeployPlanValid,
  resolveCanonicalRecommendedPlan,
  resolveScriptModelSource,
  resolveUiSpeculativeMethod,
} from "../DeployCalculatorView";
import { classifyUniversalWorkbenchInput } from "../workbenchContext";
import { createWorkbenchHandoffStore } from "../workbenchHandoff";
import { PdDeployPanel } from "./PdDeployPanel";
import { SAMPLE_DEPLOY_SCRIPTS, ScriptImportPanel } from "./ScriptImportPanel";
import { WeightAnatomyCard, WeightBoundaryNotices } from "./WeightAnatomyCard";

describe("Deployment Calculator UI Refactor (Weight Anatomy, Script Import, PD Dual-Pool, Doctor Handoff)", () => {
  it("renders WeightAnatomyCard with multi-PP stage tabs, EPLB & shared_expert_dp badges", () => {
    const plan = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      ppSize: 2,
      enableEp: true,
      enableSharedExpertDp: true,
      enableEplb: true,
      numRedundantExperts: 16,
      maxModelLen: 32768,
    });
    const html = renderToStaticMarkup(createElement(WeightAnatomyCard, { plan }));
    expect(html).toContain('data-testid="calc-weight-anatomy"');
    expect(html).toContain('data-testid="calc-weight-anatomy-pp-0"');
    expect(html).toContain('data-testid="calc-weight-anatomy-pp-1"');
    expect(html).toContain("shared_expert_dp 全量复制");
    expect(html).toContain("EPLB +16 冗余专家");
    expect(html).toContain("[C]");
    expect(html).toContain("[D]");
  });

  it("renders ScriptImportPanel across L1 matched preset, L2 unknown path cat helper, L3 skeleton, and P+D auto-split", () => {
    const unknownScript = SAMPLE_DEPLOY_SCRIPTS["single-unknown"].single!;
    const unknownBundle = importDeployScripts({ mode: "single", scriptText: unknownScript });
    const l2Html = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: unknownScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: unknownBundle,
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: null,
        weightTierMode: "auto",
        onWeightTierModeChange: () => {},
        selectedPresetId: "qwen3-8b",
        onSelectExtendedPreset: () => {},
        customConfigJson: "",
        onCustomConfigJsonChange: () => {},
        quantDescJson: "",
        onQuantDescJsonChange: () => {},
        customConfigError: "config.json 内容为空",
        skeleton: {
          totalParamsB: 72,
          numLayers: 80,
          hiddenSize: 8192,
          numAttentionHeads: 64,
          numKvHeads: 8,
          archKind: "dense",
        },
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(l2Html).toContain('data-testid="calc-weight-resolver"');
    expect(l2Html).toContain("L2 补齐 config.json");
    expect(l2Html).toContain("cat &quot;/mnt/nfs/corp-llm-72b-v2-ckpt/config.json&quot;");
    expect(l2Html).toContain("--enable-lora");

    const skelModel = resolveModelFromQuickSkeleton({
      displayName: "72B 内部骨架",
      totalParamsB: 72,
      numLayers: 80,
      hiddenSize: 8192,
      numAttentionHeads: 64,
      numKvHeads: 8,
      archKind: "dense",
    });
    const l3Html = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: unknownScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: unknownBundle,
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: skelModel,
        weightTierMode: "quick-skeleton",
        onWeightTierModeChange: () => {},
        selectedPresetId: "qwen3-8b",
        onSelectExtendedPreset: () => {},
        customConfigJson: "",
        onCustomConfigJsonChange: () => {},
        quantDescJson: "",
        onQuantDescJsonChange: () => {},
        customConfigError: null,
        skeleton: skelModel.skeleton!,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(l3Html).toContain('data-testid="calc-resolver-skeleton-form"');
    expect(l3Html).toContain("L3 骨架估算 [I]");

    const combinedPdText = `${SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].prefill!}\n\n${SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].decode!}`;
    const splitBundle = importDeployScripts({ mode: "single", scriptText: combinedPdText });
    expect(splitBundle.autoSplitFromSinglePaste).toBe(true);
    const splitHtml = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: combinedPdText,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: splitBundle,
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: resolveModelFromPreset("qwen3-30b-a3b"),
        weightTierMode: "auto",
        onWeightTierModeChange: () => {},
        selectedPresetId: "qwen3-30b-a3b",
        onSelectExtendedPreset: () => {},
        customConfigJson: "",
        onCustomConfigJsonChange: () => {},
        quantDescJson: "",
        onQuantDescJsonChange: () => {},
        customConfigError: null,
        skeleton: skelModel.skeleton!,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(splitHtml).toContain('data-testid="calc-script-autosplit-banner"');
    expect(splitHtml).toContain("切到 PD 分离双池视图");
  });

  it("renders PdDeployPanel for heterogeneous A3->A2, Layerwise zero-hold semantics, and Overlay v2 pd-overview link", () => {
    const model = resolveModelFromPreset("qwen3-30b-a3b");
    const prefill = {
      cardId: "a3-die64g" as const,
      instanceCount: 2,
      weightPrecision: "w8a8_dynamic" as const,
      kvCacheDtype: "auto" as const,
      tpSize: 8,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: true,
      gpuMemoryUtilization: 0.9,
      maxModelLen: 32768,
      maxNumBatchedTokens: 4096,
      maxNumSeqs: 128,
      cudagraphMode: "PIECEWISE" as const,
    };
    const decode = {
      cardId: "a2-64g" as const,
      instanceCount: 4,
      weightPrecision: "w8a8_dynamic" as const,
      kvCacheDtype: "auto" as const,
      tpSize: 4,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: true,
      gpuMemoryUtilization: 0.92,
      maxModelLen: 32768,
      maxNumBatchedTokens: 2048,
      maxNumSeqs: 256,
      cudagraphMode: "PIECEWISE" as const,
    };
    const report = evaluatePdDeployPlan({
      model,
      version: "v0.30.0",
      connector: "MooncakeLayerwiseConnector",
      prefill,
      decode,
    });
    const href = buildHardwareDeployHrefV2(buildOverlayV2FromPdReport(report, { modelKey: "qwen3-30b-a3b" }));
    const html = renderToStaticMarkup(
      createElement(PdDeployPanel, {
        prefill,
        decode,
        connector: "MooncakeLayerwiseConnector",
        prefillInflightTokens: 4096,
        version: "v0.30.0",
        report,
        hardware3dPdHref: href,
        onPrefillPatch: () => {},
        onDecodePatch: () => {},
        onConnectorChange: () => {},
        onPrefillInflightTokensChange: () => {},
        onVersionChange: () => {},
        onHandoffPdToDoctor: () => {},
      }),
    );
    expect(html).toContain('data-testid="calc-pd-panel"');
    expect(html).toContain('data-testid="pd-layerwise-zero-hold-pill"');
    expect(html).toContain("在途押块 = 0 GiB");
    expect(html).toContain("异构双池");
    expect(html).toContain("2P4D");
    expect(html).toContain('data-testid="calc-open-3d-pd-overview"');
    expect(html).toContain("level=pd-overview");
    expect(html).toContain('data-testid="pd-prefill-weight-anatomy"');
    expect(html).toContain('data-testid="pd-decode-weight-anatomy"');
  });

  it("renders DeployCalculatorView in PD & script modes, ConfigDoctorView PD 3D overview + calculator handoff, and universal P+D classification", () => {
    const pdCalcHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams("tab=calculator&topology=pd&preset=qwen3-30b-a3b"),
      }),
    );
    expect(pdCalcHtml).toContain('data-testid="calc-mode-deck"');
    expect(pdCalcHtml).toContain('data-testid="calc-pd-panel"');
    expect(pdCalcHtml).toContain('data-testid="calc-open-3d-pd-overview"');

    const multiNodeHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams(
          "tab=calculator&preset=deepseek-v3-mla&card=a2-64g&precision=w8a8_dynamic&tp=8&pp=2&ep=1",
        ),
      }),
    );
    expect(multiNodeHtml).toContain('data-testid="calc-weight-anatomy"');
    expect(multiNodeHtml).toContain("level=cluster");
    expect(multiNodeHtml).toContain("2机·TP=8·PP=2");

    const docPdHtml = renderToStaticMarkup(
      createElement(ConfigDoctorView, {
        mode: "full",
        isActive: true,
        searchParams: new URLSearchParams("tab=doctor&topology=pd"),
      }),
    );
    expect(docPdHtml).toContain('data-testid="doctor-open-3d-pd-overview"');
    expect(docPdHtml).toContain('data-testid="doctor-send-to-calculator"');
    const pdHrefMatch = /data-testid="doctor-open-3d-pd-overview"[^>]*href="([^"]+)"/.exec(docPdHtml);
    expect(pdHrefMatch).not.toBeNull();
    const pdHref = pdHrefMatch![1]!.replaceAll("&amp;", "&");
    expect(pdHref).toContain("level=pd-overview");
    const deployParam = new URLSearchParams(pdHref.slice("#/hardware?".length)).get("deploy");
    const parsedV2 = parseHardwareDeployOverlayAny(deployParam);
    expect(parsedV2).not.toBeNull();
    expect(isHardwareDeployOverlayV2(parsedV2!)).toBe(true);

    // Bidirectional script handoff store + universal P+D classifier
    const store = createWorkbenchHandoffStore();
    store.sendToCalculatorScript({
      topology: "pd",
      prefillScriptText: SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].prefill,
      decodeScriptText: SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].decode,
      cardId: "a3-die64g",
      decodeCardId: "a2-64g",
      version: "v0.30.0",
      sourceLabel: "配置体检",
    });
    const consumed = store.consumeCalculatorScript(0);
    expect(consumed?.topology).toBe("pd");
    expect(consumed?.cardId).toBe("a3-die64g");
    expect(consumed?.decodeCardId).toBe("a2-64g");
    expect(store.consumeCalculatorScript(0)).toBeNull();

    const pdClassified = classifyUniversalWorkbenchInput(
      `${SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].prefill!}\n${SAMPLE_DEPLOY_SCRIPTS["pd-hetero"].decode!}`,
    );
    expect(pdClassified?.kind).toBe("serve-command");
    expect(pdClassified?.badge).toBe("vllm serve P+D 双脚本");
  });

  it("Gate-2 regressions: NixlConnector & pure MLA PD chips stay factually accurate, A2 blocked EPLB hides active badge, empty L2 config suppresses alert", () => {
    // 1. NixlConnector with TP_P=4, TP_D=8, PP_D=2 must NEVER display false Mooncake "✓ TP_P(4) % TP_D(8) == 0"
    const nixlModel = resolveModelFromPreset("qwen3-30b-a3b");
    const nixlPrefill = {
      cardId: "a2-64g" as const,
      instanceCount: 1,
      weightPrecision: "w8a8_dynamic" as const,
      kvCacheDtype: "auto" as const,
      tpSize: 4,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: true,
      gpuMemoryUtilization: 0.9,
      maxModelLen: 32768,
      maxNumBatchedTokens: 4096,
      maxNumSeqs: 128,
      cudagraphMode: "PIECEWISE" as const,
    };
    const nixlDecode = { ...nixlPrefill, tpSize: 8, ppSize: 2, pcpSize: 2 };
    const nixlReport = evaluatePdDeployPlan({
      model: nixlModel,
      version: "v0.30.0",
      connector: "NixlConnector",
      prefill: nixlPrefill,
      decode: nixlDecode,
    });
    const nixlHtml = renderToStaticMarkup(
      createElement(PdDeployPanel, {
        prefill: nixlPrefill,
        decode: nixlDecode,
        connector: "NixlConnector",
        prefillInflightTokens: 4096,
        version: "v0.30.0",
        report: nixlReport,
        hardware3dPdHref: null,
        onPrefillPatch: () => {},
        onDecodePatch: () => {},
        onConnectorChange: () => {},
        onPrefillInflightTokensChange: () => {},
        onVersionChange: () => {},
        onHandoffPdToDoctor: () => {},
      }),
    );
    expect(nixlHtml).toContain("NIXL 30s 动态心跳租约");
    expect(nixlHtml).not.toContain("TP_P(4) % TP_D(8) == 0");
    expect(nixlHtml).not.toContain("PP_D=2 (需=1)");

    // 2. Pure MLA on Mooncake shows "MLA 1:1 免 TP 整除" rather than false divisibility text
    const mlaModel = resolveModelFromPreset("deepseek-v3-mla");
    const mlaReport = evaluatePdDeployPlan({
      model: mlaModel,
      version: "v0.30.0",
      connector: "MooncakeConnectorV1",
      prefill: { ...nixlPrefill, cardId: "a3-die64g", tpSize: 4 },
      decode: { ...nixlPrefill, cardId: "a3-die64g", tpSize: 8 },
    });
    const mlaHtml = renderToStaticMarkup(
      createElement(PdDeployPanel, {
        prefill: { ...nixlPrefill, cardId: "a3-die64g", tpSize: 4 },
        decode: { ...nixlPrefill, cardId: "a3-die64g", tpSize: 8 },
        connector: "MooncakeConnectorV1",
        prefillInflightTokens: 4096,
        version: "v0.30.0",
        report: mlaReport,
        hardware3dPdHref: null,
        onPrefillPatch: () => {},
        onDecodePatch: () => {},
        onConnectorChange: () => {},
        onPrefillInflightTokensChange: () => {},
        onVersionChange: () => {},
        onHandoffPdToDoctor: () => {},
      }),
    );
    expect(mlaHtml).toContain("MLA 1:1 免 TP 整除");
    expect(mlaHtml).not.toContain("TP_P(4) % TP_D(8) == 0");

    // 3. Atlas A2 (blocked by Q1 EPLB hardware gate) & EP=off (0-byte eplbRedundantBytes) must NOT render active EPLB pill
    const a2BlockedEplbPlan = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a2-64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      ppSize: 2,
      enableEp: true,
      enableEplb: true,
      numRedundantExperts: 16,
    });
    expect(a2BlockedEplbPlan.fourQuestions.q1Fit.blockers.some((b) => b.id.includes("eplb"))).toBe(true);
    const a2Html = renderToStaticMarkup(createElement(WeightAnatomyCard, { plan: a2BlockedEplbPlan }));
    expect(a2Html).not.toContain("EPLB +16 冗余专家");

    const epOffPlan = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      ppSize: 2,
      enableEp: false,
      enableEplb: true,
      numRedundantExperts: 16,
    });
    expect(epOffPlan.weightAnatomy.eplbRedundantBytes).toBe(0);
    const epOffHtml = renderToStaticMarkup(createElement(WeightAnatomyCard, { plan: epOffPlan }));
    expect(epOffHtml).not.toContain("EPLB +16 冗余专家");

    // 4. Empty L2 config.json suppresses red error alert box
    const emptyL2Html = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: SAMPLE_DEPLOY_SCRIPTS["single-unknown"].single!,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: importDeployScripts({
          mode: "single",
          scriptText: SAMPLE_DEPLOY_SCRIPTS["single-unknown"].single!,
        }),
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: null,
        weightTierMode: "hf-config-json",
        onWeightTierModeChange: () => {},
        selectedPresetId: "qwen3-8b",
        onSelectExtendedPreset: () => {},
        customConfigJson: "   ",
        onCustomConfigJsonChange: () => {},
        quantDescJson: "",
        onQuantDescJsonChange: () => {},
        customConfigError: "config.json 内容为空",
        skeleton: {
          totalParamsB: 72,
          numLayers: 80,
          hiddenSize: 8192,
          numAttentionHeads: 64,
          numKvHeads: 8,
          archKind: "dense",
        },
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(emptyL2Html).not.toContain('data-testid="calc-resolver-config-error"');
  });

  it("UX Polish (Tasks 1-3): renders 2-column split workbench, grouped model dropdown, PD smart starters, one-click autofix CTA, and preserves embed/reconcile modes", () => {
    // 1. Full colocated: 42%/58% split, grouped <select> with 3 <optgroup>s, single-row top deck
    const fullHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams("tab=calculator"),
      }),
    );
    expect(fullHtml).toContain('data-testid="calc-workbench-split"');
    expect(fullHtml).toContain('data-testid="calc-col-left"');
    expect(fullHtml).toContain('data-testid="calc-col-right"');
    expect(fullHtml).toContain('data-testid="calc-model-select"');
    expect(fullHtml).toContain('<optgroup label="标准主线">');
    expect(fullHtml).toContain('<optgroup label="MoE">');
    expect(fullHtml).toContain('<optgroup label="异构 MLA·KDA·Engram">');
    expect(fullHtml).toContain("+ config.json");
    expect(fullHtml).toContain("选模型从零算");
    expect(fullHtml).toContain("贴部署脚本反算");
    expect(fullHtml).toContain("已有日志对账");
    expect(fullHtml).toContain("混部单池");
    expect(fullHtml).toContain("PD 分离双池");

    // 2. PD mode with DeepSeek-V3 starts directly with smart healthy 2P4D starter defaults (no initial OOM!)
    const pdDsHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams("tab=calculator&topology=pd&preset=deepseek-v3-mla"),
      }),
    );
    expect(pdDsHtml).toContain('data-testid="pd-col-left"');
    expect(pdDsHtml).toContain('data-testid="pd-col-right"');
    expect(pdDsHtml).toMatch(/双池可部署|可部署（有告警\/余量提示）/);
    expect(pdDsHtml).not.toContain("超预算");
    expect(pdDsHtml).toContain("2P4D");
    expect(pdDsHtml).not.toContain('data-testid="pd-apply-autofix"');

    // 3. Blocked PD panel renders ⚡ 一键修成最小可行配比 button in right-column live verdict bar
    const badPdModel = resolveModelFromPreset("deepseek-v3-mla");
    const badPool = {
      cardId: "a2-64g" as const,
      instanceCount: 1,
      weightPrecision: "bf16" as const,
      kvCacheDtype: "auto" as const,
      tpSize: 2,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: false,
      gpuMemoryUtilization: 0.92,
      maxModelLen: 32768,
      maxNumBatchedTokens: 2048,
      maxNumSeqs: 128,
      cudagraphMode: "PIECEWISE" as const,
    };
    const badPdReport = evaluatePdDeployPlan({
      model: badPdModel,
      version: "v0.30.0",
      connector: "MooncakeConnectorV1",
      prefill: badPool,
      decode: { ...badPool, tpSize: 4 },
    });
    const badPdHtml = renderToStaticMarkup(
      createElement(PdDeployPanel, {
        prefill: badPool,
        decode: { ...badPool, tpSize: 4 },
        connector: "MooncakeConnectorV1",
        prefillInflightTokens: 4096,
        version: "v0.30.0",
        report: badPdReport,
        hardware3dPdHref: null,
        onAutoFix: () => {},
        autoFixSummary: "可自动修正：W8A8_DYNAMIC · EP=开",
        onPrefillPatch: () => {},
        onDecodePatch: () => {},
        onConnectorChange: () => {},
        onPrefillInflightTokensChange: () => {},
        onVersionChange: () => {},
        onHandoffPdToDoctor: () => {},
      }),
    );
    expect(badPdHtml).toContain('data-testid="pd-apply-autofix"');
    expect(badPdHtml).toContain("一键修成最小可行配比");
    expect(badPdHtml).not.toContain("⚡ 一键修成最小可行配比");

    // 3b. P1/P2 verifier regressions:
    //     - Fresh unknown-path script with empty isolated scriptConfigJson never resolves DeepSeek-V3 and surfaces 72B guess callout
    //     - Skeleton-estimate model renders [I] estimation badge inside right-column live verdict
    const unknown72bScript =
      "vllm serve /mnt/nfs/corp-llm-72b-v2-ckpt -tp 4 --quantization w8a8_dynamic --gpu-memory-utilization 0.90 --max-model-len 16384";
    const unknown72bBundle = importDeployScripts({ mode: "single", scriptText: unknown72bScript });
    const freshResolution = resolveScriptModelSource({
      topology: "colocated",
      importedBundle: unknown72bBundle,
      weightTierMode: "auto",
      extendedPresetId: "qwen3-8b",
      scriptConfigJson: "",
      quantDescJson: "",
      skeleton: {
        totalParamsB: 72,
        numLayers: 80,
        hiddenSize: 8192,
        numAttentionHeads: 64,
        numKvHeads: 8,
        archKind: "dense",
      },
    });
    expect(freshResolution.resolved).toBeNull();
    const freshGuessHtml = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: unknown72bScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: unknown72bBundle,
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: freshResolution.resolved,
        weightTierMode: "auto",
        onWeightTierModeChange: () => {},
        selectedPresetId: "qwen3-8b",
        onSelectExtendedPreset: () => {},
        customConfigJson: "",
        onCustomConfigJsonChange: () => {},
        quantDescJson: "",
        onQuantDescJsonChange: () => {},
        customConfigError: freshResolution.error,
        skeleton: {
          totalParamsB: 72,
          numLayers: 80,
          hiddenSize: 8192,
          numAttentionHeads: 64,
          numKvHeads: 8,
          archKind: "dense",
        },
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(freshGuessHtml).toContain('data-testid="calc-resolver-guess-callout"');
    expect(freshGuessHtml).toContain("72B");

    const skel72b = resolveModelFromQuickSkeleton(
      {
        displayName: "72B 近似骨架",
        totalParamsB: 72,
        numLayers: 80,
        hiddenSize: 8192,
        numAttentionHeads: 64,
        numKvHeads: 8,
        archKind: "dense",
      },
      "/mnt/nfs/corp-llm-72b-v2-ckpt",
    );
    const skelPdReport = evaluatePdDeployPlan({
      model: skel72b,
      version: "v0.30.0",
      connector: "MooncakeConnectorV1",
      prefill: { ...badPool, weightPrecision: "w8a8_dynamic", tpSize: 4 },
      decode: { ...badPool, weightPrecision: "w8a8_dynamic", tpSize: 4 },
    });
    const skelPdHtml = renderToStaticMarkup(
      createElement(PdDeployPanel, {
        prefill: { ...badPool, weightPrecision: "w8a8_dynamic", tpSize: 4 },
        decode: { ...badPool, weightPrecision: "w8a8_dynamic", tpSize: 4 },
        connector: "MooncakeConnectorV1",
        prefillInflightTokens: 4096,
        version: "v0.30.0",
        report: skelPdReport,
        hardware3dPdHref: null,
        onPrefillPatch: () => {},
        onDecodePatch: () => {},
        onConnectorChange: () => {},
        onPrefillInflightTokensChange: () => {},
        onVersionChange: () => {},
        onHandoffPdToDoctor: () => {},
      }),
    );
    expect(skelPdHtml).toContain('data-testid="pd-verdict-estimate-badge"');
    expect(skelPdHtml).toContain("[I]");

    // 3c. Carbon Audit #26 regressions (P2 #3 EPLB canonical align, P2 #5 resolveEstimatedSkeletonFromPath wiring,
    //     P2 #6 human preset displayName in 3D overlay, P3 #7 no spurious 恢复预设 on built-in Wave4 preset)
    const guessed72b = inferSkeletonFromModelPath("/mnt/nfs/corp-llm-72b-v2-ckpt")!;
    const matchedGuessRes = resolveScriptModelSource({
      topology: "colocated",
      importedBundle: unknown72bBundle,
      weightTierMode: "quick-skeleton",
      extendedPresetId: "qwen3-8b",
      scriptConfigJson: "",
      quantDescJson: "",
      skeleton: guessed72b.skeleton,
    });
    expect(matchedGuessRes.resolved?.estimationBadge).toBe("[I] 估算态 · 72B");
    expect(matchedGuessRes.resolved?.pathClueGuess?.shortLabel).toBe("72B");

    const manualEditedSkelRes = resolveScriptModelSource({
      topology: "colocated",
      importedBundle: unknown72bBundle,
      weightTierMode: "quick-skeleton",
      extendedPresetId: "qwen3-8b",
      scriptConfigJson: "",
      quantDescJson: "",
      skeleton: { ...guessed72b.skeleton, numLayers: 64 },
    });
    expect(manualEditedSkelRes.resolved?.pathClueGuess).toBeUndefined();
    expect(manualEditedSkelRes.resolved?.spec.layers).toHaveLength(64);

    // P2 #3: unaligned numRedundantExperts=7 on A3 TP8 DP2 EP=on aligns cleanly to 16
    const eplbUnalignedPlan = evaluateDeployPlan({
      model: "deepseek-v3-mla",
      cardId: "a3-die64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 8,
      ppSize: 1,
      dpSize: 2,
      enableEp: true,
      enableEplb: true,
      numRedundantExperts: 7,
    });
    expect(isCurrentDeployPlanValid(eplbUnalignedPlan)).toBe(false);
    const eplbFixed = resolveCanonicalRecommendedPlan(eplbUnalignedPlan);
    expect(eplbFixed).not.toBeNull();
    expect(isCurrentDeployPlanValid(eplbFixed!.nextPlan)).toBe(true);
    expect(eplbFixed!.nextPlan.fourQuestions.q1Fit.blockers).toHaveLength(0);
    const fixedEpWorld =
      eplbFixed!.nextState.tpSize * eplbFixed!.nextState.dpSize * eplbFixed!.nextState.pcpSize;
    expect((eplbFixed!.nextState.numRedundantExperts ?? 0) % fixedEpWorld).toBe(0);

    // P2 #6 & P3 #7: Wave4 preset DeepSeek-V3 shows human display name in 3D payload & hides spurious 恢复预设 button
    expect(pdDsHtml).not.toContain("恢复预设");
    const dsColocHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams(
          "tab=calculator&preset=deepseek-v3-mla&card=a2-64g&precision=w8a8_dynamic&tp=8&pp=2&ep=1",
        ),
      }),
    );
    expect(dsColocHtml).not.toContain("恢复预设");
    const ds3dMatch =
      /data-testid="calc-open-3d-hardware"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*data-testid="calc-open-3d-hardware"/.exec(
        dsColocHtml,
      );
    expect(ds3dMatch).not.toBeNull();
    const ds3dHref = (ds3dMatch![1] ?? ds3dMatch![2] ?? "").replaceAll("&amp;", "&");
    const dsOverlay = parseHardwareDeployOverlayAny(
      new URLSearchParams(ds3dHref.slice("#/hardware?".length)).get("deploy"),
    );
    expect(dsOverlay && isHardwareDeployOverlayV2(dsOverlay) ? dsOverlay.modelDisplayName : null).toBe(
      "DeepSeek-V3 MLA",
    );

    // 4. Preserves Wiki embed quick-screen & minimal modes and reconcile mode without forcing 2-col split
    const quickHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, { mode: "quick-screen", embedded: true }),
    );
    expect(quickHtml).toContain('data-testid="calc-model-select"');
    expect(quickHtml).not.toContain('data-testid="calc-workbench-split"');

    const reconHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams("tab=calculator&panel=reconcile"),
      }),
    );
    expect(reconHtml).toContain('data-testid="calc-log-input"');
    expect(reconHtml).not.toContain('data-testid="calc-workbench-split"');
  });

  it("Weight accuracy UI: MTP / bundled DSpark / standalone draft, mixed-precision provenance, and 4 conditional boundary notices (zero noise on normal presets)", () => {
    // 1. Normal built-in presets MUST render ZERO boundary notice noise
    for (const preset of [
      "qwen3-8b",
      "qwen3-30b-a3b",
      "deepseek-v3-mla",
      "deepseek-v4-1-flash",
      "glm-5-3-flash",
    ]) {
      const presetHtml = renderToStaticMarkup(
        createElement(DeployCalculatorView, {
          mode: "full",
          searchParams: new URLSearchParams(`tab=calculator&preset=${preset}`),
        }),
      );
      expect(presetHtml).not.toContain('data-testid="calc-boundary-notices"');
      expect(presetHtml).not.toContain('data-testid="calc-boundary-notice-');
    }

    // 2. DeepSeek-V3 with MTP enabled displays MTP draft bucket & badge in WeightAnatomyCard
    const dsMtpHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams(
          `tab=calculator&preset=deepseek-v3-mla&card=a3-die64g&precision=w8a8_dynamic&tp=8&pp=2&ep=1&specTokens=1&specConfig=${encodeURIComponent(JSON.stringify({ method: "mtp", num_speculative_tokens: 1 }))}`,
        ),
      }),
    );
    expect(dsMtpHtml).toContain('data-testid="calc-weight-anatomy-draft-badge"');
    expect(dsMtpHtml).toContain("MTP 草稿层");
    expect(dsMtpHtml).not.toContain('data-testid="calc-boundary-notice-draft-omitted"');

    // 3. DeepSeek-V4.1-Flash with DSpark enabled displays bundled 3-layer DSpark weight bucket & badge
    const dsV41DsparkHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams(
          `tab=calculator&preset=deepseek-v4-1-flash&card=a3-die64g&precision=w8a8_dynamic&tp=8&ep=1&specTokens=5&specConfig=${encodeURIComponent(JSON.stringify({ method: "dspark", num_speculative_tokens: 5 }))}`,
        ),
      }),
    );
    expect(dsV41DsparkHtml).toContain('data-testid="calc-weight-anatomy-draft-badge"');
    expect(dsV41DsparkHtml).toContain("DSpark 草稿");
    expect(dsV41DsparkHtml).not.toContain('data-testid="calc-boundary-notice-draft-omitted"');

    // 4. quant_model_description.json mixed-precision recalculation updates displayed weights & shows provenance
    const customQwenConfig = {
      model_type: "qwen3",
      hidden_size: 4096,
      num_hidden_layers: 36,
      num_attention_heads: 32,
      num_key_value_heads: 8,
      intermediate_size: 12288,
      vocab_size: 151936,
    };
    const uniformPlan = evaluateDeployPlan({
      model: customQwenConfig,
      cardId: "a2-64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 1,
      isCustomConfigJson: true,
    });
    const quantDescJson = JSON.stringify({
      model_quant_type: "W8A8_DYNAMIC",
      "lm_head.weight": "FLOAT",
      "model.layers.0.self_attn.q_proj.weight": "FLOAT",
      "model.layers.0.self_attn.k_proj.weight": "FLOAT",
      "model.layers.0.self_attn.v_proj.weight": "FLOAT",
      "model.layers.0.self_attn.o_proj.weight": "FLOAT",
      "model.layers.0.mlp.gate_proj.weight": "FLOAT",
      "model.layers.0.mlp.up_proj.weight": "FLOAT",
      "model.layers.0.mlp.down_proj.weight": "FLOAT",
      "model.layers.1.self_attn.q_proj.weight": "W8A8_DYNAMIC",
      "model.layers.1.mlp.gate_proj.weight": "W8A8_DYNAMIC",
    });
    const quantHint = parseQuantModelDescription(quantDescJson);
    expect(quantHint?.precisionMap).toBeDefined();
    const mixedPlan = evaluateDeployPlan({
      model: customQwenConfig,
      cardId: "a2-64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 1,
      isCustomConfigJson: true,
      quantPrecisionMap: quantHint?.precisionMap,
    });
    expect(mixedPlan.weightAnatomy.totalPointBytes).toBeGreaterThan(
      uniformPlan.weightAnatomy.totalPointBytes,
    );
    const mixedAnatomyHtml = renderToStaticMarkup(createElement(WeightAnatomyCard, { plan: mixedPlan }));
    expect(mixedAnatomyHtml).toContain('data-testid="calc-weight-anatomy-mixed-precision-badge"');
    expect(mixedAnatomyHtml).toContain('data-testid="calc-weight-anatomy-mixed-precision-note"');
    expect(mixedAnatomyHtml).toContain("quant_model_description.json");

    // 5. Boundary notice #2 (uniform quant assumed) fires when custom JSON + quantized without quant desc, and clears once quantPrecisionMap is supplied
    const uniformNoticeHtml = renderToStaticMarkup(
      createElement(WeightBoundaryNotices, {
        boundary: uniformPlan.weightBoundaryMetadata,
        onJumpToReconcile: () => {},
        onOpenQuantDesc: () => {},
      }),
    );
    expect(uniformNoticeHtml).toContain('data-testid="calc-boundary-notice-uniform-quant"');
    expect(uniformNoticeHtml).toContain('data-testid="calc-boundary-action-paste-quant"');
    expect(uniformNoticeHtml).toContain('data-testid="calc-boundary-action-reconcile-quant"');
    const mixedNoticeHtml = renderToStaticMarkup(
      createElement(WeightBoundaryNotices, {
        boundary: mixedPlan.weightBoundaryMetadata,
        onJumpToReconcile: () => {},
        onOpenQuantDesc: () => {},
      }),
    );
    expect(mixedNoticeHtml).not.toContain('data-testid="calc-boundary-notice-uniform-quant"');

    // 6. Boundary notice #1 (standalone draft omitted) fires without draft config & clears + sums into weights when draft config is pasted
    const draftOmittedHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams(
          `tab=calculator&preset=qwen3-8b&card=a2-64g&tp=1&specTokens=3&specConfig=${encodeURIComponent(JSON.stringify({ method: "eagle3", num_speculative_tokens: 3, model: "/models/eagle3-draft" }))}`,
        ),
      }),
    );
    expect(draftOmittedHtml).toContain('data-testid="calc-boundary-notice-draft-omitted"');
    expect(draftOmittedHtml).toContain('data-testid="calc-boundary-action-paste-draft"');
    expect(draftOmittedHtml).toContain('data-testid="calc-boundary-action-reconcile-draft"');

    const draftParsed = parseDraftModelConfigJson(
      JSON.stringify({
        model_type: "eagle3",
        hidden_size: 4096,
        num_hidden_layers: 2,
        num_attention_heads: 32,
        num_key_value_heads: 8,
        intermediate_size: 12288,
        vocab_size: 151936,
      }),
    );
    expect(draftParsed.ok).toBe(true);
    if (!draftParsed.ok) return;
    const baseSpecPlan = evaluateDeployPlan({
      model: "qwen3-8b",
      cardId: "a2-64g",
      tpSize: 1,
      numSpecTokens: 3,
      speculativeConfig: { method: "eagle3", num_speculative_tokens: 3 },
    });
    const withDraftPlan = evaluateDeployPlan({
      model: "qwen3-8b",
      cardId: "a2-64g",
      tpSize: 1,
      numSpecTokens: 3,
      speculativeConfig: { method: "eagle3", num_speculative_tokens: 3 },
      draftModelSpec: draftParsed.draft.spec,
    });
    expect(withDraftPlan.weightAnatomy.totalPointBytes).toBeGreaterThan(
      baseSpecPlan.weightAnatomy.totalPointBytes,
    );
    expect(withDraftPlan.weightBoundaryMetadata.standaloneDraftOmitted).toBeUndefined();
    const withDraftAnatomyHtml = renderToStaticMarkup(
      createElement(WeightAnatomyCard, { plan: withDraftPlan }),
    );
    expect(withDraftAnatomyHtml).toContain('data-testid="calc-weight-anatomy-draft-badge"');
    expect(withDraftAnatomyHtml).toContain("独立草稿模型");
    const withDraftNoticeHtml = renderToStaticMarkup(
      createElement(WeightBoundaryNotices, {
        boundary: withDraftPlan.weightBoundaryMetadata,
        draftConfigName: draftParsed.draft.displayName,
        standaloneDraftIncluded: true,
        onDraftConfigJsonChange: () => {},
      }),
    );
    expect(withDraftNoticeHtml).not.toContain('data-testid="calc-boundary-notice-draft-omitted"');
    expect(withDraftNoticeHtml).toContain('data-testid="calc-standalone-draft-active"');

    // 7. Boundary notice #3 (multimodal text_config nested) + #4 (spec.unrecognized fields)
    const multimodalUnrecJson = JSON.stringify({
      model_type: "qwen2_5_vl",
      vision_config: { hidden_size: 1280, depth: 32 },
      text_config: {
        model_type: "qwen2",
        hidden_size: 3584,
        num_hidden_layers: 28,
        num_attention_heads: 28,
        num_key_value_heads: 4,
        intermediate_size: 18944,
        vocab_size: 152064,
        vendor_custom_bypass_dim: 512,
        custom_adapter_rank: 64,
      },
    });
    const multiViewHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        initialModel: multimodalUnrecJson,
        searchParams: new URLSearchParams("tab=calculator&precision=w8a8_dynamic"),
      }),
    );
    expect(multiViewHtml).toContain('data-testid="calc-boundary-notice-multimodal"');
    expect(multiViewHtml).toContain("vision_config");
    expect(multiViewHtml).toContain('data-testid="calc-boundary-action-reconcile-multimodal"');
    expect(multiViewHtml).toContain('data-testid="calc-boundary-notice-unrecognized"');
    expect(multiViewHtml).toContain('data-testid="calc-boundary-unrecognized-list"');
    expect(multiViewHtml).toContain("vendor_custom_bypass_dim");
    expect(multiViewHtml).toContain('data-testid="calc-boundary-action-reconcile-unrecognized"');
    expect(multiViewHtml).toContain('data-testid="calc-boundary-notice-uniform-quant"');

    // 8. PD mode also surfaces boundary notices ONLY on custom/triggered configs, zero noise on normal preset
    const pdNormalHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams("tab=calculator&topology=pd&preset=qwen3-30b-a3b"),
      }),
    );
    expect(pdNormalHtml).not.toContain('data-testid="pd-boundary-notices"');

    const pdCustomRes = resolveModelFromHfConfigJson(multimodalUnrecJson);
    expect(pdCustomRes.ok).toBe(true);
    if (!pdCustomRes.ok) return;
    const pdCustomPool = {
      cardId: "a2-64g" as const,
      instanceCount: 1,
      weightPrecision: "w8a8_dynamic" as const,
      kvCacheDtype: "auto" as const,
      tpSize: 2,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: false,
      gpuMemoryUtilization: 0.9,
      maxModelLen: 16384,
      maxNumBatchedTokens: 2048,
      maxNumSeqs: 128,
      cudagraphMode: "PIECEWISE" as const,
    };
    const pdCustomReport = evaluatePdDeployPlan({
      model: pdCustomRes.resolved,
      version: "v0.30.0",
      connector: "MooncakeConnectorV1",
      prefill: pdCustomPool,
      decode: pdCustomPool,
    });
    const pdCustomHtml = renderToStaticMarkup(
      createElement(PdDeployPanel, {
        prefill: pdCustomPool,
        decode: pdCustomPool,
        connector: "MooncakeConnectorV1",
        prefillInflightTokens: 4096,
        version: "v0.30.0",
        report: pdCustomReport,
        hardware3dPdHref: null,
        onPrefillPatch: () => {},
        onDecodePatch: () => {},
        onConnectorChange: () => {},
        onPrefillInflightTokensChange: () => {},
        onVersionChange: () => {},
        onHandoffPdToDoctor: () => {},
        onJumpToReconcile: () => {},
      }),
    );
    expect(pdCustomHtml).toContain('data-testid="pd-boundary-notices"');
    expect(pdCustomHtml).toContain('data-testid="calc-boundary-notice-multimodal"');
    expect(pdCustomHtml).toContain('data-testid="calc-boundary-notice-unrecognized"');
    expect(pdCustomHtml).toContain('data-testid="calc-boundary-notice-uniform-quant"');
  });

  it("Audit P2 regressions (#3 auto-fix quant/draft threading, #5 reconcile jump sync, #6 implicit speculative method)", () => {
    // P2 #3: resolveCanonicalRecommendedPlan threads quantPrecisionMap, draftModelSpec & isCustomConfigJson
    const customQwenConfig = {
      model_type: "qwen3",
      hidden_size: 5120,
      num_hidden_layers: 64,
      num_attention_heads: 40,
      num_key_value_heads: 8,
      intermediate_size: 25600,
      vocab_size: 151936,
    };
    const quantEntries: Record<string, string> = {
      model_quant_type: "W8A8_DYNAMIC",
      "lm_head.weight": "FLOAT",
    };
    for (let i = 0; i < 32; i++) {
      quantEntries[`model.layers.${i}.self_attn.q_proj.weight`] = "FLOAT";
      quantEntries[`model.layers.${i}.self_attn.k_proj.weight`] = "FLOAT";
      quantEntries[`model.layers.${i}.self_attn.v_proj.weight`] = "FLOAT";
      quantEntries[`model.layers.${i}.self_attn.o_proj.weight`] = "FLOAT";
      quantEntries[`model.layers.${i}.mlp.gate_proj.weight`] = "FLOAT";
      quantEntries[`model.layers.${i}.mlp.up_proj.weight`] = "FLOAT";
      quantEntries[`model.layers.${i}.mlp.down_proj.weight`] = "FLOAT";
    }
    const quantHint = parseQuantModelDescription(JSON.stringify(quantEntries));
    expect(quantHint?.precisionMap).toBeDefined();

    const draftRes = parseDraftModelConfigJson(
      JSON.stringify({
        model_type: "eagle3",
        hidden_size: 5120,
        num_hidden_layers: 4,
        num_attention_heads: 40,
        num_key_value_heads: 8,
        intermediate_size: 25600,
        vocab_size: 151936,
      }),
    );
    expect(draftRes.ok).toBe(true);
    if (!draftRes.ok) return;

    const oomMixedDraftPlan = evaluateDeployPlan({
      model: customQwenConfig,
      cardId: "a2-64g",
      weightPrecision: "w8a8_dynamic",
      tpSize: 1,
      numSpecTokens: 3,
      speculativeConfig: { method: "eagle3", model: "/models/eagle3-draft", num_speculative_tokens: 3 },
      isCustomConfigJson: true,
      quantPrecisionMap: quantHint?.precisionMap,
      draftModelSpec: draftRes.draft.spec,
    });
    expect(isCurrentDeployPlanValid(oomMixedDraftPlan)).toBe(false);

    const fixedRec = resolveCanonicalRecommendedPlan(oomMixedDraftPlan, undefined, {
      quantPrecisionMap: quantHint?.precisionMap,
      draftModelSpec: draftRes.draft.spec,
      isCustomConfigJson: true,
    });
    expect(fixedRec).not.toBeNull();
    expect(isCurrentDeployPlanValid(fixedRec!.nextPlan)).toBe(true);
    expect(fixedRec!.nextPlan.inputSummary.tpSize).toBeGreaterThanOrEqual(2);
    expect(fixedRec!.nextPlan.weightAnatomy.mixedPrecisionDetail?.applied).toBe(true);
    expect(fixedRec!.nextPlan.weightAnatomy.specDraftDetail?.mode).toBe("standalone_draft");
    expect(fixedRec!.nextPlan.weightAnatomy.specDraftBytes).toBeGreaterThan(0);
    expect(fixedRec!.nextPlan.weightBoundaryMetadata.standaloneDraftOmitted).toBeUndefined();
    expect(fixedRec!.nextPlan.weightBoundaryMetadata.uniformQuantAssumed).toBeUndefined();

    // P2 #5: buildReconcileJumpSync preserves Script L1 extended presets, L3 quick-skeleton, quantDescJson, and PD pool/topology
    const dummyPool = {
      cardId: "a3-die64g" as const,
      instanceCount: 1,
      weightPrecision: "w8a8_dynamic" as const,
      kvCacheDtype: "auto" as const,
      tpSize: 8,
      ppSize: 1,
      dpSize: 1,
      pcpSize: 1,
      dcpSize: 1,
      enableEp: true,
      gpuMemoryUtilization: 0.9,
      maxModelLen: 32768,
      maxNumBatchedTokens: 4096,
      maxNumSeqs: 128,
      cudagraphMode: "PIECEWISE" as const,
    };
    const qwen72bResolved = resolveModelFromPreset("qwen2.5-72b");
    const syncExtraPreset = buildReconcileJumpSync({
      subMode: "script",
      topology: "colocated",
      scriptResolved: qwen72bResolved,
      scriptConfigJson: "",
      quantDescJson: '{"model_quant_type":"W8A8_DYNAMIC"}',
      pdPrefill: dummyPool,
      pdDecode: dummyPool,
    });
    expect(syncExtraPreset.modelSync?.kind).toBe("custom");
    if (syncExtraPreset.modelSync?.kind === "custom") {
      expect(syncExtraPreset.modelSync.customJsonText).toBe(qwen72bResolved.compactConfigJson);
    }
    expect(syncExtraPreset.nextStaticQuantDescJson).toBe('{"model_quant_type":"W8A8_DYNAMIC"}');

    const skelResolved = resolveModelFromQuickSkeleton({
      displayName: "72B 骨架",
      totalParamsB: 72,
      numLayers: 80,
      hiddenSize: 8192,
      numAttentionHeads: 64,
      numKvHeads: 8,
      archKind: "dense",
    });
    const syncSkel = buildReconcileJumpSync({
      subMode: "script",
      topology: "colocated",
      scriptResolved: skelResolved,
      scriptConfigJson: "",
      quantDescJson: "",
      pdPrefill: dummyPool,
      pdDecode: dummyPool,
    });
    expect(syncSkel.modelSync?.kind).toBe("custom");
    if (syncSkel.modelSync?.kind === "custom") {
      expect(syncSkel.modelSync.customJsonText).toBe(skelResolved.compactConfigJson);
    }

    const pdDecodePool = {
      ...dummyPool,
      cardId: "a2-64g" as const,
      tpSize: 4,
      gpuMemoryUtilization: 0.92,
      numSpecTokens: 3,
      speculativeConfig: { method: "eagle3", num_speculative_tokens: 3 },
    };
    const syncPd = buildReconcileJumpSync({
      subMode: "static",
      topology: "pd",
      scriptResolved: null,
      scriptConfigJson: "",
      quantDescJson: "",
      pdPrefill: dummyPool,
      pdDecode: pdDecodePool,
      pdPrefillHasNotice: false,
      pdDecodeHasNotice: true,
    });
    expect(syncPd.nextTopology).toBe("colocated");
    expect(syncPd.statePatch?.cardId).toBe("a2-64g");
    expect(syncPd.statePatch?.tpSize).toBe(4);
    expect(syncPd.statePatch?.numSpecTokens).toBe(3);
    expect(syncPd.statePatch?.speculativeConfig).toEqual({ method: "eagle3", num_speculative_tokens: 3 });

    const syncPdPrefillNotice = buildReconcileJumpSync({
      subMode: "static",
      topology: "pd",
      scriptResolved: null,
      scriptConfigJson: "",
      quantDescJson: "",
      pdPrefill: dummyPool,
      pdDecode: pdDecodePool,
      pdPrefillHasNotice: true,
      pdDecodeHasNotice: false,
    });
    expect(syncPdPrefillNotice.nextTopology).toBe("colocated");
    expect(syncPdPrefillNotice.statePatch?.cardId).toBe("a3-die64g");
    expect(syncPdPrefillNotice.statePatch?.tpSize).toBe(8);

    // P2 #6: implicit speculativeConfig without `method` resolves via inferEffectiveSpeculativeMethod (not "mtp")
    expect(resolveUiSpeculativeMethod({ model: "/path/draft", num_speculative_tokens: 3 }, 3)).toBe(
      "draft_model",
    );
    expect(resolveUiSpeculativeMethod({ model: "[ngram]", num_speculative_tokens: 3 }, 3)).toBe("ngram");
    expect(resolveUiSpeculativeMethod(undefined, 1)).toBe("mtp");
    const implicitDraftHtml = renderToStaticMarkup(
      createElement(DeployCalculatorView, {
        mode: "full",
        searchParams: new URLSearchParams(
          `tab=calculator&preset=qwen3-8b&card=a2-64g&tp=1&specTokens=3&specConfig=${encodeURIComponent(JSON.stringify({ model: "/path/draft", num_speculative_tokens: 3 }))}`,
        ),
      }),
    );
    expect(implicitDraftHtml).toContain("投机=draft_model×3");
    expect(implicitDraftHtml).not.toContain("投机=mtp×3");
    expect(implicitDraftHtml).toContain('data-testid="calc-boundary-notice-draft-omitted"');
  });
});
