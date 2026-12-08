import { type PointerEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { RegistryEntry, WikiGraphEdge } from "../../content/wiki/schema";
import { CORE_26_IDS, type TocPart } from "../../content/wiki/toc";
import {
  buildConstellationLayout,
  CONSTELLATION_CX,
  CONSTELLATION_CY,
  CONSTELLATION_H,
  CONSTELLATION_W,
  CORE_26_ORBITAL_LABELS,
  CORE_26_TRAJECTORY_MAX_DIST,
  type ConstellationNode,
  type ConstellationSectorId,
  classifyConstellationSpotlight,
  computeFilamentPath,
  FIELD_DUST_STARS,
} from "./causalConstellationLayout";

export interface ConstellationCameraHandle {
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly resetView: () => void;
  readonly focusNode: (id: string, targetZoom?: number) => void;
  readonly focusNebula: (sectorId: ConstellationSectorId | null) => void;
}

export interface CausalConstellationStageProps {
  readonly pages: readonly RegistryEntry[];
  readonly toc: readonly TocPart<RegistryEntry>[];
  readonly edges: readonly WikiGraphEdge[];
  readonly graphReady: boolean;
  readonly filter: "all" | "core-26" | "params";
  readonly nodeQuery: string;
  readonly focusId: string | undefined;
  readonly activeSectorId?: ConstellationSectorId | null | undefined;
  readonly externalHoverId?: string | null | undefined;
  readonly immersive?: boolean | undefined;
  readonly paramHubIds: ReadonlySet<string>;
  readonly canonicalReadIds: ReadonlySet<string>;
  readonly onSelectFocus: (id: string) => void;
  readonly onClearFocus?: (() => void) | undefined;
  readonly onSelectSector?: ((sectorId: ConstellationSectorId | null) => void) | undefined;
  readonly onHoverNode?: ((id: string | null) => void) | undefined;
  readonly onZoomChange?: ((zoom: number) => void) | undefined;
  readonly cameraRef?: { current: ConstellationCameraHandle | null } | undefined;
}

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 4.0;
const DRAG_CLICK_THRESHOLD_PX = 4;

interface Point2D {
  readonly x: number;
  readonly y: number;
}

interface CameraState {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(3))));
}

/** Accurate screen-space width estimate in SVG px (accounts for wider CJK glyphs vs Latin). */
function estimateLabelWidth(text: string, fontSize: number): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    units += code > 0x2e80 ? 1.02 : 0.6;
  }
  return units * fontSize + 10;
}

function getSvgProjection(svg: SVGSVGElement): {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
} {
  const rect = svg.getBoundingClientRect();
  const scale = Math.min(rect.width / CONSTELLATION_W, rect.height / CONSTELLATION_H) || 1;
  const offsetX = rect.left + (rect.width - CONSTELLATION_W * scale) * 0.5;
  const offsetY = rect.top + (rect.height - CONSTELLATION_H * scale) * 0.5;
  return { scale, offsetX, offsetY };
}

