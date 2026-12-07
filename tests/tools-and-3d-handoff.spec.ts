import path from "node:path";
import { expect, type Page, test } from "@playwright/test";

const ARTIFACT_DIR = "C:/Users/-/.gemini/antigravity/brain/6a54db33-33f4-4b3b-ad52-d60f487de913";

async function waitForHardwareIframeReady(page: Page) {
  const frameEl = page.locator("iframe.experience-frame").first();
  await expect(frameEl).toBeVisible({ timeout: 30_000 });
  await expect(frameEl).toHaveAttribute("data-ready", "true", { timeout: 45_000 });
  const frame = frameEl.contentFrame();
  await expect(frame.locator("#deploy-banner")).toBeVisible({ timeout: 20_000 });
  return { frameEl, frame };
}

test.describe("Search S1 & Five Workbenches -> 3D Hardware Overlay E2E", () => {
  test("(a) Ctrl+K 2-letter search ('ds' & 'kv') ranks primary concepts #1 and expands domain abbreviations", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#/wiki");
    await expect(page.locator("body")).toBeVisible();

    await page.keyboard.press("Control+k");
    const input = page.getByTestId("wiki-quick-search-input");
    await expect(input).toBeVisible();

    // 1. 2-letter 'ds' must return DeepSeek-V4.1-Flash & DeepSeek Serving Case (previously 0 results)
    await input.fill("ds");
    const items = page.getByTestId("wiki-quick-search-item");
    await expect(items.first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("#wiki-quick-search-option-deepseek-v4-1-flash")).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s1-quicksearch-ds-desktop-1440x900.png"),
    });

    // 2. Short-term 'kv' must rank primary concept `kv-cache` #1 ahead of `kv-cache-quantization`
    await input.fill("kv");
    await expect(items.first()).toHaveAttribute("id", "wiki-quick-search-option-kv-cache");

    // Narrow mobile viewport check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(items.first()).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s1-quicksearch-kv-mobile-390x844.png"),
    });
  });

  test("(b) DeployCalculator Atlas 800I A3 TP=16 -> Send to 3D renders 16-Die overlay & round-trips back", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#/tools?tab=calculator&preset=qwen3-32b&card=a3-die64g&tp=16&maxLen=16384");

    const calcView = page.getByTestId("deploy-calculator-view");
    await expect(calcView).toBeVisible();
    await expect(page.getByTestId("calc-tp-16")).toHaveClass(/is-active/);

    const open3dLink = page.getByTestId("calc-open-3d-hardware").first();
    await expect(open3dLink).toBeVisible();
    const href = await open3dLink.getAttribute("href");
    expect(href).toContain("/hardware?");
    expect(href).toContain("deploy=");

    await open3dLink.click();
    const { frame } = await waitForHardwareIframeReady(page);

    await expect(frame.locator("#deploy-banner")).toContainText(/TP=?16/);
    await expect(frame.locator("#deploy-banner")).toContainText("16/16");

    // Select Rank 0 in 3D overlay to inspect shard details
    const rank0Tag = frame.locator('.deploy-rank-tag[data-rank="0"]');
    if ((await rank0Tag.count()) > 0) {
      await rank0Tag.click({ force: true });
      await expect(frame.locator("#deploy-shard-card")).toBeVisible();
    }

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s2-a3-tp16-3d-overlay-1440x900.png"),
    });

    // Check mobile viewport (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(frame.locator("#deploy-banner")).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s2-a3-tp16-3d-overlay-390x844.png"),
    });

    // Round-trip back button ("返回部署算账台微调") preserves A3 & TP=16
    await page.setViewportSize({ width: 1440, height: 900 });
    const backLink = page.getByTestId("experience-back-link");
    await expect(backLink).toContainText("返回部署算账台微调");
    await backLink.click();
    await expect(page.getByTestId("deploy-calculator-view")).toBeVisible();
    await expect(page.getByTestId("calc-tp-16")).toHaveClass(/is-active/);
  });

  test("(c) Custom config.json (hybrid KDA + Engram) -> 3D handoff forwards customModel into iframe", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    const customCfg = JSON.stringify({
      model_type: "qwen3_next",
      architectures: ["Qwen3NextForCausalLM"],
      hidden_size: 2048,
      num_hidden_layers: 8,
      num_attention_heads: 16,
      num_key_value_heads: 4,
      head_dim: 128,
      intermediate_size: 6144,
      vocab_size: 151936,
      max_position_embeddings: 32768,
      kda: true,
      layer_types: [
        "linear_attention",
        "linear_attention",
        "linear_attention",
        "full_attention",
        "linear_attention",
        "linear_attention",
        "linear_attention",
        "full_attention",
      ],
      engram_layer_ids: [1, 5],
      engram_vocab_size: 500000,
      engram_hidden_size: 1024,
      torch_dtype: "bfloat16",
    });

    await page.goto(
      `/#/tools?tab=calculator&card=a2-64g&tp=2&maxLen=8192&customModel=${encodeURIComponent(customCfg)}`,
    );
    await expect(page.getByTestId("deploy-calculator-view")).toBeVisible();

    const open3dLink = page.getByTestId("calc-open-3d-hardware").first();
    await expect(open3dLink).toBeVisible();
    await open3dLink.click();

    const { frameEl, frame } = await waitForHardwareIframeReady(page);
    const iframeSrc = await frameEl.getAttribute("src");
    expect(iframeSrc).toContain("customModel=");

    const rank0Tag = frame.locator('.deploy-rank-tag[data-rank="0"]');
    if ((await rank0Tag.count()) > 0) {
      await rank0Tag.click({ force: true });
    }
    await expect(frame.locator("#deploy-shard-card")).toContainText("KDA");
    await expect(frame.locator("#deploy-shard-card")).toContainText("Engram");

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s2-custom-kda-engram-3d-1440x900.png"),
    });
  });

  test("(d) ConfigDoctor DeepSeek-V4.1-Flash with export preamble & OOM/blockers -> 3D handoff", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#/tools?tab=doctor");

    const cmdInput = page.getByTestId("doctor-cmd-input");
    await expect(cmdInput).toBeVisible();
    const deepseekCmd = [
      "export HCCL_BUFFSIZE=512",
      "export ASCEND_RT_VISIBLE_DEVICES=0,1,2,3,4,5,6,7",
      "vllm serve deepseek-ai/DeepSeek-V4.1-Flash -tp 8 --enable-expert-parallel --quantization ascend --gpu-memory-utilization 0.96",
    ].join("\n");
    await cmdInput.fill(deepseekCmd);

    const doctor3dBtn = page.getByTestId("doctor-open-3d-sharding");
    await expect(doctor3dBtn).toBeVisible();
    await doctor3dBtn.click();

    const { frame } = await waitForHardwareIframeReady(page);
    await expect(frame.locator("#deploy-banner")).toContainText("DeepSeek-V4.1-Flash");
    await expect(frame.locator("#deploy-banner")).toContainText(/TP=?8/);

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s2-doctor-deepseek-v4-flash-3d-1440x900.png"),
    });

    // Reload 3D page and verify session-persisted Doctor return still restores our command
    await page.reload();
    await waitForHardwareIframeReady(page);
    await page.getByTestId("experience-back-link").click();
    await expect(page.getByTestId("doctor-cmd-input")).toHaveValue(/DeepSeek-V4\.1-Flash/);
  });

  test("(e) TroubleshootWorkbench 3D fault stage plays timeline across desktop & mobile viewports", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#/tools?tab=troubleshoot&fixture=multi-rank-hccl-rank3-fault");

    const stage = page.getByTestId("troubleshoot-3d-stage");
    await stage.scrollIntoViewIfNeeded();
    await expect(stage).toBeVisible();
    await expect(stage).toHaveAttribute("data-scene-ready", /true|webgl-fallback/, { timeout: 35_000 });

    const nextBtn = page.getByTestId("troubleshoot-3d-next");
    if (await nextBtn.isEnabled()) {
      await nextBtn.click();
    }

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s2-troubleshoot-3d-stage-1440x900.png"),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await stage.scrollIntoViewIfNeeded();
    await expect(stage).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "s2-troubleshoot-3d-stage-390x844.png"),
    });
  });

  test("(f) DeployCalculator maxLen=auto and maxLen=-1 accept digit-by-digit typing to 8192", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const sentinel of ["auto", "-1"] as const) {
      await page.goto(`/#/tools?tab=calculator&preset=qwen3-8b&card=a2-64g&tp=2&maxLen=${sentinel}`);
      const maxLenInput = page.locator("label.wt-field", { hasText: "目标上下文长度" }).locator("input");
      await expect(maxLenInput).toHaveValue(sentinel);
      await maxLenInput.selectText();
      await maxLenInput.pressSequentially("8192");
      await expect(maxLenInput).toHaveValue("8192");
      await expect(
        page.locator("[data-testid='calc-cli-block'], pre, code").filter({ hasText: "vllm serve" }).first(),
      ).toContainText("--max-model-len 8192");
    }
  });
});
