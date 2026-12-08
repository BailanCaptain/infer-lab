import type { DeployPlanReport } from "../../../sim/modelspec/deployCalculator";
import type { ParetoPlanCandidate, ParetoSolverResult } from "../../../sim/pareto/types";

export interface ParetoScatterPoint {
  readonly plan: ParetoPlanCandidate;
  readonly x: number;
  readonly y: number;
  readonly isFrontier: boolean;
  readonly isSelected: boolean;
  readonly shortLabel: string;
}

export interface ParetoPlacedLabel {
  readonly planId: string;
  readonly code: string;
  readonly text: string;
  readonly boxX: number;
  readonly boxY: number;
  readonly boxW: number;
  readonly boxH: number;
  readonly textX: number;
  readonly textY: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly leaderEndX: number;
  readonly leaderEndY: number;
  readonly needsLeader: boolean;
}

export interface ParetoSlaWatermark {
  readonly boxX: number;
  readonly boxY: number;
  readonly boxW: number;
  readonly boxH: number;
  readonly textX: number;
  readonly textY: number;
}

export interface ParetoScatterLayout {
  readonly width: number;
  readonly height: number;
  readonly padLeft: number;
  readonly padRight: number;
  readonly padTop: number;
  readonly padBottom: number;
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly xTicks: readonly number[];
  readonly yTicks: readonly number[];
  readonly slaX: number;
  readonly slaY: number;
  readonly slaBoxVisible: boolean;
  readonly slaWatermark: ParetoSlaWatermark | null;
  readonly points: readonly ParetoScatterPoint[];
  readonly frontierPolyline: string;
  readonly labels: readonly ParetoPlacedLabel[];
}

export interface HbmProofSegment {
  readonly stageNo: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly key: "weights" | "cann" | "hccl" | "activation" | "aclgraph" | "kv" | "moat";
  readonly label: string;
  readonly gib: number;
  readonly pct: number;
  readonly toneVar: string;
}

export interface HbmProofBreakdown {
  readonly totalHbmGiB: number;
  readonly kvBlocks: number;
  readonly gpuMemoryUtilization: number;
  readonly poolLabel: string;
  readonly note: string | null;
  readonly segments: readonly HbmProofSegment[];
}

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;
const VIEW_W = 540;
const VIEW_H = 266;
const PAD_L = 52;
const PAD_R = 20;
const PAD_T = 20;
const PAD_B = 38;
const LABEL_H = 16;
const LABEL_PAD = 5;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function rectsOverlap(a: Rect, b: Rect, pad = LABEL_PAD): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  );
}

function cross2d(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segmentsIntersect(a: Segment, b: Segment): boolean {
  const d1 = cross2d(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1);
  const d2 = cross2d(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2);
  const d3 = cross2d(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1);
  const d4 = cross2d(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function shortPrecisionToken(prec: string): string {
  switch (prec) {
    case "w8a8_dynamic":
      return "W8A8";
    case "w8a8sc_310p":
      return "W8A8SC";
    case "w4a8_dynamic":
      return "W4A8";
    case "fp8_block":
      return "FP8";
    default:
      return prec.toUpperCase();
  }
}

function shortGraphToken(mode: string): string {
  if (mode === "FULL_DECODE_ONLY" || mode === "FULL") return "FULL";
  if (mode === "PIECEWISE") return "PW";
  return "Eager";
}

export function formatShortPlanTag(plan: ParetoPlanCandidate): string {
  const t = plan.topology;
  const prec = shortPrecisionToken(t.weightPrecision);
  const graph = shortGraphToken(t.cudagraphMode);
  const kvTag = t.kvCacheDtype !== "auto" ? `·KV8` : "";
  if (t.mode === "disaggregated_pd") {
    const pTp = t.prefillTp ?? t.tpSize;
    const dTp = t.decodeTp ?? t.tpSize;
    const dDp = t.decodeDp ?? 1;
    const dTopo = dDp > 1 ? `TP${dTp}×DP${dDp}` : `TP${dTp}`;
    const epTag = t.epEnabled ? "·EP" : "";
    return `${t.prefillInstances ?? 1}P${t.decodeInstances ?? 1}D(P:TP${pTp}/D:${dTopo}${epTag}) ${prec}${kvTag} ${graph}`;
  }
  const parts = [`TP${t.tpSize}`];
  if (t.ppSize > 1) parts.push(`PP${t.ppSize}`);
  if (t.dpSize > 1) parts.push(`DP${t.dpSize}`);
  if (t.epEnabled) parts.push("EP");
  return `${parts.join("·")} ${prec}${kvTag} ${graph}`;
}

function buildNiceTicks(min: number, max: number, count: number): number[] {
  const span = Math.max(1e-6, max - min);
  const rawStep = span / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const niceNorm = norm <= 1.2 ? 1 : norm <= 2.5 ? 2 : norm <= 5.5 ? 5 : 10;
  const step = niceNorm * mag;
  const start = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(1)));
  }
  return ticks.length >= 2 ? ticks : [Number(min.toFixed(1)), Number(max.toFixed(1))];
}

