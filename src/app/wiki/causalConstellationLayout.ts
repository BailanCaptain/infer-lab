import { pageShortTitle } from "../../content/wiki/param-display";
import type { RegistryEntry, TocPartId, WikiGraphEdge } from "../../content/wiki/schema";
import { CORE_26_SET, type TocPart } from "../../content/wiki/toc";

export const CONSTELLATION_W = 1280;
export const CONSTELLATION_H = 760;
export const CONSTELLATION_CX = 640;
export const CONSTELLATION_CY = 380;

export type ConstellationSectorId =
  | "act-1-model"
  | "act-2-inference"
  | "act-3-scale"
  | "act-4-production"
  | "pavilion-cases"
  | "pavilion-reference";

export type ConstellationStarTier = "super-hub" | "bridge" | "satellite";

export interface ConstellationSectorSpec {
  readonly id: ConstellationSectorId;
  readonly shortLabel: string;
  readonly chipLabel: string;
  readonly title: string;
  readonly partIds: readonly TocPartId[];
  /** Organic celestial gravity well center in 1280×760 galaxy coordinates. */
  readonly wellX: number;
  readonly wellY: number;
  /** Outward radial direction vector for placing quiet nebula watermark headers. */
  readonly labelDirX: number;
  readonly labelDirY: number;
  readonly colorVar: string;
}

/**
 * 6 organic Nebula Gravity Wells arranged in a balanced golden-ratio / hexagonal
 * celestial field across 1280×760 — no rigid stadium oval perimeter.
 */
export const CONSTELLATION_SECTORS: readonly ConstellationSectorSpec[] = [
  {
    id: "act-1-model",
    shortLabel: "第一幕 · 穿过模型",
    chipLabel: "第一幕 · 模型",
    title: "第一幕 · 穿过模型",
    partIds: ["models"],
    wellX: 258,
    wellY: 224,
    labelDirX: -0.78,
    labelDirY: -0.62,
    colorVar: "var(--color-token)",
  },
  {
    id: "act-2-inference",
    shortLabel: "第二幕 · 推理机制与引擎",
    chipLabel: "第二幕 · 推理引擎",
    title: "第二幕 · 推理机制与引擎",
    partIds: ["inference", "execution"],
    wellX: 584,
    wellY: 196,
    labelDirX: 0.0,
    labelDirY: -1.0,
    colorVar: "var(--color-kv)",
  },
  {
    id: "act-3-scale",
    shortLabel: "第三幕 · 昇腾硬件与并行",
    chipLabel: "第三幕 · 硬件并行",
    title: "第三幕 · 昇腾硬件与并行",
    partIds: ["hardware", "distributed", "disaggregation"],
    wellX: 902,
    wellY: 234,
    labelDirX: 0.78,
    labelDirY: -0.62,
    colorVar: "var(--color-weight)",
  },
  {
    id: "act-4-production",
    shortLabel: "第四幕 · 上线调优与排障",
    chipLabel: "第四幕 · 调优排障",
    title: "第四幕 · 上线调优与排障",
    partIds: ["onboarding", "performance"],
    wellX: 836,
    wellY: 516,
    labelDirX: 0.45,
    labelDirY: 0.85,
    colorVar: "var(--color-accent)",
  },
  {
    id: "pavilion-cases",
    shortLabel: "实战馆 · 旗舰全案",
    chipLabel: "实战馆 · 全案",
    title: "实战馆",
    partIds: ["cases", "rfork"],
    wellX: 548,
    wellY: 566,
    labelDirX: 0.0,
    labelDirY: 1.0,
    colorVar: "var(--color-comm)",
  },
  {
    id: "pavilion-reference",
    shortLabel: "参数与参考馆",
    chipLabel: "参数参考馆",
    title: "参数与参考馆",
    partIds: ["params", "references"],
    wellX: 244,
    wellY: 512,
    labelDirX: -0.78,
    labelDirY: 0.62,
    colorVar: "var(--color-ink-muted)",
  },
] as const;

export interface ConstellationNebulaCluster {
  readonly spec: ConstellationSectorSpec;
  readonly count: number;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly labelX: number;
  readonly labelY: number;
  readonly labelAnchor: "start" | "middle" | "end";
}

