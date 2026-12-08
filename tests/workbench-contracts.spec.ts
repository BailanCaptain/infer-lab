import { expect, test } from "@playwright/test";
import {
  assertNoHorizontalOverflow,
  assertSvgTextsInsideViewBox,
  assertSvgTextsNoPairwiseCollision,
  attachErrorCollector,
} from "./helpers/e2e-assertions";

test("1. 终局单页头工作台上下文栏与专著首页入口契约（1440 & 359/375 零横向溢出）", async ({ page }) => {
  const errors = attachErrorCollector(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/wiki");
  await expect(page.getByTestId("wiki-start-link")).toBeVisible();
  await expect(page.getByTestId("knowledge-topics")).toBeVisible();
  await expect(page.getByTestId("city-scene")).toBeVisible();
  await expect(page.getByRole("link", { name: /部署算账与排障/ })).toBeVisible();
  await assertNoHorizontalOverflow(page, "home-via-wiki@1440");

  await page.setViewportSize({ width: 359, height: 844 });
  await expect(page.getByTestId("knowledge-topics")).toBeVisible();
  await assertNoHorizontalOverflow(page, "home-via-wiki@359");

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/tools");
  await expect(page.getByTestId("tools-workbench")).toBeVisible();
  await expect(page.locator(".reader-header.is-optical")).toBeVisible();
  await expect(page.locator(".wt-header")).toHaveCount(0);
  const contextBar = page.getByTestId("workbench-context-bar");
  await expect(contextBar).toBeVisible();
  const barBox = await contextBar.boundingBox();
  expect(barBox?.height ?? 999).toBeLessThanOrEqual(52);
  await expect(page.getByTestId("tools-tab-calculator")).toBeVisible();
  await expect(page.getByTestId("tools-station-command")).toBeVisible();
  await expect(page.getByTestId("tools-tab-troubleshoot")).toBeVisible();
  await expect(page.getByTestId("tools-tab-wargame")).toBeVisible();
  await expect(page.getByTestId("workbench-shared-env-bar")).toBeVisible();
  await expect(page.getByTestId("workbench-intake-strip")).toBeVisible();
  await assertNoHorizontalOverflow(page, "tools-workbench@1440");

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByTestId("tools-workbench")).toBeVisible();
  await assertNoHorizontalOverflow(page, "tools-workbench@375");
  expect(errors).toEqual([]);
});

