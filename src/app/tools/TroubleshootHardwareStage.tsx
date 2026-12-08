import { useEffect, useMemo, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { getTheme, subscribeTheme, type ThemeMode } from "../../design/theme";
import type { AscendCalcCardId } from "../../sim/modelspec/deployCalculator";
import type { LogAnalysisReport } from "../../sim/troubleshoot/logAnalyzer";
import {
  acquireStudioEnvironment,
  type ContactShadowPlate,
  createContactShadowPlate,
  loadOwnedGlbScene,
  releaseStudioEnvironment,
} from "../wiki/scene-engine/assetPool";
import {
  createFrameFuse,
  type GpuTier,
  isFusedOnDemand,
  probeGpuTier,
  recommendedDpr,
} from "../wiki/scene-engine/gpuFuse";
import {
  type DerivedHardwareFaultFrame,
  type DerivedLinkFaultMark,
  type DerivedRankUnitState,
  deriveHardwareFaultFrame,
  normalizeTroubleshoot3dCardId,
  type SlotDieVisualState,
  TROUBLESHOOT_3D_CARD_OPTIONS,
} from "./troubleshootHardwareModel";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface StageOpticalPalette {
  readonly mode: ThemeMode;
  readonly bgCanvas: number;
  readonly bgSunken: number;
  readonly signal: number;
  readonly signalEdge: number;
  readonly comm: number;
  readonly commEdge: number;
  readonly weight: number;
  readonly weightEdge: number;
  readonly token: number;
  readonly tokenEdge: number;
  readonly idle: number;
  readonly idleEdge: number;
  readonly selectedCollar: number;
  readonly selectedInner: number;
  readonly selectedEmissive: number;
  readonly hemiSky: number;
  readonly hemiGround: number;
  readonly hemiIntensity: number;
  readonly keyLight: number;
  readonly keyIntensity: number;
  readonly fillLight: number;
  readonly fillIntensity: number;
  readonly envIntensity: number;
  readonly exposure: number;
}

/**
 * Explicit sRGB / numeric hex optical palettes for Three.js.
 * Strict guard: never pass raw CSS lab() / oklch() strings from getComputedStyle()
 * into new THREE.Color(...). Matches Silicon Monograph Alabaster (porcelain) &
 * Anodized Obsidian (basalt) with 0.00 canvas seam.
 */
export const STAGE_OPTICAL_PALETTES: Readonly<Record<ThemeMode, StageOpticalPalette>> = {
  porcelain: {
    mode: "porcelain",
    bgCanvas: 0xf7f6f2,
    bgSunken: 0xefece6,
    signal: 0xe04f26,
    signalEdge: 0xa63414,
    comm: 0x8f3ab8,
    commEdge: 0x5c2278,
    weight: 0xc07a10,
    weightEdge: 0x85530a,
    token: 0x0b877d,
    tokenEdge: 0x075c55,
    idle: 0xc6cbd3,
    idleEdge: 0x89929e,
    selectedCollar: 0x111315,
    selectedInner: 0xfcfbf9,
    selectedEmissive: 0xe04f26,
    hemiSky: 0xfff8ec,
    hemiGround: 0x7c8694,
    hemiIntensity: 1.95,
    keyLight: 0xfff4e0,
    keyIntensity: 2.45,
    fillLight: 0xdbe8f8,
    fillIntensity: 1.28,
    envIntensity: 0.38,
    exposure: 1.12,
  },
  basalt: {
    mode: "basalt",
    bgCanvas: 0x0f1117,
    bgSunken: 0x0b0d11,
    signal: 0xff6842,
    signalEdge: 0xb83e1f,
    comm: 0xcc7aff,
    commEdge: 0x8a42b8,
    weight: 0xf0b24a,
    weightEdge: 0xa67622,
    token: 0x38d6c4,
    tokenEdge: 0x1d8a7e,
    idle: 0x222836,
    idleEdge: 0x394254,
    selectedCollar: 0xe6e8ec,
    selectedInner: 0x161a23,
    selectedEmissive: 0xff6842,
    hemiSky: 0xd2deef,
    hemiGround: 0x0f1117,
    hemiIntensity: 1.55,
    keyLight: 0xf0f5ff,
    keyIntensity: 2.15,
    fillLight: 0x7ea6d8,
    fillIntensity: 1.1,
    envIntensity: 0.52,
    exposure: 1.08,
  },
};

/**
 * Deterministic CSS color -> numeric 24-bit sRGB hex normalizer for Three.js.
 * Safely rejects lab(...), oklch(...), lch(...), color-mix(...) or malformed strings
 * by returning the explicit numeric fallbackHex so THREE.Color never throws.
 */
export function normalizeThreeHexColor(raw: string | number | undefined, fallbackHex: number): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return (Math.trunc(raw) >>> 0) & 0xffffff;
  }
  if (typeof raw !== "string") return fallbackHex;
  const trimmed = raw.trim();
  if (!trimmed || /^(?:lab|oklab|lch|oklch|color-mix|color|var)\s*\(/i.test(trimmed)) {
    return fallbackHex;
  }
  const hex6 = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hex6?.[1]) return Number.parseInt(hex6[1], 16);
  const hex3 = /^#([0-9a-f]{3})$/i.exec(trimmed);
  if (hex3?.[1]) {
    const [r, g, b] = hex3[1];
    return Number.parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
  }
  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})/i.exec(trimmed);
  if (rgbMatch) {
    const r = Math.min(255, Math.max(0, Number.parseInt(rgbMatch[1]!, 10)));
    const g = Math.min(255, Math.max(0, Number.parseInt(rgbMatch[2]!, 10)));
    const b = Math.min(255, Math.max(0, Number.parseInt(rgbMatch[3]!, 10)));
    return (r << 16) | (g << 8) | b;
  }
  return fallbackHex;
}

interface StagePaletteEntry {
  readonly fill: number;
  readonly edge: number;
  readonly height: number;
  readonly badgeBg: string;
  readonly badgeBorder: string;
  readonly badgeText: string;
}

function getStatePalette(mode: ThemeMode): Readonly<Record<SlotDieVisualState, StagePaletteEntry>> {
  const opt = STAGE_OPTICAL_PALETTES[mode];
  return {
    "root-cause": {
      fill: opt.signal,
      edge: opt.signalEdge,
      height: 0.62,
      badgeBg: "color-mix(in srgb, var(--color-accent) 13%, var(--color-surface))",
      badgeBorder: "color-mix(in srgb, var(--color-accent) 62%, var(--color-line))",
      badgeText: "var(--color-accent)",
    },
    "confirmed-cascade": {
      fill: opt.comm,
      edge: opt.commEdge,
      height: 0.38,
      badgeBg: "color-mix(in srgb, var(--color-comm) 12%, var(--color-surface))",
      badgeBorder: "color-mix(in srgb, var(--color-comm) 56%, var(--color-line))",
      badgeText: "var(--color-comm)",
    },
    "unattributed-timeout": {
      fill: opt.weight,
      edge: opt.weightEdge,
      height: 0.34,
      badgeBg: "color-mix(in srgb, var(--color-weight) 12%, var(--color-surface))",
      badgeBorder: "color-mix(in srgb, var(--color-weight) 58%, var(--color-line))",
      badgeText: "var(--color-weight)",
    },
    participating: {
      fill: opt.token,
      edge: opt.tokenEdge,
      height: 0.14,
      badgeBg: "color-mix(in srgb, var(--color-token) 10%, var(--color-surface))",
      badgeBorder: "color-mix(in srgb, var(--color-token) 48%, var(--color-line))",
      badgeText: "var(--color-token)",
    },
    idle: {
      fill: opt.idle,
      edge: opt.idleEdge,
      height: 0.05,
      badgeBg: "var(--color-surface-sunken)",
      badgeBorder: "var(--color-line)",
      badgeText: "var(--color-ink-muted)",
    },
    unmapped: {
      fill: opt.idle,
      edge: opt.idleEdge,
      height: 0.05,
      badgeBg: "var(--color-surface-sunken)",
      badgeBorder: "var(--color-line)",
      badgeText: "var(--color-ink-muted)",
    },
  };
}

const STATE_PALETTE: Readonly<Record<SlotDieVisualState, StagePaletteEntry>> = getStatePalette("porcelain");

export function computeVisibleBounds(root: T.Object3D): T.Box3 {
  const box = new T.Box3();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.visible) return;
    let cur: T.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return;
      cur = cur.parent;
    }
    if (obj instanceof T.InstancedMesh && obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) {
        const instMat = new T.Matrix4();
        const worldMat = new T.Matrix4();
        for (let idx = 0; idx < obj.count; idx += 1) {
          obj.getMatrixAt(idx, instMat);
          worldMat.multiplyMatrices(obj.matrixWorld, instMat);
          box.union(obj.geometry.boundingBox.clone().applyMatrix4(worldMat));
        }
      }
      return;
    }
    if ((obj instanceof T.Mesh || obj instanceof T.LineSegments) && obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) {
        const worldBox = obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld);
        box.union(worldBox);
      }
    }
  });
  return box;
}

function computeStageSceneBounds(handles: Pick<SceneHandles, "serverGroup" | "overlayGroup">): T.Box3 {
  const bbox = computeVisibleBounds(handles.serverGroup);
  if (bbox.isEmpty()) return bbox;
  const overlayBbox = computeVisibleBounds(handles.overlayGroup);
  if (!overlayBbox.isEmpty()) {
    bbox.union(overlayBbox);
  }
  bbox.max.y = Math.max(bbox.max.y, bbox.min.y + 1.05);
  return bbox;
}

