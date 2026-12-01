// Three.js WebGL 3D stage & continuous-handoff pedagogical player for Qwen3-8B and Qwen3-30B-A3B.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ACCENTS, PAGE, PALETTES, arrowColor, mix } from '../../glm-flow/master/flow-colors.js';
import { makeFlowLook } from '../../glm-flow/master/flow-look.js';
import { makeView } from '../../glm-flow/master/truth-view.js';
import { layoutQwenLayer, layoutQwenModel, ptWorld, toWorld } from './qwen-layout.js';
import { QWEN_MODELS, QWEN_SEGMENTS, QWEN_TOKENS, getQwenVariant, segComp } from './qwen-spec.js';
import { getStepLens } from './qwen-trace.js';

const PAGE_COL = new THREE.Color(PAGE);
const DEFAULT_DIR = new THREE.Vector3(0.32, 0.24, 0.92).normalize();
const SVGNS = 'http://www.w3.org/2000/svg';
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOut = (v) => {
  const x = clamp01(v);
  return x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2;
};

function buildSceneData(mode, variant) {
  if (mode === 'layer') {
    const raw = layoutQwenLayer(variant);
    const blocks = raw.blocks.map(toWorld);
    const arrows = raw.arrows.map((a) => ({ ...a, pts: a.pts.map(ptWorld) }));
    const B = Object.fromEntries(blocks.map((b) => [b.id, b]));
    const boxOf = (list) => ({
      x0: Math.min(...list.map((b) => b.x0)),
      x1: Math.max(...list.map((b) => b.x1)),
      y0: Math.min(...list.map((b) => b.y0)),
      y1: Math.max(...list.map((b) => b.y1)),
      z0: Math.min(...list.map((b) => b.z0)),
      z1: Math.max(...list.map((b) => b.z1)),
    });
    const bounds = boxOf(blocks);
    return {
      blocks,
      arrows,
      B,
      bounds,
      stackIds: [],
      variant: raw.variant,
      spec: raw.spec,
      groupBoxes: {
        whole: bounds,
        attn: boxOf(blocks.filter((b) => b.group === 'attn')),
        ffn: boxOf(blocks.filter((b) => b.group === 'ffn')),
      },
    };
  }
  return layoutQwenModel(variant);
}

// Non-occluding anchor map so structural labels sit in clean margin corridors, never across neighboring 3D blocks
function labelSpecFor(b, mode) {
  const cx = (b.x0 + b.x1) * 0.5;
  const cy = (b.y0 + b.y1) * 0.5;
  if (b.id === 'token_ids') return { x: b.x0 - 3.2, y: cy, z: 0.4, cls: 'rr' };
  if (b.id === 'W_embed') return { x: b.x0 - 3.2, y: cy, z: 0.4, cls: 'rr' };
  if (b.id === 'embed_out') return { x: cx, y: b.y0 - 2.6, z: 0.4, cls: 'b' };
  if (b.id === 'layer_stack') return { x: cx, y: b.y1 + 3.2, z: 0.4, cls: 't' };
  if (b.id === 'W_lm_head') return { x: cx, y: b.y0 - 3.0, z: 0.4, cls: 'b' };
  if (b.id === 'final_norm' || b.id === 'logits' || b.id === 'probs_next') {
    return { x: b.x1 + 3.6, y: cy, z: 0.4, cls: 'r' };
  }
  if (b.id === 'residual_in' || b.id === 'residual_mid' || b.id === 'residual_out') {
    return { x: b.x1 + 3.4, y: cy, z: 0.4, cls: 'r' };
  }
  if (b.id === 'q_norm' || b.id === 'k_norm') {
    return { x: cx, y: b.y0 - 2.2, z: 0.4, cls: 'b' };
  }
  if (b.id === 'Q' || b.id === 'Q_norm') {
    return { x: cx, y: b.y1 + 2.8, z: b.z0 * 0.35, cls: 't' };
  }
  if (b.id === 'K' || b.id === 'K_norm') {
    return { x: cx, y: b.y1 + 2.4, z: b.z0 * 0.35, cls: 't' };
  }
  if (b.id === 'Q_rope' || b.id === 'K_rope') {
    return { x: mode === 'layer' ? b.x1 + 3.2 : cx, y: mode === 'layer' ? cy : b.y1 + 2.8, z: 0.4, cls: mode === 'layer' ? 'r' : 't' };
  }
  return { x: b.x0 - 3.2, y: cy, z: 0.4, cls: 'rr' };
}