test("2. 站内 4 处内嵌 wiki-tool 围栏真实交互与零知识倒挂", async ({ page }) => {
  const errors = attachErrorCollector(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  // (a) hf-model-anatomy: deploy-calculator quick-screen
  await page.goto("/#/wiki/hf-model-anatomy");
  const calcQuick = page.getByTestId("deploy-calculator-view");
  await expect(calcQuick).toBeVisible();
  await expect(calcQuick).toHaveAttribute("data-mode", "quick-screen");
  await expect(calcQuick.getByTestId("calc-model-select")).toHaveValue("qwen3-8b");

  await calcQuick.getByTestId("calc-model-select").selectOption("qwen3-30b-a3b");
  await calcQuick.getByLabel("昇腾硬件卡型").selectOption("310p-24g");
  await expect(calcQuick).toContainText(/BF16|float16|310P/i);

  // (b) roofline-and-metrics: deploy-calculator minimal
  await page.goto("/#/wiki/roofline-and-metrics");
  const calcMinimal = page.getByTestId("deploy-calculator-view");
  await expect(calcMinimal).toBeVisible();
  await expect(calcMinimal).toHaveAttribute("data-mode", "minimal");
  await assertSvgTextsInsideViewBox(page, 'svg[aria-label*="Roofline"]', "roofline minimal initial", 1);

  await calcMinimal.getByTestId("calc-model-select").selectOption("qwen3-30b-a3b");
  await expect(calcMinimal).toContainText(/M_eff|路由稀释/);
  await assertSvgTextsInsideViewBox(page, 'svg[aria-label*="Roofline"]', "roofline minimal Qwen3-30B-A3B", 1);

  // (c) ascend-env-and-serve: config-doctor minimal (zero DAG inversion)
  await page.goto("/#/wiki/ascend-env-and-serve");
  const doctorMin = page.getByTestId("config-doctor-view");
  await expect(doctorMin).toBeVisible();
  await expect(doctorMin).toHaveAttribute("data-mode", "minimal");

  await doctorMin
    .getByTestId("doctor-preset-select")
    .selectOption("minimal-pitfall-310p-dtype-tp-retired-env");
  await expect(doctorMin).toContainText("float16");
  await expect(doctorMin).toContainText("ASCEND_RT_VISIBLE_DEVICES");
  await expect(doctorMin).toContainText("VLLM_ASCEND_ENABLE_NZ");

  const cmdInput = doctorMin.getByTestId("doctor-cmd-input");
  const baseCmd = await cmdInput.inputValue();
  await cmdInput.fill(
    `${baseCmd} \\\n    --kv-transfer-config '{"kv_connector":"MooncakeConnectorV1","kv_role":"kv_producer"}'`,
  );
  await expect(doctorMin.getByTestId("doctor-deferred-notice")).toBeVisible();
  await expect(doctorMin.getByTestId("doctor-deferred-notice")).toContainText("完整配置体检台");
  await expect(doctorMin.locator('[data-testid^="doctor-finding-d4-"]')).toHaveCount(0);
  await expect(doctorMin.locator('[data-testid^="doctor-finding-pd-"]')).toHaveCount(0);

  // (d) core-cli-params: config-doctor minimal (single-instance CLI params; full P/D lives in /#/tools?tab=doctor)
  await page.goto("/#/wiki/core-cli-params");
  const doctorCore = page.getByTestId("config-doctor-view");
  await expect(doctorCore).toBeVisible();
  await expect(doctorCore).toHaveAttribute("data-mode", "minimal");
  await expect(doctorCore.getByTestId("doctor-cmd-input")).toBeVisible();
  await expect(doctorCore.getByTestId("doctor-preset-select")).toBeVisible();
  await expect(doctorCore.getByRole("link", { name: "打开完整体检工作台 →" })).toHaveAttribute(
    "href",
    "#/tools?tab=doctor",
  );

  expect(errors).toEqual([]);
});

test("3. 部署算账台层级、Qwen3-235B-A22B 一键应用推荐方案 + 刷新持久化 + 3D 往返与 Ascend 950DT 144G", async ({
  page,
}) => {
  const errors = attachErrorCollector(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/tools?tab=calculator&preset=qwen3-235b-a22b&card=a2-64g&precision=bf16&tp=1");
  const calc = page.getByTestId("deploy-calculator-view");
  await expect(calc).toBeVisible();
  await assertNoHorizontalOverflow(page, "tools-qwen235@1440");

  // Step ① -> ② -> ③ visual Y-order: DeployVerdictStrip strictly above calc-advanced-controls
  const verdictStrip = calc.getByTestId("calc-verdict-strip");
  const advControls = calc.getByTestId("calc-advanced-controls");
  await expect(verdictStrip).toBeVisible();
  await expect(advControls).toBeVisible();
  const verdictBox = (await verdictStrip.boundingBox())!;
  const advBox = (await advControls.boundingBox())!;
  expect(verdictBox.y).toBeLessThan(advBox.y);

  // Mobile 375×812 zero horizontal overflow check
  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalOverflow(page, "tools-qwen235@375");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Engineering drawer default-collapsed & toggleable
  const engDetails = calc.getByTestId("calc-engineering-details");
  await expect(engDetails).not.toHaveAttribute("open", "");
  await calc.getByTestId("calc-engineering-summary").click();
  await expect(engDetails).toHaveAttribute("open", "");
  await calc.getByTestId("calc-engineering-summary").click();
  await expect(engDetails).not.toHaveAttribute("open", "");

  // Qwen3-235B-A22B "一键应用推荐方案" -> TP=8, w8a8_dynamic URL + reload persistence + Doctor handoff
  const applyBtn = calc.getByTestId("calc-apply-recommended-plan");
  await expect(applyBtn).toBeVisible();
  await applyBtn.click();
  await expect(applyBtn).toHaveCount(0);
  await expect(page).toHaveURL(/preset=qwen3-235b-a22b/);
  await expect(page).toHaveURL(/tp=8/);
  await expect(page).toHaveURL(/precision=w8a8_dynamic/);

  await page.reload();
  await expect(calc.getByTestId("calc-apply-recommended-plan")).toHaveCount(0);
  await expect(calc.getByTestId("calc-handoff-cli")).toContainText("-tp 8");

  await calc.getByTestId("handoff-to-doctor").click();
  await expect(page).toHaveURL(/#\/tools\?.*tab=doctor/);
  const doctor = page.getByTestId("config-doctor-view");
  await expect(doctor).toBeVisible();
  await expect(doctor.getByTestId("doctor-cmd-input")).toHaveValue(/Qwen3-235B-A22B.*-tp 8/s);
  await expect(page).toHaveURL(/hint=qwen3-235b-a22b/);

  // Round-trip Doctor -> 3D -> Doctor preserves inherited handoff context; editing CLI model clears hint
  await doctor.getByTestId("doctor-open-3d-sharding").click();
  await expect(page).toHaveURL(/#\/hardware\?.*fromTools=doctor/);
  await page.getByTestId("experience-back-link").click();
  await expect(page).toHaveURL(/#\/tools\?.*tab=doctor/);
  await expect(page).toHaveURL(/hint=qwen3-235b-a22b/);
  await doctor.getByTestId("doctor-cmd-input").fill("vllm serve Qwen/Qwen3-8B -tp 2");
  await expect(page).not.toHaveURL(/hint=qwen3-235b-a22b/);

  // Ascend 950DT 144G spec display + production /#/dev/spike-c route isolation
  await page.goto("/#/tools?tab=calculator&preset=qwen3-8b&card=950dt-128g&tp=1");
  await expect(calc).toBeVisible();
  await expect(calc).toContainText("144G");
  await assertNoHorizontalOverflow(page, "tools-950dt@1440");

  if (process.env.PLAYWRIGHT_PREVIEW === "1") {
    await page.goto("/#/dev/spike-c");
    await expect(page.locator("body")).not.toContainText("Spike C");
  }

  expect(errors).toEqual([]);
});

test("4. 部署算账台 Mode A、异构架构账本（MLA/KDA/Engram）、已核对深链与 Mode B 日志对账", async ({
  page,
}) => {
  const errors = attachErrorCollector(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/tools?tab=calculator");

  const calc = page.getByTestId("deploy-calculator-view");
  await expect(page.getByTestId("tools-workbench")).toBeVisible();
  await expect(calc).toBeVisible();
  await expect(calc.getByTestId("calc-submode-static")).toHaveAttribute("aria-selected", "true");

  // Mode A: Qwen3-30B-A3B + w8a8_dynamic + TP=4 + EP
  await calc.getByTestId("calc-model-select").selectOption("qwen3-30b-a3b");
  await calc.getByLabel("权重精度").selectOption("w8a8_dynamic");
  await calc.getByTestId("calc-tp-4").click();
  const advDetails = calc.getByTestId("calc-advanced-controls");
  if ((await advDetails.getAttribute("open")) === null) {
    await advDetails.locator("summary").click();
  }
  const epCheckbox = calc.getByTestId("calc-ep-checkbox");
  if (!(await epCheckbox.isChecked())) {
    await epCheckbox.check();
  }

  // Engineering drawer defaults collapsed; expand to inspect 7 stages, HCCL box & Roofline
  const engDetails = calc.getByTestId("calc-engineering-details");
  await expect(engDetails).not.toHaveAttribute("open", "");
  await calc.getByTestId("calc-engineering-summary").click();
  await expect(engDetails).toHaveAttribute("open", "");

  await expect(calc.locator(".wt-calc-stages")).toContainText(/7\.\d{2}\s*GiB/);
  await expect(calc.locator(".wt-calc-hccl-box")).toContainText("严禁在 profile_run 峰值之上二次重扣 HCCL");
  await assertSvgTextsInsideViewBox(page, 'svg[aria-label*="Roofline"]', "calc mode A roofline", 1);

  // Verified v0.30.0 deep-links
  for (const linkTestId of ["tool-deeplink-hccl-buffer", "tool-deeplink-kv-cache-memory-profiling"]) {
    const link = calc.getByTestId(linkTestId).first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("data-legacy-baseline", "false");
    await expect(link.getByTestId("legacy-baseline-badge")).toHaveCount(0);
  }

  // Heterogeneous architecture unlocked demos: MLA / KDA+GQA / Engram
  const wave4Banner = calc.getByTestId("wave4-arch-active");
  await calc.getByTestId("calc-model-select").selectOption("wave4:deepseek-v3-mla");
  await expect(wave4Banner).toBeVisible();
  await expect(wave4Banner).toContainText("异构架构专属账本已激活");
  await expect(wave4Banner).toContainText("MLA");
  await expect(wave4Banner).toContainText("1152 B/tok/层");
  await expect(calc.getByTestId("wave3-arch-intercept")).toHaveCount(0);
  const mlaLink = wave4Banner.getByTestId("tool-deeplink-mla");
  await expect(mlaLink).toBeVisible();
  await expect(mlaLink).toHaveAttribute("data-legacy-baseline", "false");
  await expect(mlaLink.getByTestId("legacy-baseline-badge")).toHaveCount(0);
  await assertSvgTextsInsideViewBox(page, 'svg[aria-label*="Roofline"]', "calc MLA roofline", 1);

  await calc.getByTestId("calc-model-select").selectOption("wave4:hybrid-kda-gqa");
  await expect(wave4Banner).toBeVisible();
  await expect(wave4Banner).toContainText("KDA");
  await expect(wave4Banner).toContainText("MiB/seq");
  await expect(wave4Banner.getByTestId("tool-deeplink-linear-attention")).toHaveAttribute(
    "data-legacy-baseline",
    "false",
  );
  await assertSvgTextsInsideViewBox(page, 'svg[aria-label*="Roofline"]', "calc KDA roofline", 1);

  await calc.getByTestId("calc-model-select").selectOption("wave4:engram-conditional");
  await expect(wave4Banner).toBeVisible();
  await expect(wave4Banner).toContainText("Engram");
  await expect(wave4Banner.getByTestId("tool-deeplink-engram-conditional-memory")).toHaveAttribute(
    "data-legacy-baseline",
    "false",
  );
  await assertSvgTextsInsideViewBox(page, 'svg[aria-label*="Roofline"]', "calc Engram roofline", 1);

  // Reset to standard preset and switch to Mode B log reconciliation
  await calc.getByTestId("calc-model-select").selectOption("qwen3-8b");
  await calc.getByTestId("calc-submode-reconcile").click();
  await expect(calc.getByTestId("calc-submode-reconcile")).toHaveAttribute("aria-selected", "true");

  await calc.locator(".wt-calc-reconcile .wt-presets .wt-preset-btn").first().click();
  await expect(calc.getByTestId("hccl-no-double-count-guard")).toBeVisible();
  await expect(calc.getByTestId("hccl-no-double-count-guard")).toContainText("hcclDoubleCounted: false");
  await expect(calc.locator(".wt-calc-reconcile tbody tr")).toHaveCount(6);

  const logInput = calc.getByTestId("calc-log-input");
  const origLog = await logInput.inputValue();
  const mutatedLog = origLog.replace(
    /Available KV cache memory:\s*[\d.]+\s*GiB/i,
    "Available KV cache memory: 12.00 GiB",
  );
  expect(mutatedLog).not.toBe(origLog);
  await logInput.fill(mutatedLog);
  await expect(calc.locator(".wt-calc-reconcile")).toContainText(/偏低|偏高|超限|偏差/);

  expect(errors).toEqual([]);
});

test("5. ConfigDoctor P/D 双实例联检、Wiki 代码块双动作按钮、3D 单卡切分往返与问答联动", async ({ page }) => {
  const errors = attachErrorCollector(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  // (a) Standalone /#/tools?tab=doctor P/D pitfall -> healthy -> ChatDrawer handoff
  await page.goto("/#/tools?tab=doctor");
  const doctor = page.getByTestId("config-doctor-view");
  await expect(doctor).toBeVisible();
  await expect(doctor).toHaveAttribute("data-mode", "full");

  const secOptions = doctor.getByTestId("doctor-secondary-options");
  await expect(secOptions).not.toHaveAttribute("open", "");
  await doctor.getByTestId("doctor-secondary-summary").click();
  await expect(secOptions).toHaveAttribute("open", "");
  await doctor.getByTestId("doctor-secondary-summary").click();

  await doctor.getByTestId("doctor-topology-pd").click();
  await doctor.getByTestId("doctor-preset-select").selectOption("pd-pitfall-mooncake-tp-pp-recompute");
  await expect(doctor.getByTestId("doctor-blocked-banner")).toBeVisible();
  await expect(doctor.getByTestId("doctor-finding-d4-mooncake-tp-p-divisible-tp-d")).toBeVisible();
  await expect(doctor.getByTestId("doctor-finding-d4-mooncake-decode-pp-eq-1")).toBeVisible();
  await expect(doctor.getByTestId("doctor-finding-d4-recompute-scheduler-p-node-disable")).toBeVisible();

  for (const linkTestId of ["tool-deeplink-pd-disaggregation", "tool-deeplink-mooncake-connector"]) {
    const link = doctor.getByTestId(linkTestId).first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("data-legacy-baseline", "false");
    await expect(link.getByTestId("legacy-baseline-badge")).toHaveCount(0);
  }

  await doctor.getByTestId("doctor-preset-select").selectOption("pd-healthy-mooncake-tp4-to-tp2-pp1");
  await expect(doctor.getByTestId("doctor-pass-banner")).toBeVisible();
  await expect(doctor.getByTestId("doctor-blocked-banner")).toHaveCount(0);

  await doctor.getByTestId("doctor-ask-assistant").click();
  await expect(page.getByTestId("chat-drawer")).toBeVisible();
  const drafted = await page.getByTestId("chat-input").inputValue();
  expect(drafted).toContain("MooncakeConnectorV1");
  expect(drafted).toContain("vllm serve");
  const closeBtn = page.getByTestId("chat-close");
  if (await closeBtn.isVisible()) {
    await closeBtn.click();
  }

  // (b) Wiki code fence dual actions (送去体检 / 看 3D 切分) -> Doctor -> 3D Rank pill -> return & clear share
  await page.goto("/#/wiki/cpu-binding");
  await assertNoHorizontalOverflow(page, "cpu-binding@1440");
  const sourceDetails = page.getByTestId("wiki-source-check");
  if ((await sourceDetails.getAttribute("open")) === null) {
    await sourceDetails.locator(":scope > summary").click();
  }

  const fenceWithServe = page
    .getByTestId("wiki-code-fence")
    .filter({ has: page.getByTestId("wiki-code-doctor-btn") })
    .filter({ has: page.getByTestId("wiki-code-3d-btn") })
    .first();
  await fenceWithServe.scrollIntoViewIfNeeded();
  await expect(fenceWithServe.getByTestId("wiki-code-doctor-btn")).toBeVisible();
  await expect(fenceWithServe.getByTestId("wiki-code-3d-btn")).toBeVisible();

  await fenceWithServe.getByTestId("wiki-code-doctor-btn").click();
  await expect(page).toHaveURL(/#\/tools\?tab=doctor&fromPage=cpu-binding/);
  await expect(doctor.getByTestId("doctor-cmd-input")).toHaveValue(/vllm serve Qwen\/Qwen3-(?:0\.6B|8B)/);

  const customCmd = "vllm serve Qwen/Qwen3-8B -tp 2 --max-model-len 16384";
  await doctor.getByTestId("doctor-cmd-input").fill(customCmd);
  await doctor.getByTestId("doctor-open-3d-sharding").click();

  await expect(page).toHaveURL(/#\/hardware\?.*deploy=.*fromTools=doctor/);
  const hwFrame = page.locator(".experience-frame");
  const rank1Pill = hwFrame.getByTestId("deploy-rank-pill-1");
  await expect(rank1Pill).toBeVisible({ timeout: 30_000 });
  await rank1Pill.click();
  await expect(hwFrame).toContainText("单卡权重与缓存切分卡");

  const backToDoctor = page.getByTestId("experience-back-link");
  await expect(backToDoctor).toContainText("返回配置体检台");
  await backToDoctor.click();
  await expect(page).toHaveURL(/#\/tools\?tab=doctor/);
  await expect(doctor.getByTestId("doctor-cmd-input")).toHaveValue(customCmd);

  const clearShareBtn = doctor.getByTestId("doctor-clear-share-params").first();
  await expect(clearShareBtn).toBeVisible();
  await clearShareBtn.click();
  await expect(doctor.getByTestId("doctor-cmd-input")).not.toHaveValue(customCmd);

  expect(errors).toEqual([]);
});

test("6. 排障工作台内嵌与独立页：首错 Rank 3 判定、/metrics KV 抢占风暴、问答联动与 Panel B 六场景零重叠", async ({
  page,
}) => {
  const errors = attachErrorCollector(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  // (a) Embedded troubleshoot workbench + 2 native diagrams on /#/wiki/inference-troubleshooting
  await page.goto("/#/wiki/inference-troubleshooting");
  for (const diagramId of ["troubleshooting-fig-first-fault", "troubleshooting-fig-myths"]) {
    const fig = page.locator(`figure.wiki-diagram[data-diagram="${diagramId}"]`);
    await expect(fig).toBeVisible();
    await fig.scrollIntoViewIfNeeded();
    await assertSvgTextsInsideViewBox(
      page,
      `figure.wiki-diagram[data-diagram="${diagramId}"] svg`,
      `diagram ${diagramId}`,
    );
  }

  const embeddedTool = page.getByTestId("wiki-tool-troubleshoot-workbench");
  await expect(embeddedTool).toBeVisible();
  await expect(embeddedTool).not.toHaveClass(/wiki-tool-placeholder/);
  await embeddedTool.scrollIntoViewIfNeeded();

  const embeddedView = embeddedTool.getByTestId("troubleshoot-workbench-view");
  await expect(embeddedView).toHaveAttribute("data-mode", "logs");
  await expect(embeddedView.getByTestId("troubleshoot-panel-a")).toBeVisible();
  await embeddedView.getByTestId("troubleshoot-fixture-multi-rank-hccl-rank3-fault").click();
  await expect(embeddedView.getByTestId("first-fault-verdict")).toContainText("Rank 3");
  await expect(embeddedView.getByRole("link", { name: "打开完整排障工作台 →" })).toHaveAttribute(
    "href",
    "#/tools?tab=troubleshoot",
  );

  // (b) Standalone /#/tools?tab=troubleshoot Panel A first-fault verdict + /metrics + ChatDrawer handoff
  await page.goto("/#/tools?tab=troubleshoot");
  const view = page.getByTestId("troubleshoot-workbench-view");
  await expect(view).toBeVisible();
  await expect(view).toHaveAttribute("data-mode", "full");

  await view.getByTestId("troubleshoot-fixture-multi-rank-hccl-rank3-fault").click();
  const verdict = view.getByTestId("first-fault-verdict");
  await expect(verdict).toBeVisible();
  await expect(verdict).toContainText("Rank 3");
  await expect(verdict).toContainText("置信度: 高");
  await expect(verdict).toContainText(/Rank\s*0|0\s*\/\s*1\s*\/\s*2|0、1、2|0,\s*1,\s*2/);
  const collateralDetails = verdict.getByTestId("troubleshoot-collateral-details");
  await expect(collateralDetails).not.toHaveAttribute("open", "");
  await verdict.getByTestId("troubleshoot-collateral-summary").click();
  await expect(collateralDetails).toHaveAttribute("open", "");
  await expect(collateralDetails).toContainText("EI0002");

  await view.getByTestId("troubleshoot-fixture-metrics-kv-preemption").click();
  await expect(view.getByTestId("troubleshoot-metrics-snapshot")).toBeVisible();
  await expect(view.getByTestId("troubleshoot-finding-metrics-kv-preemption-storm")).toBeVisible();

  await view.getByTestId("troubleshoot-fixture-multi-rank-hccl-rank3-fault").click();
  await view.getByTestId("troubleshoot-ask-assistant").click();
  await expect(page.getByTestId("chat-drawer")).toBeVisible();
  expect(await page.getByTestId("chat-input").inputValue()).toContain("Rank 3");
  const closeBtn = page.getByTestId("chat-close");
  if (await closeBtn.isVisible()) {
    await closeBtn.click();
  }

  // (c) Panel B schematic relative timeline sandbox: all 6 scenarios (default & counterfactual fixed)
  await view.getByTestId("troubleshoot-tab-timeline").click();
  await expect(view.getByTestId("troubleshoot-panel-b")).toBeVisible();
  await expect(view.getByTestId("schematic-trace-badge")).toContainText("示意相对时序 · 非真机实测 Trace");

  const panelBScenarios = [
    "proxy-buffering",
    "host-dispatch-bubble",
    "rank-straggler-hccl",
    "unbounded-prefill-head-of-line",
    "kv-preemption-storm",
    "moe-ep-straggler-dummy",
  ] as const;
  const cfToggle = view.getByTestId("counterfactual-toggle");
  for (const scenarioId of panelBScenarios) {
    await view.getByTestId(`timeline-scenario-${scenarioId}`).click();
    if (await cfToggle.isChecked()) await cfToggle.uncheck();
    await assertSvgTextsInsideViewBox(
      page,
      '[data-testid="schematic-swimlane-svg"] svg',
      `Panel B ${scenarioId} fault`,
    );
    await assertSvgTextsNoPairwiseCollision(
      page,
      '[data-testid="schematic-swimlane-svg"] svg',
      `Panel B ${scenarioId} fault markers`,
      { textStartsWith: "▲" },
    );
    await cfToggle.check();
    await assertSvgTextsInsideViewBox(
      page,
      '[data-testid="schematic-swimlane-svg"] svg',
      `Panel B ${scenarioId} fixed`,
    );
    await assertSvgTextsNoPairwiseCollision(
      page,
      '[data-testid="schematic-swimlane-svg"] svg',
      `Panel B ${scenarioId} fixed markers`,
      { textStartsWith: "▲" },
    );
  }

  await view.getByTestId("timeline-scenario-rank-straggler-hccl").click();
  if (await cfToggle.isChecked()) await cfToggle.uncheck();
  const beforeSvgText = await view.getByTestId("schematic-swimlane-svg").textContent();
  await cfToggle.check();
  await expect(cfToggle).toBeChecked();
  const afterSvgText = await view.getByTestId("schematic-swimlane-svg").textContent();
  expect(afterSvgText).not.toBe(beforeSvgText);

  expect(errors).toEqual([]);
});

test("7. Ctrl+K QuickSearch：「HCCL 超时原理」保底知识页排第一；vllm serve 含 --api-key 展示双动作并彻底脱敏", async ({
  page,
}) => {
  const errors = attachErrorCollector(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/wiki");

  await page.keyboard.press("Control+KeyK");
  const dialog = page.getByTestId("wiki-quick-search-dialog");
  await expect(dialog).toBeVisible();
  const input = dialog.getByTestId("wiki-quick-search-input");

  // (a) "HCCL 超时原理" keeps Wiki hit #1
  await input.fill("HCCL 超时原理");
  const items = dialog.getByTestId("wiki-quick-search-item");
  await expect(items.first()).toBeVisible();
  await expect(items.first()).toContainText(/CANN 与 HCCL|HCCL/);
  await expect(items.first().getByTestId("wiki-quick-search-action-badge")).toHaveCount(0);

  // (b) Clean vllm serve command shows both Doctor ("工具") & 3D ("3D") actions
  await input.fill("vllm serve Qwen/Qwen3-8B -tp 2");
  const cleanBadges = dialog.getByTestId("wiki-quick-search-action-badge");
  await expect(cleanBadges).toHaveCount(2);
  await expect(cleanBadges.nth(0)).toHaveText("工具");
  await expect(cleanBadges.nth(1)).toHaveText("3D");

  // (c) Literal vllm serve with secret key -> strict redaction in dialog, URL & ConfigDoctor input
  const rawSecretCmd = "vllm serve Qwen/Qwen3-8B -tp 2 --api-key sk-secret1234567890";
  await input.fill(rawSecretCmd);
  const actionBadges = dialog.getByTestId("wiki-quick-search-action-badge");
  await expect(actionBadges.first()).toHaveText("工具");
  expect(await dialog.textContent()).not.toContain("sk-secret1234567890");

  await input.press("Enter");
  await expect(page).toHaveURL(/#\/tools\?.*tab=doctor/);
  expect(page.url()).not.toContain("sk-secret1234567890");
  const doctorInputVal = await page
    .getByTestId("config-doctor-view")
    .getByTestId("doctor-cmd-input")
    .inputValue();
  expect(doctorInputVal).not.toContain("sk-secret1234567890");
  expect(doctorInputVal).toMatch(/--api-key \[REDACTED(?:_KEY)?\]/);

  await page.setViewportSize({ width: 375, height: 812 });
  await assertNoHorizontalOverflow(page, "tools-doctor-after-quicksearch@375");
  expect(errors).toEqual([]);
});