export function fitCameraToServer(handles: SceneHandles, preserveCurrentView = false): void {
  const bbox = computeStageSceneBounds(handles);
  if (bbox.isEmpty()) return;
  handles.fittedBbox = bbox.clone();

  const prevTarget = handles.defaultTarget.clone();
  const prevCamOffset = handles.camera.position.clone().sub(prevTarget);
  const center = bbox.getCenter(new T.Vector3());
  const size = bbox.getSize(new T.Vector3());
  const aspect = handles.camera.aspect > 0 ? handles.camera.aspect : 1.35;
  const isTall = size.y > 2.6;

  handles.defaultTarget.set(center.x, center.y, center.z);
  const viewDir = new T.Vector3(
    isTall ? -0.34 : -0.72,
    isTall ? 1.24 : 0.92,
    isTall ? 0.96 : 1.02,
  ).normalize();

  const corners = [
    new T.Vector3(bbox.min.x, bbox.min.y, bbox.min.z),
    new T.Vector3(bbox.min.x, bbox.min.y, bbox.max.z),
    new T.Vector3(bbox.min.x, bbox.max.y, bbox.min.z),
    new T.Vector3(bbox.min.x, bbox.max.y, bbox.max.z),
    new T.Vector3(bbox.max.x, bbox.min.y, bbox.min.z),
    new T.Vector3(bbox.max.x, bbox.min.y, bbox.max.z),
    new T.Vector3(bbox.max.x, bbox.max.y, bbox.min.z),
    new T.Vector3(bbox.max.x, bbox.max.y, bbox.max.z),
  ];

  const tanHalfVFov = Math.max(0.05, Math.tan(T.MathUtils.degToRad(handles.camera.fov * 0.5)));
  const tanHalfHFov = Math.max(0.05, tanHalfVFov * aspect);
  const margin = 0.88;

  const worldUp = new T.Vector3(0, 1, 0);
  const forward = new T.Vector3();
  const right = new T.Vector3();
  const up = new T.Vector3();
  const dir = new T.Vector3();
  const rel = new T.Vector3();

  const accumulateMinDistanceForDir = (sampleDir: T.Vector3, curDist: number): number => {
    forward.copy(sampleDir).negate();
    right.crossVectors(forward, worldUp);
    if (right.lengthSq() < 1e-6) {
      right.set(1, 0, 0);
    } else {
      right.normalize();
    }
    up.crossVectors(right, forward).normalize();
    let d = curDist;
    for (const c of corners) {
      rel.subVectors(c, handles.defaultTarget);
      const xCam = Math.abs(rel.dot(right));
      const yCam = Math.abs(rel.dot(up));
      const towardCam = rel.dot(sampleDir);
      d = Math.max(
        d,
        towardCam + xCam / (margin * tanHalfHFov),
        towardCam + yCam / (margin * tanHalfVFov),
        towardCam + 0.8,
      );
    }
    return d;
  };

  let dist = accumulateMinDistanceForDir(viewDir, 2.6);
  const maxPolar = handles.controls.maxPolarAngle || Math.PI * 0.47;
  // Guarantee every permitted OrbitControls azimuth/polar view fits within margin <= 0.88 (< 0.95)
  for (const polar of [0.18, 0.45, 0.78, 1.12, maxPolar]) {
    const sinP = Math.sin(polar);
    const cosP = Math.cos(polar);
    for (let step = 0; step < 24; step += 1) {
      const az = (step * Math.PI * 2) / 24;
      dir.set(sinP * Math.sin(az), cosP, sinP * Math.cos(az)).normalize();
      dist = accumulateMinDistanceForDir(dir, dist);
    }
  }

  handles.camera.far = Math.max(100, dist * 4);
  handles.camera.updateProjectionMatrix();
  handles.controls.maxDistance = Math.max(28, dist * 2.4);
  handles.defaultCamPos.copy(handles.defaultTarget).addScaledVector(viewDir, dist);
  if (preserveCurrentView && prevCamOffset.lengthSq() > 1e-6) {
    handles.camera.position.copy(handles.defaultTarget).addScaledVector(prevCamOffset.normalize(), dist);
  } else {
    handles.camera.position.copy(handles.defaultCamPos);
  }
  handles.controls.target.copy(handles.defaultTarget);
  handles.controls.update();
  if (handles.contactShadow) {
    const serverOnly = computeVisibleBounds(handles.serverGroup);
    const groundBox = serverOnly.isEmpty() ? bbox : serverOnly;
    const gCenter = groundBox.getCenter(new T.Vector3());
    const gSize = groundBox.getSize(new T.Vector3());
    handles.contactShadow.mesh.position.set(gCenter.x, groundBox.min.y - 0.02, gCenter.z);
    handles.contactShadow.mesh.scale.set(Math.max(0.85, gSize.x * 0.24), Math.max(0.85, gSize.z * 0.26), 1);
  }
}

function computePartLocalTopY(part: T.Object3D): number {
  part.updateMatrixWorld(true);
  const inv = part.matrixWorld.clone().invert();
  const box = new T.Box3();
  let hasMesh = false;
  part.traverse((child) => {
    const mesh = child as T.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    if (!bb) return;
    const localMat = inv.clone().multiply(mesh.matrixWorld);
    box.union(bb.clone().applyMatrix4(localMat));
    hasMesh = true;
  });
  return hasMesh && Number.isFinite(box.max.y) ? box.max.y : 0.24;
}

function disposeMaterial(mat: T.Material): void {
  for (const val of Object.values(mat)) {
    if (val && typeof val === "object" && "isTexture" in val && (val as T.Texture).isTexture) {
      (val as T.Texture).dispose();
    }
  }
  mat.dispose();
}

function disposeObjectTree(root: T.Object3D): void {
  const disposedGeos = new Set<T.BufferGeometry>();
  const disposedMats = new Set<T.Material>();
  root.traverse((obj) => {
    const mesh = obj as T.Mesh & Partial<T.InstancedMesh>;
    if (mesh.isInstancedMesh && typeof mesh.dispose === "function") {
      mesh.dispose();
    }
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          disposeMaterial(m);
        }
      }
    } else if (mat && !disposedMats.has(mat)) {
      disposedMats.add(mat);
      disposeMaterial(mat);
    }
  });
}

function typedArraysEqual(a: T.TypedArray, b: T.TypedArray): boolean {
  if (a.length !== b.length || a.constructor !== b.constructor) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function geometriesIdentical(a: T.BufferGeometry, b: T.BufferGeometry): boolean {
  if (a === b) return true;
  if (Boolean(a.index) !== Boolean(b.index)) return false;
  if (a.index && b.index && !typedArraysEqual(a.index.array, b.index.array)) return false;
  const keysA = Object.keys(a.attributes).sort();
  const keysB = Object.keys(b.attributes).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    if (keysA[i] !== keysB[i]) return false;
    const attrA = a.attributes[keysA[i]!] as T.BufferAttribute | undefined;
    const attrB = b.attributes[keysB[i]!] as T.BufferAttribute | undefined;
    if (!attrA || !attrB || !attrA.array || !attrB.array || attrA.itemSize !== attrB.itemSize) return false;
    if (!typedArraysEqual(attrA.array, attrB.array)) return false;
  }
  return true;
}

