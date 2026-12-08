import { type PointerEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { RegistryEntry, WikiGraphEdge } from "../../content/wiki/schema";
import type { TocPart } from "../../content/wiki/toc";
import {
  buildConstellationLayout,
  CONSTELLATION_CX,
  CONSTELLATION_CY,
  CONSTELLATION_H,
  CONSTELLATION_W,
  type ConstellationNode,
  type ConstellationSectorId,
  classifyConstellationSpotlight,
  computeFilamentPath,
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
  const panDragRef = useRef<{ active: boolean; startX: number; startY: number; panX: number; panY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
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

  // Live ambient web path (0ms fast-path when no star has been dragged; live recompute during/after drag)
  const ambientPath = useMemo(() => {
    if (!livePosMap) return layout.ambientPath;
    const segs: string[] = [];
    for (const e of layout.edges) {
      const a = livePosMap.get(e.from);
      const b = livePosMap.get(e.to);
      if (!a || !b) continue;
      segs.push(computeFilamentPath(a.x, a.y, b.x, b.y));
    }
    return segs.join(" ");
  }, [livePosMap, layout.ambientPath, layout.edges]);

  // 4-Level Continuous Zoom Semantic LOD + Greedy Screen-Space AABB Collision Culling (ZERO ellipsis)
  const labelScale = 1 / Math.max(0.75, camera.zoom) ** 0.36;
  const baseFontSize = 10.6 * labelScale;
  const activeFontSize = 12.2 * labelScale;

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
          // Level 1: Core-26 & highest-degree Super-Hubs (~18 labels)
          if (node.tier === "super-hub") {
            candidates.push({
              node,
              pos,
              priority: 220 + (node.isCore ? 45 : 0) + node.degree * 1.4,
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
    const ambientCap = zoom >= 1.8 ? 105 : zoom >= 1.15 ? 44 : 18;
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
      panDragRef.current.active = false;
      setIsPanning(false);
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
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--color-kv)" />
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
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--color-token)" />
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
            <path d="M1 1.4 L7 4 L1 6.6 z" fill="var(--color-accent)" />
          </marker>
        </defs>

        <g transform={transformAttr}>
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

          {/* Layer 2: Single Batched Ambient Celestial Filament Web */}
          {ambientPath && (
            <path
              d={ambientPath}
              fill="none"
              stroke="var(--color-ink-faint)"
              strokeWidth={ambientStrokeWidth}
              className={`constellation-ambient-web${hasSpotlight ? " is-dimmed" : ""}`}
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
                    ? "var(--color-kv)"
                    : role === "downstream"
                      ? "var(--color-token)"
                      : "var(--color-accent)";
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

              let opacity = 0.92;
              if (spotlight) {
                if (isActive || isExtHover || isNeighbor) opacity = 1;
                else if (queryNorm && isMatched) opacity = 0.78;
                else opacity = isMatched ? 0.22 : 0.1;
              } else if (!isMatched) {
                opacity = 0.14;
              }

              const fill = isActive
                ? "var(--color-ink)"
                : isConflict
                  ? "var(--color-accent)"
                  : isUp
                    ? "var(--color-kv)"
                    : isDown
                      ? "var(--color-token)"
                      : node.colorVar;

              const renderR = isActive
                ? node.r + 1.6
                : isExtHover
                  ? node.r + 1.3
                  : isNeighbor
                    ? node.r + 0.7
                    : node.r;

              return (
                <a
                  key={node.id}
                  href={`#/wiki?view=graph&focus=${encodeURIComponent(node.id)}`}
                  data-star-node="1"
                  data-star-id={node.id}
                  data-star-tier={node.tier}
                  data-testid={`constellation-node-${node.id}`}
                  className={`constellation-star-node${isActive ? " is-active" : ""}${isNeighbor ? " is-neighbor" : ""}${isSuperHub ? " is-super-hub" : ""}`}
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

                  {/* Outer diffraction halo ring for Super-Hubs & Active/Focused star */}
                  {(isActive || isExtHover || isSuperHub) && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={isActive || isExtHover ? renderR + 5.8 : renderR + 3.2}
                      fill="none"
                      stroke={isActive || isExtHover ? "var(--color-accent)" : fill}
                      strokeWidth={isActive || isExtHover ? "1.45" : "0.75"}
                      strokeDasharray={
                        isActive ? undefined : isSuperHub && !node.isCore ? "2 2.5" : undefined
                      }
                      opacity={isActive || isExtHover ? 0.94 : 0.36}
                    />
                  )}

                  {/* Luminous star core */}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={renderR}
                    fill={fill}
                    stroke={isRead ? "var(--color-canvas)" : "var(--color-canvas)"}
                    strokeWidth={isRead ? "1.6" : isActive ? "1.4" : "0.65"}
                    filter={isActive || isExtHover ? `url(#${glowFilterId})` : undefined}
                  />

                  {/* Subtle inner specular pinprick on read or Core-26 super-hubs */}
                  {(isRead || isActive) && renderR >= 4 && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={Math.max(1.4, renderR * 0.28)}
                      fill="var(--color-canvas)"
                      opacity={isActive ? 0.9 : 0.72}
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