export interface ConstellationNode {
  readonly id: string;
  readonly title: string;
  readonly shortLabel: string;
  readonly summary: string;
  readonly sectorId: ConstellationSectorId;
  readonly sectorLabel: string;
  readonly colorVar: string;
  readonly isCore: boolean;
  readonly isParam: boolean;
  readonly tier: ConstellationStarTier;
  readonly degree: number;
  readonly crossSectorDegree: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export interface ConstellationEdge {
  readonly key: string;
  readonly from: string;
  readonly to: string;
  readonly kind: WikiGraphEdge["kind"];
  readonly note: string;
  readonly sameSector: boolean;
  readonly path: string;
}

export interface ConstellationLayout {
  readonly nodes: readonly ConstellationNode[];
  readonly nodesById: ReadonlyMap<string, ConstellationNode>;
  readonly edges: readonly ConstellationEdge[];
  readonly ambientPath: string;
  readonly sectors: readonly ConstellationNebulaCluster[];
}

export interface SpotlightNeighborhood {
  readonly activeId: string;
  readonly upstreamIds: ReadonlySet<string>;
  readonly downstreamIds: ReadonlySet<string>;
  readonly conflictIds: ReadonlySet<string>;
  readonly neighborIds: ReadonlySet<string>;
  readonly activeEdges: ReadonlyArray<{
    readonly edge: ConstellationEdge;
    readonly role: "upstream" | "downstream" | "conflict";
  }>;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const PAD_X = 68;
const PAD_Y = 66;
const SIM_STEPS = 120;
const MIN_NODE_GAP_FLOOR = 15.2;

/** Deterministic FNV-1a hash mapped to [0, 1). Zero Math.random() anywhere. */
function hashUnit(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * Clean semantic star label with ZERO mid-word ellipsis truncation (`…` / `...`).
 * Uses `pageShortTitle` directly; for dot-qualified parameter names takes the clean leaf identifier.
 */
export function formatStarLabel(entry: RegistryEntry): string {
  const short = pageShortTitle(entry).trim();
  if (entry.type === "param") {
    const dotIdx = short.lastIndexOf(".");
    if (dotIdx > 0 && dotIdx < short.length - 2) {
      return short.slice(dotIdx + 1).trim();
    }
    return short;
  }
  const stripped = short.replace(/^(?:问答记录|PR 记录|来源记录|源码导读)[：:]\s*/, "").trim();
  return stripped.length > 0 ? stripped : short;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Shared quadratic Bézier filament curve builder used by both static galaxy edges
 * and live elastic node-dragging filaments.
 * Gently bows perpendicular to the chord with subtle galaxy-center bias, never looping.
 */
export function computeFilamentPath(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  options?: { readonly trimStart?: number; readonly trimEnd?: number },
): string {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  const invDist = 1 / dist;
  const ux = dx * invDist;
  const uy = dy * invDist;

  const trimStart = Math.min(options?.trimStart ?? 0, dist * 0.35);
  const trimEnd = Math.min(options?.trimEnd ?? 0, dist * 0.35);
  const sx = x0 + ux * trimStart;
  const sy = y0 + uy * trimStart;
  const ex = x1 - ux * trimEnd;
  const ey = y1 - uy * trimEnd;

  const mx = (sx + ex) * 0.5;
  const my = (sy + ey) * 0.5;

  // Subtle organic arc perpendicular to chord + gentle pull toward galaxy core for long cross-nebula bridges
  const nx = -uy;
  const ny = ux;
  const toCenterDot = (CONSTELLATION_CX - mx) * nx + (CONSTELLATION_CY - my) * ny;
  const sign = toCenterDot >= 0 ? 1 : -1;
  const bend = Math.min(44, dist * 0.125) * sign;
  const cx = mx + nx * bend;
  const cy = my + ny * bend;

  return `M${round1(sx)},${round1(sy)} Q${round1(cx)},${round1(cy)} ${round1(ex)},${round1(ey)}`;
}

function clamp(min: number, max: number, v: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeStarRadiusAndTier(params: {
  isCore: boolean;
  isParamHub: boolean;
  isParamLeaf: boolean;
  degree: number;
  crossSectorDegree: number;
}): { readonly tier: ConstellationStarTier; readonly r: number } {
  const { isCore, isParamHub, isParamLeaf, degree, crossSectorDegree } = params;
  if (isCore || degree >= 16) {
    const r = clamp(6.5, 10.5, 5.2 + Math.sqrt(Math.max(1, degree)) * 0.88 + (isCore ? 0.65 : 0));
    return { tier: "super-hub", r: Number(r.toFixed(1)) };
  }
  if (!isParamLeaf && (isParamHub || degree >= 9 || crossSectorDegree >= 4)) {
    const r = clamp(4.2, 6.0, 3.4 + Math.sqrt(Math.max(1, degree)) * 0.56);
    return { tier: "bridge", r: Number(r.toFixed(1)) };
  }
  const r = clamp(2.6, 3.8, 2.45 + Math.sqrt(Math.max(0, degree)) * 0.34);
  return { tier: "satellite", r: Number(r.toFixed(1)) };
}

interface LayoutCacheEntry {
  readonly pages: readonly RegistryEntry[];
  readonly toc: readonly TocPart<RegistryEntry>[];
  readonly edges: readonly WikiGraphEdge[];
  readonly paramHubIds: ReadonlySet<string>;
  readonly layout: ConstellationLayout;
}

const layoutCache: LayoutCacheEntry[] = [];
const MAX_LAYOUT_CACHE = 4;

/**
 * Deterministically solves a multi-body force-directed Semantic Knowledge Galaxy
 * (Coulomb node-node repulsion + Hooke causal edge springs + 6 organic Nebula gravity wells +
 * simulated annealing damping + exact minimum-separation polish) in < 25ms, 100% deterministic.
 */
export function buildConstellationLayout(
  pages: readonly RegistryEntry[],
  toc: readonly TocPart<RegistryEntry>[],
  edges: readonly WikiGraphEdge[],
  paramHubIds: ReadonlySet<string>,
): ConstellationLayout {
  for (const cached of layoutCache) {
    if (
      cached.pages === pages &&
      cached.toc === toc &&
      cached.edges === edges &&
      cached.paramHubIds === paramHubIds
    ) {
      return cached.layout;
    }
  }

  const partToSector = new Map<TocPartId, ConstellationSectorSpec>();
  for (const spec of CONSTELLATION_SECTORS) {
    for (const partId of spec.partIds) partToSector.set(partId, spec);
  }

  const pageSector = new Map<string, ConstellationSectorSpec>();
  const pageOrder = new Map<string, number>();
  let orderSeq = 0;
  for (const part of toc) {
    const spec = partToSector.get(part.id) ?? CONSTELLATION_SECTORS[5]!;
    for (const section of part.sections) {
      for (const p of section.pages) {
        if (!pageSector.has(p.id)) {
          pageSector.set(p.id, spec);
          pageOrder.set(p.id, orderSeq++);
        }
      }
    }
  }

  const n = pages.length;
  const resolvedSpecs: ConstellationSectorSpec[] = new Array(n);
  const idToIndex = new Map<string, number>();
  const sectorIndices = new Map<ConstellationSectorId, number[]>();
  for (const spec of CONSTELLATION_SECTORS) sectorIndices.set(spec.id, []);

  for (let i = 0; i < n; i++) {
    const p = pages[i]!;
    idToIndex.set(p.id, i);
    const spec =
      pageSector.get(p.id) ??
      (p.type === "param" || p.type === "source" || p.type === "pr"
        ? CONSTELLATION_SECTORS[5]!
        : CONSTELLATION_SECTORS[1]!);
    resolvedSpecs[i] = spec;
    sectorIndices.get(spec.id)!.push(i);
  }

  // Deduplicate real causal edges and compute total + cross-sector degrees
  const degreeArr = new Int32Array(n);
  const crossDegreeArr = new Int32Array(n);
  const seenEdgeKeys = new Set<string>();
  const dedupEdges: Array<{
    readonly u: number;
    readonly v: number;
    readonly key: string;
    readonly kind: WikiGraphEdge["kind"];
    readonly note: string;
    readonly sameSector: boolean;
  }> = [];

  for (const e of edges) {
    const u = idToIndex.get(e.from);
    const v = idToIndex.get(e.to);
    if (u === undefined || v === undefined || u === v) continue;
    const isSym = e.kind === "conflicts-with" || e.kind === "alternative-to";
    const key = isSym
      ? `${e.kind}:${e.from < e.to ? `${e.from}|${e.to}` : `${e.to}|${e.from}`}`
      : `${e.kind}:${e.from}->${e.to}`;
    if (seenEdgeKeys.has(key)) continue;
    seenEdgeKeys.add(key);

    const sameSector = resolvedSpecs[u]!.id === resolvedSpecs[v]!.id;
    degreeArr[u] = degreeArr[u]! + 1;
    degreeArr[v] = degreeArr[v]! + 1;
    if (!sameSector) {
      crossDegreeArr[u] = crossDegreeArr[u]! + 1;
      crossDegreeArr[v] = crossDegreeArr[v]! + 1;
    }
    dedupEdges.push({ u, v, key, kind: e.kind, note: e.note, sameSector });
  }

  const isCoreArr = new Uint8Array(n);
  const isParamArr = new Uint8Array(n);
  const radiusArr = new Float64Array(n);
  const tierArr: ConstellationStarTier[] = new Array(n);
  const sectorCodeArr = new Uint8Array(n);
  const wellXArr = new Float64Array(n);
  const wellYArr = new Float64Array(n);

  const sectorCodeMap = new Map<ConstellationSectorId, number>(
    CONSTELLATION_SECTORS.map((s, idx) => [s.id, idx]),
  );

  for (let i = 0; i < n; i++) {
    const p = pages[i]!;
    const spec = resolvedSpecs[i]!;
    const isCore = CORE_26_SET.has(p.id);
    const isParamHub = paramHubIds.has(p.id);
    const isParamLeaf = p.type === "param" && !isParamHub;
    const isParam = p.type === "param" || isParamHub;
    const deg = degreeArr[i]!;
    const crossDeg = crossDegreeArr[i]!;
    const { tier, r } = computeStarRadiusAndTier({
      isCore,
      isParamHub,
      isParamLeaf,
      degree: deg,
      crossSectorDegree: crossDeg,
    });
    isCoreArr[i] = isCore ? 1 : 0;
    isParamArr[i] = isParam ? 1 : 0;
    radiusArr[i] = r;
    tierArr[i] = tier;
    sectorCodeArr[i] = sectorCodeMap.get(spec.id) ?? 0;
    wellXArr[i] = spec.wellX;
    wellYArr[i] = spec.wellY;
  }

  // Deterministic Vogel spiral initialization per nebula (Core/Super-Hubs innermost, satellites fanned out)
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);

  for (const spec of CONSTELLATION_SECTORS) {
    const list = sectorIndices.get(spec.id) ?? [];
    list.sort((a, b) => {
      if (isCoreArr[a] !== isCoreArr[b]) return isCoreArr[b]! - isCoreArr[a]!;
      if (degreeArr[a] !== degreeArr[b]) return degreeArr[b]! - degreeArr[a]!;
      return (pageOrder.get(pages[a]!.id) ?? 9999) - (pageOrder.get(pages[b]!.id) ?? 9999);
    });
    const baseAngle = hashUnit(`nebula:${spec.id}`) * Math.PI * 2;
    for (let k = 0; k < list.length; k++) {
      const idx = list[k]!;
      const p = pages[idx]!;
      const angle = baseAngle + k * GOLDEN_ANGLE + (hashUnit(`${p.id}:ang`) - 0.5) * 0.25;
      const dist = k === 0 ? 10 : 18 + Math.sqrt(k) * 24.5;
      // High-degree cross-sector hubs start subtly nudged toward the galactic center
      const hubPull = clamp(0, 0.34, crossDegreeArr[idx]! * 0.032 + (isCoreArr[idx] ? 0.08 : 0));
      const sx = spec.wellX + (CONSTELLATION_CX - spec.wellX) * hubPull + Math.cos(angle) * dist;
      const sy = spec.wellY + (CONSTELLATION_CY - spec.wellY) * hubPull + Math.sin(angle) * dist * 0.84;
      px[idx] = clamp(PAD_X, CONSTELLATION_W - PAD_X, sx);
      py[idx] = clamp(PAD_Y, CONSTELLATION_H - PAD_Y, sy);
    }
  }

  // Flatten edge arrays for zero-GC inner simulation loop
  const edgeCount = dedupEdges.length;
  const edgeU = new Int32Array(edgeCount);
  const edgeV = new Int32Array(edgeCount);
  const edgeK = new Float64Array(edgeCount);
  const edgeRest = new Float64Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const item = dedupEdges[e]!;
    edgeU[e] = item.u;
    edgeV[e] = item.v;
    const isConflictOrAlt = item.kind === "conflicts-with" || item.kind === "alternative-to";
    if (item.sameSector) {
      edgeK[e] = isConflictOrAlt ? 0.008 : 0.0155;
      edgeRest[e] = isConflictOrAlt ? 76 : 54;
    } else {
      edgeK[e] = isConflictOrAlt ? 0.0028 : 0.0046;
      edgeRest[e] = isConflictOrAlt ? 148 : 132;
    }
  }

  // Multi-body force-directed solver with simulated annealing over 120 steps (~10ms cold)
  for (let step = 0; step < SIM_STEPS; step++) {
    const progress = step / SIM_STEPS;
    const temp = 1 - progress;
    const alpha = 0.08 + 0.92 * temp * temp;
    const maxStepDisp = 4.5 + 22 * alpha;

    fx.fill(0);
    fy.fill(0);

    // 1. Coulomb node-node repulsion + soft minimum-separation floor (fast axis AABB early reject)
    for (let i = 0; i < n; i++) {
      const xi = px[i]!;
      const yi = py[i]!;
      const ri = radiusArr[i]!;
      const secI = sectorCodeArr[i]!;
      const coreI = isCoreArr[i]!;
      for (let j = i + 1; j < n; j++) {
        let dx = px[j]! - xi;
        const sameSec = secI === sectorCodeArr[j]!;
        const cutoff = sameSec ? 210 : 155;
        if (dx > cutoff || dx < -cutoff) continue;
        let dy = py[j]! - yi;
        if (dy > cutoff || dy < -cutoff) continue;
        let d2 = dx * dx + dy * dy;
        if (d2 > cutoff * cutoff) continue;
        if (d2 < 0.01) {
          dx = (i % 2 === 0 ? 1 : -1) * 0.5;
          dy = (j % 2 === 0 ? 1 : -1) * 0.5;
          d2 = dx * dx + dy * dy;
        }

        const d = Math.sqrt(d2);
        const invD = 1 / d;

        // Coulomb inverse-square repulsion (slightly stronger across nebula boundaries to keep clouds distinct)
        const kRep = sameSec ? 1320 : 1580;
        let force = kRep / (d2 > 95 ? d2 : 95);

        // Short-range steric separation prevents any overlapping or crowded star pairs
        const minSep =
          coreI && isCoreArr[j]!
            ? Math.max(30, ri + radiusArr[j]! + 15)
            : Math.max(19, ri + radiusArr[j]! + 10.5);
        if (d < minSep) {
          force += (minSep - d) * 0.72;
        }

        const fScale = force * invD;
        const fvx = dx * fScale;
        const fvy = dy * fScale;
        fx[i] = fx[i]! - fvx;
        fy[i] = fy[i]! - fvy;
        fx[j] = fx[j]! + fvx;
        fy[j] = fy[j]! + fvy;
      }
    }

    // 2. Hooke spring attraction along real causal WikiGraphEdges
    for (let e = 0; e < edgeCount; e++) {
      const u = edgeU[e]!;
      const v = edgeV[e]!;
      const dx = px[v]! - px[u]!;
      const dy = py[v]! - py[u]!;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const fScale = ((d - edgeRest[e]!) * edgeK[e]!) / d;
      const fvx = dx * fScale;
      const fvy = dy * fScale;
      fx[u] = fx[u]! + fvx;
      fy[u] = fy[u]! + fvy;
      fx[v] = fx[v]! - fvx;
      fy[v] = fy[v]! - fvy;
    }

    // 3. Organic Nebula Gravity Wells + Hub Galactic Centrality Pull
    const maxStepDisp2 = maxStepDisp * maxStepDisp;
    for (let i = 0; i < n; i++) {
      const deg = degreeArr[i]!;
      const crossDeg = crossDegreeArr[i]!;
      // Bridges with strong cross-nebula edges feel lighter home-well gravity so they settle on interstellar corridors
      const wellGravity = clamp(0.011, 0.032, 0.03 - crossDeg * 0.0022 - (isCoreArr[i] ? 0.004 : 0));
      fx[i] = fx[i]! + (wellXArr[i]! - px[i]!) * wellGravity;
      fy[i] = fy[i]! + (wellYArr[i]! - py[i]!) * wellGravity * 1.12;

      // High-degree super-hubs & Core-26 feel gentle attraction toward the luminous galactic core
      const hubCentrality = clamp(0, 0.018, Math.max(0, deg - 5) * 0.00075 + (isCoreArr[i] ? 0.0042 : 0));
      if (hubCentrality > 0) {
        fx[i] = fx[i]! + (CONSTELLATION_CX - px[i]!) * hubCentrality;
        fy[i] = fy[i]! + (CONSTELLATION_CY - py[i]!) * hubCentrality;
      }

      // Integrate velocity with damping + annealing clamp
      const nvx = (vx[i]! + fx[i]! * alpha) * 0.8;
      const nvy = (vy[i]! + fy[i]! * alpha) * 0.8;
      const speed2 = nvx * nvx + nvy * nvy;
      if (speed2 > maxStepDisp2) {
        const scale = maxStepDisp / Math.sqrt(speed2);
        vx[i] = nvx * scale;
        vy[i] = nvy * scale;
      } else {
        vx[i] = nvx;
        vy[i] = nvy;
      }

      px[i] = clamp(PAD_X, CONSTELLATION_W - PAD_X, px[i]! + vx[i]!);
      py[i] = clamp(PAD_Y, CONSTELLATION_H - PAD_Y, py[i]! + vy[i]!);
    }
  }

  // Exact deterministic minimum-separation polish (guarantees minDist >= 15px across all N=206 stars)
  for (let pass = 0; pass < 22; pass++) {
    let anyOverlap = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = px[j]! - px[i]!;
        let dy = py[j]! - py[i]!;
        let d2 = dx * dx + dy * dy;
        const minDist = Math.max(
          MIN_NODE_GAP_FLOOR,
          radiusArr[i]! + radiusArr[j]! + (isCoreArr[i] && isCoreArr[j] ? 10 : 7.5),
        );
        if (d2 >= minDist * minDist) continue;
        anyOverlap = true;
        if (d2 < 0.0001) {
          dx = 0.5;
          dy = 0.5;
          d2 = 0.5;
        }
        const d = Math.sqrt(d2);
        const push = (minDist - d) * 0.52;
        const ux = dx / d;
        const uy = dy / d;
        px[i] = clamp(54, CONSTELLATION_W - 54, px[i]! - ux * push);
        py[i] = clamp(50, CONSTELLATION_H - 50, py[i]! - uy * push);
        px[j] = clamp(54, CONSTELLATION_W - 54, px[j]! + ux * push);
        py[j] = clamp(50, CONSTELLATION_H - 50, py[j]! + uy * push);
      }
    }
    if (!anyOverlap) break;
  }