export function optimizeStaticChassisTree(root: T.Object3D): T.Group {
  root.updateMatrixWorld(true);
  const rootInv = new T.Matrix4().copy(root.matrixWorld).invert();

  interface CollectedMesh {
    mesh: T.Mesh;
    mat: T.Material;
    relMatrix: T.Matrix4;
  }
  const collected: CollectedMesh[] = [];
  const collectVisible = (obj: T.Object3D): void => {
    if (!obj.visible) return;
    const m = obj as T.Mesh & { isSkinnedMesh?: boolean };
    if (m.isMesh && !m.isSkinnedMesh && m.geometry && m.material && !Array.isArray(m.material)) {
      collected.push({
        mesh: m,
        mat: m.material,
        relMatrix: new T.Matrix4().multiplyMatrices(rootInv, m.matrixWorld),
      });
    }
    for (const child of obj.children) collectVisible(child);
  };
  collectVisible(root);

  const outGroup = new T.Group();
  const keptGeos = new Set<T.BufferGeometry>();
  const sourceGeos = new Set<T.BufferGeometry>(collected.map((c) => c.mesh.geometry));
  const used = new Set<number>();

  // 1) Instance repeated geometry + material meshes (coolers, NPUs, IHS, CPUs)
  const bucketBySig = new Map<string, number[]>();
  for (let i = 0; i < collected.length; i += 1) {
    const geo = collected[i]!.mesh.geometry;
    const mat = collected[i]!.mat;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const minTag = bb ? `${bb.min.x.toFixed(3)},${bb.min.y.toFixed(3)},${bb.min.z.toFixed(3)}` : "";
    const maxTag = bb ? `${bb.max.x.toFixed(3)},${bb.max.y.toFixed(3)},${bb.max.z.toFixed(3)}` : "";
    const posCnt = geo.attributes.position?.count ?? 0;
    const idxCnt = geo.index?.count ?? -1;
    const sig = `${mat.uuid}|${posCnt}|${idxCnt}|${minTag}|${maxTag}`;
    const list = bucketBySig.get(sig);
    if (list) list.push(i);
    else bucketBySig.set(sig, [i]);
  }

  for (const idxs of bucketBySig.values()) {
    if (idxs.length < 2) continue;
    const first = collected[idxs[0]!]!;
    const matching = idxs.filter((idx) =>
      geometriesIdentical(first.mesh.geometry, collected[idx]!.mesh.geometry),
    );
    if (matching.length < 2) continue;
    const inst = new T.InstancedMesh(first.mesh.geometry, first.mat, matching.length);
    matching.forEach((mIdx, k) => {
      used.add(mIdx);
      inst.setMatrixAt(k, collected[mIdx]!.relMatrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingBox();
    inst.computeBoundingSphere();
    keptGeos.add(first.mesh.geometry);
    outGroup.add(inst);
  }

  // 2) Batch remaining single-occurrence static chassis meshes by material and vertex layout
  const batchByMat = new Map<string, CollectedMesh[]>();
  for (let i = 0; i < collected.length; i += 1) {
    if (used.has(i)) continue;
    const item = collected[i]!;
    const attrKey = Object.keys(item.mesh.geometry.attributes).sort().join(",");
    const key = `${item.mat.uuid}|${attrKey}`;
    const list = batchByMat.get(key);
    if (list) list.push(item);
    else batchByMat.set(key, [item]);
  }

  for (const items of batchByMat.values()) {
    const mat = items[0]!.mat;
    if (items.length === 1) {
      const single = items[0]!;
      const cloned = single.mesh.geometry.clone();
      cloned.applyMatrix4(single.relMatrix);
      keptGeos.add(cloned);
      outGroup.add(new T.Mesh(cloned, mat));
      continue;
    }
    const prepared: T.BufferGeometry[] = [];
    for (const item of items) {
      const rawGeo = item.mesh.geometry;
      const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
      g.applyMatrix4(item.relMatrix);
      prepared.push(g);
    }
    const merged = mergeGeometries(prepared, false);
    for (const pg of prepared) pg.dispose();
    if (merged) {
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      keptGeos.add(merged);
      outGroup.add(new T.Mesh(merged, mat));
    } else {
      for (const item of items) {
        const cloned = item.mesh.geometry.clone();
        cloned.applyMatrix4(item.relMatrix);
        keptGeos.add(cloned);
        outGroup.add(new T.Mesh(cloned, mat));
      }
    }
  }

  for (const sg of sourceGeos) {
    if (!keptGeos.has(sg)) sg.dispose();
  }
  return outGroup;
}

export interface TroubleshootHardwareStageProps {
  readonly report: LogAnalysisReport;
  readonly cardId?: AscendCalcCardId | undefined;
  readonly defaultCardId?: AscendCalcCardId | undefined;
  readonly onCardIdChange?: ((cardId: AscendCalcCardId) => void) | undefined;
  readonly selectedRank: number | null;
  readonly onSelectEvidence: (rank: number, lineNumber: number | null) => void;
}
export interface SceneHandles {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  renderer: T.WebGLRenderer;
  controls: OrbitControls;
  serverGroup: T.Group;
  overlayGroup: T.Group;
  contactShadow?: ContactShadowPlate | null;
  overlaySvg?: SVGSVGElement | null;
  canvasHost?: HTMLDivElement | null;
  worldAnchors?: Map<number, T.Vector3>;
  npuSlots: T.Object3D[];
  slotTopY: number[];
  activeAssetReady: boolean;
  defaultCamPos: T.Vector3;
  defaultTarget: T.Vector3;
  fittedBbox: T.Box3 | null;
  requestRender: () => void;
}

function addBrokenCrossBadge(
  parent: T.Group,
  s: number,
  pickMeta: { pickRank: number; evidenceLineNumber: number },
  signalHex = 0xe04f26,
): void {
  for (const angle of [Math.PI / 4, -Math.PI / 4] as const) {
    const backBar = new T.Mesh(
      new T.BoxGeometry(0.185 * s, 0.048 * s, 0.032 * s),
      new T.MeshStandardMaterial({ color: signalHex, roughness: 0.32, metalness: 0.08 }),
    );
    backBar.position.set(0, 0, 0.014 * s);
    backBar.rotation.z = angle;
    backBar.userData = pickMeta;
    parent.add(backBar);

    const accentBar = new T.Mesh(
      new T.BoxGeometry(0.165 * s, 0.026 * s, 0.044 * s),
      new T.MeshStandardMaterial({
        color: 0xfff3ed,
        emissive: signalHex,
        emissiveIntensity: 0.44,
        roughness: 0.24,
      }),
    );
    accentBar.position.set(0, 0, 0.018 * s);
    accentBar.rotation.z = angle;
    accentBar.userData = pickMeta;
    parent.add(accentBar);
  }
}

function addTransportInitBeacon(
  parent: T.Group,
  anchor: T.Vector3,
  peerAnchor: T.Vector3 | undefined,
  portOffsetZ: number,
  markerScale: number,
  localStackIndex: number,
  pickMeta: { pickRank: number; evidenceLineNumber: number },
): void {
  const s = markerScale;
  const beaconGroup = new T.Group();
  beaconGroup.position
    .copy(anchor)
    .add(new T.Vector3(0, (0.22 + localStackIndex * 0.24) * s, portOffsetZ * 0.65));

  const diamond = new T.Mesh(
    new T.OctahedronGeometry(0.115 * s, 0),
    new T.MeshStandardMaterial({
      color: 0xe68a00,
      emissive: 0x92400e,
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0.12,
    }),
  );
  diamond.userData = pickMeta;
  beaconGroup.add(diamond);

  const exclStem = new T.Mesh(
    new T.BoxGeometry(0.042 * s, 0.13 * s, 0.042 * s),
    new T.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xb45309,
      emissiveIntensity: 0.3,
      roughness: 0.25,
    }),
  );
  exclStem.position.set(0, 0.175 * s, 0);
  exclStem.userData = pickMeta;
  beaconGroup.add(exclStem);

  parent.add(beaconGroup);

  if (peerAnchor) {
    const arcLift = localStackIndex * 0.22 * s;
    const p0 = anchor.clone().add(new T.Vector3(0, 0.12 + arcLift * 0.35, portOffsetZ * 0.3));
    const p1 = peerAnchor.clone().add(new T.Vector3(0, 0.12 + arcLift * 0.35, portOffsetZ * 0.3));
    const mid = p0.clone().lerp(p1, 0.5);
    mid.y = Math.max(p0.y, p1.y) + 0.38 + Math.min(0.4, p0.distanceTo(p1) * 0.12) + arcLift;
    const curve = new T.QuadraticBezierCurve3(p0, mid, p1);
    for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const bead = new T.Mesh(
        new T.SphereGeometry(0.032 * s, 10, 10),
        new T.MeshStandardMaterial({ color: 0xe68a00, emissive: 0x92400e, emissiveIntensity: 0.25 }),
      );
      bead.position.copy(curve.getPoint(t));
      bead.userData = pickMeta;
      parent.add(bead);
    }
  }
}

function addNicBindFaultBeacon(
  parent: T.Group,
  anchor: T.Vector3,
  peerAnchor: T.Vector3 | undefined,
  portOffsetZ: number,
  markerScale: number,
  localStackIndex: number,
  pickMeta: { pickRank: number; evidenceLineNumber: number },
): void {
  const s = markerScale;
  const group = new T.Group();
  group.position.copy(anchor).add(new T.Vector3(0, (0.2 + localStackIndex * 0.24) * s, portOffsetZ * 0.72));
  group.rotation.order = "YXZ";
  group.rotation.y = -0.45;
  group.rotation.x = -0.35;

  const ring = new T.Mesh(
    new T.TorusGeometry(0.11 * s, 0.026 * s, 10, 18),
    new T.MeshStandardMaterial({
      color: 0xd9483b,
      emissive: 0x7c231b,
      emissiveIntensity: 0.32,
      roughness: 0.3,
      metalness: 0.12,
    }),
  );
  ring.userData = pickMeta;
  group.add(ring);

  const core = new T.Mesh(
    new T.BoxGeometry(0.08 * s, 0.08 * s, 0.045 * s),
    new T.MeshStandardMaterial({
      color: 0xfff0e9,
      emissive: 0x9b2c2c,
      emissiveIntensity: 0.28,
      roughness: 0.26,
    }),
  );
  core.rotation.z = Math.PI / 4;
  core.userData = pickMeta;
  group.add(core);
  parent.add(group);

  if (peerAnchor) {
    const arcLift = localStackIndex * 0.22 * s;
    const p0 = anchor.clone().add(new T.Vector3(0, 0.1 + arcLift * 0.35, portOffsetZ * 0.3));
    const p1 = peerAnchor.clone().add(new T.Vector3(0, 0.1 + arcLift * 0.35, portOffsetZ * 0.3));
    const mid = p0.clone().lerp(p1, 0.5);
    mid.y = Math.max(p0.y, p1.y) + 0.36 + Math.min(0.4, p0.distanceTo(p1) * 0.12) + arcLift;
    const curve = new T.QuadraticBezierCurve3(p0, mid, p1);
    for (const t of [0.22, 0.4, 0.6, 0.78]) {
      const dash = new T.Mesh(
        new T.BoxGeometry(0.055 * s, 0.032 * s, 0.032 * s),
        new T.MeshStandardMaterial({ color: 0xd9483b, emissive: 0x7c231b, emissiveIntensity: 0.25 }),
      );
      dash.position.copy(curve.getPoint(t));
      dash.lookAt(curve.getPoint(Math.min(1, t + 0.04)));
      dash.userData = pickMeta;
      parent.add(dash);
    }
  }
}