export function CausalConstellationStage({
  pages,
  toc,
  edges,
  graphReady,
  filter,
  nodeQuery,
  focusId,
  activeSectorId = null,
  externalHoverId = null,
  immersive = true,
  paramHubIds,
  canonicalReadIds,
  onSelectFocus,
  onClearFocus,
  onSelectSector,
  onHoverNode,
  onZoomChange,
  cameraRef,
}: CausalConstellationStageProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [camera, setCamera] = useState<CameraState>({ zoom: 1, panX: 0, panY: 0 });
  const cameraStateRef = useRef<CameraState>(camera);
  cameraStateRef.current = camera;

  // Per-node custom drag offsets (world coordinates) & live rubber-band drag state
  const [dragOffsets, setDragOffsets] = useState<Readonly<Record<string, Point2D>>>({});
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const glideRafRef = useRef<number>(0);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
    moved: false,
  });
  const nodeDragRef = useRef<{
    active: boolean;
    nodeId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
    deltaX: number;
    deltaY: number;
  }>({
    active: false,
    nodeId: "",
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    moved: false,
    deltaX: 0,
    deltaY: 0,
  });

  const layout = useMemo(
    () => buildConstellationLayout(pages, toc, edges, paramHubIds),
    [pages, toc, edges, paramHubIds],
  );

  // Fast 1-hop adjacency lookup for tactile elastic tug during node dragging
  const adjacencyById = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const e of layout.edges) {
      let aSet = map.get(e.from);
      if (!aSet) {
        aSet = new Set();
        map.set(e.from, aSet);
      }
      aSet.add(e.to);
      let bSet = map.get(e.to);
      if (!bSet) {
        bSet = new Set();
        map.set(e.to, bSet);
      }
      bSet.add(e.from);
    }
    return map;
  }, [layout.edges]);

  // Compute live star coordinates including settled drag offsets + active 1-hop elastic tug
  const livePosMap = useMemo(() => {
    const hasOffsets = Object.keys(dragOffsets).length > 0;
    const tugNeighbors = draggingNodeId ? adjacencyById.get(draggingNodeId) : undefined;
    const activeDragOff = draggingNodeId ? dragOffsets[draggingNodeId] : undefined;
    if (!hasOffsets) return null;

    const map = new Map<string, Point2D>();
    for (const n of layout.nodes) {
      const off = dragOffsets[n.id];
      let x = n.x + (off?.x ?? 0);
      let y = n.y + (off?.y ?? 0);
      if (draggingNodeId && n.id !== draggingNodeId && tugNeighbors?.has(n.id) && activeDragOff) {
        x += activeDragOff.x * 0.16;
        y += activeDragOff.y * 0.16;
      }
      map.set(n.id, { x, y });
    }
    return map;
  }, [layout.nodes, dragOffsets, draggingNodeId, adjacencyById]);

  const getPos = useCallback(
    (node: ConstellationNode): Point2D => livePosMap?.get(node.id) ?? { x: node.x, y: node.y },
    [livePosMap],
  );

  // Cancel any in-flight camera glide cleanly
  const cancelGlide = useCallback(() => {
    if (glideRafRef.current) {
      cancelAnimationFrame(glideRafRef.current);
      glideRafRef.current = 0;
    }
  }, []);

  useEffect(() => () => cancelGlide(), [cancelGlide]);

  useEffect(() => {
    onZoomChange?.(camera.zoom);
  }, [camera.zoom, onZoomChange]);

  const glideCameraTo = useCallback(
    (target: CameraState, durationMs = 320) => {
      cancelGlide();
      const prefersReduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced || durationMs <= 0) {
        setCamera(target);
        return;
      }
      const start = cameraStateRef.current;
      const t0 = performance.now();
      const tick = (now: number) => {
        const u = Math.min(1, (now - t0) / durationMs);
        // Smooth cubic ease-out
        const ease = 1 - (1 - u) ** 3;
        setCamera({
          zoom: Number((start.zoom + (target.zoom - start.zoom) * ease).toFixed(3)),
          panX: Number((start.panX + (target.panX - start.panX) * ease).toFixed(1)),
          panY: Number((start.panY + (target.panY - start.panY) * ease).toFixed(1)),
        });
        if (u < 1) {
          glideRafRef.current = requestAnimationFrame(tick);
        } else {
          glideRafRef.current = 0;
        }
      };
      glideRafRef.current = requestAnimationFrame(tick);
    },
    [cancelGlide],
  );

  const zoomAroundPoint = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      cancelGlide();
      setCamera((prev) => {
        const nextZoom = clampZoom(prev.zoom * factor);
        if (Math.abs(nextZoom - prev.zoom) < 1e-4) return prev;
        const svg = svgRef.current;
        if (!svg || clientX === undefined || clientY === undefined) {
          const ratio = nextZoom / prev.zoom;
          return {
            zoom: nextZoom,
            panX: Number((prev.panX * ratio).toFixed(1)),
            panY: Number((prev.panY * ratio).toFixed(1)),
          };
        }
        const { scale, offsetX, offsetY } = getSvgProjection(svg);
        const vx = (clientX - offsetX) / scale;
        const vy = (clientY - offsetY) / scale;
        const wx = (vx - CONSTELLATION_CX - prev.panX) / prev.zoom + CONSTELLATION_CX;
        const wy = (vy - CONSTELLATION_CY - prev.panY) / prev.zoom + CONSTELLATION_CY;
        return {
          zoom: nextZoom,
          panX: Number((vx - CONSTELLATION_CX - (wx - CONSTELLATION_CX) * nextZoom).toFixed(1)),
          panY: Number((vy - CONSTELLATION_CY - (wy - CONSTELLATION_CY) * nextZoom).toFixed(1)),
        };
      });
    },
    [cancelGlide],
  );

  const focusNodeCamera = useCallback(
    (id: string, targetZoom = 1.75) => {
      const node = layout.nodesById.get(id);
      if (!node) return;
      const pt = getPos(node);
      const nextZoom = clampZoom(Math.max(cameraStateRef.current.zoom, targetZoom));
      // Shift slightly left when immersive so the floating right 340px Specimen Card never obscures the focused star
      const rightCardOffset = immersive ? -86 : 0;
      glideCameraTo({
        zoom: nextZoom,
        panX: Number(((CONSTELLATION_CX - pt.x) * nextZoom + rightCardOffset).toFixed(1)),
        panY: Number(((CONSTELLATION_CY - pt.y) * nextZoom).toFixed(1)),
      });
    },
    [layout.nodesById, getPos, immersive, glideCameraTo],
  );

  const focusNebulaCamera = useCallback(
    (sectorId: ConstellationSectorId | null) => {
      if (!sectorId) {
        glideCameraTo({ zoom: 1, panX: 0, panY: 0 });
        return;
      }
      const sec = layout.sectors.find((s) => s.spec.id === sectorId);
      if (!sec) return;
      const targetZoom = 1.48;
      glideCameraTo({
        zoom: targetZoom,
        panX: Number(((CONSTELLATION_CX - sec.cx) * targetZoom).toFixed(1)),
        panY: Number(((CONSTELLATION_CY - sec.cy) * targetZoom).toFixed(1)),
      });
    },
    [layout.sectors, glideCameraTo],
  );

  const resetView = useCallback(() => {
    setDragOffsets({});
    setDraggingNodeId(null);
    onSelectSector?.(null);
    glideCameraTo({ zoom: 1, panX: 0, panY: 0 });
  }, [glideCameraTo, onSelectSector]);

  // Expose camera controls cleanly to the unified 44px observatory command bar
  useEffect(() => {
    if (!cameraRef) return;
    cameraRef.current = {
      zoomIn: () => zoomAroundPoint(1.28),
      zoomOut: () => zoomAroundPoint(1 / 1.28),
      resetView,
      focusNode: focusNodeCamera,
      focusNebula: focusNebulaCamera,
    };
    return () => {
      if (cameraRef) cameraRef.current = null;
    };
  }, [cameraRef, zoomAroundPoint, resetView, focusNodeCamera, focusNebulaCamera]);

  // Non-passive wheel listener for smooth cursor-centered zoom without browser scroll jitter
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      if (!immersive && !e.ctrlKey && !e.metaKey && cameraStateRef.current.zoom <= 1.01) {
        return;
      }
      e.preventDefault();
      const intensity = Math.min(0.24, Math.max(0.06, Math.abs(e.deltaY) * 0.0014));
      const factor = e.deltaY < 0 ? 1 + intensity : 1 / (1 + intensity);
      zoomAroundPoint(factor, e.clientX, e.clientY);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [immersive, zoomAroundPoint]);

  const queryNorm = nodeQuery.trim().toLocaleLowerCase();
  const matchedIds = useMemo(() => {
    const out = new Set<string>();
    for (const p of pages) {
      const node = layout.nodesById.get(p.id);
      const modeOk =
        filter === "all" || (filter === "core-26" && node?.isCore) || (filter === "params" && node?.isParam);
      if (!modeOk) continue;
      if (activeSectorId && node?.sectorId !== activeSectorId) continue;
      if (
        !queryNorm ||
        p.id.toLocaleLowerCase().includes(queryNorm) ||
        p.title.toLocaleLowerCase().includes(queryNorm) ||
        p.aliases.some((a) => a.toLocaleLowerCase().includes(queryNorm))
      ) {
        out.add(p.id);
      }
    }
    return out;
  }, [pages, filter, activeSectorId, queryNorm, layout.nodesById]);

  // Hovering on stage or hovering a neighbor chip in the specimen card highlights smoothly
  const activeId = hoveredId ?? focusId;
  const spotlight = useMemo(
    () => (graphReady ? classifyConstellationSpotlight(activeId, layout.edges) : null),
    [graphReady, activeId, layout.edges],
  );

  // Live sparse constellation skeleton path (recomputes only ~100 backbone edges on drag — kills 1,034-edge cobweb)
  const ambientPath = useMemo(() => {
    if (!livePosMap) return layout.ambientPath;
    const segs: string[] = [];
    for (const idx of layout.skeletonEdgeIndices) {
      const e = layout.edges[idx];
      if (!e) continue;
      const a = livePosMap.get(e.from);
      const b = livePosMap.get(e.to);
      if (!a || !b) continue;
      segs.push(computeFilamentPath(a.x, a.y, b.x, b.y, { curvature: 0.08 }));
    }
    return segs.join(" ");
  }, [livePosMap, layout.ambientPath, layout.skeletonEdgeIndices, layout.edges]);

  // Live Core-26 Local & Adjacent Trajectory (skips > 380px cross-center straight jumps)
  const coreTrajectoryPath = useMemo(() => {
    if (!livePosMap) return layout.coreTrajectoryPath;
    const pts: Point2D[] = [];
    for (const id of CORE_26_IDS) {
      const p = livePosMap.get(id);
      if (p) pts.push(p);
    }
    if (pts.length < 2) return "";
    const segs: string[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      if (Math.hypot(b.x - a.x, b.y - a.y) > CORE_26_TRAJECTORY_MAX_DIST) continue;
      segs.push(computeFilamentPath(a.x, a.y, b.x, b.y, { curvature: 0.14 }));
    }
    return segs.join(" ");
  }, [livePosMap, layout.coreTrajectoryPath]);

  // 4-Level Continuous Zoom Semantic LOD + Greedy Screen-Space AABB Collision Culling (ZERO ellipsis)
  const labelScale = 1 / Math.max(0.75, camera.zoom) ** 0.36;
  const baseFontSize = 11.4 * labelScale;
  const activeFontSize = 12.8 * labelScale;

  const visibleLabelIds = useMemo(() => {
    const zoom = camera.zoom;
    const viewCenterX = CONSTELLATION_CX - camera.panX / Math.max(0.5, zoom);
    const viewCenterY = CONSTELLATION_CY - camera.panY / Math.max(0.5, zoom);

    const candidates: Array<{
      readonly node: ConstellationNode;
      readonly pos: Point2D;
      readonly priority: number;
      readonly isHero: boolean;
    }> = [];

    for (const node of layout.nodes) {
      const pos = getPos(node);
      const isActive = node.id === activeId;
      const isExtHover = node.id === externalHoverId;
      const isConflict = spotlight?.conflictIds.has(node.id) ?? false;
      const isNeighbor = spotlight?.neighborIds.has(node.id) ?? false;
      const isMatched = matchedIds.has(node.id);
      const distFromView = Math.hypot(pos.x - viewCenterX, pos.y - viewCenterY);
      const proximityBoost = Math.max(0, 24 - distFromView * 0.032);

      if (isActive) {
        candidates.push({ node, pos, priority: 1200, isHero: true });
      } else if (isExtHover) {
        candidates.push({ node, pos, priority: 1100, isHero: true });
      } else if (isConflict) {
        candidates.push({ node, pos, priority: 780 + node.degree, isHero: true });
      } else if (isNeighbor) {
        candidates.push({
          node,
          pos,
          priority: 640 + (node.isCore ? 60 : 0) + node.degree,
          isHero: true,
        });
      } else if (queryNorm.length > 0 && isMatched) {
        candidates.push({ node, pos, priority: 520 + node.degree, isHero: true });
      } else if (isMatched) {
        if (zoom < 1.15) {
          // Level 1: All Mag-1 Alpha Stars across ALL 6 sectors (Core-26 + top-3 hubs per sector)
          if (node.tier === "super-hub") {
            candidates.push({
              node,
              pos,
              priority: 225 + (node.isCore ? 34 : 38) + node.degree * 1.4,
              isHero: false,
            });
          }
        } else if (zoom < 1.8) {
          // Level 2: All Core-26 + degree >= 7 hubs (~42 labels)
          if (node.isCore || node.degree >= 7 || node.tier === "super-hub") {
            candidates.push({
              node,
              pos,
              priority: 200 + (node.isCore ? 55 : 0) + node.degree * 1.4 + proximityBoost * 0.6,
              isHero: false,
            });
          }
        } else {
          // Level 3: Progressive local neighborhood & satellite titles (~95+ labels)
          candidates.push({
            node,
            pos,
            priority: 120 + (node.isCore ? 55 : 0) + node.degree * 1.2 + proximityBoost * 1.8,
            isHero: false,
          });
        }
      }
    }

    candidates.sort((a, b) => b.priority - a.priority);

    // Exact world-space AABB collision culling (label <text> already renders in world SVG coordinates!)
    const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    const accepted = new Set<string>();
    const ambientCap = zoom >= 1.8 ? 115 : zoom >= 1.15 ? 58 : 36;
    let ambientCount = 0;

    for (const { node, pos, priority, isHero } of candidates) {
      if (!isHero && ambientCount >= ambientCap) continue;
      const isEmphasized = node.id === activeId || node.id === externalHoverId;
      const fontSize = isEmphasized ? activeFontSize : baseFontSize;
      const halfW = estimateLabelWidth(node.shortLabel, fontSize) * 0.5 + 3;
      const boxH = fontSize + 5;
      const gap = node.r + (isEmphasized ? 8.5 : 5.5) * labelScale;
      const yBottom = pos.y - gap;
      const box = { x0: pos.x - halfW, x1: pos.x + halfW, y0: yBottom - boxH, y1: yBottom };
      const collides =
        priority < 1100 &&
        placed.some((p) => !(box.x1 < p.x0 || box.x0 > p.x1 || box.y1 < p.y0 || box.y0 > p.y1));
      if (!collides) {
        placed.push(box);
        accepted.add(node.id);
        if (!isHero) ambientCount += 1;
      }
    }
    return accepted;
  }, [
    layout.nodes,
    getPos,
    activeId,
    externalHoverId,
    spotlight,
    matchedIds,
    queryNorm,
    camera.zoom,
    camera.panX,
    camera.panY,
    activeFontSize,
    baseFontSize,
    labelScale,
  ]);

  const handleSvgPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const starEl = (e.target as Element)?.closest?.<Element>("[data-star-node]");
    if (starEl) {
      const nodeId = starEl.getAttribute("data-star-id");
      if (!nodeId) return;
      e.stopPropagation();
      cancelGlide();
      e.currentTarget.setPointerCapture(e.pointerId);
      const curOff = dragOffsets[nodeId] ?? { x: 0, y: 0 };
      nodeDragRef.current = {
        active: true,
        nodeId,
        startX: e.clientX,
        startY: e.clientY,
        origX: curOff.x,
        origY: curOff.y,
        moved: false,
        deltaX: 0,
        deltaY: 0,
      };
      return;
    }

    // Empty-space drag pans the galaxy smoothly
    cancelGlide();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    panDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      panX: cameraStateRef.current.panX,
      panY: cameraStateRef.current.panY,
      moved: false,
    };
  };

  const handleSvgPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;

    if (nodeDragRef.current.active) {
      const nd = nodeDragRef.current;
      const dxClient = e.clientX - nd.startX;
      const dyClient = e.clientY - nd.startY;
      if (!nd.moved && Math.hypot(dxClient, dyClient) < DRAG_CLICK_THRESHOLD_PX) return;
      nd.moved = true;
      setDraggingNodeId(nd.nodeId);
      const { scale } = getSvgProjection(svg);
      const worldFactor = 1 / (scale * cameraStateRef.current.zoom);
      const nextDx = Number((nd.origX + dxClient * worldFactor).toFixed(1));
      const nextDy = Number((nd.origY + dyClient * worldFactor).toFixed(1));
      nd.deltaX = nextDx;
      nd.deltaY = nextDy;
      setDragOffsets((prev) => ({ ...prev, [nd.nodeId]: { x: nextDx, y: nextDy } }));
      return;
    }

    if (panDragRef.current.active) {
      const pd = panDragRef.current;
      if (!pd.moved && Math.hypot(e.clientX - pd.startX, e.clientY - pd.startY) >= DRAG_CLICK_THRESHOLD_PX) {
        pd.moved = true;
      }
      const { scale } = getSvgProjection(svg);
      const dx = (e.clientX - pd.startX) / scale;
      const dy = (e.clientY - pd.startY) / scale;
      setCamera((prev) => ({
        ...prev,
        panX: Number((pd.panX + dx).toFixed(1)),
        panY: Number((pd.panY + dy).toFixed(1)),
      }));
    }
  };

  const handleSvgPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (nodeDragRef.current.active) {
      const nd = nodeDragRef.current;
      nodeDragRef.current.active = false;
      setDraggingNodeId(null);
      if (!nd.moved) {
        onSelectFocus(nd.nodeId);
      }
      return;
    }

    if (panDragRef.current.active) {
      const wasMoved = panDragRef.current.moved;
      panDragRef.current.active = false;
      setIsPanning(false);
      if (!wasMoved) {
        onClearFocus?.();
      }
    }
  };

  const transformAttr = `translate(${(CONSTELLATION_CX + camera.panX).toFixed(1)} ${(CONSTELLATION_CY + camera.panY).toFixed(1)}) scale(${camera.zoom.toFixed(3)}) translate(${-CONSTELLATION_CX} ${-CONSTELLATION_CY})`;
  const glowFilterId = `${uid}-star-glow`;
  const arrowUpId = `${uid}-arrow-up`;
  const arrowDownId = `${uid}-arrow-down`;
  const arrowConflictId = `${uid}-arrow-conflict`;

  const hasSpotlight = Boolean(spotlight || activeSectorId || queryNorm.length > 0);
  const ambientStrokeWidth = Number((0.75 / Math.sqrt(Math.max(0.8, camera.zoom))).toFixed(2));

  return (
    <section
      className={`constellation-stage${immersive ? " is-immersive" : " is-compact"}${isPanning ? " is-panning" : ""}${draggingNodeId ? " is-dragging-node" : ""}`}
      data-testid="wiki-constellation-stage"
      aria-label="知识导览星图 · 星象全景"
    >
      <svg
        ref={svgRef}
        className="constellation-svg"
        viewBox={`0 0 ${CONSTELLATION_W} ${CONSTELLATION_H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`知识导览星图，包含 ${layout.nodes.length} 个篇章节点与 ${layout.edges.length} 条因果连线`}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={handleSvgPointerUp}
      >
        <defs>
          <filter id={glowFilterId} x="-70%" y="-70%" width="240%" height="240%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* 6 Soft Radial Gradient Nebula Clouds (zero raw #hex, theme-reactive via CSS vars) */}
          {layout.sectors.map((sec) => (
            <radialGradient key={sec.spec.id} id={`${uid}-nebula-${sec.spec.id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={sec.spec.colorVar} stopOpacity="1" />
              <stop offset="52%" stopColor={sec.spec.colorVar} stopOpacity="0.45" />
              <stop offset="100%" stopColor={sec.spec.colorVar} stopOpacity="0" />
            </radialGradient>
          ))}

          {/* Directional micro-arrowheads for 1-hop causal filaments */}
          <marker
            id={arrowUpId}
            viewBox="0 0 8 8"
            refX="6.8"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--cosmos-up)" />
          </marker>
          <marker
            id={arrowDownId}
            viewBox="0 0 8 8"
            refX="6.8"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--cosmos-down)" />
          </marker>
          <marker
            id={arrowConflictId}
            viewBox="0 0 8 8"
            refX="6.8"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--cosmos-conflict)" />
          </marker>
        </defs>

        <g transform={transformAttr}>
          {/* Layer 0: Deep-Cosmos Celestial Astrolabe Grid & Deterministic Background Star Dust */}
          <g className="constellation-astrolabe-layer" pointerEvents="none">
            <ellipse
              cx={CONSTELLATION_CX}
              cy={CONSTELLATION_CY}
              rx={245}
              ry={146}
              className="constellation-astrolabe-ring"
            />
            <ellipse
              cx={CONSTELLATION_CX}
              cy={CONSTELLATION_CY}
              rx={495}
              ry={292}
              className="constellation-astrolabe-ring"
            />
            <ellipse
              cx={CONSTELLATION_CX}
              cy={CONSTELLATION_CY}
              rx={745}
              ry={430}
              className="constellation-astrolabe-ring is-outer"
            />
            <path
              d={`M ${CONSTELLATION_CX - 760} ${CONSTELLATION_CY + 250} Q ${CONSTELLATION_CX} ${CONSTELLATION_CY - 80} ${CONSTELLATION_CX + 760} ${CONSTELLATION_CY - 250}`}
              className="constellation-astrolabe-ecliptic"
            />
            {Array.from({ length: 36 }, (_, k) => k * 10).map((deg) => {
              const angle = (deg * Math.PI) / 180;
              const isMajor = deg % 30 === 0;
              const innerRx = isMajor ? 724 : 736;
              const innerRy = isMajor ? 418 : 425;
              const outerRx = isMajor ? 756 : 748;
              const outerRy = isMajor ? 436 : 432;
              const x1 = Number((CONSTELLATION_CX + Math.cos(angle) * innerRx).toFixed(1));
              const y1 = Number((CONSTELLATION_CY + Math.sin(angle) * innerRy).toFixed(1));
              const x2 = Number((CONSTELLATION_CX + Math.cos(angle) * outerRx).toFixed(1));
              const y2 = Number((CONSTELLATION_CY + Math.sin(angle) * outerRy).toFixed(1));
              return (
                <line
                  key={`az-${deg}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  className={`constellation-astrolabe-tick${isMajor ? " is-major" : ""}`}
                />
              );
            })}
            {FIELD_DUST_STARS.map((dust) => (
              <circle
                key={`dust-${dust.x}-${dust.y}`}
                cx={dust.x}
                cy={dust.y}
                r={dust.r}
                opacity={dust.opacity}
                className="constellation-field-dust"
              />
            ))}
          </g>
          {/* Layer 1: 6 Organic Soft Radial Nebula Clouds + Quiet Typographic Watermarks */}
          <g className="constellation-nebulae">
            {layout.sectors.map((sec) => {
              const isSelected = activeSectorId === sec.spec.id;
              const isDimmed = Boolean(activeSectorId && !isSelected);
              return (
                <g
                  key={sec.spec.id}
                  className={`constellation-nebula-group${isSelected ? " is-selected" : ""}${isDimmed ? " is-dimmed" : ""}`}
                >
                  <ellipse
                    cx={sec.cx}
                    cy={sec.cy}
                    rx={sec.rx}
                    ry={sec.ry}
                    fill={`url(#${uid}-nebula-${sec.spec.id})`}
                    className="constellation-nebula-cloud"
                  />
                  <text
                    x={sec.labelX}
                    y={sec.labelY}
                    textAnchor={sec.labelAnchor}
                    className="constellation-nebula-watermark"
                    style={{ fontSize: `${(11.2 * labelScale).toFixed(1)}px` }}
                  >
                    {sec.spec.shortLabel} · {sec.count}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Layer 2: Sparse Constellation Skeleton (~100 backbone edges) + Core-26 Main-Sequence Trajectory */}
          {ambientPath && (
            <path
              d={ambientPath}
              fill="none"
              stroke="var(--cosmos-skeleton)"
              strokeWidth={ambientStrokeWidth}
              className={`constellation-ambient-web${hasSpotlight ? " is-dimmed" : ""}`}
            />
          )}
          {coreTrajectoryPath && (
            <path
              d={coreTrajectoryPath}
              fill="none"
              stroke="var(--cosmos-trajectory)"
              strokeWidth={Number((1.05 / Math.sqrt(Math.max(0.8, camera.zoom))).toFixed(2))}
              strokeDasharray="4 4.5"
              className={`constellation-core-trajectory${hasSpotlight ? " is-dimmed" : ""}`}
            />
          )}

          {/* Layer 3: Active 1-Hop Causal Filaments (Quadratic Bézier + Directional Micro-Arrowheads) */}
          {spotlight && (
            <g className="constellation-active-edges">
              {spotlight.activeEdges.map(({ edge, role }) => {
                const aNode = layout.nodesById.get(edge.from);
                const bNode = layout.nodesById.get(edge.to);
                if (!aNode || !bNode) return null;
                const aPos = getPos(aNode);
                const bPos = getPos(bNode);
                const isEmphasized =
                  externalHoverId === edge.from ||
                  externalHoverId === edge.to ||
                  draggingNodeId === edge.from ||
                  draggingNodeId === edge.to;

                // Orient arrow along semantic flow: upstream foundation -> active -> downstream dependent
                const [sx, sy, sr, ex, ey, er] =
                  role === "upstream"
                    ? [bPos.x, bPos.y, bNode.r, aPos.x, aPos.y, aNode.r]
                    : [aPos.x, aPos.y, aNode.r, bPos.x, bPos.y, bNode.r];

                const d = computeFilamentPath(sx, sy, ex, ey, {
                  trimStart: sr + 2.5,
                  trimEnd: er + 5.2,
                });

                const stroke =
                  role === "upstream"
                    ? "var(--cosmos-up)"
                    : role === "downstream"
                      ? "var(--cosmos-down)"
                      : "var(--cosmos-conflict)";
                const markerEnd =
                  role === "upstream"
                    ? `url(#${arrowUpId})`
                    : role === "downstream"
                      ? `url(#${arrowDownId})`
                      : `url(#${arrowConflictId})`;
                const baseWidth = role === "conflict" ? 1.85 : 1.55;
                const strokeWidth = Number(
                  (
                    (isEmphasized ? baseWidth + 0.45 : baseWidth) /
                    Math.max(0.85, camera.zoom) ** 0.25
                  ).toFixed(2),
                );

                return (
                  <path
                    key={edge.key}
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                    strokeDasharray={role === "conflict" ? "4 3" : undefined}
                    markerEnd={markerEnd}
                    opacity={externalHoverId && !isEmphasized ? 0.34 : 0.92}
                    filter={isEmphasized ? `url(#${glowFilterId})` : undefined}
                  />
                );
              })}
            </g>
          )}

          {/* Layer 4: 3-Tier Stars & Optical Diffraction Halos */}
          <g className="constellation-stars">
            {layout.nodes.map((node) => {
              const pos = getPos(node);
              const isActive = node.id === activeId;
              const isExtHover = node.id === externalHoverId;
              const isUp = spotlight?.upstreamIds.has(node.id) ?? false;
              const isDown = spotlight?.downstreamIds.has(node.id) ?? false;
              const isConflict = spotlight?.conflictIds.has(node.id) ?? false;
              const isNeighbor = isUp || isDown || isConflict;
              const isMatched = matchedIds.has(node.id);
              const isRead = canonicalReadIds.has(node.id);
              const isSuperHub = node.tier === "super-hub";

              const isSatellite = node.tier === "satellite";
              const isBridge = node.tier === "bridge";

              // Panoramic Overview: zero ghost-dimming! All 6 constellations shine with 3-magnitude depth.
              let opacity = isSuperHub ? 0.98 : isBridge ? 0.9 : camera.zoom >= 1.45 ? 0.78 : 0.58;
              if (spotlight) {
                if (isActive || isExtHover || isNeighbor) opacity = 1;
                else if (queryNorm && isMatched) opacity = 0.84;
                else opacity = isMatched ? 0.22 : 0.1;
              } else if (!isMatched) {
                opacity = 0.14;
              }

              const fill = isActive
                ? "var(--cosmos-active-star)"
                : isConflict
                  ? "var(--cosmos-conflict)"
                  : isUp
                    ? "var(--cosmos-up)"
                    : isDown
                      ? "var(--cosmos-down)"
                      : node.colorVar;

              const renderR = isActive
                ? node.r + 1.8
                : isExtHover
                  ? node.r + 1.4
                  : isNeighbor
                    ? node.r + 0.8
                    : node.r;
              const spikeArm = Number((renderR * (isActive ? 2.45 : 2.1)).toFixed(1));

              return (
                <a
                  key={node.id}
                  href={`#/wiki?view=graph&focus=${encodeURIComponent(node.id)}`}
                  data-star-node="1"
                  data-star-id={node.id}
                  data-star-tier={node.tier}
                  data-testid={`constellation-node-${node.id}`}
                  className={`constellation-star-node${isActive ? " is-active" : ""}${isNeighbor ? " is-neighbor" : ""}${isSuperHub ? " is-super-hub" : ""}${isSatellite ? " is-satellite" : ""}`}
                  style={{ opacity }}
                  tabIndex={isActive || node.isCore || isNeighbor ? 0 : -1}
                  aria-label={`${node.title}（${node.sectorLabel}）`}
                  onMouseEnter={() => {
                    if (!draggingNodeId) {
                      setHoveredId(node.id);
                      onHoverNode?.(node.id);
                    }
                  }}
                  onMouseLeave={() => {
                    if (!draggingNodeId) {
                      setHoveredId((cur) => (cur === node.id ? null : cur));
                      onHoverNode?.(null);
                    }
                  }}
                  onFocus={() => {
                    setHoveredId(node.id);
                    onHoverNode?.(node.id);
                  }}
                  onBlur={() => {
                    setHoveredId((cur) => (cur === node.id ? null : cur));
                    onHoverNode?.(null);
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    // Click selection handled on pointerup (<4px travel); keep keyboard Enter support here
                    if (e.detail === 0) onSelectFocus(node.id);
                  }}
                  onDoubleClick={(e) => {
                    e.preventDefault();
                    onSelectFocus(node.id);
                    focusNodeCamera(node.id);
                  }}
                >
                  {/* Generous invisible pointer hit target */}
                  <circle cx={pos.x} cy={pos.y} r={Math.max(10, renderR + 5)} fill="transparent" />

                  {/* Mag-1 Alpha double concentric orbital rings & 4-point compass diffraction spikes (✦) */}
                  {(isSuperHub || isActive || isExtHover) && (
                    <>
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={isActive || isExtHover ? renderR + 7.2 : renderR + 4.4}
                        fill="none"
                        stroke={isActive || isExtHover ? "var(--cosmos-trajectory)" : fill}
                        strokeWidth={isActive || isExtHover ? "1.35" : "0.75"}
                        strokeDasharray={
                          isActive ? undefined : isSuperHub && !node.isCore ? "2.5 2.5" : undefined
                        }
                        opacity={isActive || isExtHover ? 0.92 : 0.44}
                      />
                      {isSuperHub && !isActive && (
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={renderR + 2.1}
                          fill="none"
                          stroke={fill}
                          strokeWidth="0.55"
                          opacity="0.34"
                        />
                      )}
                      <path
                        d={`M ${(pos.x - spikeArm).toFixed(1)} ${pos.y.toFixed(1)} L ${(pos.x + spikeArm).toFixed(1)} ${pos.y.toFixed(1)} M ${pos.x.toFixed(1)} ${(pos.y - spikeArm).toFixed(1)} L ${pos.x.toFixed(1)} ${(pos.y + spikeArm).toFixed(1)}`}
                        stroke={isActive ? "var(--cosmos-active-star)" : fill}
                        strokeWidth={isActive ? "1.05" : "0.8"}
                        strokeLinecap="round"
                        opacity={isActive || isExtHover ? 0.88 : 0.56}
                        pointerEvents="none"
                      />
                    </>
                  )}

                  {/* Luminous / Mineral Jewel Star Core */}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={renderR}
                    fill={fill}
                    stroke={isRead ? "var(--cosmos-down)" : "var(--cosmos-star-sep)"}
                    strokeWidth={isRead ? "1.7" : isActive ? "1.5" : "0.85"}
                    filter={isActive || isExtHover || isSuperHub ? `url(#${glowFilterId})` : undefined}
                  />

                  {/* Crisp inner specular separation dot on Mag-1 / Active / Read stars */}
                  {(isSuperHub || isRead || isActive) && renderR >= 3.8 && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={Math.max(1.5, renderR * 0.32)}
                      fill="var(--cosmos-star-pin)"
                      opacity={isActive ? 0.98 : 0.9}
                    />
                  )}
                </a>
              );
            })}
          </g>

          {/* Layer 5: Zero-Ellipsis Optical Haloed Labels rendered ABOVE all stars & filaments */}
          <g className="constellation-labels" pointerEvents="none">
            {layout.nodes.map((node) => {
              if (!visibleLabelIds.has(node.id)) return null;
              const pos = getPos(node);
              const isActive = node.id === activeId;
              const isExtHover = node.id === externalHoverId;
              const isNeighbor = spotlight?.neighborIds.has(node.id) ?? false;
              const isEmphasized = isActive || isExtHover;
              const fontSize = isEmphasized ? activeFontSize : baseFontSize;
              const labelY = pos.y - node.r - (isEmphasized ? 8.5 : 5.5) * labelScale;

              return (
                <text
                  key={`lbl-${node.id}`}
                  x={pos.x}
                  y={labelY}
                  textAnchor="middle"
                  className={`constellation-star-label${isEmphasized ? " is-active" : isNeighbor ? " is-neighbor" : ""}`}
                  style={{ fontSize: `${fontSize.toFixed(1)}px` }}
                >
                  {node.shortLabel}
                </text>
              );
            })}
          </g>
        </g>
      </svg>
    </section>
  );
}

export interface Core26OrbitalStageGroup {
  readonly id: string;
  readonly shortTitle: string;
  readonly ids: readonly string[];
  readonly offset: number;
  readonly colorVar: string;
}

export interface Core26OrbitalStageProps {
  readonly stages: readonly Core26OrbitalStageGroup[];
  readonly labelsById: ReadonlyMap<string, string>;
  readonly canonicalReadIds: ReadonlySet<string>;
  readonly recommendedId: string | undefined;
  readonly activeId?: string | undefined;
  readonly onSelectNode: (id: string) => void;
}

/**
 * Tab 2 Dedicated Full-Width Core-26 4-Station Orbital Main-Sequence Constellation Map.
 * Uses explicit zero-chopping CORE_26_ORBITAL_LABELS callsigns spread across x = 68..1612
 * with a 4-tier staggered vertical layout so 0 labels truncate and 0 labels collide.
 */
export function Core26OrbitalStage({
  stages,
  labelsById,
  canonicalReadIds,
  recommendedId,
  activeId,
  onSelectNode,
}: Core26OrbitalStageProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const glowId = `${uid}-orb-glow`;

  const W = 1680;
  const H = 276;
  const startX = 68;
  const endX = 1612;
  const totalCount = stages.reduce((acc, s) => acc + s.ids.length, 0) || 26;
  const stepX = totalCount > 1 ? (endX - startX) / (totalCount - 1) : 0;

  interface OrbitalStar {
    readonly id: string;
    readonly orderNum: number;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly tierSlot: 0 | 1 | 2 | 3;
    readonly colorVar: string;
    readonly isRead: boolean;
    readonly isNext: boolean;
    readonly isActive: boolean;
  }

  const stageBands: Array<{
    readonly id: string;
    readonly shortTitle: string;
    readonly x0: number;
    readonly x1: number;
    readonly dividerX: number | null;
    readonly colorVar: string;
    readonly readCount: number;
    readonly total: number;
  }> = [];
  const stars: OrbitalStar[] = [];

  let globalIdx = 0;
  for (let sIdx = 0; sIdx < stages.length; sIdx++) {
    const st = stages[sIdx]!;
    const bandStartIdx = globalIdx;
    let readCount = 0;

    for (let i = 0; i < st.ids.length; i++) {
      const id = st.ids[i]!;
      const orderNum = st.offset + i;
      const x = Number((startX + globalIdx * stepX).toFixed(1));
      // Smooth continuous sinusoidal orbital wave along the horizontal horizon (y=142)
      const phase = (globalIdx / Math.max(1, totalCount - 1)) * Math.PI * 3.0;
      const y = Number((142 + Math.sin(phase) * 24).toFixed(1));
      const isRead = canonicalReadIds.has(id);
      if (isRead) readCount += 1;
      const label = CORE_26_ORBITAL_LABELS[id] ?? labelsById.get(id) ?? id;
      const tierSlot = (globalIdx % 4) as 0 | 1 | 2 | 3;
      stars.push({
        id,
        orderNum,
        label,
        x,
        y,
        tierSlot,
        colorVar: st.colorVar,
        isRead,
        isNext: id === recommendedId,
        isActive: id === activeId,
      });
      globalIdx += 1;
    }

    const bandEndIdx = Math.max(bandStartIdx, globalIdx - 1);
    const firstX = startX + bandStartIdx * stepX;
    const lastX = startX + bandEndIdx * stepX;
    const dividerX = sIdx > 0 ? Number((firstX - stepX * 0.5).toFixed(1)) : null;

    stageBands.push({
      id: st.id,
      shortTitle: st.shortTitle,
      x0: Number((sIdx === 0 ? startX - 24 : firstX - stepX * 0.38).toFixed(1)),
      x1: Number((sIdx === stages.length - 1 ? endX + 24 : lastX + stepX * 0.38).toFixed(1)),
      dividerX,
      colorVar: st.colorVar,
      readCount,
      total: st.ids.length,
    });
  }

  const basePathSegs: string[] = [];
  const completedPathSegs: string[] = [];
  for (let i = 0; i < stars.length - 1; i++) {
    const a = stars[i]!;
    const b = stars[i + 1]!;
    const mx = Number(((a.x + b.x) * 0.5).toFixed(1));
    const seg = `M ${a.x} ${a.y} C ${mx} ${a.y} ${mx} ${b.y} ${b.x} ${b.y}`;
    basePathSegs.push(seg);
    if (a.isRead && (b.isRead || b.isNext)) {
      completedPathSegs.push(seg);
    }
  }

  return (
    <section
      className="constellation-orbital-stage"
      data-testid="wiki-constellation-stage"
      aria-label="Core-26 四站主线星轨"
    >
      <svg
        className="constellation-orbital-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Core-26 主线星轨，共 ${stars.length} 颗核心星标`}
      >
        <defs>
          <filter id={glowId} x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Engraved Astrolabe orbital horizon & subtle field dust */}
        <g pointerEvents="none">
          <line x1={32} y1={142} x2={W - 32} y2={142} className="constellation-astrolabe-ring" />
          <ellipse cx={W * 0.5} cy={142} rx={800} ry={96} className="constellation-astrolabe-ring" />
          {FIELD_DUST_STARS.slice(0, 42).map((d) => (
            <circle
              key={`od-${d.x}-${d.y}`}
              cx={Number(((d.x / CONSTELLATION_W) * W).toFixed(1))}
              cy={Number(((d.y / CONSTELLATION_H) * H).toFixed(1))}
              r={d.r}
              opacity={d.opacity * 0.78}
              className="constellation-field-dust"
            />
          ))}
        </g>

        {/* 4 Station Orbit Headers & Meridian Dividers */}
        {stageBands.map((band) => (
          <g key={band.id}>
            {band.dividerX !== null && (
              <line
                x1={band.dividerX}
                y1={20}
                x2={band.dividerX}
                y2={H - 18}
                className="constellation-orbital-divider"
              />
            )}
            <circle cx={band.x0 + 8} cy={26} r={4} fill={band.colorVar} />
            <text x={band.x0 + 19} y={30} className="constellation-orbital-station-title">
              {band.shortTitle}
            </text>
            <text x={band.x1 - 6} y={30} textAnchor="end" className="constellation-orbital-station-meta">
              {band.readCount}/{band.total}
            </text>
          </g>
        ))}

        {/* Main-Sequence Orbital Curve */}
        {basePathSegs.length > 0 && (
          <path d={basePathSegs.join(" ")} fill="none" className="constellation-orbital-track" />
        )}
        {completedPathSegs.length > 0 && (
          <path
            d={completedPathSegs.join(" ")}
            fill="none"
            className="constellation-orbital-track is-read"
            filter={`url(#${glowId})`}
          />
        )}

        {/* 26 Core Stars with 4-Tier Collision-Free Staggered Callsigns */}
        {stars.map((s) => {
          const r = s.isNext ? 8.0 : s.isActive ? 7.5 : s.isRead ? 6.6 : 5.8;
          // 4-tier stagger: 0 = high-above, 1 = near-below, 2 = near-above, 3 = far-below (247px gap on same Y!)
          const isAbove = s.tierSlot === 0 || s.tierSlot === 2;
          const isFar = s.tierSlot === 0 || s.tierSlot === 3;
          const labelY =
            s.tierSlot === 0
              ? Math.min(72, s.y - r - 42)
              : s.tierSlot === 2
                ? Math.min(104, s.y - r - 18)
                : s.tierSlot === 1
                  ? Math.max(182, s.y + r + 24)
                  : Math.max(228, s.y + r + 50);
          const idxY = isAbove ? labelY - 13 : labelY + 13;
          const leaderStartY = isAbove ? s.y - r - 3 : s.y + r + 3;
          const leaderEndY = isAbove ? labelY + 5 : labelY - 12;
          const fill = s.isNext ? "var(--cosmos-trajectory)" : s.isRead ? "var(--cosmos-down)" : s.colorVar;
          const spike = Number((r * 2.15).toFixed(1));
          return (
            <a
              key={s.id}
              href={`#/wiki?view=graph&focus=${encodeURIComponent(s.id)}`}
              className={`constellation-orbital-star${s.isNext ? " is-next" : ""}${s.isRead ? " is-read" : ""}`}
              data-testid={`orbital-node-${s.id}`}
              aria-label={`主线第 ${s.orderNum} 篇：${s.label}`}
              onClick={(e) => {
                e.preventDefault();
                onSelectNode(s.id);
              }}
            >
              <circle cx={s.x} cy={s.y} r={16} fill="transparent" />
              {isFar && (
                <line
                  x1={s.x}
                  y1={Number(leaderStartY.toFixed(1))}
                  x2={s.x}
                  y2={Number(leaderEndY.toFixed(1))}
                  className="constellation-orbital-leader"
                />
              )}
              {(s.isNext || s.isActive) && (
                <>
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r={r + 6.8}
                    fill="none"
                    stroke="var(--cosmos-trajectory)"
                    strokeWidth="1.45"
                    strokeDasharray="3 2.5"
                    className="constellation-orbital-beacon"
                  />
                  <path
                    d={`M ${(s.x - spike).toFixed(1)} ${s.y} L ${(s.x + spike).toFixed(1)} ${s.y} M ${s.x} ${(s.y - spike).toFixed(1)} L ${s.x} ${(s.y + spike).toFixed(1)}`}
                    stroke="var(--cosmos-trajectory)"
                    strokeWidth="0.95"
                    opacity="0.88"
                  />
                </>
              )}
              <circle
                cx={s.x}
                cy={s.y}
                r={r}
                fill={fill}
                stroke="var(--cosmos-star-sep)"
                strokeWidth="1.6"
                filter={s.isNext || s.isRead || s.isActive ? `url(#${glowId})` : undefined}
              />
              <circle
                cx={s.x}
                cy={s.y}
                r={Math.max(1.7, r * 0.34)}
                fill="var(--cosmos-star-pin)"
                opacity={s.isRead || s.isNext ? 0.96 : 0.78}
              />
              <text
                x={s.x}
                y={Number(labelY.toFixed(1))}
                textAnchor="middle"
                className="constellation-orbital-label"
              >
                {s.label}
              </text>
              <text
                x={s.x}
                y={Number(idxY.toFixed(1))}
                textAnchor="middle"
                className="constellation-orbital-num"
              >
                {String(s.orderNum).padStart(2, "0")}
              </text>
            </a>
          );
        })}
      </svg>
    </section>
  );
}

export interface ParamAstrolabeItem {
  readonly id: string;
  readonly label: string;
  readonly note: string;
  readonly kind?: string | undefined;
}

export interface ParamBlastRadiusAstrolabeProps {
  readonly focusId: string;
  readonly flag: string;
  readonly tag: string;
  readonly foundations: readonly ParamAstrolabeItem[];
  readonly dependents: readonly ParamAstrolabeItem[];
  readonly siblings: readonly ParamAstrolabeItem[];
  readonly onInspectNode: (id: string) => void;
}

/** Natural multi-line SVG <tspan> wrapper — NEVER truncates or adds "...". */
function splitSvgLines(text: string, maxUnits: number): readonly string[] {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    units += text.charCodeAt(i) > 0x2e80 ? 1.0 : 0.56;
  }
  if (units <= maxUnits) return [text];

  // Prefer natural separator split (" / ", " 与 ", "：", " ") near midpoint
  const mid = Math.floor(text.length * 0.52);
  let bestSplit = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 3; i < text.length - 3; i++) {
    const ch = text[i];
    if (ch === " " || ch === "/" || ch === "、" || ch === "：" || ch === "与") {
      const dist = Math.abs(i - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestSplit = ch === " " || ch === "/" ? i : i + 1;
      }
    }
  }
  if (bestSplit > 0) {
    const first = text.slice(0, bestSplit).trim();
    const second = text
      .slice(bestSplit)
      .replace(/^[\s/]+/, "")
      .trim();
    if (first && second) return [first, second];
  }
  return [text];
}