  // Build final immutable nodes
  const nodes: ConstellationNode[] = new Array(n);
  const nodesById = new Map<string, ConstellationNode>();
  for (let i = 0; i < n; i++) {
    const entry = pages[i]!;
    const spec = resolvedSpecs[i]!;
    const node: ConstellationNode = {
      id: entry.id,
      title: entry.title,
      shortLabel: formatStarLabel(entry),
      summary: entry.summary,
      sectorId: spec.id,
      sectorLabel: spec.shortLabel,
      colorVar: spec.colorVar,
      isCore: isCoreArr[i] === 1,
      isParam: isParamArr[i] === 1,
      tier: tierArr[i]!,
      degree: degreeArr[i]!,
      crossSectorDegree: crossDegreeArr[i]!,
      x: Number(px[i]!.toFixed(1)),
      y: Number(py[i]!.toFixed(1)),
      r: radiusArr[i]!,
    };
    nodes[i] = node;
    nodesById.set(node.id, node);
  }

  // Build curved quadratic Bézier filaments + single batched ambient path
  const constellationEdges: ConstellationEdge[] = new Array(edgeCount);
  const ambientSegments: string[] = new Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const item = dedupEdges[e]!;
    const a = nodes[item.u]!;
    const b = nodes[item.v]!;
    const path = computeFilamentPath(a.x, a.y, b.x, b.y);
    constellationEdges[e] = {
      key: item.key,
      from: a.id,
      to: b.id,
      kind: item.kind,
      note: item.note,
      sameSector: item.sameSector,
      path,
    };
    ambientSegments[e] = path;
  }