function addBrokenLinkMarker(
  parent: T.Group,
  anchor: T.Vector3,
  peerAnchor: T.Vector3 | undefined,
  portOffsetZ: number,
  markerScale: number,
  localStackIndex: number,
  mark: DerivedLinkFaultMark,
): void {
  const pickMeta = { pickRank: mark.logicalRank ?? mark.rank, evidenceLineNumber: mark.lineNumber };
  if (mark.kind === "transport-init") {
    addTransportInitBeacon(parent, anchor, peerAnchor, portOffsetZ, markerScale, localStackIndex, pickMeta);
    return;
  }
  if (mark.kind === "nic-bind-or-route") {
    addNicBindFaultBeacon(parent, anchor, peerAnchor, portOffsetZ, markerScale, localStackIndex, pickMeta);
    return;
  }

  const s = markerScale;
  const stubColor = 0x8f291f;

  if (peerAnchor) {
    const arcLift = localStackIndex * 0.22 * s;
    const pStart = anchor.clone().add(new T.Vector3(0, 0.08 + arcLift * 0.35, portOffsetZ * 0.35));
    const pEnd = peerAnchor.clone().add(new T.Vector3(0, 0.08 + arcLift * 0.35, portOffsetZ * 0.35));
    const dist = pStart.distanceTo(pEnd);
    const arcMid = pStart.clone().lerp(pEnd, 0.5);
    arcMid.y = Math.max(pStart.y, pEnd.y) + 0.42 + Math.min(0.45, dist * 0.12) + arcLift;
    const fullCurve = new T.QuadraticBezierCurve3(pStart, arcMid, pEnd);

    const buildSubPoints = (fromT: number, toT: number): T.Vector3[] => {
      const pts: T.Vector3[] = [];
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        pts.push(fullCurve.getPoint(fromT + ((toT - fromT) * i) / steps));
      }
      return pts;
    };

    for (const [a, b] of [
      [0, 0.41],
      [0.59, 1],
    ] as const) {
      const subCurve = new T.CatmullRomCurve3(buildSubPoints(a, b));
      const tubeMesh = new T.Mesh(
        new T.TubeGeometry(subCurve, 12, 0.022 * s, 8, false),
        new T.MeshStandardMaterial({ color: stubColor, roughness: 0.34, metalness: 0.1 }),
      );
      tubeMesh.userData = pickMeta;
      parent.add(tubeMesh);
    }

    const crossGroup = new T.Group();
    crossGroup.position.copy(fullCurve.getPoint(0.5));
    crossGroup.rotation.order = "YXZ";
    crossGroup.rotation.y = -0.45;
    crossGroup.rotation.x = -0.44;
    addBrokenCrossBadge(crossGroup, s, pickMeta);
    parent.add(crossGroup);
    return;
  }

  const markerGroup = new T.Group();
  markerGroup.position.copy(anchor).add(new T.Vector3(0, 0.07 + localStackIndex * 0.24 * s, portOffsetZ));
  // Angle toward the default front-left-top isometric camera so severed stubs and '×' read crisply on first view.
  markerGroup.rotation.order = "YXZ";
  markerGroup.rotation.y = -0.45;
  markerGroup.rotation.x = -0.44;

  for (const side of [-1, 1] as const) {
    const stubMesh = new T.Mesh(
      new T.BoxGeometry(0.105 * s, 0.052 * s, 0.056 * s),
      new T.MeshStandardMaterial({ color: stubColor, roughness: 0.34, metalness: 0.1 }),
    );
    stubMesh.position.set(side * 0.145 * s, 0, 0);
    stubMesh.userData = pickMeta;
    markerGroup.add(stubMesh);

    const collarMesh = new T.Mesh(
      new T.BoxGeometry(0.022 * s, 0.068 * s, 0.066 * s),
      new T.MeshStandardMaterial({
        color: 0xfff0e9,
        emissive: 0x451712,
        emissiveIntensity: 0.25,
        roughness: 0.28,
        metalness: 0.05,
      }),
    );
    collarMesh.position.set(side * 0.09 * s, 0, 0);
    collarMesh.userData = pickMeta;
    markerGroup.add(collarMesh);
  }

  addBrokenCrossBadge(markerGroup, s, pickMeta);
  parent.add(markerGroup);
}

function addSlotCollarGeometry(
  parent: T.Group,
  colW: number,
  height: number,
  colD: number,
  color: number,
  isSelected: boolean,
  pickMeta: Record<string, unknown>,
  opt: StageOpticalPalette,
): void {
  const pad = isSelected ? 0.036 : 0.01;
  const w = colW + pad * 2;
  const d = colD + pad * 2;
  const h = height + (isSelected ? 0.028 : 0.008);
  const beam = isSelected ? 0.024 : 0.01;
  const parts: T.BufferGeometry[] = [];

  const pushBox = (sx: number, sy: number, sz: number, tx: number, ty: number, tz: number) => {
    const g = new T.BoxGeometry(sx, sy, sz);
    g.translate(tx, ty, tz);
    parts.push(g);
  };

  // Base collar ring (4 horizontal beams)
  const baseY = beam * 0.5;
  pushBox(w, beam, beam, 0, baseY, d * 0.5 - beam * 0.5);
  pushBox(w, beam, beam, 0, baseY, -d * 0.5 + beam * 0.5);
  pushBox(beam, beam, d, w * 0.5 - beam * 0.5, baseY, 0);
  pushBox(beam, beam, d, -w * 0.5 + beam * 0.5, baseY, 0);

  // Top frame ring (4 horizontal beams)
  const topY = Math.max(baseY + beam, h - beam * 0.5);
  pushBox(w, beam, beam, 0, topY, d * 0.5 - beam * 0.5);
  pushBox(w, beam, beam, 0, topY, -d * 0.5 + beam * 0.5);
  pushBox(beam, beam, d, w * 0.5 - beam * 0.5, topY, 0);
  pushBox(beam, beam, d, -w * 0.5 + beam * 0.5, topY, 0);

  if (isSelected) {
    // 4 vertical corner pillars for unmistakable 3D selection framing (never 1px WebGL lines)
    const pillarH = Math.max(beam, topY - baseY);
    const pillarY = baseY + pillarH * 0.5;
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        pushBox(beam, pillarH, beam, sx * (w * 0.5 - beam * 0.5), pillarY, sz * (d * 0.5 - beam * 0.5));
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!merged) return;

  const mat = new T.MeshStandardMaterial({
    color,
    emissive: isSelected ? opt.selectedCollar : 0x000000,
    emissiveIntensity: isSelected ? 0.16 : 0,
    roughness: isSelected ? 0.28 : 0.5,
    metalness: 0.1,
  });
  const collarMesh = new T.Mesh(merged, mat);
  collarMesh.userData = pickMeta;
  parent.add(collarMesh);

  if (isSelected) {
    // Secondary crisp achromatic/vermilion inner accent band on base collar for dark/light separation
    const accentParts: T.BufferGeometry[] = [];
    const aw = w + 0.022;
    const ad = d + 0.022;
    const ah = 0.014;
    const ay = ah * 0.5;
    const pushAccent = (sx: number, sy: number, sz: number, tx: number, ty: number, tz: number) => {
      const g = new T.BoxGeometry(sx, sy, sz);
      g.translate(tx, ty, tz);
      accentParts.push(g);
    };
    pushAccent(aw, ah, ah, 0, ay, ad * 0.5 - ah * 0.5);
    pushAccent(aw, ah, ah, 0, ay, -ad * 0.5 + ah * 0.5);
    pushAccent(ah, ah, ad, aw * 0.5 - ah * 0.5, ay, 0);
    pushAccent(ah, ah, ad, -aw * 0.5 + ah * 0.5, ay, 0);
    const mergedAccent = mergeGeometries(accentParts, false);
    for (const g of accentParts) g.dispose();
    if (mergedAccent) {
      const accentMesh = new T.Mesh(
        mergedAccent,
        new T.MeshStandardMaterial({
          color: opt.selectedInner,
          emissive: opt.selectedEmissive,
          emissiveIntensity: 0.34,
          roughness: 0.24,
        }),
      );
      accentMesh.userData = pickMeta;
      parent.add(accentMesh);
    }
  }
}

