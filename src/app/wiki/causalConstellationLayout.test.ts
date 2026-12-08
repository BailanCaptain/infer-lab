import { describe, expect, it } from "vitest";
import { ensureWikiGraph, getReaderState } from "../../content/wiki/index";
import { buildToc } from "../../content/wiki/toc";
import {
  buildConstellationLayout,
  CONSTELLATION_CX,
  CONSTELLATION_CY,
  CONSTELLATION_H,
  CONSTELLATION_W,
  classifyConstellationSpotlight,
  computeFilamentPath,
} from "./causalConstellationLayout";
import { PARAM_HUB_IDS } from "./WikiCausalGraphView";

describe("Force-Directed Knowledge Galaxy Layout Engine (causalConstellationLayout)", () => {
  it("solves the real 206-page / 1,034-edge galaxy deterministically in < 50ms with zero NaN and minDist >= 14px", async () => {
    const state = getReaderState();
    const toc = buildToc(state.pages);
    const graph = await ensureWikiGraph();

    // Pass freshly cloned array refs to bypass memo cache and measure true cold solve time
    const pagesA = [...state.pages];
    const edgesA = [...graph.edges];
    const layoutA = buildConstellationLayout(pagesA, [...toc], edgesA, new Set(PARAM_HUB_IDS));

    // Measure full uncached force-directed solve (fresh array refs bypass memo cache; post-JIT bytecode)
    const t0 = performance.now();
    const layoutB = buildConstellationLayout(
      [...state.pages],
      [...toc],
      [...graph.edges],
      new Set(PARAM_HUB_IDS),
    );
    const solveMs = performance.now() - t0;

    expect(solveMs).toBeLessThan(50);
    expect(layoutA.nodes).toHaveLength(state.pages.length);
    expect(layoutA.sectors).toHaveLength(6);
    expect(layoutA.edges.length).toBeGreaterThan(200);

    // 1. 100% deterministic coordinates, radii, edges, and nebula centroids across independent runs
    expect(layoutA.nodes.map((n) => [n.id, n.x, n.y, n.r, n.tier])).toEqual(
      layoutB.nodes.map((n) => [n.id, n.x, n.y, n.r, n.tier]),
    );
    expect(layoutA.sectors.map((s) => [s.spec.id, s.cx, s.cy, s.rx, s.ry])).toEqual(
      layoutB.sectors.map((s) => [s.spec.id, s.cx, s.cy, s.rx, s.ry]),
    );

    // 2. Zero NaN / out-of-bounds nodes & zero ugly ellipsis truncation in star labels
    for (const node of layoutA.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(Number.isFinite(node.r)).toBe(true);
      expect(node.x).toBeGreaterThanOrEqual(40);
      expect(node.x).toBeLessThanOrEqual(CONSTELLATION_W - 40);
      expect(node.y).toBeGreaterThanOrEqual(30);
      expect(node.y).toBeLessThanOrEqual(CONSTELLATION_H - 30);
      expect(node.shortLabel.length).toBeGreaterThan(0);
      expect(node.shortLabel).not.toContain("…");
      expect(node.shortLabel).not.toContain("...");
    }

    // 3. Pairwise minimum separation >= 14px (zero overlapping star centers)
    let minPairDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < layoutA.nodes.length; i++) {
      const a = layoutA.nodes[i]!;
      for (let j = i + 1; j < layoutA.nodes.length; j++) {
        const b = layoutA.nodes[j]!;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d < minPairDist) minPairDist = d;
      }
    }
    expect(minPairDist).toBeGreaterThanOrEqual(14);

    // 4. 3-Magnitude Star Optics obeys Mag-1 super-hub > Mag-2 bridge > Mag-3 satellite
    const superHubs = layoutA.nodes.filter((n) => n.tier === "super-hub");
    const bridges = layoutA.nodes.filter((n) => n.tier === "bridge");
    const satellites = layoutA.nodes.filter((n) => n.tier === "satellite");
    expect(superHubs.length).toBeGreaterThanOrEqual(30);
    // Every single one of the 6 constellations must shine with >= 3 Mag-1 Alpha Anchor stars
    for (const sec of layoutA.sectors) {
      const sectorAlphas = superHubs.filter((n) => n.sectorId === sec.spec.id);
      expect(sectorAlphas.length, `sector ${sec.spec.id} alpha anchors`).toBeGreaterThanOrEqual(3);
    }
    expect(bridges.length).toBeGreaterThan(10);
    expect(satellites.length).toBeGreaterThan(10);
    for (const n of superHubs) {
      expect(n.r).toBeGreaterThanOrEqual(6.5);
      expect(n.r).toBeLessThanOrEqual(9.1);
    }
    for (const n of bridges) {
      expect(n.r).toBeGreaterThanOrEqual(3.6);
      expect(n.r).toBeLessThanOrEqual(5.5);
    }
    for (const n of satellites) {
      expect(n.r).toBeGreaterThanOrEqual(1.9);
      expect(n.r).toBeLessThanOrEqual(2.6);
    }

    // 5. Galactic ring stratification: Mag-1 Core-26 Alpha stars sit on the luminous inner rim while Mag-3 dust satellites orbit outer halos
    const avgDistToCenter = (xs: typeof layoutA.nodes) =>
      xs.reduce((acc, n) => acc + Math.hypot(n.x - CONSTELLATION_CX, n.y - CONSTELLATION_CY), 0) /
      Math.max(1, xs.length);
    expect(avgDistToCenter(superHubs)).toBeLessThan(avgDistToCenter(satellites));

    // 5b. Sparse constellation skeleton (kills the 1,034-edge cobweb) + Core-26 main-sequence trajectory
    expect(layoutA.skeletonEdgeIndices.length).toBeGreaterThan(40);
    expect(layoutA.skeletonEdgeIndices.length).toBeLessThanOrEqual(115);
    expect(layoutA.coreTrajectoryPath.length).toBeGreaterThan(40);
    expect(layoutA.coreTrajectoryPath).not.toContain("NaN");

    // 6. Nebula cloud centroids & radii are finite and grounded inside canvas
    for (const sec of layoutA.sectors) {
      expect(Number.isFinite(sec.cx)).toBe(true);
      expect(Number.isFinite(sec.cy)).toBe(true);
      expect(sec.rx).toBeGreaterThanOrEqual(100);
      expect(sec.ry).toBeGreaterThanOrEqual(90);
      expect(sec.count).toBeGreaterThan(0);
    }

    // 7. Memoization cache hits on identical input refs
    const layoutMemo = buildConstellationLayout(pagesA, toc, edgesA, PARAM_HUB_IDS);
    const layoutMemo2 = buildConstellationLayout(pagesA, toc, edgesA, PARAM_HUB_IDS);
    expect(layoutMemo2).toBe(layoutMemo);
  });

  it("classifies 1-hop causal spotlight neighborhoods and computes trimmed Bézier filaments cleanly", async () => {
    const state = getReaderState();
    const toc = buildToc(state.pages);
    const graph = await ensureWikiGraph();
    const layout = buildConstellationLayout(state.pages, toc, graph.edges, PARAM_HUB_IDS);

    const spot = classifyConstellationSpotlight("kv-cache", layout.edges);
    expect(spot).not.toBeNull();
    expect(spot!.upstreamIds.size + spot!.downstreamIds.size).toBeGreaterThan(4);

    const path = computeFilamentPath(120, 200, 480, 340, { trimStart: 8, trimEnd: 10 });
    expect(path).toMatch(/^M[\d.-]+,[\d.-]+ Q[\d.-]+,[\d.-]+ [\d.-]+,[\d.-]+$/);
    expect(path).not.toContain("NaN");
  });
});