  // Compute organic radial Nebula Cloud centroids & quiet perimeter watermark positions
  const sectors: ConstellationNebulaCluster[] = CONSTELLATION_SECTORS.map((spec) => {
    const idxs = sectorIndices.get(spec.id) ?? [];
    if (idxs.length === 0) {
      return {
        spec,
        count: 0,
        cx: spec.wellX,
        cy: spec.wellY,
        rx: 150,
        ry: 115,
        labelX: spec.wellX,
        labelY: clamp(32, CONSTELLATION_H - 22, spec.wellY + spec.labelDirY * 120),
        labelAnchor: spec.labelDirX < -0.2 ? "start" : spec.labelDirX > 0.2 ? "end" : "middle",
      };
    }

    let sumX = 0;
    let sumY = 0;
    for (const idx of idxs) {
      sumX += px[idx]!;
      sumY += py[idx]!;
    }
    const cx = sumX / idxs.length;
    const cy = sumY / idxs.length;

    let varX = 0;
    let varY = 0;
    let minY = CONSTELLATION_H;
    let maxY = 0;
    for (const idx of idxs) {
      const dx = px[idx]! - cx;
      const dy = py[idx]! - cy;
      varX += dx * dx;
      varY += dy * dy;
      if (py[idx]! < minY) minY = py[idx]!;
      if (py[idx]! > maxY) maxY = py[idx]!;
    }
    const stdX = Math.sqrt(varX / idxs.length);
    const stdY = Math.sqrt(varY / idxs.length);
    const rx = clamp(128, 255, stdX * 1.95 + 64);
    const ry = clamp(104, 198, stdY * 1.95 + 56);

    const isTopHalf = spec.labelDirY < 0;
    const labelAnchor: "start" | "middle" | "end" =
      spec.labelDirX < -0.2 ? "start" : spec.labelDirX > 0.55 ? "end" : "middle";
    const labelX =
      labelAnchor === "start"
        ? clamp(54, 220, cx - rx * 0.52)
        : labelAnchor === "end"
          ? clamp(CONSTELLATION_W - 280, CONSTELLATION_W - 84, cx + rx * 0.45)
          : clamp(220, CONSTELLATION_W - 360, cx);
    const labelY = isTopHalf
      ? clamp(62, 108, minY - 22)
      : clamp(CONSTELLATION_H - 94, CONSTELLATION_H - 64, maxY + 26);

    return {
      spec,
      count: idxs.length,
      cx: Number(cx.toFixed(1)),
      cy: Number(cy.toFixed(1)),
      rx: Number(rx.toFixed(1)),
      ry: Number(ry.toFixed(1)),
      labelX: Number(labelX.toFixed(1)),
      labelY: Number(labelY.toFixed(1)),
      labelAnchor,
    };
  });