export function updateStageCalloutOverlay(
  handles: SceneHandles,
  frame: DerivedHardwareFaultFrame,
  selectedRank: number | null,
): void {
  const svg = handles.overlaySvg;
  const host = handles.canvasHost;
  const worldAnchors = handles.worldAnchors;
  if (!svg || !host || !worldAnchors) return;
  const w = host.clientWidth;
  const h = host.clientHeight;
  if (!w || !h) return;

  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.innerHTML = "";
  if (worldAnchors.size === 0 || !handles.activeAssetReady) return;

  const project = (vec3: T.Vector3) => {
    const v = vec3.clone().project(handles.camera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, z: v.z };
  };
  const mk = (tag: string, attrs: Record<string, string | number>, text = "") => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, String(val));
    if (text) n.textContent = text;
    return n;
  };

  let minProjectedY = h * 0.34;
  const unitByRank = new Map<number, DerivedRankUnitState>(frame.rankUnits.map((u) => [u.rank, u]));
  const rootUnit = frame.rankUnits.find((u) => u.state === "root-cause") ?? null;

  // Compact R0..R7 micro-markers with background halo (skip dense dual-die overlap if > 8 units unless active)
  const denseSlots = frame.rankUnits.length > 8;
  worldAnchors.forEach((anc, rank) => {
    const unit = unitByRank.get(rank);
    if (!unit) return;
    const p = project(anc);
    if (p.z > 1) return;
    minProjectedY = Math.min(minProjectedY, p.y);
    const isRoot = unit.state === "root-cause";
    const isCascade = unit.state === "confirmed-cascade";
    const isSelected = unit.logicalRank !== null && selectedRank === unit.logicalRank;
    if (denseSlots && !isRoot && !isCascade && !isSelected && unit.state === "idle") return;

    const fill = isRoot ? "var(--color-accent)" : isCascade ? "var(--color-comm)" : "var(--color-ink)";
    svg.appendChild(
      mk(
        "text",
        {
          x: p.x.toFixed(1),
          y: (p.y + 14).toFixed(1),
          "text-anchor": "middle",
          fill,
          "font-family": "var(--font-mono)",
          "font-size": "9.5",
          "font-weight": isRoot || isSelected ? "700" : "600",
          style:
            "paint-order:stroke fill;stroke:var(--color-canvas);stroke-width:3px;stroke-linejoin:round;font-variant-ligatures:none",
        },
        `R${unit.logicalRank ?? rank}`,
      ),
    );
  });

  // Compute highest projected point of entire server chassis so root-cause leader sits in open headroom
  let chassisMinY = minProjectedY;
  if (handles.fittedBbox) {
    const b = handles.fittedBbox;
    for (const cx of [b.min.x, b.max.x]) {
      for (const cz of [b.min.z, b.max.z]) {
        const cp = project(new T.Vector3(cx, b.max.y, cz));
        if (cp.z <= 1) chassisMinY = Math.min(chassisMinY, cp.y);
      }
    }
  }

  // Lifted Orthogonal Signal Vermilion Root-Cause Callout cleanly above the 4U server silhouette
  if (rootUnit) {
    const rootAnc = worldAnchors.get(rootUnit.rank);
    if (rootAnc) {
      const p = project(rootAnc);
      if (p.z <= 1) {
        const topY = Math.max(14, Math.min(28, chassisMinY - 12));
        const goLeft = p.x > w * 0.46;
        const shelfX = goLeft ? Math.max(16, p.x - 18) : Math.min(w - 16, p.x + 18);
        const rankLabel =
          rootUnit.logicalRank !== null ? `R${rootUnit.logicalRank}` : `SLOT-${rootUnit.rank}`;
        const lineTag = rootUnit.evidenceLineNumber !== null ? ` · L${rootUnit.evidenceLineNumber}` : "";
        const sigTag = rootUnit.signalTag ? ` · ${rootUnit.signalTag.slice(0, 18)}` : " · ROOT CAUSE";
        const calloutText = `${rankLabel}${sigTag}${lineTag}`;

        svg.appendChild(
          mk("polyline", {
            points: `${p.x.toFixed(1)},${(p.y - 6).toFixed(1)} ${p.x.toFixed(1)},${(topY + 4).toFixed(1)} ${shelfX.toFixed(1)},${(topY + 4).toFixed(1)}`,
            fill: "none",
            stroke: "var(--color-accent)",
            "stroke-width": 1.35,
          }),
        );
        svg.appendChild(
          mk("circle", { cx: p.x.toFixed(1), cy: (p.y - 6).toFixed(1), r: 2.8, fill: "var(--color-accent)" }),
        );
        svg.appendChild(
          mk(
            "text",
            {
              x: (goLeft ? shelfX - 5 : shelfX + 5).toFixed(1),
              y: (topY + 7.5).toFixed(1),
              "text-anchor": goLeft ? "end" : "start",
              fill: "var(--color-accent)",
              "font-family": "var(--font-mono)",
              "font-size": "10",
              "font-weight": "700",
              style:
                "paint-order:stroke fill;stroke:var(--color-canvas);stroke-width:3.5px;stroke-linejoin:round;font-variant-ligatures:none",
            },
            calloutText,
          ),
        );
      }
    }
  }

  // Secondary focus bottom-left status readout when inspecting a non-root rank
  if (selectedRank !== null) {
    const selUnit = frame.rankUnits.find((u) => u.logicalRank === selectedRank);
    if (selUnit && selUnit.state !== "root-cause") {
      const tone =
        selUnit.state === "confirmed-cascade"
          ? "var(--color-comm)"
          : selUnit.state === "unattributed-timeout"
            ? "var(--color-weight)"
            : "var(--color-token)";
      svg.appendChild(
        mk(
          "text",
          {
            x: 10,
            y: h - 10,
            fill: tone,
            "font-family": "var(--font-mono)",
            "font-size": "9.8",
            "font-weight": "600",
            style:
              "paint-order:stroke fill;stroke:var(--color-canvas);stroke-width:3px;stroke-linejoin:round;font-variant-ligatures:none",
          },
          `${selUnit.label} · ${selUnit.statusLabel}`,
        ),
      );
    }
  }
}

function syncOverlayGeometry(
  handles: SceneHandles,
  frame: DerivedHardwareFaultFrame,
  selectedRank: number | null,
): void {
  disposeObjectTree(handles.overlayGroup);
  handles.overlayGroup.clear();

  const mode = getTheme();
  const opt = STAGE_OPTICAL_PALETTES[mode];
  const statePalette = getStatePalette(mode);
  const { spec, rankUnits, waitingArcs, linkFaultMarks } = frame;
  const worldAnchors = new Map<number, T.Vector3>();
  const isPcie = spec.partPrefix === "card";
  const isDualNpu = spec.diesPerPhysicalSlot === 2 && !isPcie;
  const colW = isDualNpu ? 0.22 : isPcie ? 0.24 : 0.31;
  const colD = isDualNpu ? 0.26 : isPcie ? 0.28 : 0.31;

  for (const unit of rankUnits) {
    const part = handles.npuSlots[unit.physicalSlot];
    if (!part) continue;
    const topY = handles.slotTopY[unit.physicalSlot] ?? 0.24;
    const lx = isDualNpu ? (unit.dieIndex === 0 ? -0.19 : 0.19) : isPcie ? 0.06 : 0;
    const lz = isPcie ? (unit.dieIndex === 0 ? -0.48 : 0.36) : 0.02;

    const pal = statePalette[unit.state];
    const localAnchor = new T.Vector3(lx, topY + 0.03, lz);
    part.updateMatrixWorld(true);
    const worldBase = localAnchor.clone().applyMatrix4(part.matrixWorld);

    const group = new T.Group();
    group.position.copy(worldBase);

    const isRoot = unit.state === "root-cause";
    const isCascade = unit.state === "confirmed-cascade";
    const isIdle = unit.state === "idle" || unit.state === "unmapped";

    const bodyGeo = new T.BoxGeometry(colW, pal.height, colD);
    const bodyMat = new T.MeshStandardMaterial({
      color: pal.fill,
      roughness: 0.36,
      metalness: 0.1,
      transparent: isIdle,
      opacity: isIdle ? 0.44 : isRoot ? 0.96 : 0.92,
      emissive: new T.Color(isRoot ? opt.signal : isCascade ? opt.comm : pal.fill),
      emissiveIntensity: isRoot ? 0.32 : isCascade ? 0.18 : isIdle ? 0.02 : 0.08,
    });
    const body = new T.Mesh(bodyGeo, bodyMat);
    body.position.y = pal.height * 0.5;
    const isLogicalOnly = frame.mappingMode === "logical-only";
    const pickLogicalRank = isLogicalOnly ? null : unit.logicalRank;
    body.userData =
      isLogicalOnly || pickLogicalRank === null
        ? {}
        : { pickRank: pickLogicalRank, evidenceLineNumber: unit.evidenceLineNumber };
    group.add(body);

    const isSelected =
      !isLogicalOnly &&
      ((pickLogicalRank !== null && selectedRank === pickLogicalRank) ||
        frame.activeStage.focusRank === unit.rank);
    if (isSelected || !isIdle) {
      addSlotCollarGeometry(
        group,
        colW,
        pal.height,
        colD,
        isSelected ? opt.selectedCollar : pal.edge,
        isSelected,
        body.userData,
        opt,
      );
    }

    if (isRoot) {
      // Signal Vermilion root-cause beacon ring grounding the primary fault die
      const beaconRing = new T.Mesh(
        new T.RingGeometry(colW * 0.68, colW * 0.92, 32),
        new T.MeshBasicMaterial({
          color: opt.signal,
          transparent: true,
          opacity: 0.72,
          side: T.DoubleSide,
        }),
      );
      beaconRing.rotation.x = -Math.PI / 2;
      beaconRing.position.y = 0.018;
      beaconRing.userData = body.userData;
      group.add(beaconRing);

      // Floating Signal Vermilion root-cause cross beacon above primary fault column
      const badgeHolder = new T.Group();
      badgeHolder.position.set(0, pal.height + 0.14, 0);
      addBrokenCrossBadge(
        badgeHolder,
        isDualNpu ? 0.85 : 1.05,
        {
          pickRank: pickLogicalRank ?? unit.rank,
          evidenceLineNumber: unit.evidenceLineNumber ?? 0,
        },
        opt.signal,
      );
      group.add(badgeHolder);
    }

    handles.overlayGroup.add(group);
    worldAnchors.set(unit.rank, worldBase.clone().add(new T.Vector3(0, pal.height + 0.05, 0)));
  }

  handles.worldAnchors = worldAnchors;

  // Violet HCCL Cascade Arcs + Signal Vermilion target landing ring
  for (const arc of waitingArcs) {
    const p0 = worldAnchors.get(arc.fromRank);
    const p1 = worldAnchors.get(arc.toRank);
    if (!p0 || !p1) continue;
    const dist = p0.distanceTo(p1);
    const mid = p0.clone().lerp(p1, 0.5);
    mid.y = Math.max(p0.y, p1.y) + 0.34 + Math.min(0.52, dist * 0.14);
    const curve = new T.QuadraticBezierCurve3(p0, mid, p1);
    const tubeGeo = new T.TubeGeometry(curve, 28, 0.02, 8, false);
    const tubeMat = new T.MeshStandardMaterial({
      color: opt.comm,
      emissive: new T.Color(opt.comm),
      emissiveIntensity: 0.24,
      roughness: 0.32,
      metalness: 0.06,
    });
    handles.overlayGroup.add(new T.Mesh(tubeGeo, tubeMat));

    const bead = new T.Mesh(new T.SphereGeometry(0.04, 12, 12), new T.MeshBasicMaterial({ color: opt.comm }));
    bead.position.copy(curve.getPoint(0.68));
    handles.overlayGroup.add(bead);

    const ringGeo = new T.TorusGeometry(0.12, 0.018, 10, 26);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new T.MeshStandardMaterial({
      color: opt.signal,
      emissive: new T.Color(opt.signal),
      emissiveIntensity: 0.3,
      roughness: 0.3,
    });
    const ring = new T.Mesh(ringGeo, ringMat);
    ring.position.copy(p1);
    handles.overlayGroup.add(ring);
  }

  const portOffsetZ = colD * 0.5 + (isDualNpu ? 0.14 : 0.18);
  const markerScale = isDualNpu ? 1.15 : 1.45;
  const localMarkCountByUnit = new Map<number, number>();
  const peerPairCount = new Map<string, number>();
  for (const mark of linkFaultMarks) {
    const anchor = worldAnchors.get(mark.rank);
    if (!anchor) continue;
    const peerAnchor = mark.peerRank !== null ? worldAnchors.get(mark.peerRank) : undefined;
    let stackIdx: number;
    if (peerAnchor && mark.peerRank !== null) {
      const pairKey = `${Math.min(mark.rank, mark.peerRank)}:${Math.max(mark.rank, mark.peerRank)}`;
      stackIdx = peerPairCount.get(pairKey) ?? 0;
      peerPairCount.set(pairKey, stackIdx + 1);
    } else {
      stackIdx = localMarkCountByUnit.get(mark.rank) ?? 0;
      localMarkCountByUnit.set(mark.rank, stackIdx + 1);
    }
    addBrokenLinkMarker(handles.overlayGroup, anchor, peerAnchor, portOffsetZ, markerScale, stackIdx, mark);
  }

  updateStageCalloutOverlay(handles, frame, selectedRank);
  handles.requestRender();
}

