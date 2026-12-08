import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { solveParetoFrontier } from "../../../sim/pareto/paretoSolver";
import { DeployCalculatorView } from "../DeployCalculatorView";
import { sharedWorkbenchEnvStore } from "../workbenchContext";
import { workbenchHandoffStore } from "../workbenchHandoff";
import { ParetoSolverPanel } from "./ParetoSolverPanel";
import { computeParetoScatterLayout, extractHbmProofBreakdown } from "./paretoScatterLayout";

afterEach(() => {
  vi.restoreAllMocks();
});

function segmentsCross(
  a: { x1: number; y1: number; x2: number; y2: number },
  b: { x1: number; y1: number; x2: number; y2: number },
): boolean {
  const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d1 = cross(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1);
  const d2 = cross(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2);
  const d3 = cross(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1);
  const d4 = cross(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

describe("ParetoSolverPanel & paretoScatterLayout (Campaign 4B + #77 retina-09)", () => {
  it("renders calm verdict-first SSR with 4K workload selector, integer concurrency, 7-stage HBM proof, KV blocks, and collapsed eliminated disclosure", () => {
    const html = renderToStaticMarkup(
      createElement(ParetoSolverPanel, {
        initialModelId: "qwen3-30b-a3b",
        initialHardwareId: "a2-64g",
        version: "v0.30.0",
        onHandoffPlanToDoctor: () => undefined,
      }),
    );

    expect(html).toContain('data-testid="pareto-solver-panel"');
    expect(html).toContain('data-testid="pareto-intent-bar"');
    expect(html).toContain('data-testid="pareto-workload-select"');
    expect(html).toContain('data-testid="pareto-hero"');
    expect(html).toContain('data-testid="pareto-verdict-headline"');
    expect(html).toContain('data-testid="pareto-copy-cli"');
    expect(html).toContain('data-testid="pareto-handoff-doctor"');
    expect(html).toContain('data-testid="pareto-scatter-svg"');
    expect(html).toContain('data-testid="pareto-hbm-proof"');
    expect(html).toContain('data-testid="pareto-kv-blocks"');
    expect(html).toContain("KV BLOCKS");
    expect(html).toContain('data-testid="pareto-hbm-7stage-ledger"');
    expect(html).toContain('data-testid="pareto-picks-list"');
    // Default 4K (3072+1024) workload emits realistic --max-model-len 4096 (never 2560)
    expect(html).toContain("--max-model-len 4096");
    expect(html).not.toContain("--max-model-len 2560");
    // Integer max concurrency (never fractional like "最大并发 1268.45")
    expect(html).toMatch(/最大并发\s+[\d,]+\s+req/);
    expect(html).not.toMatch(/最大并发\s+\d+\.\d+/);
    // Progressive disclosure: eliminated traps table MUST stay collapsed by default
    expect(html).toContain('<details class="wt-pareto-eliminated" data-testid="pareto-eliminated-details">');
    expect(html).not.toContain('data-testid="pareto-eliminated-details" open');
  });

  it("enforces unique PLAN A..D labels, zero pairwise label/watermark overlap, and zero crossing leaders across real frontiers", () => {
    const scenarios = [
      {
        modelId: "qwen3-30b-a3b",
        hardwareId: "a2-64g" as const,
        nodeCount: 1,
        cardsPerNode: 8,
        targetTtftMs: 600,
      },
      {
        modelId: "qwen3-30b-a3b",
        hardwareId: "a2-64g" as const,
        nodeCount: 1,
        cardsPerNode: 8,
        targetTtftMs: 850,
      },
      {
        modelId: "qwen3-8b",
        hardwareId: "a2-64g" as const,
        nodeCount: 1,
        cardsPerNode: 8,
        targetTtftMs: 600,
      },
      {
        modelId: "deepseek-v3-mla",
        hardwareId: "a3-die64g" as const,
        nodeCount: 2,
        cardsPerNode: 16,
        targetTtftMs: 600,
      },
    ];

    for (const sc of scenarios) {
      const result = solveParetoFrontier({
        ...sc,
        version: "v0.30.0",
        targetTpotMs: 30,
        concurrency: 64,
        inputLen: 3072,
        outputLen: 1024,
        options: { includeDisaggregatedPd: true },
      });
      const selected = result.picks.balanced?.id ?? result.frontierPlans[0]?.id ?? null;
      const layout = computeParetoScatterLayout(result, selected);

      expect(layout.points.length).toBeGreaterThan(0);
      expect(layout.labels.length).toBeGreaterThan(0);
      expect(layout.labels.length).toBeLessThanOrEqual(4);

      // Zero duplicate label strings
      const shortTags = layout.labels.map((lb) => lb.text.replace(/^PLAN [A-D]\s*·\s*/, ""));
      expect(new Set(shortTags).size).toBe(shortTags.length);

      for (const lb of layout.labels) {
        expect(lb.boxX).toBeGreaterThanOrEqual(layout.padLeft);
        expect(lb.boxX + lb.boxW).toBeLessThanOrEqual(layout.width - layout.padRight);
        expect(lb.boxY).toBeGreaterThanOrEqual(layout.padTop);
        expect(lb.boxY + lb.boxH).toBeLessThanOrEqual(layout.height - layout.padBottom);
        if (layout.slaWatermark) {
          const wm = layout.slaWatermark;
          const touchesWm = !(
            lb.boxX + lb.boxW <= wm.boxX ||
            wm.boxX + wm.boxW <= lb.boxX ||
            lb.boxY + lb.boxH <= wm.boxY ||
            wm.boxY + wm.boxH <= lb.boxY
          );
          expect(
            touchesWm,
            `Label ${lb.text} touched SLA watermark on ${sc.modelId} @ ${sc.targetTtftMs}ms`,
          ).toBe(false);
        }
      }

      for (let i = 0; i < layout.labels.length; i++) {
        for (let j = i + 1; j < layout.labels.length; j++) {
          const a = layout.labels[i]!;
          const b = layout.labels[j]!;
          const overlaps = !(
            a.boxX + a.boxW <= b.boxX ||
            b.boxX + b.boxW <= a.boxX ||
            a.boxY + a.boxH <= b.boxY ||
            b.boxY + b.boxH <= a.boxY
          );
          expect(overlaps, `Labels collided on ${sc.modelId}: ${a.text} vs ${b.text}`).toBe(false);
          if (a.needsLeader && b.needsLeader) {
            const crosses = segmentsCross(
              { x1: a.anchorX, y1: a.anchorY, x2: a.leaderEndX, y2: a.leaderEndY },
              { x1: b.anchorX, y1: b.anchorY, x2: b.leaderEndX, y2: b.leaderEndY },
            );
            expect(crosses, `Leader lines crossed on ${sc.modelId}: ${a.text} vs ${b.text}`).toBe(false);
          }
        }
      }
    }
  });

  it("extracts all 7 distinct HBM proof stages plus KV block count for both colocated and disaggregated PD plans", () => {
    const result = solveParetoFrontier({
      modelId: "qwen3-8b",
      hardwareId: "a2-64g",
      nodeCount: 1,
      cardsPerNode: 8,
      version: "v0.30.0",
      targetTtftMs: 500,
      targetTpotMs: 25,
      concurrency: 64,
      inputLen: 3072,
      outputLen: 1024,
      options: { includeDisaggregatedPd: true },
    });
    const colocated = result.feasiblePlans.find((p) => p.topology.mode === "colocated");
    const pd = result.feasiblePlans.find((p) => p.topology.mode === "disaggregated_pd");
    expect(colocated).toBeDefined();
    expect(pd).toBeDefined();

    for (const plan of [colocated!, pd!]) {
      const hbm = extractHbmProofBreakdown(plan);
      expect(hbm).not.toBeNull();
      expect(hbm!.segments).toHaveLength(7);
      expect(hbm!.segments.map((s) => s.stageNo)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(hbm!.kvBlocks).toBeGreaterThan(0);
      expect(hbm!.gpuMemoryUtilization).toBeGreaterThan(0.5);
      const totalSegGiB = hbm!.segments.reduce((acc, s) => acc + s.gib, 0);
      expect(totalSegGiB).toBeGreaterThan(0);
      for (const s of hbm!.segments) {
        expect(s.gib).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("renders honest infeasible diagnostic when cluster HBM cannot host the model", () => {
    const html = renderToStaticMarkup(
      createElement(ParetoSolverPanel, {
        initialModelId: "deepseek-v3-mla",
        initialHardwareId: "310p-24g",
        version: "v0.30.0",
        onHandoffPlanToDoctor: () => undefined,
      }),
    );

    expect(html).toContain('data-testid="pareto-hero-empty"');
    expect(html).toContain('data-testid="pareto-sla-diagnostic"');
    expect(html).toContain('data-testid="pareto-eliminated-details"');
  });

  it("wires calc-mode-pareto cleanly in DeployCalculatorView while keeping forward mode default", () => {
    const defaultHtml = renderToStaticMarkup(createElement(DeployCalculatorView, { mode: "full" }));
    expect(defaultHtml).toContain('data-testid="calc-mode-pareto"');
    expect(defaultHtml).toContain('aria-selected="true" data-testid="calc-submode-static"');
    expect(defaultHtml).not.toContain('data-testid="pareto-solver-panel"');

    const result = solveParetoFrontier({
      modelId: "qwen3-30b-a3b",
      hardwareId: "a2-64g",
      nodeCount: 1,
      cardsPerNode: 8,
      version: "v0.30.0",
      targetTtftMs: 600,
      targetTpotMs: 30,
      concurrency: 64,
      inputLen: 3072,
      outputLen: 1024,
      options: { includeDisaggregatedPd: true },
    });
    const best = result.picks.balanced ?? result.frontierPlans[0]!;
    expect(best.cli.primaryCommand).toContain("vllm serve");

    sharedWorkbenchEnvStore.update({
      cardId: result.input.hardwareId,
      hardwareFamily: "A2",
      version: "v0.30.0",
      tpSize: best.topology.tpSize,
      ppSize: best.topology.ppSize,
      dpSize: best.topology.dpSize,
      epSize: best.topology.epEnabled ? best.topology.tpSize * best.topology.dpSize : null,
      lastCommandText: best.cli.primaryCommand,
      lastCommandSource: `Pareto · ${best.topology.label}`,
    });
    workbenchHandoffStore.sendToDoctor({
      commandText: best.cli.primaryCommand,
      hardwareFamily: "A2",
      cardId: result.input.hardwareId,
      weightPrecision: best.topology.weightPrecision,
      version: "v0.30.0",
      sourceLabel: `Pareto · ${best.topology.label}`,
    });

    const env = sharedWorkbenchEnvStore.getState();
    expect(env.tpSize).toBe(best.topology.tpSize);
    expect(env.dpSize).toBe(best.topology.dpSize);
    const pending = workbenchHandoffStore.consumeDoctor(0);
    expect(pending?.commandText).toContain("vllm serve");
  });
});