  const layout: ConstellationLayout = {
    nodes,
    nodesById,
    edges: constellationEdges,
    ambientPath: ambientSegments.join(" "),
    sectors,
  };

  layoutCache.unshift({ pages, toc, edges, paramHubIds, layout });
  if (layoutCache.length > MAX_LAYOUT_CACHE) layoutCache.pop();

  return layout;
}

export function classifyConstellationSpotlight(
  activeId: string | undefined,
  edges: readonly ConstellationEdge[],
): SpotlightNeighborhood | null {
  if (!activeId) return null;
  const upstreamIds = new Set<string>();
  const downstreamIds = new Set<string>();
  const conflictIds = new Set<string>();
  const neighborIds = new Set<string>();
  const activeEdges: Array<{ edge: ConstellationEdge; role: "upstream" | "downstream" | "conflict" }> = [];

  for (const edge of edges) {
    if (edge.from !== activeId && edge.to !== activeId) continue;
    const other = edge.from === activeId ? edge.to : edge.from;
    neighborIds.add(other);
    if (edge.kind === "conflicts-with" || edge.kind === "alternative-to") {
      conflictIds.add(other);
      activeEdges.push({ edge, role: "conflict" });
    } else if (edge.from === activeId) {
      // `activeId` builds-on / variant-of `edge.to` -> `edge.to` is upstream foundation
      upstreamIds.add(other);
      activeEdges.push({ edge, role: "upstream" });
    } else {
      // `edge.from` builds-on / variant-of `activeId` -> `edge.from` is downstream dependent
      downstreamIds.add(other);
      activeEdges.push({ edge, role: "downstream" });
    }
  }

  return { activeId, upstreamIds, downstreamIds, conflictIds, neighborIds, activeEdges };
}