function estimateLabelWidth(text: string): number {
  let w = 10;
  for (const ch of text) {
    w += ch.charCodeAt(0) > 127 ? 9.5 : 5.9;
  }
  return Math.ceil(w);
}

const PLAN_CODES = ["PLAN A", "PLAN B", "PLAN C", "PLAN D"] as const;

export function computeParetoScatterLayout(
  result: ParetoSolverResult,
  selectedId: string | null,
): ParetoScatterLayout {
  const plotW = VIEW_W - PAD_L - PAD_R;
  const plotH = VIEW_H - PAD_T - PAD_B;
  const frontierIds = new Set(result.frontierPlans.map((p) => p.id));

  const allPlans = result.feasiblePlans;
  const ttfts = allPlans.map((p) => p.metrics.estimatedTtftMs);
  const tpots = allPlans.map((p) => p.metrics.estimatedTpotMs);
  ttfts.push(result.input.targetTtftMs);
  tpots.push(result.input.targetTpotMs);

  const rawMinX = Math.min(...ttfts);
  const rawMaxX = Math.max(...ttfts);
  const rawMinY = Math.min(...tpots);
  const rawMaxY = Math.max(...tpots);

  const xSpan = Math.max(40, rawMaxX - rawMinX);
  const ySpan = Math.max(4, rawMaxY - rawMinY);
  const xMin = Math.max(0, rawMinX - xSpan * 0.12);
  const xMax = rawMaxX + xSpan * 0.16;
  const yMin = Math.max(0, rawMinY - ySpan * 0.14);
  const yMax = rawMaxY + ySpan * 0.18;

  const mapX = (v: number): number => PAD_L + ((v - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const mapY = (v: number): number => PAD_T + plotH - ((v - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const points: ParetoScatterPoint[] = allPlans.map((plan) => ({
    plan,
    x: Number(mapX(plan.metrics.estimatedTtftMs).toFixed(1)),
    y: Number(mapY(plan.metrics.estimatedTpotMs).toFixed(1)),
    isFrontier: frontierIds.has(plan.id),
    isSelected: plan.id === selectedId,
    shortLabel: formatShortPlanTag(plan),
  }));

  const pointById = new Map(points.map((pt) => [pt.plan.id, pt]));
  const frontierPts = points
    .filter((pt) => pt.isFrontier)
    .sort((a, b) => a.plan.metrics.estimatedTtftMs - b.plan.metrics.estimatedTtftMs || a.y - b.y);
  const frontierPolyline = frontierPts.map((pt) => `${pt.x},${pt.y}`).join(" ");

  // Curate up to 4 distinct spotlight plans (PLAN A..D): active + named picks + frontier extremes
  const curatedCandidates: ParetoScatterPoint[] = [];
  const seenIds = new Set<string>();
  const seenLabels = new Set<string>();
  const seedOrder: Array<ParetoScatterPoint | undefined> = [
    selectedId ? pointById.get(selectedId) : undefined,
    result.picks.balanced ? pointById.get(result.picks.balanced.id) : undefined,
    result.picks.lowestTtft ? pointById.get(result.picks.lowestTtft.id) : undefined,
    result.picks.highestThroughput ? pointById.get(result.picks.highestThroughput.id) : undefined,
    result.picks.mostCompact ? pointById.get(result.picks.mostCompact.id) : undefined,
    ...frontierPts,
  ];
  for (const pt of seedOrder) {
    if (!pt || seenIds.has(pt.plan.id) || seenLabels.has(pt.shortLabel)) continue;
    seenIds.add(pt.plan.id);
    seenLabels.add(pt.shortLabel);
    curatedCandidates.push(pt);
    if (curatedCandidates.length >= PLAN_CODES.length) break;
  }

  // Sort curated candidates left-to-right to minimize leader crossings naturally
  const orderedLabels = [...curatedCandidates].sort((a, b) => a.x - b.x || a.y - b.y);
  const dotRects: Rect[] = frontierPts.map((pt) => ({ x: pt.x - 6, y: pt.y - 6, w: 12, h: 12 }));
  const placedRects: Rect[] = [];
  const placedLeaders: Segment[] = [];
  const labels: ParetoPlacedLabel[] = [];

  const offsets: readonly (readonly [number, number])[] = [
    [10, -20],
    [10, 7],
    [-10, -20],
    [-10, 7],
    [14, -8],
    [-14, -8],
    [16, -34],
    [16, 22],
    [-16, -34],
    [-16, 22],
    [22, -48],
    [22, 36],
  ];

  orderedLabels.forEach((pt, idx) => {
    const code = PLAN_CODES[idx] ?? `P${idx + 1}`;
    const displayText = `${code} · ${pt.shortLabel}`;
    const w = estimateLabelWidth(displayText);
    let chosen: Rect | null = null;
    let chosenLeader: Segment | null = null;

    const buildLeader = (cand: Rect): Segment => ({
      x1: pt.x,
      y1: pt.y,
      x2: cand.x > pt.x ? cand.x : cand.x + cand.w < pt.x ? cand.x + cand.w : cand.x + cand.w / 2,
      y2: cand.y + cand.h / 2,
    });

    for (const [dx, dy] of offsets) {
      const bx = dx < 0 ? pt.x + dx - w : pt.x + dx;
      const by = pt.y + dy;
      const cand: Rect = {
        x: Math.max(PAD_L + 2, Math.min(VIEW_W - PAD_R - w - 2, bx)),
        y: Math.max(PAD_T + 2, Math.min(VIEW_H - PAD_B - LABEL_H - 2, by)),
        w,
        h: LABEL_H,
      };
      const seg = buildLeader(cand);
      const hitsLabel = placedRects.some((r) => rectsOverlap(cand, r, LABEL_PAD));
      const hitsDot = dotRects.some((r) => rectsOverlap(cand, r, 1));
      const crossesLeader = placedLeaders.some((l) => segmentsIntersect(seg, l));
      if (!hitsLabel && !hitsDot && !crossesLeader) {
        chosen = cand;
        chosenLeader = seg;
        break;
      }
    }
    if (!chosen) {
      for (let row = 0; row < 10; row++) {
        const cy = PAD_T + 4 + row * (LABEL_H + LABEL_PAD);
        if (cy + LABEL_H > VIEW_H - PAD_B - 2) break;
        const cx = Math.max(PAD_L + 2, Math.min(VIEW_W - PAD_R - w - 2, pt.x + 10));
        const cand: Rect = { x: cx, y: cy, w, h: LABEL_H };
        const seg = buildLeader(cand);
        if (
          !placedRects.some((r) => rectsOverlap(cand, r, LABEL_PAD)) &&
          !placedLeaders.some((l) => segmentsIntersect(seg, l))
        ) {
          chosen = cand;
          chosenLeader = seg;
          break;
        }
      }
    }
    if (!chosen || !chosenLeader) return;
    placedRects.push(chosen);
    const dist = Math.hypot(chosenLeader.x2 - pt.x, chosenLeader.y2 - pt.y);
    const needsLeader = dist > 18;
    if (needsLeader) placedLeaders.push(chosenLeader);
    labels.push({
      planId: pt.plan.id,
      code,
      text: displayText,
      boxX: Number(chosen.x.toFixed(1)),
      boxY: Number(chosen.y.toFixed(1)),
      boxW: chosen.w,
      boxH: chosen.h,
      textX: Number((chosen.x + 4).toFixed(1)),
      textY: Number((chosen.y + 11.5).toFixed(1)),
      anchorX: pt.x,
      anchorY: pt.y,
      leaderEndX: Number(chosenLeader.x2.toFixed(1)),
      leaderEndY: Number(chosenLeader.y2.toFixed(1)),
      needsLeader,
    });
  });

  const slaX = Number(Math.max(PAD_L, Math.min(VIEW_W - PAD_R, mapX(result.input.targetTtftMs))).toFixed(1));
  const slaY = Number(Math.max(PAD_T, Math.min(VIEW_H - PAD_B, mapY(result.input.targetTpotMs))).toFixed(1));
  const slaBoxVisible = slaX > PAD_L + 4 && slaY < VIEW_H - PAD_B - 4;

  let slaWatermark: ParetoSlaWatermark | null = null;
  const plotBottom = VIEW_H - PAD_B;
  const wmW = 58;
  const wmH = 14;
  if (slaBoxVisible && slaX - PAD_L >= wmW + 10 && plotBottom - slaY >= wmH + 8) {
    const cornerCandidates: readonly Rect[] = [
      { x: PAD_L + 6, y: plotBottom - wmH - 5, w: wmW, h: wmH },
      { x: slaX - wmW - 6, y: plotBottom - wmH - 5, w: wmW, h: wmH },
      { x: PAD_L + 6, y: slaY + 5, w: wmW, h: wmH },
      { x: slaX - wmW - 6, y: slaY + 5, w: wmW, h: wmH },
    ];
    for (const cand of cornerCandidates) {
      const hitsLabel = placedRects.some((r) => rectsOverlap(cand, r, 3));
      const hitsDot = dotRects.some((r) => rectsOverlap(cand, r, 2));
      if (!hitsLabel && !hitsDot) {
        slaWatermark = {
          boxX: Number(cand.x.toFixed(1)),
          boxY: Number(cand.y.toFixed(1)),
          boxW: cand.w,
          boxH: cand.h,
          textX: Number(cand.x.toFixed(1)),
          textY: Number((cand.y + 10.5).toFixed(1)),
        };
        break;
      }
    }
  }

  return {
    width: VIEW_W,
    height: VIEW_H,
    padLeft: PAD_L,
    padRight: PAD_R,
    padTop: PAD_T,
    padBottom: PAD_B,
    xMin,
    xMax,
    yMin,
    yMax,
    xTicks: buildNiceTicks(xMin, xMax, 5),
    yTicks: buildNiceTicks(yMin, yMax, 5),
    slaX,
    slaY,
    slaBoxVisible,
    slaWatermark,
    points,
    frontierPolyline,
    labels,
  };
}

function extractReportSegments(
  report: DeployPlanReport,
  poolLabel: string,
  note: string | null,
): HbmProofBreakdown {
  const totalGiB = Math.max(1, report.totalHbmBytes / GIB);
  const s3Weights = Math.max(0, report.stages[2].pointEstimateBytes / GIB);
  const s4Act = Math.max(0, report.stages[3].pointEstimateBytes / GIB);
  const s5TotalBytes = Math.max(0, report.stages[4].pointEstimateBytes);
  const hcclFloorBytes = Math.min(s5TotalBytes, report.hcclEstimate.conditionalReuseLowerBoundMiB * MIB);
  const cannBytes = Math.max(0, s5TotalBytes - hcclFloorBytes);
  const s2Cann = cannBytes / GIB;
  const s3Hccl = hcclFloorBytes / GIB;
  const s5AclGraph = Math.max(0, report.aclGraphPointBytes / GIB);
  const s6Kv = Math.max(0, report.stages[5].pointEstimateBytes / GIB);
  const s7Redundancy = Math.max(0, report.redundancyBufferBytes / GIB);
  const allocated = s3Weights + s2Cann + s3Hccl + s4Act + s5AclGraph + s6Kv + s7Redundancy;
  const s7Moat = Math.max(0, totalGiB - allocated);

  const raw: readonly {
    stageNo: HbmProofSegment["stageNo"];
    key: HbmProofSegment["key"];
    label: string;
    gib: number;
    toneVar: string;
  }[] = [
    { stageNo: 1, key: "weights", label: "1. 权重 Weights", gib: s3Weights, toneVar: "var(--color-weight)" },
    { stageNo: 2, key: "cann", label: "2. CANN 运行时", gib: s2Cann, toneVar: "var(--color-ink-muted)" },
    { stageNo: 3, key: "hccl", label: "3. HCCL 通信域", gib: s3Hccl, toneVar: "var(--color-comm)" },
    { stageNo: 4, key: "activation", label: "4. 激活峰值 Act", gib: s4Act, toneVar: "var(--color-accent)" },
    {
      stageNo: 5,
      key: "aclgraph",
      label: "5. ACLGraph 录图池",
      gib: s5AclGraph,
      toneVar: "var(--color-token)",
    },
    { stageNo: 6, key: "kv", label: "6. Paged KV 池", gib: s6Kv, toneVar: "var(--color-kv)" },
    {
      stageNo: 7,
      key: "moat",
      label: "7. (1−u) 安全护城河",
      gib: s7Moat,
      toneVar: "var(--color-line-strong)",
    },
  ];
  const sum = Math.max(
    1e-6,
    raw.reduce((acc, s) => acc + s.gib, 0),
  );
  return {
    totalHbmGiB: Number(totalGiB.toFixed(1)),
    kvBlocks: Math.max(0, Math.floor(report.fourQuestions.q2Capacity.usableBlocksPoint)),
    gpuMemoryUtilization: report.inputSummary.gpuMemoryUtilization,
    poolLabel,
    note,
    segments: raw.map((s) => ({
      ...s,
      gib: Number(s.gib.toFixed(2)),
      pct: Number(((s.gib / sum) * 100).toFixed(1)),
    })),
  };
}

export function extractHbmProofBreakdown(plan: ParetoPlanCandidate): HbmProofBreakdown | null {
  if (plan.deployReport) {
    return extractReportSegments(plan.deployReport, `单卡 ${plan.deployReport.card.hbmGiB} GiB HBM`, null);
  }
  if (plan.pdReport) {
    const pHead = plan.pdReport.prefillPlan.unbudgetedHeadroomBytes / GIB;
    const dHead = plan.pdReport.decodePlan.unbudgetedHeadroomBytes / GIB;
    const tightest = dHead <= pHead ? plan.pdReport.decodePlan : plan.pdReport.prefillPlan;
    const which = dHead <= pHead ? "Decode 池单卡" : "Prefill 池单卡";
    return extractReportSegments(
      tightest,
      `PD 最紧池（${which} ${tightest.card.hbmGiB} GiB）`,
      `跨池 KV ~${plan.metrics.kvTransferMs.toFixed(1)} ms · ${plan.topology.prefillInstances ?? 1}P${plan.topology.decodeInstances ?? 1}D`,
    );
  }
  return null;
}