export function syncAndFitStageOverlay(
  handles: SceneHandles,
  frame: DerivedHardwareFaultFrame,
  selectedRank: number | null,
  preserveCurrentView: boolean,
): void {
  syncOverlayGeometry(handles, frame, selectedRank);
  const curBounds = computeStageSceneBounds(handles);
  if (!curBounds.isEmpty() && (!handles.fittedBbox || !handles.fittedBbox.equals(curBounds))) {
    fitCameraToServer(handles, preserveCurrentView);
    updateStageCalloutOverlay(handles, frame, selectedRank);
    handles.requestRender();
  }
}

export function TroubleshootHardwareStage({
  report,
  cardId: controlledCardId,
  defaultCardId = "a2-64g",
  onCardIdChange,
  selectedRank,
  onSelectEvidence,
}: TroubleshootHardwareStageProps) {
  const resolvedDefaultCardId = normalizeTroubleshoot3dCardId(controlledCardId ?? defaultCardId);
  const [localCardId, setLocalCardId] = useState<AscendCalcCardId>(resolvedDefaultCardId);
  const cardId =
    controlledCardId !== undefined ? normalizeTroubleshoot3dCardId(controlledCardId) : localCardId;
  const handleSelectCardId = (nextCardId: AscendCalcCardId) => {
    const normalized = normalizeTroubleshoot3dCardId(nextCardId);
    setLocalCardId(normalized);
    onCardIdChange?.(normalized);
  };
  const [stepIndex, setStepIndex] = useState<number>(() => {
    const init = deriveHardwareFaultFrame(report, cardId, 999);
    return init.stages.length - 1;
  });
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hasActivated, setHasActivated] = useState(false);
  const [assetReady, setAssetReady] = useState<string | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [gpuTier, setGpuTier] = useState<GpuTier>("L0");

  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const overlaySvgRef = useRef<SVGSVGElement | null>(null);
  const handlesRef = useRef<SceneHandles | null>(null);
  const onSelectRef = useRef(onSelectEvidence);
  const prevReportRef = useRef(report);

  const frame = useMemo(
    () => deriveHardwareFaultFrame(report, cardId, stepIndex),
    [report, cardId, stepIndex],
  );
  const hardwareModel = frame.spec.hardwareModel;
  const latestOverlayRef = useRef({ frame, selectedRank });

  useEffect(() => {
    onSelectRef.current = onSelectEvidence;
  }, [onSelectEvidence]);

  useEffect(() => {
    latestOverlayRef.current = { frame, selectedRank };
  }, [frame, selectedRank]);

  useEffect(() => {
    if (prevReportRef.current === report) return;
    prevReportRef.current = report;
    const nextInit = deriveHardwareFaultFrame(report, cardId, 999);
    setStepIndex(nextInit.stages.length - 1);
    setPlaying(false);
  }, [report, cardId]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => {
      const reduced = mq.matches;
      setReducedMotion(reduced);
      if (reduced) setPlaying(false);
      if (handlesRef.current) {
        handlesRef.current.controls.enableDamping = !reduced;
      }
    };
    syncMotion();
    mq.addEventListener("change", syncMotion);
    return () => mq.removeEventListener("change", syncMotion);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setHasActivated(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHasActivated(true);
        } else {
          setPlaying(false);
        }
      },
      { rootMargin: "0px", threshold: 0.01 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!playing || assetReady === "loading") return;
    if (stepIndex >= frame.stages.length - 1) {
      setPlaying(false);
      return;
    }
    const onVis = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", onVis);
    const intervalMs = reducedMotion ? 1600 : 1150;
    const maxStepIndex = Math.max(0, frame.stages.length - 1);
    const timer = window.setInterval(() => {
      setStepIndex((cur) => Math.min(maxStepIndex, cur + 1));
    }, intervalMs);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [playing, assetReady, reducedMotion, stepIndex, frame.stages.length]);

  useEffect(() => {
    if (!hasActivated || !canvasHostRef.current) return;
    const host = canvasHostRef.current;
    let disposed = false;
    let rafId = 0;

    const scene = new T.Scene();
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      setWebglUnavailable(true);
      setAssetReady("webgl-unavailable");
      return;
    }
    setWebglUnavailable(false);
    const initialTier = probeGpuTier(renderer);
    setGpuTier(initialTier);
    host.dataset.gpuTier = initialTier;
    const resolveTargetDpr = (tier: GpuTier) => {
      const nativeRetina = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
      return isFusedOnDemand(tier) ? Math.min(recommendedDpr(tier), 1.5) : nativeRetina;
    };
    renderer.setPixelRatio(resolveTargetDpr(initialTier));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.AgXToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    const camera = new T.PerspectiveCamera(28, 1, 0.1, 100);
    const defaultCamPos = new T.Vector3(-4.1, 4.15, 5.1);
    const defaultTarget = new T.Vector3(0, 0.32, 0.05);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enablePan = false;
    controls.minDistance = 2.4;
    controls.maxDistance = 12.0;
    controls.maxPolarAngle = Math.PI * 0.47;

    const initOpt = STAGE_OPTICAL_PALETTES[getTheme()];
    const hemi = new T.HemisphereLight(initOpt.hemiSky, initOpt.hemiGround, initOpt.hemiIntensity);
    const keyLight = new T.DirectionalLight(initOpt.keyLight, initOpt.keyIntensity);
    keyLight.position.set(-7, 15, 10);
    const fillLight = new T.DirectionalLight(initOpt.fillLight, initOpt.fillIntensity);
    fillLight.position.set(10, 9, -7);
    scene.add(hemi, keyLight, fillLight);

    const contactShadow = createContactShadowPlate(7.4, 6.2, getTheme());
    contactShadow.mesh.position.set(0, -0.055, 0);
    scene.add(contactShadow.mesh);

    const serverGroup = new T.Group();
    const overlayGroup = new T.Group();
    scene.add(serverGroup);
    scene.add(overlayGroup);

    const frameFuse = createFrameFuse(initialTier, (nextTier) => {
      if (disposed) return;
      setGpuTier(nextTier);
      host.dataset.gpuTier = nextTier;
      renderer.setPixelRatio(resolveTargetDpr(nextTier));
      if (isFusedOnDemand(nextTier)) {
        controls.enableDamping = false;
        scene.environment = null;
      }
    });

    const requestRender = () => {
      if (disposed || rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (disposed) return;
        const start = performance.now();
        controls.update();
        if (handlesRef.current?.activeAssetReady) {
          const cur = latestOverlayRef.current;
          updateStageCalloutOverlay(handlesRef.current, cur.frame, cur.selectedRank);
        }
        renderer.render(scene, camera);
        frameFuse.recordFrame(performance.now() - start);
      });
    };

    const syncStageTheme = () => {
      if (disposed) return;
      const mode = getTheme();
      const opt = STAGE_OPTICAL_PALETTES[mode];
      const safeBgHex = normalizeThreeHexColor(opt.bgCanvas, mode === "basalt" ? 0x0f1117 : 0xf7f6f2);
      scene.background = new T.Color(safeBgHex);
      hemi.color.setHex(opt.hemiSky);
      hemi.groundColor.setHex(opt.hemiGround);
      hemi.intensity = opt.hemiIntensity;
      keyLight.color.setHex(opt.keyLight);
      keyLight.intensity = opt.keyIntensity;
      fillLight.color.setHex(opt.fillLight);
      fillLight.intensity = opt.fillIntensity;
      renderer.toneMappingExposure = opt.exposure;
      contactShadow.updateTheme(mode);
      if (!isFusedOnDemand(frameFuse.getTier())) {
        scene.environment = acquireStudioEnvironment(renderer, mode);
        scene.environmentIntensity = opt.envIntensity;
      } else {
        scene.environment = null;
      }
      if (handlesRef.current?.activeAssetReady) {
        const cur = latestOverlayRef.current;
        syncOverlayGeometry(handlesRef.current, cur.frame, cur.selectedRank);
      }
      requestRender();
    };
    syncStageTheme();
    const unsubTheme = subscribeTheme(syncStageTheme);
    let themeObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined" && document.documentElement) {
      themeObserver = new MutationObserver(syncStageTheme);
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
    }

    controls.addEventListener("change", () => {
      if (handlesRef.current?.activeAssetReady) {
        const cur = latestOverlayRef.current;
        updateStageCalloutOverlay(handlesRef.current, cur.frame, cur.selectedRank);
      }
      requestRender();
    });

    let resizeRafId = 0;
    const resize = () => {
      const w = Math.max(220, host.clientWidth);
      const h = Math.max(210, host.clientHeight);
      renderer.setPixelRatio(resolveTargetDpr(frameFuse.getTier()));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (handlesRef.current && handlesRef.current.serverGroup.children.length > 0) {
        fitCameraToServer(handlesRef.current);
        const cur = latestOverlayRef.current;
        updateStageCalloutOverlay(handlesRef.current, cur.frame, cur.selectedRank);
      }
      requestRender();
    };
    resize();
    const ro = new ResizeObserver(() => {
      if (disposed || resizeRafId) return;
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        if (!disposed) resize();
      });
    });
    ro.observe(host);

    const raycaster = new T.Raycaster();
    const pointer = new T.Vector2();
    const onPointerUp = (ev: PointerEvent) => {
      if (
        !handlesRef.current?.activeAssetReady ||
        latestOverlayRef.current.frame.mappingMode === "logical-only"
      ) {
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(overlayGroup.children, true);
      for (const hit of hits) {
        const r = hit.object.userData?.pickRank;
        if (typeof r === "number") {
          const line = hit.object.userData?.evidenceLineNumber ?? null;
          onSelectRef.current(r, typeof line === "number" ? line : null);
          break;
        }
      }
    };
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    controls.enableDamping =
      !isFusedOnDemand(initialTier) &&
      !(
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      );

    const handles: SceneHandles = {
      scene,
      camera,
      renderer,
      controls,
      serverGroup,
      overlayGroup,
      contactShadow,
      overlaySvg: overlaySvgRef.current,
      canvasHost: host,
      worldAnchors: new Map<number, T.Vector3>(),
      npuSlots: [],
      slotTopY: [],
      activeAssetReady: false,
      defaultCamPos,
      defaultTarget,
      fittedBbox: null,
      requestRender,
    };
    handlesRef.current = handles;

    return () => {
      disposed = true;
      unsubTheme();
      themeObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      contactShadow.dispose();
      disposeObjectTree(serverGroup);
      disposeObjectTree(overlayGroup);
      releaseStudioEnvironment(renderer);
      renderer.dispose();
      handlesRef.current = null;
    };
  }, [hasActivated]);

  useEffect(() => {
    const handles = handlesRef.current;
    if (!hasActivated || !handles) return;
    let cancelled = false;
    const controller = new AbortController();

    handles.activeAssetReady = false;
    handles.fittedBbox = null;
    handles.npuSlots = [];
    handles.slotTopY = [];
    disposeObjectTree(handles.serverGroup);
    handles.serverGroup.clear();
    disposeObjectTree(handles.overlayGroup);
    handles.overlayGroup.clear();
    handles.requestRender();
    setAssetReady(null);

    const url = `${import.meta.env.BASE_URL}experiences/whole/assets/${hardwareModel}.glb`;
    void loadOwnedGlbScene(url, controller.signal)
      .then((loadedScene) => {
        if (!loadedScene) return;
        if (cancelled || handlesRef.current !== handles) {
          disposeObjectTree(loadedScene);
          return;
        }
        disposeObjectTree(handles.serverGroup);
        handles.serverGroup.clear();

        const root = loadedScene.children[0] ?? loadedScene;
        const parts: T.Object3D[] = [];
        root.traverse((obj) => {
          if (obj.userData?.kind) parts.push(obj);
        });

        for (const part of parts) {
          if (part.userData.kind === "lid" || part.userData.kind === "cooling") {
            part.visible = false;
            continue;
          }
          part.position.y += (Number(part.userData.explodeZ) || 0) * 0.36;
          part.position.z -= (Number(part.userData.explodeY) || 0) * 0.36;
        }

        root.updateMatrixWorld(true);
        const rootInv = new T.Matrix4().copy(root.matrixWorld).invert();
        const npuEntries = parts
          .filter((o) => o.userData.kind === "npu")
          .map((o) => {
            const m = o.name.match(/(?:npu|card)(\d+)$/i);
            return { part: o, idx: m ? Number(m[1]) : 999 };
          })
          .sort((a, b) => a.idx - b.idx);

        handles.slotTopY = npuEntries.map((e) => computePartLocalTopY(e.part));
        const optimizedGroup = optimizeStaticChassisTree(root);
        const keptMats = new Set<T.Material>();
        optimizedGroup.traverse((obj) => {
          const mat = (obj as T.Mesh).material;
          if (Array.isArray(mat)) {
            for (const m of mat) keptMats.add(m);
          } else if (mat) {
            keptMats.add(mat);
          }
        });
        loadedScene.traverse((obj) => {
          const mesh = obj as T.Mesh;
          if (!mesh.isMesh) return;
          if (!obj.visible || mesh.geometry) {
            // Hidden parts (lid/cooling) were excluded from optimizeStaticChassisTree; release unreferenced resources
            let vis = true;
            let cur: T.Object3D | null = mesh;
            while (cur) {
              if (!cur.visible) {
                vis = false;
                break;
              }
              cur = cur.parent;
            }
            if (!vis && mesh.geometry) mesh.geometry.dispose();
          }
          const mat = mesh.material;
          if (Array.isArray(mat)) {
            for (const m of mat) {
              if (!keptMats.has(m)) disposeMaterial(m);
            }
          } else if (mat && !keptMats.has(mat)) {
            disposeMaterial(mat);
          }
        });

        const slotAnchors = npuEntries.map((e) => {
          const anchor = new T.Group();
          const rel = new T.Matrix4().multiplyMatrices(rootInv, e.part.matrixWorld);
          rel.decompose(anchor.position, anchor.quaternion, anchor.scale);
          anchor.name = e.part.name;
          optimizedGroup.add(anchor);
          return anchor;
        });

        handles.serverGroup.add(optimizedGroup);
        handles.serverGroup.updateMatrixWorld(true);
        handles.npuSlots = slotAnchors;
        handles.activeAssetReady = true;
        handles.fittedBbox = null;
        const cur = latestOverlayRef.current;
        syncAndFitStageOverlay(handles, cur.frame, cur.selectedRank, false);
        handles.renderer.render(handles.scene, handles.camera);
        setAssetReady(hardwareModel);
      })
      .catch(() => {
        if (cancelled || handlesRef.current !== handles) return;
        handles.activeAssetReady = false;
        handles.fittedBbox = null;
        handles.npuSlots = [];
        handles.slotTopY = [];
        disposeObjectTree(handles.serverGroup);
        handles.serverGroup.clear();
        disposeObjectTree(handles.overlayGroup);
        handles.overlayGroup.clear();
        handles.requestRender();
        setAssetReady("error");
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [hasActivated, hardwareModel]);

  useEffect(() => {
    const handles = handlesRef.current;
    if (!handles || !handles.activeAssetReady || assetReady !== hardwareModel) return;
    syncAndFitStageOverlay(handles, frame, selectedRank, true);
  }, [frame, selectedRank, assetReady, hardwareModel]);

  const handleResetCamera = () => {
    const h = handlesRef.current;
    if (!h) return;
    h.camera.position.copy(h.defaultCamPos);
    h.controls.target.copy(h.defaultTarget);
    h.controls.update();
    h.requestRender();
  };

  const maxStep = Math.max(0, frame.stages.length - 1);

  return (
    <section
      ref={rootRef}
      className="wt-ts-3d-panel"
      data-testid="troubleshoot-3d-stage"
      data-hardware-model={frame.spec.hardwareModel}
      data-mapping-mode={frame.mappingMode}
      data-step-index={frame.activeStage.index}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-gpu-tier={gpuTier}
      data-scene-ready={
        webglUnavailable
          ? "webgl-fallback"
          : assetReady === frame.spec.hardwareModel
            ? "true"
            : assetReady === "error"
              ? "error"
              : "loading"
      }
    >
      <div className="wt-ts-pane-header wt-ts-3d-head">
        <div className="wt-ts-3d-head-left">
          <span className="wt-ts-pane-title">
            <span className="wt-dot is-signal" aria-hidden="true" />
            整机 3D 故障现场回放
          </span>
          <span className="wt-ts-3d-hw-tag">{frame.spec.hardwareDisplayName}</span>
          <span className="wt-ts-3d-mapping-note" title={frame.mappingNote}>
            {frame.mappingNote}
          </span>
        </div>
        <div className="wt-ts-3d-model-tabs" role="toolbar" aria-label="切换 3D 硬件机型">
          {TROUBLESHOOT_3D_CARD_OPTIONS.map((opt) => {
            const compactLabel =
              opt.cardId === "a2-64g"
                ? "A2 · 8×1"
                : opt.cardId === "a3-die64g"
                  ? "A3 · 8×2Die"
                  : opt.cardId === "310p-24g"
                    ? "3000 · 4×2"
                    : "950DT";
            return (
              <button
                key={opt.cardId}
                type="button"
                title={opt.shortLabel}
                aria-label={opt.shortLabel}
                className={`wt-ts-3d-model-btn${cardId === opt.cardId ? " is-active" : ""}`}
                data-testid={`troubleshoot-3d-model-${opt.cardId}`}
                onClick={() => handleSelectCardId(opt.cardId)}
              >
                {compactLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div className="wt-ts-3d-body">
        <div className="wt-ts-3d-viewport">
          <div ref={canvasHostRef} data-testid="troubleshoot-3d-canvas" className="wt-ts-3d-canvas-host" />
          <svg ref={overlaySvgRef} className="wt-ts-3d-overlay" aria-hidden="true" />
          {webglUnavailable ? (
            <div data-testid="troubleshoot-3d-webgl-fallback" className="wt-ts-3d-fallback">
              <strong>当前终端未启用 WebGL 3D 渲染</strong>
              <span>
                整机立体机箱视图已自动降级，下方多卡状态矩阵、故障因果时间轴与一键定位日志原行功能仍完整可用。
              </span>
            </div>
          ) : assetReady === "error" ? (
            <div data-testid="troubleshoot-3d-asset-error" role="status" className="wt-ts-3d-fallback">
              <strong>3D 机箱模型资源加载失败（{hardwareModel}.glb）</strong>
              <span>
                已清空上一机型残留几何体与拾取命中，避免误标槽位；下方多卡状态矩阵、故障时间轴与原行定位仍完整可用。
              </span>
            </div>
          ) : (
            <button
              type="button"
              className="wt-ts-micro-btn wt-ts-3d-reset-btn"
              data-testid="troubleshoot-3d-reset-view"
              disabled={assetReady !== hardwareModel}
              onClick={handleResetCamera}
            >
              复位视角
            </button>
          )}
        </div>

        <div className="wt-ts-3d-telemetry">
          <div className="wt-ts-3d-transport">
            <div data-testid="troubleshoot-3d-stage-caption" className="wt-ts-3d-caption">
              <span className="wt-ts-3d-step-badge">
                {frame.activeStage.index}/{maxStep}
              </span>
              <span className="wt-ts-3d-caption-title">{frame.activeStage.title}</span>
            </div>
            <div className="wt-ts-3d-transport-btns">
              <button
                type="button"
                className="wt-ts-micro-btn"
                data-testid="troubleshoot-3d-play-toggle"
                disabled={maxStep === 0}
                onClick={() => {
                  if (!playing && stepIndex >= maxStep) setStepIndex(0);
                  setPlaying((p) => !p);
                }}
              >
                {playing ? "暂停" : "播放"}
              </button>
              <button
                type="button"
                className="wt-ts-micro-btn"
                data-testid="troubleshoot-3d-prev"
                disabled={stepIndex <= 0}
                onClick={() => {
                  setPlaying(false);
                  setStepIndex((s) => Math.max(0, s - 1));
                }}
              >
                上一步
              </button>
              <button
                type="button"
                className="wt-ts-micro-btn"
                data-testid="troubleshoot-3d-next"
                disabled={stepIndex >= maxStep}
                onClick={() => {
                  setPlaying(false);
                  setStepIndex((s) => Math.min(maxStep, s + 1));
                }}
              >
                下一步
              </button>
              <button
                type="button"
                className="wt-ts-micro-btn"
                data-testid="troubleshoot-3d-replay"
                disabled={maxStep === 0 || assetReady === "loading"}
                onClick={() => {
                  setStepIndex(0);
                  setPlaying(true);
                }}
              >
                重播
              </button>
              <input
                type="range"
                aria-label="故障时间线进度"
                data-testid="troubleshoot-3d-slider"
                min={0}
                max={maxStep}
                value={stepIndex}
                onChange={(e) => {
                  setPlaying(false);
                  setStepIndex(Number(e.target.value));
                }}
                className="wt-ts-3d-slider"
              />
            </div>
          </div>

          <details className="wt-ts-3d-slots-details" data-testid="troubleshoot-3d-slots-drawer">
            <summary className="wt-ts-drawer-summary">
              <span>展开 {frame.rankUnits.length} 槽位状态矩阵与图例 ▾</span>
              <span className="wt-ts-engine-readout">点击 3D 卡体也可联动定位</span>
            </summary>
            <div className="wt-ts-3d-slots-body">
              <div className="wt-ts-3d-slot-grid">
                {frame.rankUnits.map((u: DerivedRankUnitState) => {
                  const pal = STATE_PALETTE[u.state];
                  const isUnmappedSlot = frame.mappingMode === "logical-only" || u.logicalRank === null;
                  const pickLogicalRank = isUnmappedSlot ? null : u.logicalRank;
                  const isSel =
                    !isUnmappedSlot &&
                    ((pickLogicalRank !== null && selectedRank === pickLogicalRank) ||
                      frame.activeStage.focusRank === u.rank);
                  return (
                    <button
                      key={u.rank}
                      type="button"
                      disabled={isUnmappedSlot}
                      aria-disabled={isUnmappedSlot}
                      data-testid={`troubleshoot-3d-slot-${u.rank}`}
                      data-slot-state={u.state}
                      data-fault-mechanism={u.faultMechanism}
                      onClick={() => {
                        if (!isUnmappedSlot && pickLogicalRank !== null) {
                          onSelectEvidence(pickLogicalRank, u.evidenceLineNumber);
                        }
                      }}
                      className={`wt-ts-3d-slot-btn${isSel ? " is-selected" : ""}`}
                      style={{
                        background: pal.badgeBg,
                        color: pal.badgeText,
                        boxShadow: isSel
                          ? "inset 0 0 0 1.5px var(--color-ink)"
                          : u.state === "root-cause"
                            ? "inset 2.5px 0 0 var(--color-accent)"
                            : u.state === "confirmed-cascade"
                              ? "inset 2.5px 0 0 var(--color-comm)"
                              : undefined,
                        cursor: isUnmappedSlot ? "default" : "pointer",
                      }}
                    >
                      <div className="wt-ts-3d-slot-label">{u.label}</div>
                      <div className="wt-ts-3d-slot-status">{u.statusLabel}</div>
                    </button>
                  );
                })}
              </div>

              <div className="wt-ts-3d-legend">
                <span>
                  <strong style={{ color: "var(--color-accent)" }}>■</strong> 首错真凶卡
                </span>
                <span>
                  <strong style={{ color: "var(--color-comm)" }}>■</strong> 次生等待超时
                </span>
                <span>
                  <strong style={{ color: "var(--color-weight)" }}>■</strong> 待核超时 / 建链拒连
                </span>
                <span>
                  <strong style={{ color: "var(--color-token)" }}>■</strong> 参与运行
                </span>
                <span>
                  <strong style={{ color: "var(--color-ink-muted)" }}>□</strong> 未参与 / 可见待命
                </span>
                <span>
                  <strong style={{ color: "var(--color-accent)" }}>✕</strong> RoCE 物理端口断链
                </span>
                <span>
                  <strong style={{ color: "var(--color-danger)" }}>◎</strong> 网卡绑定 / 路由异常
                </span>
                <span>
                  <strong style={{ color: "var(--color-weight)" }}>◆</strong> 传输/Ranktable
                  初始化异常（EI0004 / EI0009 / EJ0001）
                </span>
                <span>
                  <strong style={{ color: "var(--color-comm)" }}>⌒</strong> 示意等待依赖
                </span>
              </div>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