/**
 * Tab 3 Dedicated Radial Ego-Centric Parameter Blast-Radius Astrolabe.
 * Generous 1160×368 viewBox with zero "..." truncation and multi-line <tspan> center flag.
 */
export function ParamBlastRadiusAstrolabe({
  focusId,
  flag,
  tag,
  foundations,
  dependents,
  siblings,
  onInspectNode,
}: ParamBlastRadiusAstrolabeProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const glowId = `${uid}-param-glow`;
  const arrowUpId = `${uid}-p-up`;
  const arrowDownId = `${uid}-p-dn`;
  const arrowRiskId = `${uid}-p-rk`;

  const W = 1160;
  const H = 372;
  const cx = 580;
  const cy = 164;

  const shownFoundations = foundations.slice(0, 6);
  const shownDependents = dependents.slice(0, 6);
  const shownSiblings = siblings.slice(0, 4);

  const fanPoints = (count: number, side: "left" | "right") => {
    const out: Point2D[] = [];
    if (count === 0) return out;
    const minAngle = -0.64;
    const maxAngle = 0.56;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.45 : i / (count - 1);
      const a = minAngle + t * (maxAngle - minAngle);
      const rx = 226 + (i % 2 === 0 ? 14 : -10);
      const ry = 136;
      const x = side === "left" ? cx - Math.cos(a) * rx : cx + Math.cos(a) * rx;
      const y = cy + Math.sin(a) * ry;
      out.push({ x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) });
    }
    return out;
  };

  const leftPts = fanPoints(shownFoundations.length, "left");
  const rightPts = fanPoints(shownDependents.length, "right");
  const bottomPts = shownSiblings.map((_, i) => {
    const spread = Math.min(620, Math.max(240, (shownSiblings.length - 1) * 210));
    const t = shownSiblings.length === 1 ? 0.5 : i / (shownSiblings.length - 1);
    return {
      x: Number((cx - spread * 0.5 + t * spread).toFixed(1)),
      y: 306,
    };
  });

  // Clean 2-line split for compound flags like "--max-num-batched-tokens / --max-model-len" (ZERO "...")
  const centerFlagLines = flag.includes(" / ")
    ? flag
        .split(" / ")
        .map((part) => part.trim())
        .filter(Boolean)
    : splitSvgLines(flag, 26);

  return (
    <section
      className="constellation-param-astrolabe"
      data-testid="wiki-constellation-stage"
      aria-label={`参数 ${flag} 因果影响半径星盘`}
    >
      <svg
        className="constellation-param-svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${flag} 因果影响半径，包含 ${shownFoundations.length} 项前置机制、${shownDependents.length} 项牵动指标与 ${shownSiblings.length} 项风险约束`}
      >
        <defs>
          <filter id={glowId} x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <marker
            id={arrowUpId}
            viewBox="0 0 8 8"
            refX="6.5"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--cosmos-up)" />
          </marker>
          <marker
            id={arrowDownId}
            viewBox="0 0 8 8"
            refX="6.5"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--cosmos-down)" />
          </marker>
          <marker
            id={arrowRiskId}
            viewBox="0 0 8 8"
            refX="6.5"
            refY="4"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--cosmos-conflict)" />
          </marker>
        </defs>

        {/* Concentric Engraved Astrolabe Range Rings + Quadrant Headers */}
        <g pointerEvents="none">
          <circle cx={cx} cy={cy} r={82} className="constellation-astrolabe-ring" />
          <circle cx={cx} cy={cy} r={168} className="constellation-astrolabe-ring" />
          <ellipse cx={cx} cy={cy} rx={322} ry={154} className="constellation-astrolabe-ring is-outer" />
          <line x1={cx - 350} y1={cy} x2={cx + 350} y2={cy} className="constellation-astrolabe-tick" />
          <line x1={cx} y1={24} x2={cx} y2={H - 26} className="constellation-astrolabe-tick" />
          <text x={30} y={30} className="constellation-param-quadrant is-up">
            前置与底层机制 ({foundations.length})
          </text>
          <text x={W - 30} y={30} textAnchor="end" className="constellation-param-quadrant is-down">
            牵动的性能与容量 ({dependents.length})
          </text>
          <text x={cx} y={H - 12} textAnchor="middle" className="constellation-param-quadrant is-conflict">
            {siblings.length > 0 ? `互斥 / 替代与覆盖风险 (${siblings.length})` : "无直接互斥参数"}
          </text>
        </g>

        {/* Upstream Foundation Rays & Stars (Left — 325px margin, ZERO truncation) */}
        {shownFoundations.map((item, idx) => {
          const pt = leftPts[idx]!;
          const d = computeFilamentPath(pt.x, pt.y, cx, cy, { trimStart: 9, trimEnd: 22, curvature: 0.1 });
          const lines = splitSvgLines(item.label, 22);
          return (
            <a
              key={`pf-${item.id}`}
              href={`#/wiki?view=graph&focus=${encodeURIComponent(item.id)}`}
              className="constellation-param-orbit-node"
              aria-label={`前置机制：${item.label}`}
              onClick={(e) => {
                e.preventDefault();
                onInspectNode(item.id);
              }}
            >
              <path
                d={d}
                fill="none"
                stroke="var(--cosmos-up)"
                strokeWidth="1.6"
                markerEnd={`url(#${arrowUpId})`}
                opacity="0.86"
              />
              <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={6.4}
                fill="var(--cosmos-up)"
                stroke="var(--cosmos-star-sep)"
                strokeWidth="1.6"
              />
              <circle cx={pt.x} cy={pt.y} r={2.2} fill="var(--cosmos-star-pin)" />
              <text
                x={pt.x - 14}
                y={lines.length > 1 ? pt.y - 3 : pt.y + 4.5}
                textAnchor="end"
                className="constellation-param-node-label"
              >
                {lines.map((line, lIdx) => (
                  <tspan key={`${item.id}-l-${line}`} x={pt.x - 14} dy={lIdx === 0 ? 0 : 15}>
                    {line}
                  </tspan>
                ))}
              </text>
            </a>
          );
        })}

        {/* Downstream Dependent Rays & Stars (Right — 325px margin, ZERO truncation) */}
        {shownDependents.map((item, idx) => {
          const pt = rightPts[idx]!;
          const d = computeFilamentPath(cx, cy, pt.x, pt.y, { trimStart: 22, trimEnd: 11, curvature: 0.1 });
          const lines = splitSvgLines(item.label, 22);
          return (
            <a
              key={`pd-${item.id}`}
              href={`#/wiki?view=graph&focus=${encodeURIComponent(item.id)}`}
              className="constellation-param-orbit-node"
              aria-label={`牵动下游：${item.label}`}
              onClick={(e) => {
                e.preventDefault();
                onInspectNode(item.id);
              }}
            >
              <path
                d={d}
                fill="none"
                stroke="var(--cosmos-down)"
                strokeWidth="1.6"
                markerEnd={`url(#${arrowDownId})`}
                opacity="0.88"
              />
              <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={6.4}
                fill="var(--cosmos-down)"
                stroke="var(--cosmos-star-sep)"
                strokeWidth="1.6"
              />
              <circle cx={pt.x} cy={pt.y} r={2.2} fill="var(--cosmos-star-pin)" />
              <text
                x={pt.x + 14}
                y={lines.length > 1 ? pt.y - 3 : pt.y + 4.5}
                textAnchor="start"
                className="constellation-param-node-label"
              >
                {lines.map((line, lIdx) => (
                  <tspan key={`${item.id}-r-${line}`} x={pt.x + 14} dy={lIdx === 0 ? 0 : 15}>
                    {line}
                  </tspan>
                ))}
              </text>
            </a>
          );
        })}

        {/* Bottom Conflict / Sibling Risk Arcs (ZERO truncation) */}
        {shownSiblings.map((item, idx) => {
          const pt = bottomPts[idx]!;
          const d = computeFilamentPath(cx, cy, pt.x, pt.y, { trimStart: 24, trimEnd: 11, curvature: 0.12 });
          const prefix = item.kind === "conflicts-with" ? "互斥 · " : "替代 · ";
          const fullLabel = `${prefix}${item.label}`;
          return (
            <a
              key={`ps-${item.id}`}
              href={`#/wiki?view=graph&focus=${encodeURIComponent(item.id)}`}
              className="constellation-param-orbit-node"
              aria-label={`风险项：${fullLabel}`}
              onClick={(e) => {
                e.preventDefault();
                onInspectNode(item.id);
              }}
            >
              <path
                d={d}
                fill="none"
                stroke="var(--cosmos-conflict)"
                strokeWidth="1.65"
                strokeDasharray="4 3"
                markerEnd={`url(#${arrowRiskId})`}
                opacity="0.9"
              />
              <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={6}
                fill="var(--cosmos-conflict)"
                stroke="var(--cosmos-star-sep)"
                strokeWidth="1.6"
              />
              <text
                x={pt.x}
                y={pt.y + 19}
                textAnchor="middle"
                className="constellation-param-node-label is-conflict"
              >
                {fullLabel}
              </text>
            </a>
          );
        })}

        {/* Central Selected Parameter Ego Star with 2-Line <tspan> Flag */}
        <g data-testid={`param-astrolabe-center-${focusId}`}>
          <circle
            cx={cx}
            cy={cy}
            r={25}
            fill="none"
            stroke="var(--cosmos-trajectory)"
            strokeWidth="1.2"
            opacity="0.54"
          />
          <circle
            cx={cx}
            cy={cy}
            r={18.5}
            fill="none"
            stroke="var(--cosmos-trajectory)"
            strokeWidth="0.65"
            opacity="0.36"
          />
          <path
            d={`M ${cx - 30} ${cy} L ${cx + 30} ${cy} M ${cx} ${cy - 30} L ${cx} ${cy + 30}`}
            stroke="var(--cosmos-trajectory)"
            strokeWidth="1.05"
            opacity="0.74"
          />
          <circle
            cx={cx}
            cy={cy}
            r={13}
            fill="var(--cosmos-trajectory)"
            stroke="var(--cosmos-star-sep)"
            strokeWidth="2.2"
            filter={`url(#${glowId})`}
          />
          <circle cx={cx} cy={cy} r={4.6} fill="var(--cosmos-star-pin)" />
          <text x={cx} y={cy - 24} textAnchor="middle" className="constellation-param-center-tag">
            {tag}
          </text>
          <text x={cx} y={cy + 38} textAnchor="middle" className="constellation-param-center-flag">
            {centerFlagLines.map((line, lIdx) => (
              <tspan key={`cf-${line}`} x={cx} dy={lIdx === 0 ? 0 : 17}>
                {line}
              </tspan>
            ))}
          </text>
        </g>
      </svg>
    </section>
  );
}
