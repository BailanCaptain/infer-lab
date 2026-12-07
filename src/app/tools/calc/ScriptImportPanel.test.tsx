import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  type QuickModelSkeletonInput,
  resolveModelFromHfConfigJson,
  resolveModelFromPreset,
} from "../../../sim/modelspec/modelResolution";
import { importDeployScripts } from "../../../sim/modelspec/scriptImporter";
import { SAMPLE_DEPLOY_SCRIPTS, ScriptImportPanel, type WeightTierMode } from "./ScriptImportPanel";

const DEFAULT_SKELETON: QuickModelSkeletonInput = {
  totalParamsB: 72,
  numLayers: 80,
  hiddenSize: 8192,
  numAttentionHeads: 64,
  numKvHeads: 8,
  archKind: "dense",
};

describe("ScriptImportPanel: 未知内网路径智能猜骨架 callout", () => {
  it("未知 72B 路径展示琥珀色一键猜骨架主按钮（估算态）与安全引号 cat 次按钮", () => {
    const scriptText = SAMPLE_DEPLOY_SCRIPTS["single-unknown"].single!;
    const bundle = importDeployScripts({ mode: "single", scriptText });
    const html = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: scriptText,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: bundle,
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
        skeleton: DEFAULT_SKELETON,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );

    expect(html).toContain('data-testid="calc-resolver-guess-callout"');
    expect(html).toContain('data-testid="calc-resolver-guess-apply"');
    expect(html).toContain("一键按 72B 近似骨架先出账（估算态）");
    expect(html).toContain("[I] 估算态");
    expect(html).toContain('data-testid="calc-resolver-guess-copy-cat"');
    expect(html).toContain("cat &quot;/mnt/nfs/corp-llm-72b-v2-ckpt/config.json&quot;");
  });

  it("动态反映 MoE / MLA 路径线索，并在命中 L1 或无规模线索时隐藏猜骨架 callout", () => {
    const moeScript = `vllm serve /mnt/nfs/internal-235b-a22b-moe-ckpt -tp 8 --enable-expert-parallel`;
    const moeBundle = importDeployScripts({ mode: "single", scriptText: moeScript });
    const moeHtml = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: moeScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: moeBundle,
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
        skeleton: DEFAULT_SKELETON,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(moeHtml).toContain("一键按 235B MoE 近似骨架先出账（估算态）");

    const mlaScript = `vllm serve /mnt/nfs/corp-671b-mla-ckpt -tp 8 -pp 2 --enable-expert-parallel`;
    const mlaBundle = importDeployScripts({ mode: "single", scriptText: mlaScript });
    const mlaHtml = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: mlaScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: mlaBundle,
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
        skeleton: DEFAULT_SKELETON,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(mlaHtml).toContain("一键按 671B MLA+MoE 近似骨架先出账（估算态）");

    // No scale clue -> no guess callout
    const opaqueScript = `vllm serve /mnt/nfs/secret-corp-model-v3 -tp 4`;
    const opaqueBundle = importDeployScripts({ mode: "single", scriptText: opaqueScript });
    const opaqueHtml = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: opaqueScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: opaqueBundle,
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
        skeleton: DEFAULT_SKELETON,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(opaqueHtml).not.toContain('data-testid="calc-resolver-guess-callout"');

    // L1 preset match -> no guess callout
    const dsScript = SAMPLE_DEPLOY_SCRIPTS["single-ds-v3"].single!;
    const dsBundle = importDeployScripts({ mode: "single", scriptText: dsScript });
    const onSkeletonChange = vi.fn();
    const onWeightTierModeChange = vi.fn<(tier: WeightTierMode) => void>();
    const dsHtml = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: dsScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: dsBundle,
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: resolveModelFromPreset("deepseek-v3-mla"),
        weightTierMode: "auto",
        onWeightTierModeChange,
        selectedPresetId: "deepseek-v3-mla",
        onSelectExtendedPreset: () => {},
        customConfigJson: "",
        onCustomConfigJsonChange: () => {},
        quantDescJson: "",
        onQuantDescJsonChange: () => {},
        customConfigError: null,
        skeleton: DEFAULT_SKELETON,
        onSkeletonChange,
        onLoadSampleScript: () => {},
      }),
    );
    expect(dsHtml).not.toContain('data-testid="calc-resolver-guess-callout"');
    expect(dsHtml).toContain("L1 命中内置权重结构");
    expect(dsHtml).not.toContain('data-testid="calc-script-draft-section"');
  });

  it("显示 quant_model_description.json 逐层精度汇总，并仅在独立草稿激活时显示可选草稿 config.json 入口", () => {
    const customCfg = JSON.stringify({
      model_type: "qwen3",
      hidden_size: 4096,
      num_hidden_layers: 36,
      num_attention_heads: 32,
      num_key_value_heads: 8,
      intermediate_size: 12288,
      vocab_size: 151936,
    });
    const quantDesc = JSON.stringify({
      model_quant_type: "W8A8_DYNAMIC",
      "model.layers.0.self_attn.q_proj.weight": "FLOAT",
      "model.layers.0.mlp.gate_proj.weight": "FLOAT",
      "model.layers.1.self_attn.q_proj.weight": "W8A8_DYNAMIC",
      "model.layers.1.mlp.gate_proj.weight": "W8A8_DYNAMIC",
      "lm_head.weight": "FLOAT",
    });
    const resolvedRes = resolveModelFromHfConfigJson(customCfg, { quantDescriptionJson: quantDesc });
    expect(resolvedRes.ok).toBe(true);
    if (!resolvedRes.ok) return;

    const specScript = `vllm serve /mnt/nfs/custom-qwen3 -tp 4 --quantization ascend --speculative-config '{"method":"eagle3","num_speculative_tokens":3}'`;
    const bundle = importDeployScripts({ mode: "single", scriptText: specScript });

    const html = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: specScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: bundle,
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: resolvedRes.resolved,
        weightTierMode: "hf-config-json",
        onWeightTierModeChange: () => {},
        selectedPresetId: "qwen3-8b",
        onSelectExtendedPreset: () => {},
        customConfigJson: customCfg,
        onCustomConfigJsonChange: () => {},
        quantDescJson: quantDesc,
        onQuantDescJsonChange: () => {},
        customConfigError: null,
        skeleton: DEFAULT_SKELETON,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
        quantSectionOpen: true,
        needsStandaloneDraftConfig: true,
        draftConfigJson: '{"model_type":"eagle3"}',
        onDraftConfigJsonChange: () => {},
        draftConfigName: "Eagle3-Draft-1L",
        draftSectionOpen: true,
      }),
    );

    expect(html).toContain('data-testid="calc-resolver-quant-hint"');
    expect(html).toContain("保留浮点");
    expect(html).toContain('data-testid="calc-resolver-quant-json"');
    expect(html).toContain('data-testid="calc-script-draft-section"');
    expect(html).toContain('data-testid="calc-script-draft-loaded"');
    expect(html).toContain("Eagle3-Draft-1L");
    expect(html).toContain('data-testid="calc-script-draft-json"');

    // P2 #6: speculative-config without explicit `method` resolves to draft_model chip (not "spec")
    const implicitSpecScript = `vllm serve /models/Qwen3-8B -tp 2 --speculative-config '{"model":"/models/draft-qwen","num_speculative_tokens":3}'`;
    const implicitSpecBundle = importDeployScripts({ mode: "single", scriptText: implicitSpecScript });
    const implicitHtml = renderToStaticMarkup(
      createElement(ScriptImportPanel, {
        topology: "colocated",
        singleScriptText: implicitSpecScript,
        prefillScriptText: "",
        decodeScriptText: "",
        onSingleScriptChange: () => {},
        onPrefillScriptChange: () => {},
        onDecodeScriptChange: () => {},
        importedBundle: implicitSpecBundle,
        onSwitchToPdFromAutoSplit: () => {},
        resolvedModel: resolveModelFromPreset("qwen3-8b"),
        weightTierMode: "auto",
        onWeightTierModeChange: () => {},
        selectedPresetId: "qwen3-8b",
        onSelectExtendedPreset: () => {},
        customConfigJson: "",
        onCustomConfigJsonChange: () => {},
        quantDescJson: "",
        onQuantDescJsonChange: () => {},
        customConfigError: null,
        skeleton: DEFAULT_SKELETON,
        onSkeletonChange: () => {},
        onLoadSampleScript: () => {},
      }),
    );
    expect(implicitHtml).toContain("投机=draft_model×3");
    expect(implicitHtml).not.toContain("投机=spec×3");
  });
});