export function mountQwenStage({ host, mode = 'model', variant: rawVariant = '8b', onVariantChange, onFirstFrame }) {
  const variant = getQwenVariant(rawVariant);
  const spec = QWEN_MODELS[variant];
  const data = buildSceneData(mode, variant);
  host.innerHTML = '';

  const rect0 = host.getBoundingClientRect();
  let W = Math.max(320, Math.round(rect0.width || window.innerWidth));
  let H = Math.max(260, Math.round(rect0.height || window.innerHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  renderer.setClearColor(PAGE, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, W / H, 0.5, 4500);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.85;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.minDistance = 24;
  controls.maxDistance = 1600;

  const look = makeFlowLook({ px: dpr, pal: 'user', minPx: 1.5, viewH: H, slabs: 'gap', lines: 'band', prism: true });
  const batchMeshes = look.addBlockBatch(scene, data.blocks);
  const P = PALETTES.user;

  const arrowMidZ = (a) => {
    const ends = [data.B[a.from], data.B[a.to]].filter(Boolean);
    if (!ends.length) return -1.4;
    return -Math.min(2.0, ...ends.map((b) => (b.z1 - b.z0) * 0.45));
  };
  const arrowDefs = data.arrows.map((a) => ({
    pts: a.pts,
    color: arrowColor(P[a.comp]?.[0] || P.resid[0], a.comp),
    w: a.w || 2.1,
    z: arrowMidZ(a),
    head: a.head !== false,
    r: 2.2,
    meta: { from: a.from, to: a.to, comp: a.comp, pts: a.pts, z: arrowMidZ(a) },
  }));
  const arrowBatch = look.addArrowBatch(scene, arrowDefs);
  const arrowLookup = new Map();
  for (const def of arrowDefs) {
    arrowLookup.set(`${def.meta.from}->${def.meta.to}`, def.meta);
  }

  const view = makeView({ host, W, H, camera, controls });

  const modeLabel = mode === 'layer' ? '单层结构 (L00)' : mode === 'play' ? '计算演示舞台' : '整模型三维结构';
  view.title(`<b>${spec.name}</b> · ${modeLabel}`, spec.tagline);

  const viewsEl = document.createElement('div');
  viewsEl.id = 'views';
  const camBtns = mode === 'layer'
    ? `<button type="button" class="vbtn on" data-cam="whole">整层</button><button type="button" class="vbtn" data-cam="attn">注意力</button><button type="button" class="vbtn" data-cam="ffn">前馈</button><button type="button" class="vbtn" data-cam="reset">复位视角</button>`
    : `<button type="button" class="vbtn on" data-cam="whole">整模型</button><button type="button" class="vbtn" data-cam="attn">L00 注意力</button><button type="button" class="vbtn" data-cam="ffn">L00 前馈</button><button type="button" class="vbtn" data-cam="reset">复位视角</button>`;
  viewsEl.innerHTML = `
    <div>
      <button type="button" class="vbtn ${variant === '8b' ? 'on' : ''}" data-variant="8b">8B Dense</button>
      <button type="button" class="vbtn ${variant === '30b-a3b' ? 'on' : ''}" data-variant="30b-a3b">30B-A3B MoE</button>
    </div>
    <div>${camBtns}</div>
  `;
  host.append(viewsEl);

  const legendEl = document.createElement('div');
  legendEl.id = 'legend';
  const legItems = spec.ffnKind === 'moe'
    ? [['embed', '词表/LM Head'], ['resid', '单路残差'], ['norm', 'RMSNorm/QK-Norm'], ['attn', 'GQA 8:1/RoPE/KV'], ['router', '128选8 Softmax路由'], ['expert', '激活专家(0共享)']]
    : [['embed', '词表/LM Head'], ['resid', '单路残差'], ['norm', 'RMSNorm/QK-Norm'], ['attn', 'GQA 4:1/RoPE/KV'], ['dense', 'SwiGLU 稠密前馈']];
  legendEl.innerHTML =
    `<h1>${spec.name}</h1><span class="leg-rule">1 词 1 列 · 同色深浅区分激活与权重 · ⋯ 表示缩绘省略</span>` +
    legItems.map(([k, n]) => `<span class="k" style="background:linear-gradient(135deg,${P[k][0]} 52%,${P[k][1]} 52%)"></span>${n}`).join('') +
    ` <span style="margin-left:10px;color:#52605a">KV Cache: ${spec.kvKiBPerTokenTotal} KiB/词</span>`;
  host.append(legendEl);

  // 3D HTML labels + elision markers (⋯)
  const MAJOR_IDS = mode === 'layer'
    ? new Set(['residual_in', 'x_attn', 'Q', 'kv_cache', 'residual_mid', 'h_ffn', 'W_moe_gu', 'residual_out'])
    : new Set(['token_ids', 'W_embed', 'Q', 'kv_cache', 'h_ffn', 'W_moe_gu', 'layer_stack', 'final_norm', 'W_lm_head', 'probs_next']);
  const DETAIL_IDS = new Set([
    'token_ids', 'W_embed', 'embed_out', 'residual_in', 'gamma_attn', 'x_attn',
    'W_q', 'Q', 'q_norm', 'Q_norm', 'Q_rope', 'W_k', 'K', 'k_norm', 'K_norm', 'K_rope', 'W_v', 'V',
    'kv_cache', 'attn_scores', 'attn_pv', 'W_o', 'attn_out', 'residual_mid',
    'gamma_ffn', 'x_ffn', 'W_gate', 'W_up', 'gate_ffn', 'up_ffn', 'h_ffn', 'W_down',
    'W_router', 'router_logits', 'topk_idx', 'topk_prob', 'W_moe_gu', 'moe_gu', 'moe_h', 'W_moe_down',
    'ffn_out', 'residual_out', 'layer_stack', 'final_norm', 'W_lm_head', 'logits', 'probs_next',
  ]);

  const labelEntries = [];
  const elidedEntries = [];
  for (const b of data.blocks) {
    if (b.elided) {
      const shortTag = b.elided.includes('151,936')
        ? '151,936词'
        : b.elided.includes('24/128')
          ? '24/128片'
          : '省略层';
      const ep = view.V((b.x0 + b.x1) * 0.5, (b.y0 + b.y1) * 0.5, 0.6);
      const eel = view.label(`<span class="elide-pill" title="${b.elided}">⋯ <i>${shortTag}</i></span>`, ep, 'c trunc', true);
      elidedEntries.push({ id: b.id, group: b.group, el: eel });
    }
    if (b.id.startsWith('layer_stack_') || !DETAIL_IDS.has(b.id)) continue;
    const sp = labelSpecFor(b, mode);
    const hintHtml = b.dimHint ? `<em class="dim-hint">${b.dimHint}</em>` : '';
    const el = view.label(`<b>${b.label}</b> <i>${b.shapeText}</i>${hintHtml}`, view.V(sp.x, sp.y, sp.z), sp.cls, true);
    labelEntries.push({ id: b.id, group: b.group, major: MAJOR_IDS.has(b.id), el });
  }

  // Stage-anchored overlay: haloed SVG port-to-port connectors, gliding numerical chips, target reticle, & role callouts
  const overlayEl = document.createElement('div');
  overlayEl.className = 'q-overlay';
  const svgEl = document.createElementNS(SVGNS, 'svg');
  svgEl.setAttribute('class', 'q-lines');
  const markerDefs = Object.entries(ACCENTS)
    .map(
      ([k, col]) =>
        `<marker id="qarr-${k}" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="6.4" markerHeight="6.4" orient="auto"><path d="M1.2 1.6 L8.8 5 L1.2 8.4 L2.7 5 Z" fill="${col}" stroke="rgba(252,252,250,.94)" stroke-width="1.1" stroke-linejoin="round" paint-order="stroke"/></marker>`,
    )
    .join('');
  svgEl.innerHTML = `<defs>${markerDefs}</defs>`;
  const haloGrp = document.createElementNS(SVGNS, 'g');
  const lineGrp = document.createElementNS(SVGNS, 'g');
  svgEl.append(haloGrp, lineGrp);
  overlayEl.append(svgEl);

  const MAX_HANDOFFS = 4;
  const handoffNodes = Array.from({ length: MAX_HANDOFFS }, () => {
    const halo = document.createElementNS(SVGNS, 'path');
    halo.setAttribute('class', 'q-halo');
    haloGrp.append(halo);
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('class', 'q-conn');
    lineGrp.append(path);
    const chip = document.createElement('div');
    chip.className = 'q-chip';
    chip.hidden = true;
    overlayEl.append(chip);
    const reticle = document.createElement('div');
    reticle.className = 'q-reticle';
    reticle.hidden = true;
    reticle.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.6 5.4V1.6H5.4M10.6 1.6H14.4V5.4M14.4 10.6V14.4H10.6M5.4 14.4H1.6V10.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    overlayEl.append(reticle);
    return { halo, path, chip, reticle };
  });

  const MAX_CALLOUTS = 3;
  const calloutNodes = Array.from({ length: MAX_CALLOUTS }, () => {
    const el = document.createElement('div');
    el.className = 'q-callout';
    el.hidden = true;
    overlayEl.append(el);
    return el;
  });

  const colWordNodes = QWEN_TOKENS.map((t, i) => {
    const el = document.createElement('div');
    el.className = 'q-col-tok';
    el.innerHTML = `<b>${t.text}</b><i>#${t.id}</i>`;
    el.dataset.ti = String(i);
    el.hidden = true;
    overlayEl.append(el);
    return el;
  });
  host.append(overlayEl);

  // Token badges strip at bottom-left
  const tokStrip = document.createElement('div');
  tokStrip.id = 'tok-strip';
  tokStrip.className = 'tok-strip';
  tokStrip.innerHTML = QWEN_TOKENS.map((t, i) => `<span class="tok-badge" data-ti="${i}">${t.text}<i>#${t.id}</i></span>`).join('');
  host.append(tokStrip);

  // Computation Lens (#dotcard & #dotpill)
  const dotcard = document.createElement('div');
  dotcard.id = 'dotcard';
  dotcard.className = 'dot-card';
  dotcard.hidden = true;
  const dotpill = document.createElement('div');
  dotpill.id = 'dotpill';
  dotpill.className = 'dot-pill';
  dotpill.hidden = true;
  host.append(dotcard, dotpill);

  // WebGL context lost gentle recovery banner
  const lostEl = document.createElement('div');
  lostEl.id = 'webgl-lost';
  lostEl.hidden = true;
  lostEl.innerHTML = `<div class="lost-box"><b>WebGL 渲染上下文暂时中断</b><p>浏览器回收了显卡资源，可点击下方按钮恢复三维舞台。</p><button type="button" class="btn primary" id="reload-stage">重新加载舞台</button></div>`;
  host.append(lostEl);
  const onLost = (ev) => { ev.preventDefault(); lostEl.hidden = false; };
  renderer.domElement.addEventListener('webglcontextlost', onLost, false);
  lostEl.querySelector('#reload-stage').addEventListener('click', () => location.reload());

  // Precompute cumulative segment write ownership so completed earlier results stay computed & future ones stay blueprint slots
  const segOrderByBlock = new Map();
  for (const s of QWEN_SEGMENTS) {
    for (const wid of s.writeIds || []) {
      if (!segOrderByBlock.has(wid)) segOrderByBlock.set(wid, s.n);
      if (wid === 'topk_prob' && !segOrderByBlock.has('topk_idx')) segOrderByBlock.set('topk_idx', s.n);
      if (wid === 'layer_stack') {
        for (const sid of data.stackIds) segOrderByBlock.set(sid, s.n);
      }
    }
  }

  let dirty = true;
  let rafId = 0;
  let disposed = false;
  let firstFrameFired = false;
  let activeCamKey = 'whole';
  let lastSegN = -1;
  let lastBeatIdx = -1;
  let curSegRef = null;
  let curBeatRef = 0;
  let curFracRef = 0;
  let activeFocusBox = null;

  const _projV = new THREE.Vector3();
  const _camV = new THREE.Vector3();
  function project3D(x, y, z = 0) {
    _camV.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    if (_camV.z >= -camera.near) return [0, 0, false];
    _projV.set(x, y, z).project(camera);
    const sx = (_projV.x + 1) * 0.5 * W;
    const sy = (1 - _projV.y) * 0.5 * H;
    const ok = sx > 6 && sx < W - 6 && sy > 6 && sy < H - 6;
    return [sx, sy, ok];
  }

  function blockPort3D(b, { col = null, row = null, side = 'center' } = {}) {
    let x = (b.x0 + b.x1) * 0.5;
    let y = (b.y0 + b.y1) * 0.5;
    if (col !== null && b.orient === 'col' && b.div[0] === 6) {
      x = b.x0 + ((col + 0.5) / 6) * (b.x1 - b.x0);
    }
    if (row !== null && b.orient === 'row' && b.div[1] === 6) {
      y = b.y1 - ((row + 0.5) / 6) * (b.y1 - b.y0);
    }
    if (side === 'r') x = b.x1 + 2.4;
    else if (side === 'l') x = b.x0 - 2.4;
    else if (side === 't') y = b.y1 + 2.4;
    else if (side === 'b') y = b.y0 - 2.4;
    return [x, y, 0.25];
  }

  function smoothScreenPath(pts) {
    if (pts.length < 2) return { d: '', dense: pts };
    if (pts.length === 2) {
      const [[ax, ay], [bx, by]] = pts;
      const dense = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        dense.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
      }
      return { d: `M${ax.toFixed(1)} ${ay.toFixed(1)} L${bx.toFixed(1)} ${by.toFixed(1)}`, dense };
    }
    const dense = [pts[0]];
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const dx1 = x1 - x0, dy1 = y1 - y0, L1 = Math.hypot(dx1, dy1) || 1;
      const dx2 = x2 - x1, dy2 = y2 - y1, L2 = Math.hypot(dx2, dy2) || 1;
      const rc = Math.min(10, L1 * 0.42, L2 * 0.42);
      const ax = x1 - (dx1 / L1) * rc, ay = y1 - (dy1 / L1) * rc;
      const bx = x1 + (dx2 / L2) * rc, by = y1 + (dy2 / L2) * rc;
      d += ` L${ax.toFixed(1)} ${ay.toFixed(1)} Q${x1.toFixed(1)} ${y1.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
      dense.push([ax, ay], [x1, y1], [bx, by]);
    }
    const last = pts[pts.length - 1];
    d += ` L${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    dense.push(last);
    return { d, dense };
  }

  function sliceDensePolyline(dense, frac) {
    if (dense.length < 2 || frac <= 0.02) return { d: '', tip: dense[0] || [0, 0], totalLen: 0 };
    const cum = [0];
    let total = 0;
    for (let i = 1; i < dense.length; i++) {
      total += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
      cum.push(total);
    }
    if (total < 2) return { d: '', tip: dense[0], totalLen: 0 };
    const target = total * clamp01(frac);
    let d = `M${dense[0][0].toFixed(1)} ${dense[0][1].toFixed(1)}`;
    let tip = dense[dense.length - 1];
    for (let i = 1; i < dense.length; i++) {
      if (cum[i] >= target) {
        const segLen = Math.max(1e-5, cum[i] - cum[i - 1]);
        const t = (target - cum[i - 1]) / segLen;
        const tx = dense[i - 1][0] + (dense[i][0] - dense[i - 1][0]) * t;
        const ty = dense[i - 1][1] + (dense[i][1] - dense[i - 1][1]) * t;
        d += ` L${tx.toFixed(1)} ${ty.toFixed(1)}`;
        tip = [tx, ty];
        return { d, tip, totalLen: total, cum };
      }
      d += ` L${dense[i][0].toFixed(1)} ${dense[i][1].toFixed(1)}`;
    }
    return { d, tip, totalLen: total, cum };
  }

  function pointAtFraction(dense, cum, total, frac) {
    if (!dense.length) return [0, 0];
    const s = total * clamp01(frac);
    for (let i = 1; i < dense.length; i++) {
      if (cum[i] >= s) {
        const segLen = Math.max(1e-5, cum[i] - cum[i - 1]);
        const t = (s - cum[i - 1]) / segLen;
        return [
          dense[i - 1][0] + (dense[i][0] - dense[i - 1][0]) * t,
          dense[i - 1][1] + (dense[i][1] - dense[i - 1][1]) * t,
        ];
      }
    }
    return dense[dense.length - 1];
  }

  function hideStageOverlays() {
    for (const h of handoffNodes) {
      h.halo.style.display = 'none';
      h.path.style.display = 'none';
      h.chip.hidden = true;
      h.reticle.hidden = true;
    }
    for (const c of calloutNodes) c.hidden = true;
    for (const w of colWordNodes) w.hidden = true;
  }

  function scheduleFrame() {
    if (disposed || rafId || document.hidden) return;
    rafId = requestAnimationFrame(frame);
  }

  function writeGroupsFor(seg) {
    if (seg.n === 4) return [['Q'], ['K', 'V']];
    if (seg.n === 5) return [['Q_norm'], ['K_norm']];
    if (seg.n === 10) return [['attn_out'], ['residual_mid']];
    if (seg.n === 12) {
      return variant === '30b-a3b'
        ? [['router_logits', 'topk_idx', 'topk_prob'], ['moe_gu', 'moe_h'], ['ffn_out']]
        : [['gate_ffn', 'up_ffn'], ['h_ffn'], ['ffn_out']];
    }
    return null;
  }

  function syncLabelVisibility(keepSet = null) {
    const majorOnly = lastSegN < 0 && activeCamKey === 'whole';
    for (let i = 0; i < labelEntries.length; i++) {
      const e = labelEntries[i];
      const show = keepSet ? keepSet.has(e.id) : majorOnly ? e.major : e.group === activeCamKey;
      e.el.classList.toggle('seg', Boolean(keepSet && show));
      e.el.classList.toggle('off', !show);
    }
    for (let i = 0; i < elidedEntries.length; i++) {
      const e = elidedEntries[i];
      const show = keepSet ? keepSet.has(e.id) : majorOnly ? true : e.group === activeCamKey;
      e.el.classList.toggle('seg', Boolean(keepSet && show));
      e.el.classList.toggle('off', !show);
    }
  }

  function fitBox(box, zoom = 0.94, shift = [0, 0]) {
    view.fit(box, DEFAULT_DIR, 0.9, shift, false, zoom);
    dirty = true;
    scheduleFrame();
  }

  function setCamPreset(key) {
    activeCamKey = key === 'reset' ? 'whole' : key;
    const box = data.groupBoxes[activeCamKey] || data.bounds;
    fitBox(box, activeCamKey === 'whole' ? 0.94 : 0.88, [0, 0]);
    viewsEl.querySelectorAll('button[data-cam]').forEach((b) => {
      b.classList.toggle('on', b.dataset.cam === activeCamKey);
    });
    if (lastSegN < 0) syncLabelVisibility(null);
  }

  function showWhole() {
    lastSegN = -1;
    lastBeatIdx = -1;
    curSegRef = null;
    activeFocusBox = null;
    for (const b of data.blocks) {
      look.dimOne(b.id, 0);
      look.setRecv(b.id, 0);
      look.focus(b.id, null, 0);
      look.grow(b.id, null, 1, 0);
    }
    arrowBatch.syncDim(() => true, PAGE_COL, 0);
    hideStageOverlays();
    dotcard.hidden = true;
    dotpill.hidden = true;
    host.classList.remove('inseg');
    tokStrip.classList.remove('is-focus');
    tokStrip.querySelectorAll('.tok-badge').forEach((el) => el.classList.remove('active'));
    setCamPreset('whole');
    syncLabelVisibility(null);
    dirty = true;
    scheduleFrame();
  }

  function applyBlockWriteProgress(b, prog) {
    const axis = b.orient === 'row' ? 1 : 0;
    const isStack = b.headGap > 0 && b.alt === 'z' && b.div[2] > 1;
    if (prog <= 0.001) {
      look.setRecv(b.id, 1);
      look.grow(b.id, 0, 0, axis);
    } else if (prog >= 0.999) {
      look.setRecv(b.id, 0);
      look.grow(b.id, null, 1, axis);
    } else {
      look.setRecv(b.id, 1);
      if (isStack) {
        const c = prog * b.div[2];
        const k = Math.min(b.div[2] - 1, Math.floor(c));
        look.grow(b.id, k, Math.max(0.02, c - k), axis);
      } else {
        look.grow(b.id, 0, prog, axis);
      }
    }
  }

  function focusSegment(seg, beatIdx = 0, beatFrac = 1) {
    if (!seg) return showWhole();
    const segChanged = seg.n !== lastSegN;
    lastSegN = seg.n;
    lastBeatIdx = beatIdx;
    curSegRef = seg;
    curBeatRef = beatIdx;
    curFracRef = clamp01(beatFrac);
    host.classList.add('inseg');

    const keep = new Set(seg.focusIds);
    const writes = new Set(seg.writeIds || []);
    const reads = new Set(seg.readIds || []);
    const recvs = new Set(seg.recvIds || []);
    for (const rId of recvs) keep.add(rId);
    if (keep.has('topk_prob')) keep.add('topk_idx');
    if (writes.has('topk_prob')) writes.add('topk_idx');
    if (keep.has('layer_stack')) {
      for (const sid of data.stackIds) {
        keep.add(sid);
        if (writes.has('layer_stack')) writes.add(sid);
      }
    }
    syncLabelVisibility(keep);

    const lens = getStepLens(seg.n, beatIdx, curFracRef, spec);
    const focusCol = lens.focusWord ?? 5;
    const groups = writeGroupsFor(seg);
    const nBeats = Math.max(1, seg.beats.length);
    const segProg = (beatIdx + curFracRef) / nBeats;

    for (const b of data.blocks) {
      // Only blocks existing in current variant are in data.blocks
      const hit = keep.has(b.id);
      const ownerSeg = segOrderByBlock.get(b.id) || 0;
      const axis = b.orient === 'row' ? 1 : 0;

      look.dimOne(b.id, hit ? 0 : 0.80);

      // Highlight the active column/row slice on read source tensors during active beats
      if (reads.has(b.id) && b.kind === 'data' && beatIdx < nBeats - 1) {
        const box = b.orient === 'row'
          ? [[0, focusCol, 0], [1e9, focusCol + 1, 1e9]]
          : [[focusCol, 0, 0], [focusCol + 1, 1e9, 1e9]];
        look.focus(b.id, box, 0.22);
      } else {
        look.focus(b.id, null, 0);
      }

      if (recvs.has(b.id) && !writes.has(b.id)) {
        look.setRecv(b.id, 1);
        look.grow(b.id, 0, 0, axis);
        continue;
      }
      if (!writes.has(b.id)) {
        look.setRecv(b.id, 0);
        if (ownerSeg > seg.n) look.grow(b.id, 0, 0, axis);
        else look.grow(b.id, null, 1, axis);
        continue;
      }

      // Segment 14: sweep sequentially down homogeneous layer stack slabs
      if (seg.n === 14 && data.stackIds.length > 0) {
        const sIdx = data.stackIds.indexOf(b.id);
        if (sIdx >= 0) {
          const sweep = clamp01((segProg - 0.18) / 0.68) * data.stackIds.length - sIdx;
          applyBlockWriteProgress(b, clamp01(sweep));
          continue;
        }
      }

      // Continuous handoff timing:
      // 1) Highlight empty receiving slot first; 2) Land incoming slice; 3) Grow tensor AFTER slice lands; 4) Hold completed result!
      if (groups) {
        const gi = groups.findIndex((g) => g.includes(b.id));
        if (gi >= 0 && gi < beatIdx) {
          applyBlockWriteProgress(b, 1);
        } else if (gi > beatIdx) {
          look.setRecv(b.id, 0);
          look.grow(b.id, 0, 0, axis);
        } else {
          // Active group beat: 0..0.34 slot waiting while slice flies -> 0.34..0.92 grow -> 0.92..1.0 settled
          const gProg = curFracRef < 0.34 ? 0 : curFracRef < 0.92 ? (curFracRef - 0.34) / 0.58 : 1;
          applyBlockWriteProgress(b, gProg);
        }
      } else if (nBeats >= 3) {
        if (beatIdx === 0) {
          // Beat 0: receiving slot lit & waiting, source slice highlighted
          applyBlockWriteProgress(b, 0);
        } else if (beatIdx < nBeats - 1) {
          // Beat 1: 0..0.38 incoming slice lands first -> 0.38..1.0 tensor computes & grows
          const wProg = curFracRef < 0.38 ? 0 : (curFracRef - 0.38) / 0.62;
          applyBlockWriteProgress(b, wProg);
        } else {
          // Final beat: result settled & retained in place
          applyBlockWriteProgress(b, 1);
        }
      } else {
        const wProg = segProg < 0.28 ? 0 : segProg < 0.90 ? (segProg - 0.28) / 0.62 : 1;
        applyBlockWriteProgress(b, wProg);
      }
    }

    // Strict && arrow dimming: only arrows whose BOTH endpoints are active in this step stay opaque!
    arrowBatch.syncDim((it) => keep.has(it.from) && keep.has(it.to), PAGE_COL, 0.85);

    if (segChanged) {
      const camIds = new Set(seg.cameraIds || seg.focusIds);
      if (camIds.has('topk_prob')) camIds.add('topk_idx');
      if (camIds.has('layer_stack')) for (const sid of data.stackIds) camIds.add(sid);
      const camBlocks = data.blocks.filter((b) => camIds.has(b.id));
      if (camBlocks.length > 0) {
        activeFocusBox = {
          x0: Math.min(...camBlocks.map((b) => b.x0)) - 12,
          x1: Math.max(...camBlocks.map((b) => b.x1)) + 12,
          y0: Math.min(...camBlocks.map((b) => b.y0)) - 10,
          y1: Math.max(...camBlocks.map((b) => b.y1)) + 10,
          z0: Math.min(...camBlocks.map((b) => b.z0)) - 4,
          z1: 2,
        };
        const shift = W >= 740 ? [0.19, -0.04] : [0, 0.08];
        fitBox(activeFocusBox, W >= 740 ? 0.82 : 0.80, shift);
      }
    }

    const curComp = segComp(seg, variant);
    const compAccent = ACCENTS[curComp] || '#286151';
    const flows = variant === '30b-a3b' ? seg.flow30b : seg.flow8b;
    const beat = seg.beats[beatIdx] || seg.beats[0];
    dotcard.style.setProperty('--dot-accent', compAccent);
    dotcard.innerHTML = `
      <div class="dot-tag">第 ${String(seg.n).padStart(2, '0')} 步 · ${seg.title}</div>
      <div class="dot-shape"><i>张量流</i><b>${flows.join(' → ')}</b></div>
      <div class="dot-shape"><i>维度含义</i>${lens.shapeExplain}</div>
      <div class="dot-shape"><i>当前动作</i>${beat ? beat.text : seg.summary}</div>
      <div class="dot-calc">${lens.calcHtml}</div>
    `;
    dotcard.hidden = false;
    dotpill.innerHTML = `<div class="dot-formula">${seg.formula(spec)}</div>`;
    dotpill.hidden = false;

    tokStrip.classList.toggle('is-focus', seg.n === 1);
    tokStrip.querySelectorAll('.tok-badge').forEach((el, idx) => {
      el.classList.toggle('active', seg.n === 1 ? idx <= focusCol : idx === focusCol);
    });
    dirty = true;
    scheduleFrame();
  }

  function deoverlapElidedLabels() {
    const pad = 5;
    const primary = [];
    const elidedMap = new Map();
    for (const l of view.labels || []) {
      if (!l.vis || !l.rect) continue;
      if (l.el.classList.contains('trunc')) {
        elidedMap.set(l.el, l);
      } else {
        primary.push(l.rect);
      }
    }
    const keptElided = [];
    for (const e of elidedEntries) {
      const l = elidedMap.get(e.el);
      if (!l || !l.vis || !l.rect) continue;
      const r = l.rect;
      const hitRect = (p) =>
        r.left - pad < p.right &&
        p.left < r.right + pad &&
        r.top - pad < p.bottom &&
        p.top < r.bottom + pad;
      if (primary.some(hitRect) || keptElided.some(hitRect)) {
        l.vis = false;
        l.rect = null;
        e.el.style.display = 'none';
      } else {
        keptElided.push(r);
      }
    }
  }

  function renderStageHandoffsAndCallouts() {
    hideStageOverlays();
    if (!curSegRef) return;
    const seg = curSegRef;
    const beatIdx = curBeatRef;
    const frac = curFracRef;
    const nBeats = Math.max(1, seg.beats.length);
    const lens = getStepLens(seg.n, beatIdx, frac, spec);
    const hr = host.getBoundingClientRect();

    const uiBoxes = ['title', 'views', 'legend', 'dotcard', 'dotpill']
      .map((id) => document.getElementById(id))
      .concat([tokStrip])
      .filter((u) => u && !u.hidden && u.offsetHeight > 0 && getComputedStyle(u).display !== 'none')
      .map((u) => {
        const r = u.getBoundingClientRect();
        return { left: r.left - hr.left - 4, right: r.right - hr.left + 4, top: r.top - hr.top - 4, bottom: r.bottom - hr.top + 4 };
      });

    const occupiedRects = [...uiBoxes];
    for (const l of view.labels || []) {
      if (l.vis && l.rect) {
        occupiedRects.push({
          left: l.rect.left - 4,
          right: l.rect.right + 4,
          top: l.rect.top - 4,
          bottom: l.rect.bottom + 4,
        });
      }
    }
    for (const e of elidedEntries) {
      if (!e.el.classList.contains('off') && e.el.style.display !== 'none' && e.el.offsetWidth > 0) {
        const er = e.el.getBoundingClientRect();
        occupiedRects.push({
          left: er.left - hr.left - 4,
          right: er.right - hr.left + 4,
          top: er.top - hr.top - 4,
          bottom: er.bottom - hr.top + 4,
        });
      }
    }
    const hitsOccupied = (r) =>
      occupiedRects.some((u) => r.left < u.right && u.left < r.right && r.top < u.bottom && u.top < r.bottom);

    // 1. 6-token column headers directly above the primary 6-column active block when spacious
    const headerBlockId = seg.n === 1 ? 'token_ids' : seg.n === 2 ? 'embed_out' : (seg.writeIds || []).find((id) => data.B[id]?.orient === 'col' && data.B[id]?.div[0] === 6);
    const hb = headerBlockId ? data.B[headerBlockId] : null;
    if (hb && W >= 560) {
      const p0 = project3D(hb.x0, hb.y1 + 1.8, 0.3);
      const p1 = project3D(hb.x1, hb.y1 + 1.8, 0.3);
      const colPx = Math.abs(p1[0] - p0[0]) / 6;
      if (p0[2] && p1[2] && colPx >= 26) {
        for (let k = 0; k < 6; k++) {
          const [cx, cy, ok] = project3D(hb.x0 + ((k + 0.5) / 6) * (hb.x1 - hb.x0), hb.y1 + 1.9, 0.3);
          const node = colWordNodes[k];
          if (!ok) {
            node.hidden = true;
            continue;
          }
          let chosenY = null;
          for (const dy of [0, -24, -46]) {
            const ty = cy + dy;
            if (ty - 26 < 6 || ty > H - 6) continue;
            const rect = { left: cx - 22, right: cx + 22, top: ty - 26, bottom: ty + 2 };
            if (!hitsOccupied(rect)) {
              chosenY = [ty, rect];
              break;
            }
          }
          if (!chosenY) {
            node.hidden = true;
            continue;
          }
          occupiedRects.push(chosenY[1]);
          node.hidden = false;
          node.classList.toggle('now', k === (lens.focusWord ?? 5));
          node.style.left = `${Math.round(cx)}px`;
          node.style.top = `${Math.round(chosenY[0])}px`;
        }
      }
    }

    // 2. Haloed port-to-port SVG connectors + receiving reticle + gliding numerical slice chip
    const groups = writeGroupsFor(seg);
    const lineDrawFrac = groups
      ? easeInOut(Math.min(1, frac * 3.0))
      : beatIdx === 0
        ? easeInOut(Math.min(1, 0.35 + frac * 0.65))
        : 1;
    const chipTravelFrac = groups
      ? easeInOut(clamp01(frac / 0.52))
      : beatIdx === 0
        ? easeInOut(clamp01(frac * 0.45))
        : beatIdx < nBeats - 1
          ? easeInOut(clamp01(0.45 + (frac / 0.48) * 0.55))
          : 1;
    const showMovingChip = groups ? frac < 0.78 : beatIdx < nBeats - 1;

    (lens.handoffs || []).slice(0, MAX_HANDOFFS).forEach((h, idx) => {
      const node = handoffNodes[idx];
      const dstB = data.B[h.toId];
      if (!dstB) return;

      let screenPts = null;
      const dst3 = blockPort3D(dstB, { col: h.toCol ?? null, row: h.toRow ?? null });
      const dst2 = project3D(dst3[0], dst3[1], dst3[2]);
      if (!dst2[2]) return;

      if (h.fromTopChip !== undefined) {
        const badge = tokStrip.querySelector(`.tok-badge[data-ti="${h.fromTopChip}"]`);
        if (badge && badge.offsetWidth > 0) {
          const br = badge.getBoundingClientRect();
          const sx = br.left - hr.left + br.width * 0.5;
          const sy = br.top - hr.top - 2;
          const midY = (sy + dst2[1]) * 0.5;
          screenPts = [[sx, sy], [sx, midY], [dst2[0], midY], [dst2[0], dst2[1]]];
        }
      } else if (h.fromId && data.B[h.fromId]) {
        const srcB = data.B[h.fromId];
        const edge = arrowLookup.get(`${h.fromId}->${h.toId}`);
        if (edge && edge.pts.length >= 2) {
          const pts = edge.pts.map(([px0, py0]) => project3D(px0, py0, edge.z));
          if (pts.every((p) => p[2])) {
            screenPts = pts.map(([px0, py0]) => [px0, py0]);
            if (h.fromCol !== undefined && srcB.orient === 'col') {
              const sPort = project3D(...blockPort3D(srcB, { col: h.fromCol }));
              if (sPort[2]) screenPts[0] = [sPort[0], screenPts[0][1]];
            }
            if (h.toCol !== undefined && dstB.orient === 'col') {
              screenPts[screenPts.length - 1] = [dst2[0], screenPts[screenPts.length - 1][1]];
            }
          }
        }
        if (!screenPts) {
          const src3 = blockPort3D(srcB, { col: h.fromCol ?? null });
          const src2 = project3D(src3[0], src3[1], src3[2]);
          if (src2[2]) {
            const mx = (src2[0] + dst2[0]) * 0.5;
            screenPts = [[src2[0], src2[1]], [mx, src2[1]], [mx, dst2[1]], [dst2[0], dst2[1]]];
          }
        }
      }
      if (!screenPts || screenPts.length < 2) return;

      const compKey = h.comp && ACCENTS[h.comp] ? h.comp : segComp(seg, variant);
      const strokeCol = ACCENTS[compKey] || '#286151';
      const fillBg = mix(P[compKey]?.[0] || '#cfe0d8', '#ffffff', 0.55);
      const { dense } = smoothScreenPath(screenPts);
      const sliced = sliceDensePolyline(dense, lineDrawFrac);
      if (!sliced.d) return;

      const endAlpha = showMovingChip ? '1' : '0.68';
      node.halo.setAttribute('d', sliced.d);
      node.halo.style.opacity = endAlpha;
      node.halo.style.display = 'block';
      node.path.setAttribute('d', sliced.d);
      node.path.style.stroke = strokeCol;
      node.path.style.opacity = endAlpha;
      node.path.setAttribute('marker-end', `url(#qarr-${compKey})`);
      node.path.style.display = 'block';

      const endPt = screenPts[screenPts.length - 1];
      if (showMovingChip) {
        const retRect = {
          left: endPt[0] - 13,
          right: endPt[0] + 13,
          top: endPt[1] - 13,
          bottom: endPt[1] + 13,
        };
        if (!hitsOccupied(retRect)) {
          occupiedRects.push(retRect);
          node.reticle.hidden = false;
          node.reticle.style.color = strokeCol;
          node.reticle.style.left = `${Math.round(endPt[0])}px`;
          node.reticle.style.top = `${Math.round(endPt[1])}px`;
        } else {
          node.reticle.hidden = true;
        }
      }

      if (showMovingChip && h.chipText && sliced.totalLen > 24) {
        node.chip.style.left = '0px';
        node.chip.style.top = '0px';
        node.chip.textContent = h.chipText;
        node.chip.style.background = fillBg;
        node.chip.style.borderColor = strokeCol;
        node.chip.hidden = false;
        const hw = Math.max(40, (node.chip.offsetWidth || 84) * 0.5 + 3);
        const hh = Math.max(11, (node.chip.offsetHeight || 20) * 0.5 + 3);
        const baseF = Math.min(0.90, Math.max(0.14, chipTravelFrac));
        let chipPlaced = null;
        for (const df of [0, -0.14, 0.14, -0.26, 0.24]) {
          const fCand = clamp01(baseF + df);
          if (fCand < 0.08 || fCand > 0.94) continue;
          const [cx, cy] = pointAtFraction(dense, sliced.cum, sliced.totalLen, fCand);
          if (cx - hw < 6 || cx + hw > W - 6 || cy - hh < 6 || cy + hh > H - 6) continue;
          const rect = { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh };
          if (!hitsOccupied(rect)) {
            chipPlaced = [cx, cy, rect];
            break;
          }
        }
        if (chipPlaced) {
          occupiedRects.push(chipPlaced[2]);
          node.chip.style.left = `${Math.round(chipPlaced[0])}px`;
          node.chip.style.top = `${Math.round(chipPlaced[1])}px`;
        } else {
          node.chip.hidden = true;
        }
      }
    });

    // 3. Synchronized on-stage role callout badges right next to active 3D blocks (0px overlap with .l.seg & chips)
    const oppSideMap = { r: 'l', l: 'r', t: 'b', b: 't' };
    (lens.callouts || []).slice(0, MAX_CALLOUTS).forEach((c, idx) => {
      const b = data.B[c.blockId];
      const el = calloutNodes[idx];
      if (!b || W < 520) return;
      const side = c.side || 'r';
      const [px0, py0, ok] = project3D(...blockPort3D(b, { side }));
      if (!ok) return;
      const oppSide = oppSideMap[side] || 'l';
      const [ox0, oy0, ook] = project3D(...blockPort3D(b, { side: oppSide }));
      const compKey = b.comp && ACCENTS[b.comp] ? b.comp : 'attn';
      el.style.setProperty('--q-call-col', ACCENTS[compKey] || '#286151');
      el.style.left = '0px';
      el.style.top = '0px';
      el.innerHTML = `<span class="qc-role">${c.role}</span><span class="qc-txt">${c.text}</span>`;
      el.hidden = false;
      const cw = Math.min(240, el.offsetWidth || 184);
      const ch = el.offsetHeight || 26;
      const basePos = (s, x0, y0) =>
        s === 'l' ? [x0 - cw - 8, y0 - ch * 0.5]
        : s === 't' ? [x0 - cw * 0.5, y0 - ch - 10]
        : s === 'b' ? [x0 - cw * 0.5, y0 + 10]
        : [x0 + 10, y0 - ch * 0.5];
      const [bx, by] = basePos(side, px0, py0);
      const candidates = [
        [bx, by],
        [bx, by + 26],
        [bx, by - 26],
        [bx, by + 50],
        [bx, by - 50],
      ];
      if (ook) {
        const [obx, oby] = basePos(oppSide, ox0, oy0);
        candidates.push([obx, oby], [obx, oby + 26], [obx, oby - 26]);
      }
      candidates.push(
        [px0 + 12, py0 + 22],
        [px0 - cw - 12, py0 + 22],
        [px0 + 12, py0 - ch - 22],
        [px0 - cw - 12, py0 - ch - 22],
      );
      let chosen = null;
      for (const [rx, ry] of candidates) {
        const lx = Math.max(8, Math.min(W - cw - 8, rx));
        const ty = Math.max(8, Math.min(H - ch - 8, ry));
        const rect = { left: lx - 3, right: lx + cw + 3, top: ty - 3, bottom: ty + ch + 3 };
        if (!hitsOccupied(rect)) {
          chosen = [lx, ty, rect];
          break;
        }
      }
      if (!chosen) {
        el.hidden = true;
        return;
      }
      occupiedRects.push(chosen[2]);
      el.style.left = `${Math.round(chosen[0])}px`;
      el.style.top = `${Math.round(chosen[1])}px`;
    });
  }

  viewsEl.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    if (btn.dataset.variant && btn.dataset.variant !== variant && onVariantChange) {
      onVariantChange(btn.dataset.variant);
    } else if (btn.dataset.cam) {
      setCamPreset(btn.dataset.cam);
    }
  });
  controls.addEventListener('change', () => { dirty = true; scheduleFrame(); });
  const onVisChange = () => {
    if (document.hidden && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    else if (!document.hidden) { dirty = true; scheduleFrame(); }
  };
  document.addEventListener('visibilitychange', onVisChange);

  const ro = new ResizeObserver(() => {
    const r = host.getBoundingClientRect();
    const nw = Math.max(260, Math.round(r.width));
    const nh = Math.max(220, Math.round(r.height));
    if (nw === W && nh === H) return;
    W = nw; H = nh;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    renderer.setSize(W, H, false);
    look.setResolution(dpr, H);
    view.resize(W, H);
    if (lastSegN > 0 && activeFocusBox) {
      const shift = W >= 740 ? [0.19, -0.04] : [0, 0.08];
      fitBox(activeFocusBox, W >= 740 ? 0.82 : 0.80, shift);
    } else {
      fitBox(data.groupBoxes[activeCamKey] || data.bounds, activeCamKey === 'whole' ? 0.94 : 0.88, [0, 0]);
    }
    dirty = true;
    scheduleFrame();
  });
  ro.observe(host);

  setCamPreset('whole');

  function frame() {
    rafId = 0;
    if (disposed || document.hidden) return;
    const moved = controls.update();
    if (moved || dirty) {
      renderer.render(scene, camera);
      view.place();
      const uiHideIds = ['title', 'legend', 'views', 'dotcard', 'dotpill', 'tok-strip', 'webgl-lost'];
      view.hideUnderUI(uiHideIds);
      deoverlapElidedLabels();
      renderStageHandoffsAndCallouts();
      dirty = false;
      if (!firstFrameFired) {
        firstFrameFired = true;
        if (onFirstFrame) onFirstFrame();
      }
    }
    if (moved || dirty) scheduleFrame();
  }
  scheduleFrame();

  return {
    variant,
    spec,
    focusSegment,
    showWhole,
    setCamPreset,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      document.removeEventListener('visibilitychange', onVisChange);
      ro.disconnect();
      controls.dispose();
      const textures = new Set();
      const collectMaterial = (mat) => {
        if (!mat) return;
        if (mat.map?.isTexture) textures.add(mat.map);
        if (mat.emissiveMap?.isTexture) textures.add(mat.emissiveMap);
        if (mat.uniforms) {
          for (const u of Object.values(mat.uniforms)) {
            if (u?.value?.isTexture) textures.add(u.value);
          }
        }
        mat.dispose?.();
      };
      const disposeMeshObj = (m) => {
        if (!m) return;
        m.geometry?.dispose?.();
        if (Array.isArray(m.material)) m.material.forEach(collectMaterial);
        else collectMaterial(m.material);
        m.dispose?.();
      };
      for (const m of batchMeshes) disposeMeshObj(m);
      disposeMeshObj(arrowBatch.mesh);
      for (const tex of textures) tex.dispose?.();
      renderer.domElement.removeEventListener('webglcontextlost', onLost, false);
      renderer.forceContextLoss?.();
      renderer.dispose();
    },
  };
}
