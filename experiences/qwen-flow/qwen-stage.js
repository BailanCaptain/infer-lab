// Three.js WebGL 3D stage & GLM-class step-by-step visual computation lens for Qwen3-8B & Qwen3-30B-A3B.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ACCENTS, PALETTES, arrowColor, mix } from '../glm-flow/flow-colors.js';
import { makeFlowLook } from '../glm-flow/flow-look.js';
import { makeView } from '../glm-flow/truth-view.js';
import { layoutQwenLayer, layoutQwenModel, ptWorld, toWorld } from './qwen-layout.js';
import { QWEN_MODELS, QWEN_SEGMENTS, QWEN_TOKENS, getQwenVariant, segComp } from './qwen-spec.js';
import { RAW_6X6, getStepVisual } from './qwen-trace.js';

const PORCELAIN_CLEAR_HEX = '#F7F6F2';
const BASALT_CLEAR_HEX = '#0F1117';
const BASALT_UPAGE_HEX = '#161A23';
const srgbVec = (hex) =>
  new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
const DEFAULT_DIR = new THREE.Vector3(0.32, 0.24, 0.92).normalize();
const SVGNS = 'http://www.w3.org/2000/svg';
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => {
  const x = clamp01(v);
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
};
const onCard = (hex) => {
  const k = new THREE.Color(hex);
  const hsl = {};
  k.getHSL(hsl);
  if (hsl.l > 0.85) k.lerp(new THREE.Color(0x4a5852), 0.26);
  return `#${k.getHexString()}`;
};
const deep = (hex) => `#${new THREE.Color(hex).lerp(new THREE.Color(0x1b2421), 0.42).getHexString()}`;
const liftBasalt = (hex) => `#${new THREE.Color(hex).lerp(new THREE.Color(0xeae7df), 0.34).getHexString()}`;
const overArea = (a, b) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
  Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const rectGap = (a, b) => {
  const dx = Math.max(0, a[0] - b[2], b[0] - a[2]);
  const dy = Math.max(0, a[1] - b[3], b[1] - a[3]);
  return Math.hypot(dx, dy);
};
const ptInBox = ([x, y], [l, t, r, d]) => x > l && x < r && y > t && y < d;
const segHitsBox = ([ax, ay], [bx, by], [x0, y0, x1, y1]) => {
  if ((ax <= x0 && bx <= x0) || (ax >= x1 && bx >= x1) || (ay <= y0 && by <= y0) || (ay >= y1 && by >= y1)) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  if (Math.abs(dx) < 1e-6) {
    if (ax <= x0 || ax >= x1) return false;
  } else {
    let r0 = (x0 - ax) / dx;
    let r1 = (x1 - ax) / dx;
    if (r0 > r1) [r0, r1] = [r1, r0];
    t0 = Math.max(t0, r0);
    t1 = Math.min(t1, r1);
    if (t0 >= t1 - 1e-4) return false;
  }
  if (Math.abs(dy) < 1e-6) {
    if (ay <= y0 || ay >= y1) return false;
  } else {
    let r0 = (y0 - ay) / dy;
    let r1 = (y1 - ay) / dy;
    if (r0 > r1) [r0, r1] = [r1, r0];
    t0 = Math.max(t0, r0);
    t1 = Math.min(t1, r1);
    if (t0 >= t1 - 1e-4) return false;
  }
  return t0 < t1 - 1e-4;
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

function labelSpecFor(b, mode) {
  const cx = (b.x0 + b.x1) * 0.5;
  const cy = (b.y0 + b.y1) * 0.5;
  if (b.id === 'token_ids' || b.id === 'W_embed') return { x: b.x0 - 3.2, y: cy, z: 0.4, cls: 'rr' };
  if (b.id === 'embed_out') return { x: cx, y: b.y0 - 2.6, z: 0.4, cls: 'b' };
  if (b.id === 'layer_stack') return { x: cx, y: b.y1 + 3.2, z: 0.4, cls: 't' };
  if (b.id === 'W_lm_head') return { x: cx, y: b.y0 - 3.0, z: 0.4, cls: 'b' };
  if (b.id === 'final_norm' || b.id === 'logits' || b.id === 'probs_next') return { x: b.x1 + 3.6, y: cy, z: 0.4, cls: 'r' };
  if (b.id === 'residual_in' || b.id === 'residual_mid' || b.id === 'residual_out') return { x: b.x1 + 3.4, y: cy, z: 0.4, cls: 'r' };
  if (b.id === 'x_attn' || b.id === 'x_ffn') return { x: cx, y: b.y1 + 2.6, z: 0.4, cls: 't' };
  if (b.id === 'q_norm' || b.id === 'k_norm') return { x: cx, y: b.y0 - 2.2, z: 0.4, cls: 'b' };
  if (b.id === 'Q' || b.id === 'Q_norm') return { x: cx, y: b.y1 + 2.8, z: b.z0 * 0.35, cls: 't' };
  if (b.id === 'K' || b.id === 'K_norm') return { x: cx, y: b.y1 + 2.4, z: b.z0 * 0.35, cls: 't' };
  if (b.id === 'Q_rope' || b.id === 'K_rope') {
    return { x: mode === 'layer' ? b.x1 + 3.2 : cx, y: mode === 'layer' ? cy : b.y1 + 2.8, z: 0.4, cls: mode === 'layer' ? 'r' : 't' };
  }
  return { x: b.x0 - 3.2, y: cy, z: 0.4, cls: 'rr' };
}

export function parseQwenStageStep(raw) {
  const text = typeof raw === 'number' ? String(raw) : String(raw ?? '').trim();
  if (!text || !/^\d+$/.test(text)) return 0;
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= QWEN_SEGMENTS.length ? n : 0;
}

export function mountQwenStage({
  host,
  mode = 'model',
  variant: rawVariant = '8b',
  theme: rawTheme = 'porcelain',
  siteMode = true,
  initialStep = 0,
  onVariantChange,
  onReload,
  onFirstFrame,
}) {
  const variant = getQwenVariant(rawVariant);
  const spec = QWEN_MODELS[variant];
  const data = buildSceneData(mode, variant);
  let currentTheme = rawTheme === 'basalt' ? 'basalt' : 'porcelain';
  const pageCol = new THREE.Color(currentTheme === 'basalt' ? BASALT_CLEAR_HEX : PORCELAIN_CLEAR_HEX);
  const ac = new AbortController();
  const { signal } = ac;
  host.innerHTML = '';

  const rect0 = host.getBoundingClientRect();
  let W = Math.max(320, Math.round(rect0.width || window.innerWidth));
  let H = Math.max(240, Math.round(rect0.height || window.innerHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const syncResponsiveClasses = () => {
    host.classList.toggle('short', H < 500);
    host.classList.toggle('micro', W < 540);
  };
  syncResponsiveClasses();

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  renderer.setClearColor(currentTheme === 'basalt' ? BASALT_CLEAR_HEX : PORCELAIN_CLEAR_HEX, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(currentTheme === 'basalt' ? BASALT_CLEAR_HEX : PORCELAIN_CLEAR_HEX);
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
  const view = makeView({ host, W, H, camera, controls });

  const modeLabel = mode === 'layer' ? '单层结构 (L00)' : mode === 'play' ? '计算演示舞台' : '整模型三维结构';
  view.title(`<b>${spec.name}</b> · ${modeLabel}`, spec.tagline);

  const viewsEl = document.createElement('div');
  viewsEl.id = 'views';
  const camBtns = mode === 'layer'
    ? `<button type="button" class="vbtn on" data-cam="whole">整层</button><button type="button" class="vbtn" data-cam="attn">注意力</button><button type="button" class="vbtn" data-cam="ffn">前馈</button><button type="button" class="vbtn" data-cam="reset">复位视角</button>`
    : `<button type="button" class="vbtn on" data-cam="whole">整模型</button><button type="button" class="vbtn" data-cam="attn">L00 注意力</button><button type="button" class="vbtn" data-cam="ffn">L00 前馈</button><button type="button" class="vbtn" data-cam="reset">复位视角</button>`;
  const variantRowHtml = siteMode
    ? ''
    : `<div class="q-variant-row">
      <button type="button" class="vbtn ${variant === '8b' ? 'on' : ''}" data-variant="8b">8B Dense</button>
      <button type="button" class="vbtn ${variant === '30b-a3b' ? 'on' : ''}" data-variant="30b-a3b">30B-A3B MoE</button>
    </div>`;
  viewsEl.innerHTML = `${variantRowHtml}<div>${camBtns}</div>`;
  host.append(viewsEl);

  const legendEl = document.createElement('div');
  legendEl.id = 'legend';
  const legItems = spec.ffnKind === 'moe'
    ? [['embed', '词表/LM Head'], ['resid', '单路残差'], ['norm', 'RMSNorm/QK-Norm'], ['attn', 'GQA 8:1/RoPE/KV'], ['router', '128选8 Softmax路由'], ['expert', '激活专家(0共享)']]
    : [['embed', '词表/LM Head'], ['resid', '单路残差'], ['norm', 'RMSNorm/QK-Norm'], ['attn', 'GQA 4:1/RoPE/KV'], ['dense', 'SwiGLU 稠密前馈']];
  legendEl.innerHTML =
    `<h1>${spec.name}</h1><span class="leg-rule">1 词 1 列 · 同色深浅区分激活与权重 · ⋯ 表示缩绘省略</span>` +
    legItems.map(([k, n]) => `<span class="k" style="background:linear-gradient(135deg,${P[k][0]} 52%,${P[k][1]} 52%)"></span>${n}`).join('') +
    ` <span style="margin-left:10px;color:var(--ink-secondary,#4E555E)">KV Cache: ${spec.kvKiBPerTokenTotal} KiB/tok (${spec.kvKiBPerTokenTotal} KiB/词)</span>`;
  host.append(legendEl);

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
      const shortTag = b.elided.includes('151,936') ? '151,936词' : b.elided.includes('24/128') ? '24/128片' : '省略层';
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

  // GLM-class Computation Lens Layer (.dotlayer): curved Bezier stems (lw/lx/lo), pins, runners, reticle, dims, #dotcard & #dotpill
  const dotlayer = document.createElement('div');
  dotlayer.className = 'dotlayer';
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'dotlines');
  svg.innerHTML = `<defs><marker id="dotarrow" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="6.4" markerHeight="6.4" orient="auto"><path id="dotarrow-path" d="M1.2 1.6 L8.8 5 L1.2 8.4 L2.6 5 Z" fill="#24352f" stroke="rgba(252,252,250,.94)" stroke-width="1.2" stroke-linejoin="round" paint-order="stroke"/></marker></defs>`;
  const haloGrp = document.createElementNS(SVGNS, 'g');
  const lineGrp = document.createElementNS(SVGNS, 'g');
  svg.append(haloGrp, lineGrp);
  dotlayer.append(svg);

  const makeLine = (cls, withHalo = true) => {
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('class', cls);
    lineGrp.append(p);
    if (withHalo) {
      const h = document.createElementNS(SVGNS, 'path');
      h.setAttribute('class', `dl-halo${cls.includes(' o') ? ' o' : ''}`);
      haloGrp.append(h);
      p._halo = h;
    }
    p._pts = [];
    p._cum = [0];
    p._len = 0;
    return p;
  };
  const mkDiv = (cls, html = '') => {
    const e = document.createElement('div');
    e.className = cls;
    if (html) e.innerHTML = html;
    dotlayer.append(e);
    return e;
  };

  const lw = makeLine('dl w');
  const lx = makeLine('dl x');
  const lo = makeLine('dl o');
  const DIMS = Array.from({ length: 4 }, () => ({ p: makeLine('dl dim', false), t: mkDiv('dot-dim') }));
  const pinW = mkDiv('dot-anchor');
  const pinX = mkDiv('dot-anchor');
  const targetCell = mkDiv(
    'dot-target',
    '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1.4 4.9V1.4H4.9M9.1 1.4H12.6V4.9M12.6 9.1V12.6H9.1M4.9 12.6H1.4V9.1" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  );
  const runW = mkDiv('dot-cell badge');
  const runX = mkDiv('dot-cell badge');
  const dropCell = mkDiv('dot-cell badge drop');
  const bypassPill = mkDiv('q-bypass-pill', 'V 原值直通');

  const colWordNodes = QWEN_TOKENS.map((t, i) => {
    const e = mkDiv('q-col-tok', `<b>${t.text}</b><i>#${t.id}</i>`);
    e.dataset.ti = String(i);
    e.hidden = true;
    return e;
  });
  const tokBadges = QWEN_TOKENS.map((t, i) => {
    const e = mkDiv('tok-badge', `<b>${t.text}</b><i>#${t.id}</i>`);
    e.dataset.ti = String(i);
    return e;
  });

  const dotcard = mkDiv(
    'dot-card',
    '<div class="dot-tag"></div><div class="dot-shape all"></div><div class="dot-shape one"></div><div class="dot-tray"></div>',
  );
  dotcard.id = 'dotcard';
  const dotTagEl = dotcard.querySelector('.dot-tag');
  const dotAllEl = dotcard.querySelector('.all');
  const dotOneEl = dotcard.querySelector('.one');
  const dotTrayEl = dotcard.querySelector('.dot-tray');

  const dotpill = mkDiv('dot-pill', '<div class="dot-formula"></div>');
  dotpill.id = 'dotpill';
  const dotFormulaEl = dotpill.querySelector('.dot-formula');
  host.append(dotlayer);

  const lostEl = document.createElement('div');
  lostEl.id = 'webgl-lost';
  lostEl.hidden = true;
  lostEl.innerHTML = `<div class="lost-box"><b>WebGL 渲染上下文暂时中断</b><p>浏览器回收了显卡资源，可点击下方按钮恢复三维舞台。</p><button type="button" class="btn primary" id="reload-stage">重新加载舞台</button></div>`;
  host.append(lostEl);
  const onLost = (ev) => { ev.preventDefault(); lostEl.hidden = false; };
  renderer.domElement.addEventListener('webglcontextlost', onLost, { signal });
  lostEl.querySelector('#reload-stage').addEventListener('click', () => {
    if (typeof onReload === 'function') onReload();
    else location.reload();
  }, { signal });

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
  let curSegRef = null;
  let curBeatRef = 0;
  let curFracRef = 0;
  let activeFocusBlocks = [];
  let activeKeepSet = null;
  let cardState = null;
  let pillState = null;
  let targetState = null;

  function applyThemeToScene(themeName) {
    const isBasalt = themeName === 'basalt';
    const clearHex = isBasalt ? BASALT_CLEAR_HEX : PORCELAIN_CLEAR_HEX;
    const uPageHex = isBasalt ? BASALT_UPAGE_HEX : PORCELAIN_CLEAR_HEX;
    const uPageVec = srgbVec(uPageHex);
    renderer.setClearColor(clearHex, 1);
    scene.background?.set(clearHex);
    pageCol.set(clearHex);
    if (typeof look.setPage === 'function') look.setPage(uPageHex);
    for (const m of batchMeshes) {
      if (m?.material?.uniforms?.uPage?.value) m.material.uniforms.uPage.value.copy(uPageVec);
    }
    for (const m of look.meshes || []) {
      if (m?.material?.uniforms?.uPage?.value) m.material.uniforms.uPage.value.copy(uPageVec);
    }
    if (activeKeepSet) {
      arrowBatch.syncDim((it) => activeKeepSet.has(it.from) && activeKeepSet.has(it.to), pageCol, 0.85);
    } else {
      arrowBatch.syncDim(() => true, pageCol, 0);
    }
  }
  applyThemeToScene(currentTheme);

  const _projV = new THREE.Vector3();
  const _camV = new THREE.Vector3();
  function px3(x, y, z = 0) {
    _camV.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    if (_camV.z >= -camera.near) return [W * 0.5, -1e5, false];
    _projV.set(x, y, z).project(camera);
    const sx = (_projV.x + 1) * 0.5 * W;
    const sy = (1 - _projV.y) * 0.5 * H;
    return [sx, sy, sx >= 2 && sx <= W - 2 && sy >= 2 && sy <= H - 2];
  }

  function screenBox(b) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const x of [b.x0, b.x1]) {
      for (const y of [b.y0, b.y1]) {
        for (const z of [b.z0, b.z1]) {
          const [sx, sy] = px3(x, y, z);
          if (sx < x0) x0 = sx;
          if (sy < y0) y0 = sy;
          if (sx > x1) x1 = sx;
          if (sy > y1) y1 = sy;
        }
      }
    }
    return [x0, y0, x1, y1];
  }

  function slabZ(b, h = 0) {
    const Hn = b.div?.[2] || 1;
    if (Hn <= 1) return b.z1;
    const clampedH = Math.max(0, Math.min(Hn - 1, h));
    const pitch = (b.z1 - b.z0) / Hn;
    return b.z1 - clampedH * pitch - pitch / (1 + (b.headGap || 0)) / 2;
  }

  function slicePoint2D(specObj) {
    if (!specObj) return null;
    if (specObj.tokChip !== undefined) {
      const badge = tokBadges[specObj.tokChip];
      if (badge && badge.style.display === 'block') {
        const bx = Number(badge.dataset.sx || W * 0.3);
        const by = Number(badge.dataset.sy || 40);
        return [bx, by + 2, true];
      }
    }
    const b = data.B[specObj.id];
    if (!b) return null;
    let x = (b.x0 + b.x1) * 0.5;
    let y = (b.y0 + b.y1) * 0.5;
    const z = specObj.head !== undefined ? slabZ(b, specObj.head) : b.z1;
    if (specObj.col !== undefined && b.div[0] === 6) {
      x = b.x0 + ((specObj.col + 0.5) / 6) * (b.x1 - b.x0);
    }
    if (specObj.row !== undefined && b.div[1] === 6) {
      y = b.y1 - ((specObj.row + 0.5) / 6) * (b.y1 - b.y0);
    } else if (specObj.rowFrac !== undefined) {
      y = b.y1 - clamp01(specObj.rowFrac) * (b.y1 - b.y0);
    }
    return px3(x, y, z);
  }

  function hideLine(line) {
    line.style.display = 'none';
    line._len = 0;
    if (line._halo) line._halo.style.display = 'none';
  }

  function syncLine(line, pts, frac = 1, opacity = 1, isOut = false) {
    if (!pts || pts.length < 2 || frac <= 0.03 || opacity <= 0.02) {
      hideLine(line);
      return;
    }
    const cum = [0];
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      cum.push(len);
    }
    line._pts = pts;
    line._cum = cum;
    line._len = len;
    if (len < 3) {
      hideLine(line);
      return;
    }
    const effLen = isOut && len > 20 ? len - 7.5 : len;
    const target = effLen * clamp01(frac);
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      if (cum[i] >= target) {
        const seg = Math.max(1e-5, cum[i] - cum[i - 1]);
        const t = (target - cum[i - 1]) / seg;
        const tx = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
        const ty = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
        d += ` L${tx.toFixed(1)} ${ty.toFixed(1)}`;
        break;
      }
      d += ` L${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;
    }
    line.setAttribute('d', d);
    line.style.display = 'block';
    line.style.opacity = String(opacity);
    if (line._halo) {
      line._halo.setAttribute('d', d);
      line._halo.style.display = 'block';
      line._halo.style.opacity = String(opacity);
    }
  }

  function pointAtLen(line, s) {
    const pts = line._pts;
    const cum = line._cum;
    if (!pts.length) return [0, 0];
    if (s <= 0) return pts[0];
    const total = cum[cum.length - 1];
    if (s >= total) return pts[pts.length - 1];
    for (let i = 1; i < pts.length; i++) {
      if (cum[i] >= s) {
        const t = (s - cum[i - 1]) / Math.max(1e-5, cum[i] - cum[i - 1]);
        return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
      }
    }
    return pts[pts.length - 1];
  }

  function cubicPts(p0, c1, c2, p3, steps = 32) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      out.push([
        u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1],
      ]);
    }
    return out;
  }

  function roundedQuadPts(waypoints, stepsPerCorner = 8) {
    if (waypoints.length < 3) return waypoints;
    const out = [waypoints[0]];
    for (let i = 1; i < waypoints.length - 1; i++) {
      const a = waypoints[i - 1], c = waypoints[i], n = waypoints[i + 1];
      const la = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const ln = Math.hypot(n[0] - c[0], n[1] - c[1]) || 1;
      const r = Math.min(20, la * 0.45, ln * 0.45);
      const p0 = [c[0] - ((c[0] - a[0]) / la) * r, c[1] - ((c[1] - a[1]) / la) * r];
      const p1 = [c[0] + ((n[0] - c[0]) / ln) * r, c[1] + ((n[1] - c[1]) / ln) * r];
      for (let k = 0; k <= stepsPerCorner; k++) {
        const t = k / stepsPerCorner, u = 1 - t;
        out.push([
          u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0],
          u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1],
        ]);
      }
    }
    out.push(waypoints[waypoints.length - 1]);
    return out;
  }

  function routeBezier(fromPt, toPt, hardBoxes, softBoxes = [], bowSign = 1) {
    const dx = toPt[0] - fromPt[0];
    const dy = toPt[1] - fromPt[1];
    if (Math.hypot(dx, dy) < 6) return [fromPt, toPt];
    const minL = hardBoxes.length ? Math.min(...hardBoxes.map((b) => b[0])) : Math.min(fromPt[0], toPt[0]);
    const maxR = hardBoxes.length ? Math.max(...hardBoxes.map((b) => b[2])) : Math.max(fromPt[0], toPt[0]);
    const minT = hardBoxes.length ? Math.min(...hardBoxes.map((b) => b[1])) : Math.min(fromPt[1], toPt[1]);
    const maxB = hardBoxes.length ? Math.max(...hardBoxes.map((b) => b[3])) : Math.max(fromPt[1], toPt[1]);
    const leftX = Math.max(8, Math.min(fromPt[0], toPt[0], minL) - 22);
    const rightX = Math.min(W - 8, Math.max(fromPt[0], toPt[0], maxR) + 22);
    const topY = Math.max(8, Math.min(fromPt[1], toPt[1], minT) - 18);
    const botY = Math.min(H - 8, Math.max(fromPt[1], toPt[1], maxB) + 16);

    const candidates = [
      cubicPts(
        fromPt,
        [fromPt[0] + dx * 0.45, fromPt[1]],
        [toPt[0] - Math.sign(dx || 1) * Math.max(28, Math.abs(dx) * 0.45), toPt[1]],
        toPt,
      ),
      cubicPts(
        fromPt,
        [fromPt[0] + dx * 0.34 - dy * 0.18 * bowSign, fromPt[1] + dy * 0.34 + dx * 0.18 * bowSign],
        [fromPt[0] + dx * 0.68 - dy * 0.18 * bowSign, fromPt[1] + dy * 0.68 + dx * 0.18 * bowSign],
        toPt,
      ),
      cubicPts(
        fromPt,
        [fromPt[0] + dx * 0.34 + dy * 0.22 * bowSign, fromPt[1] + dy * 0.34 - dx * 0.22 * bowSign],
        [fromPt[0] + dx * 0.68 + dy * 0.22 * bowSign, fromPt[1] + dy * 0.68 - dx * 0.22 * bowSign],
        toPt,
      ),
      cubicPts(fromPt, [fromPt[0], fromPt[1] + dy * 0.5], [toPt[0], toPt[1] - dy * 0.42], toPt),
      // Perimeter detours around #dotcard + #dotpill
      cubicPts(fromPt, [leftX, fromPt[1]], [leftX, toPt[1]], toPt),
      roundedQuadPts([fromPt, [leftX, fromPt[1]], [leftX, toPt[1]], toPt]),
      cubicPts(fromPt, [fromPt[0], botY], [toPt[0], botY], toPt),
      roundedQuadPts([fromPt, [fromPt[0], botY], [toPt[0], botY], toPt]),
      cubicPts(fromPt, [fromPt[0], topY], [toPt[0], topY], toPt),
      roundedQuadPts([fromPt, [fromPt[0], topY], [toPt[0], topY], toPt]),
      roundedQuadPts([fromPt, [rightX, fromPt[1]], [rightX, toPt[1]], toPt]),
    ];

    let bestPts = candidates[0];
    let bestPen = Infinity;
    for (const pts of candidates) {
      let pen = 0;
      for (let i = 1; i < pts.length; i++) {
        let p0 = pts[i - 1], p1 = pts[i];
        if (i === 1) p0 = [p0[0] + (p1[0] - p0[0]) * 0.35, p0[1] + (p1[1] - p0[1]) * 0.35];
        if (i === pts.length - 1) p1 = [p0[0] + (p1[0] - p0[0]) * 0.65, p0[1] + (p1[1] - p0[1]) * 0.65];
        if (p1[0] < 4 || p1[0] > W - 4 || p1[1] < 4 || p1[1] > H - 4) pen += 1e6;
        for (const hb of hardBoxes) if (segHitsBox(p0, p1, hb)) pen += 1e5;
        for (const sb of softBoxes) if (segHitsBox(p0, p1, sb)) pen += 200;
      }
      let pathLen = 0;
      for (let i = 1; i < pts.length; i++) pathLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      pen += pathLen * 0.08;
      if (pen < bestPen) {
        bestPen = pen;
        bestPts = pts;
      }
      if (pen < 40) break;
    }
    return bestPts;
  }

  const _fitC = new THREE.Vector3();
  const _fitQ = new THREE.Vector3();
  function fitSubRect(box, subRect, pad = 0.88) {
    if (!box || W <= 0 || H <= 0) return;
    const [rx0, ry0, rx1, ry1] = subRect;
    const rw = Math.max(80, rx1 - rx0);
    const rh = Math.max(80, ry1 - ry0);
    const ndcCx = ((rx0 + rx1) / W) - 1;
    const ndcCy = 1 - ((ry0 + ry1) / H);
    const mx = Math.max(0.08, (rw / W) * pad);
    const my = Math.max(0.08, (rh / H) * pad);
    const c = view.V((box.x0 + box.x1) * 0.5, (box.y0 + box.y1) * 0.5, (box.z0 + box.z1) * 0.5);
    const corners = [];
    for (const x of [box.x0, box.x1]) {
      for (const y of [box.y0, box.y1]) {
        for (const z of [box.z0, box.z1]) corners.push(view.V(x, y, z));
      }
    }
    let d = Math.max(24, Math.max(box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0) * 2.1);
    for (let i = 0; i < 16; i++) {
      camera.position.copy(c).addScaledVector(DEFAULT_DIR, d);
      camera.lookAt(c);
      camera.updateMatrixWorld(true);
      const qc = _fitC.copy(c).project(camera);
      let m = 0;
      for (const p of corners) {
        const q = _fitQ.copy(p).project(camera);
        m = Math.max(m, Math.abs(q.x - qc.x) / mx, Math.abs(q.y - qc.y) / my);
      }
      if (!Number.isFinite(m) || m <= 0 || Math.abs(m - 1) < 1e-4) break;
      d = Math.max(24, d * m);
    }
    camera.position.copy(c).addScaledVector(DEFAULT_DIR, d);
    camera.lookAt(c);
    camera.updateMatrixWorld(true);
    const q = _fitC.copy(c).project(camera);
    const back = view.V(ndcCx - q.x, ndcCy - q.y, q.z).unproject(camera).sub(c);
    if ([back.x, back.y, back.z].every(Number.isFinite)) {
      camera.position.sub(back);
      controls.target.copy(c).sub(back);
    } else {
      controls.target.copy(c);
    }
    camera.lookAt(controls.target);
    controls.update();
  }

  const cardWidthOf = () => (W < 540 ? Math.min(358, W - 16) : W < 740 ? 306 : 348);

  function barBox() {
    const rootNode = host?.getRootNode?.();
    const bEl = rootNode && typeof rootNode.getElementById === 'function' ? rootNode.getElementById('bar') : null;
    if (!bEl || bEl.hidden || bEl.style.display === 'none') return null;
    const br = bEl.getBoundingClientRect();
    if (!(br.width > 0 && br.height > 0)) return null;
    const hr = host.getBoundingClientRect();
    const l = br.left - hr.left;
    const t = br.top - hr.top;
    const r = br.right - hr.left;
    const b = br.bottom - hr.top;
    if (r <= 4 || l >= W - 4 || b <= 4 || t >= H - 4) return null;
    return [l - 8, t - 12, r + 8, b + 8];
  }

  function barSafeBottom(minPx = 12) {
    const bb = barBox();
    return bb ? Math.max(minPx, Math.min(H - 96, H - bb[1])) : minPx;
  }

  function fitSegmentCamera(blocks) {
    if (!blocks || !blocks.length) return;
    const box = {
      x0: Math.min(...blocks.map((b) => b.x0)) - 6,
      x1: Math.max(...blocks.map((b) => b.x1)) + 6,
      y0: Math.min(...blocks.map((b) => b.y0)) - 6,
      y1: Math.max(...blocks.map((b) => b.y1)) + 8,
      z0: Math.min(...blocks.map((b) => b.z0)) - 2,
      z1: 1.5,
    };
    const cw = cardWidthOf();
    if (W < 540) {
      fitSubRect(box, [8, 4, W - 8, Math.max(68, H - 132)], 0.72);
    } else {
      const right3D = Math.max(180, Math.min(W * 0.58, W - cw - 54));
      const left3D = W > 1180 ? 54 : 20;
      const bot3D = Math.max(120, H - barSafeBottom(18));
      fitSubRect(box, [left3D, 18, right3D, bot3D], 0.84);
    }
  }

  function hideLensOverlay() {
    cardState = null;
    pillState = null;
    targetState = null;
    hideLine(lw);
    hideLine(lx);
    hideLine(lo);
    for (const d of DIMS) {
      hideLine(d.p);
      d.t.style.display = 'none';
    }
    pinW.style.display = 'none';
    pinX.style.display = 'none';
    targetCell.style.display = 'none';
    runW.style.display = 'none';
    runX.style.display = 'none';
    dropCell.style.display = 'none';
    bypassPill.style.display = 'none';
    for (const w of colWordNodes) w.hidden = true;
    for (const tb of tokBadges) tb.style.display = 'none';
  }

  function syncLabelVisibility(keepSet = null) {
    const majorOnly = lastSegN < 0 && activeCamKey === 'whole';
    for (const e of labelEntries) {
      const show = keepSet ? keepSet.has(e.id) : majorOnly ? e.major : e.group === activeCamKey;
      e.el.classList.toggle('seg', Boolean(keepSet && show));
      e.el.classList.toggle('off', !show);
    }
    for (const e of elidedEntries) {
      const show = keepSet ? keepSet.has(e.id) : majorOnly ? true : e.group === activeCamKey;
      e.el.classList.toggle('seg', Boolean(keepSet && show));
      e.el.classList.toggle('off', !show);
    }
  }

  function setCamPreset(key) {
    activeCamKey = key === 'reset' ? 'whole' : key;
    const box = data.groupBoxes[activeCamKey] || data.bounds;
    view.fit(box, DEFAULT_DIR, 0.9, [0, 0], false, activeCamKey === 'whole' ? 0.94 : 0.88);
    viewsEl.querySelectorAll('button[data-cam]').forEach((b) => {
      b.classList.toggle('on', b.dataset.cam === activeCamKey);
    });
    if (lastSegN < 0) syncLabelVisibility(null);
    dirty = true;
    scheduleFrame();
  }

  function showWhole() {
    lastSegN = -1;
    curSegRef = null;
    activeFocusBlocks = [];
    activeKeepSet = null;
    for (const b of data.blocks) {
      look.dimOne(b.id, 0);
      look.setRecv(b.id, 0);
      look.focus(b.id, null, 0);
      look.grow(b.id, null, 1, 0);
    }
    arrowBatch.syncDim(() => true, pageCol, 0);
    hideLensOverlay();
    dotcard.style.display = 'none';
    dotpill.style.display = 'none';
    host.classList.remove('inseg');
    setCamPreset('whole');
    syncLabelVisibility(null);
    dirty = true;
    scheduleFrame();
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
    if (seg.n === 15) return [['final_norm'], ['logits']];
    return null;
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
        look.grow(b.id, k, Math.max(0.03, c - k), axis);
      } else {
        look.grow(b.id, 0, prog, axis);
      }
    }
  }

  function buildTrayHtml(vis) {
    const t = vis.tray;
    if (!t) return '';
    const ph = vis.phase;
    const pu = vis.phaseU;
    const reveal = ph === 'pick' ? 0.35 : ph === 'pull' ? 0.55 + 0.45 * ease(pu) : 1;
    const showRes = ph !== 'pick' && (ph !== 'pull' || pu > 0.45);
    const sq = (comp, isWeight = false) => {
      const hex = onCard(P[comp]?.[isWeight ? 1 : 0] || P.attn[0]);
      return `<i class="dc-sq" style="background:${hex};border-color:${deep(hex)}"></i>`;
    };

    if (t.kind === 'tok_chips') {
      const chips = QWEN_TOKENS.map((tk, idx) => {
        const cls = idx === t.active ? 'dc-chip on' : idx <= t.upto ? 'dc-chip' : 'dc-chip dim';
        return `<span class="${cls}">${tk.text} → #${tk.id}</span>`;
      }).join('');
      return `<div class="dc-chips">${chips}</div><div class="dc-sum">${t.sumHtml}</div>`;
    }

    if (t.kind === 'moe_chips') {
      const chips = t.picks
        .map((p, idx) => `<span class="dc-chip ${idx === t.activeIdx ? 'on' : ''}">#${p.id} w=${p.weight.toFixed(2)}</span>`)
        .join('');
      return `<div class="dc-chips">${chips}<span class="dc-chip dim">其余 120 专家休眠 (0 FLOPs)</span></div><div class="dc-sum">${t.sumHtml}</div>`;
    }

    if (t.kind === 'cascade') {
      const tags = [0, 1, 2, Math.floor(t.numLayers * 0.5), t.numLayers - 1];
      const chips = tags
        .map((l) => `<span class="dc-chip ${l <= t.curL ? 'on' : ''}">L${String(l).padStart(2, '0')}</span>`)
        .join('<span class="dc-op">→</span>');
      const pct = Math.min(100, Math.round(((t.curL + 1) / t.numLayers) * 100));
      return `<div class="dc-chips" style="align-items:center">${chips}</div>
        <div class="dc-bar-row"><span class="dc-bar-lbl">KV 累积</span><div class="dc-bar-trk"><div class="dc-bar-fill" style="width:${pct}%"></div></div><span class="dc-bar-val">${t.cumKv}/${t.totalKv} KiB</span></div>
        <div class="dc-sum">${t.sumHtml}</div>`;
    }

    if (t.kind === 'bars') {
      const maxRows = W < 540 ? 2 : H < 500 ? 3 : t.bars.length;
      const rows = t.bars
        .slice(0, maxRows)
        .map(([lbl, frac, valTxt]) => {
          const wPct = Math.round(clamp01(frac * reveal) * 100);
          return `<div class="dc-bar-row"><span class="dc-bar-lbl">${lbl}</span><div class="dc-bar-trk"><div class="dc-bar-fill" style="width:${wPct}%"></div></div><span class="dc-bar-val">${valTxt}</span></div>`;
        })
        .join('');
      return `${rows}<div class="dc-sum">${t.sumHtml}</div>`;
    }

    if (t.kind === 'grid6') {
      const rIdx = t.activeRow;
      const hd = ['<span>Q\\K</span>', ...QWEN_TOKENS.map((w) => `<span class="hd">${w.text}</span>`)].join('');
      const rowIndices = W < 540 ? [rIdx] : H < 500 ? [0, 2, rIdx] : [0, 1, 2, 3, 4, 5];
      const body = [...new Set(rowIndices)]
        .map((i) => {
          const cells = [0, 1, 2, 3, 4, 5]
            .map((j) => {
              if (j > i) return `<span class="mask">−∞</span>`;
              return `<span class="${i === rIdx ? 'hi' : ''}">${RAW_6X6[i][j].toFixed(2)}</span>`;
            })
            .join('');
          return `<span class="hd">${QWEN_TOKENS[i].text}</span>${cells}`;
        })
        .join('');
      return `<div class="dc-grid6">${hd}${body}</div><div class="dc-sum">${t.sumHtml}</div>`;
    }

    if (t.kind === 'rope') {
      const isBasalt = currentTheme === 'basalt';
      const a0 = Math.atan2(-t.qIn[1], t.qIn[0]);
      const a1 = a0 + t.phi * 4.2; // amplified angle on dial for visual clarity
      const x0 = (23 + 16 * Math.cos(a0)).toFixed(1), y0 = (23 - 16 * Math.sin(a0)).toFixed(1);
      const x1 = (23 + 16 * Math.cos(a1)).toFixed(1), y1 = (23 - 16 * Math.sin(a1)).toFixed(1);
      const ringCol = isBasalt ? '#343C47' : '#CAC7BE';
      const beforeCol = isBasalt ? '#939BA8' : '#848C96';
      const afterCol = isBasalt ? '#FF6842' : '#E04F26';
      const dial = `<svg viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="16" fill="none" stroke="${ringCol}" stroke-dasharray="2.2 2"/><line x1="23" y1="23" x2="${x0}" y2="${y0}" stroke="${beforeCol}" stroke-width="1.6"/><line x1="23" y1="23" x2="${x1}" y2="${y1}" stroke="${afterCol}" stroke-width="2.2"/><circle cx="${x1}" cy="${y1}" r="2.6" fill="${afterCol}"/></svg>`;
      const eqs = t.rows
        .map(([lhs, sub, res]) => `<div class="dc-row">${sq('norm')}<span class="dc-expr">${lhs}${sub ? ` <small style="color:var(--muted)">(${sub})</small>` : ''}</span><span class="dc-res">= ${res}</span></div>`)
        .join('');
      return `<div class="dc-rope">${dial}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">${eqs}</div></div><div class="dc-sum">${t.sumHtml}</div>`;
    }

    // Default 'pairs' visual tray
    const maxR = W < 540 ? 1 : H < 500 ? 3 : t.rows.length;
    const rowsHtml = t.rows
      .slice(0, maxR)
      .map(([wTxt, xTxt, resTxt], idx) => {
        const stag = clamp01((reveal - idx * 0.08) / 0.75);
        return `<div class="dc-row" style="opacity:${(0.28 + 0.72 * stag).toFixed(2)}">${
          t.singleSq ? sq(t.compX) : `${sq(t.compW, true)}<span class="dc-op">${t.op}</span>${sq(t.compX)}`
        }<span class="dc-expr">${wTxt}${xTxt ? ` ${t.op} ${xTxt}` : ''}</span><span class="dc-res">${showRes ? `= ${resTxt}` : '…'}</span></div>`;
      })
      .join('');
    const ell = t.ellipsis ? `<div class="dc-ellipsis">${t.ellipsis}</div>` : '';
    return `${rowsHtml}${ell}<div class="dc-sum">${t.sumHtml}</div>`;
  }

  function buildPillHtml(pillSpec) {
    if (!pillSpec) return '';
    const swW = pillSpec.swW
      ? `<i class="sw row" style="background:${onCard(P[pillSpec.swW]?.[1] || P.attn[1])}"></i>`
      : '';
    const swX = pillSpec.swX
      ? `<i class="sw col" style="background:${onCard(P[pillSpec.swX]?.[0] || P.attn[0])}"></i>`
      : '';
    if (pillSpec.swW && pillSpec.swX && pillSpec.post !== undefined) {
      // Check order: if pre is empty and mid starts with ' ÷ ' or ' w_k' or ' X₀', swX may come first
      const xFirst = pillSpec.pre === '' && (pillSpec.mid.includes('÷') || pillSpec.mid.includes('w_k'));
      return xFirst
        ? `${pillSpec.pre}${swX}${pillSpec.mid}${swW}${pillSpec.post}<b>${pillSpec.val}</b>`
        : `${pillSpec.pre}${swW}${pillSpec.mid}${swX}${pillSpec.post}<b>${pillSpec.val}</b>`;
    }
    return `${pillSpec.pre || ''}${swW}${swX}${pillSpec.mid || ''}<b>${pillSpec.val}</b>`;
  }

  function focusSegment(seg, beatIdx = 0, beatFrac = 1) {
    if (!seg) return showWhole();
    const segChanged = seg.n !== lastSegN;
    lastSegN = seg.n;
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

    const vis = getStepVisual(seg.n, beatIdx, curFracRef, spec);
    const focusCol = vis.focusWord ?? 5;
    const groups = writeGroupsFor(seg);
    const nBeats = Math.max(1, seg.beats.length);
    const segProg = (beatIdx + curFracRef) / nBeats;

    for (const b of data.blocks) {
      const hit = keep.has(b.id);
      const ownerSeg = segOrderByBlock.get(b.id) || 0;
      const axis = b.orient === 'row' ? 1 : 0;
      look.dimOne(b.id, hit ? 0 : 0.82);

      if ((reads.has(b.id) || writes.has(b.id)) && b.kind === 'data' && vis.phase !== 'done') {
        const box = b.orient === 'row'
          ? [[0, focusCol, 0], [1e9, focusCol + 1, 1e9]]
          : [[focusCol, 0, 0], [focusCol + 1, 1e9, 1e9]];
        look.focus(b.id, box, 0.2);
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
      if (seg.n === 14 && data.stackIds.length > 0) {
        const sIdx = data.stackIds.indexOf(b.id);
        if (sIdx >= 0) {
          const sweep = clamp01((segProg - 0.14) / 0.72) * data.stackIds.length - sIdx;
          applyBlockWriteProgress(b, clamp01(sweep));
          continue;
        }
      }
      if (groups) {
        const gi = groups.findIndex((g) => g.includes(b.id));
        if (gi >= 0 && gi < beatIdx) applyBlockWriteProgress(b, 1);
        else if (gi > beatIdx) { look.setRecv(b.id, 0); look.grow(b.id, 0, 0, axis); }
        else {
          const gProg = curFracRef < 0.3 ? 0 : curFracRef < 0.92 ? (curFracRef - 0.3) / 0.62 : 1;
          applyBlockWriteProgress(b, gProg);
        }
      } else if (nBeats >= 3) {
        if (beatIdx === 0) applyBlockWriteProgress(b, 0);
        else if (beatIdx === 1) applyBlockWriteProgress(b, curFracRef < 0.42 ? 0 : 0.22);
        else applyBlockWriteProgress(b, curFracRef < 0.84 ? 0.22 + (curFracRef / 0.84) * 0.78 : 1);
      } else {
        applyBlockWriteProgress(b, clamp01((segProg - 0.25) / 0.65));
      }
    }

    activeKeepSet = keep;
    arrowBatch.syncDim((it) => keep.has(it.from) && keep.has(it.to), pageCol, 0.85);

    if (segChanged) {
      const camIds = new Set(seg.cameraIds || seg.focusIds);
      if (camIds.has('topk_prob')) camIds.add('topk_idx');
      if (camIds.has('layer_stack')) for (const sid of data.stackIds) camIds.add(sid);
      activeFocusBlocks = data.blocks.filter((b) => camIds.has(b.id));
      fitSegmentCamera(activeFocusBlocks);
    }

    dirty = true;
    scheduleFrame();
  }

  function deoverlapElidedLabels() {
    const pad = 5;
    const primary = [];
    const elidedMap = new Map();
    for (const l of view.labels || []) {
      if (!l.vis || !l.rect) continue;
      if (l.el.classList.contains('trunc')) elidedMap.set(l.el, l);
      else primary.push(l.rect);
    }
    const keptElided = [];
    for (const e of elidedEntries) {
      const l = elidedMap.get(e.el);
      if (!l || !l.vis || !l.rect) continue;
      const r = l.rect;
      const hitRect = (p) =>
        r.left - pad < p.right && p.left < r.right + pad && r.top - pad < p.bottom && p.top < r.bottom + pad;
      if (primary.some(hitRect) || keptElided.some(hitRect)) {
        l.vis = false;
        l.rect = null;
        e.el.style.display = 'none';
      } else {
        keptElided.push(r);
      }
    }
  }

  function renderComputationLens() {
    hideLensOverlay();
    if (!curSegRef) {
      dotcard.style.display = 'none';
      dotpill.style.display = 'none';
      return;
    }
    const seg = curSegRef;
    const isBasalt = currentTheme === 'basalt';
    const strokeOf = (hex) => (isBasalt ? liftBasalt(hex) : deep(hex));
    const vis = getStepVisual(seg.n, curBeatRef, curFracRef, spec);
    const curComp = segComp(seg, variant);
    const compAccent = ACCENTS[curComp] || (isBasalt ? '#FF6842' : '#E04F26');
    const outStroke = isBasalt ? '#FF6842' : deep(compAccent);
    dotcard.style.setProperty('--dot-accent', isBasalt ? liftBasalt(compAccent) : compAccent);
    dotlayer.style.setProperty('--dot-out', outStroke);
    const arrowPath = svg.querySelector('#dotarrow-path');
    if (arrowPath) {
      arrowPath.setAttribute('fill', outStroke);
      arrowPath.setAttribute('stroke', isBasalt ? 'rgba(11,13,16,.92)' : 'rgba(247,246,242,.94)');
    }

    // 1. Seg 1 floating BPE token badges right above token_ids [6] (evenly spaced so 6 badges never collide!)
    if (seg.n === 1 && data.B.token_ids) {
      const tb = data.B.token_ids;
      const [cxTok, topTok, ok] = px3((tb.x0 + tb.x1) * 0.5, tb.y1 + 5.8, 0.3);
      if (ok) {
        const pitch = Math.min(54, Math.floor((W - 24) / 6));
        const baseX = Math.max(pitch * 3 + 8, Math.min(W - pitch * 3 - 8, cxTok));
        const clampedY = Math.max(28, Math.min(H - 52, topTok - 2));
        for (let k = 0; k < 6; k++) {
          const sx = baseX + (k - 2.5) * pitch;
          const badge = tokBadges[k];
          badge.style.display = 'block';
          badge.style.left = `${Math.round(sx)}px`;
          badge.style.top = `${Math.round(clampedY)}px`;
          badge.dataset.sx = String(sx);
          badge.dataset.sy = String(clampedY);
          badge.classList.toggle('active', k === vis.focusWord);
        }
      }
    }

    // 2. Populate concise header + visual compute tray + swatch formula pill
    const cw = cardWidthOf();
    dotTagEl.textContent = vis.title;
    dotAllEl.innerHTML = vis.wholeHtml;
    dotOneEl.innerHTML = vis.oneHtml;
    dotTrayEl.innerHTML = buildTrayHtml(vis);
    dotcard.style.width = `${cw}px`;
    dotcard.style.display = 'block';

    dotFormulaEl.innerHTML = buildPillHtml(vis.pill);
    dotpill.style.maxWidth = `${cw}px`;
    dotFormulaEl.style.whiteSpace = W < 540 ? 'normal' : 'nowrap';
    dotpill.style.display = 'block';

    const ch = dotcard.offsetHeight || 150;
    const pw = Math.min(cw, dotpill.offsetWidth || 220);
    const ph = dotpill.offsetHeight || 30;
    const pillGap = W < 540 ? 4 : 6;
    const totalH = ch + pillGap + ph;

    // 3. Compute active 3D union screenBox and dock #dotcard + #dotpill right beside/below it (gap = 18..28px)
    const stemBlockIds = [vis.stems?.w?.id, vis.stems?.x?.id, vis.stems?.o?.id].filter((id) => id && data.B[id]);
    const activeBlocks = (stemBlockIds.length ? stemBlockIds : seg.focusIds)
      .map((id) => data.B[id])
      .filter(Boolean);
    const allKeepBlocks = (activeFocusBlocks.length ? activeFocusBlocks : activeBlocks);
    const tokBoxes = seg.n === 1
      ? tokBadges
          .filter((b) => b.style.display === 'block')
          .map((b) => {
            const sx = Number(b.dataset.sx || 0), sy = Number(b.dataset.sy || 0);
            return [sx - 26, sy - 30, sx + 26, sy + 2];
          })
      : [];
    const allKeepBoxes = allKeepBlocks.map(screenBox).concat(tokBoxes);
    const actBoxes = activeBlocks.map(screenBox).concat(tokBoxes);
    const unionOf = (bxs) => [
      Math.max(4, Math.min(...bxs.map((b) => b[0]))),
      Math.max(4, Math.min(...bxs.map((b) => b[1]))),
      Math.min(W - 4, Math.max(...bxs.map((b) => b[2]))),
      Math.min(H - 4, Math.max(...bxs.map((b) => b[3]))),
    ];
    const anchorBox = actBoxes.length ? unionOf(actBoxes) : [W * 0.15, H * 0.2, W * 0.48, H * 0.72];
    const full3DBox = allKeepBoxes.length ? unionOf(allKeepBoxes) : anchorBox;

    const edge = W < 540 ? 8 : 12;
    const dockGap = W < 540 ? 12 : 22;
    const hasFab = Boolean(siteMode);
    const fabBox = hasFab ? [W - 76, H - 66, W, H] : null;
    const barRect = barBox();
    const botSafe = barSafeBottom(edge);
    const botBound = Math.max(edge + 64, H - botSafe);
    const hr0 = host.getBoundingClientRect();
    let viewsBox = null;
    if (viewsEl && viewsEl.offsetWidth > 0 && viewsEl.offsetHeight > 0) {
      const vr = viewsEl.getBoundingClientRect();
      viewsBox = [vr.left - hr0.left - 8, vr.top - hr0.top - 6, vr.right - hr0.left + 8, vr.bottom - hr0.top + 8];
    }
    const activeLabelBoxes = (view.labels || [])
      .filter((l) => l.vis && l.rect)
      .map((l) => [l.rect.left - 3, l.rect.top - 3, l.rect.right + 3, l.rect.bottom + 3]);

    const acy = (anchorBox[1] + anchorBox[3]) * 0.5;
    const acx = (anchorBox[0] + anchorBox[2]) * 0.5;
    const clampX = (x) => Math.max(edge, Math.min(W - edge - cw, x));
    const clampY = (y) => Math.max(edge, Math.min(Math.max(edge, botBound - totalH), y));

    const cands = [];
    if (W < 540) {
      // On narrow mobile, #dotpill sits 4px ABOVE #dotcard facing the 3D blocks directly!
      const bandTop = Math.max(full3DBox[3] + dockGap + ph + pillGap, botBound - ch);
      cands.push([clampX(acx - cw * 0.5), Math.max(edge + ph + pillGap, Math.min(botBound - ch, bandTop))]);
      cands.push([clampX(acx - cw * 0.5), Math.max(edge + ph + pillGap, Math.min(botBound - ch, full3DBox[3] + dockGap + ph + pillGap))]);
    } else {
      const xCols = new Set([anchorBox[2] + dockGap, full3DBox[2] + dockGap, anchorBox[0] - dockGap - cw, full3DBox[0] - dockGap - cw]);
      for (const bBox of allKeepBoxes) {
        xCols.add(bBox[2] + dockGap);
        xCols.add(bBox[0] - dockGap - cw);
      }
      for (const rx of xCols) {
        const cxClamped = clampX(rx);
        cands.push([cxClamped, clampY(acy - totalH * 0.45)]);
        for (let y = edge; y <= Math.max(edge, botBound - totalH); y += 22) {
          cands.push([cxClamped, clampY(y)]);
        }
      }
      cands.push([clampX(acx - cw * 0.5), clampY(full3DBox[3] + dockGap)]);
      cands.push([clampX(acx - cw * 0.5), clampY(full3DBox[1] - dockGap - totalH)]);
    }

    let best = null;
    for (const [cx0, cy0] of cands) {
      const uBox = W < 540 ? [cx0, cy0 - pillGap - ph, cx0 + cw, cy0 + ch] : [cx0, cy0, cx0 + cw, cy0 + totalH];
      const cBox = [cx0, cy0, cx0 + cw, cy0 + ch];
      const hit3D = allKeepBoxes.reduce((s, b) => s + overArea(uBox, b), 0);
      const hitFab = fabBox ? overArea(uBox, fabBox) : 0;
      const hitBar = barRect ? overArea(uBox, barRect) : 0;
      const hitViews = viewsBox ? overArea(uBox, viewsBox) : 0;
      const hitLbl = activeLabelBoxes.reduce((s, b) => s + overArea(uBox, b), 0);
      const gKeep = allKeepBoxes.length ? Math.min(...allKeepBoxes.map((b) => rectGap(cBox, b))) : rectGap(cBox, anchorBox);
      const gStem = actBoxes.length ? Math.min(...actBoxes.map((b) => rectGap(cBox, b))) : gKeep;
      const distPen = gKeep < 12 ? (12 - gKeep) * 180 : gKeep <= 46 ? Math.abs(gKeep - 22) * 10 : 8000 + (gKeep - 46) * 400;
      const score = hit3D * 600 + (hitFab + hitBar + hitViews) * 1e6 + hitLbl * 8 + distPen + Math.min(180, gStem) * 1.4 + Math.abs(cy0 + ch * 0.5 - acy) * 0.25;
      if (!best || score < best.score) best = { x: cx0, y: cy0, score };
    }

    const cardX = Math.round(best.x);
    const cardY = Math.round(best.y);
    dotcard.style.left = `${cardX}px`;
    dotcard.style.top = `${cardY}px`;
    dotcard.style.transform = 'none';
    cardState = [cardX, cardY, cardX + cw, cardY + ch];

    let pillX = cardX;
    let pillY = W < 540 ? Math.max(4, cardY - pillGap - ph) : cardY + ch + pillGap;
    const pillHitsBar = (px0, py0) => (barRect ? overArea([px0, py0, px0 + pw, py0 + ph], barRect) > 0 : false);
    if (W >= 540 && (pillY + ph > botBound || pillHitsBar(pillX, pillY) || (fabBox && overArea([pillX, pillY, pillX + pw, pillY + ph], fabBox) > 0))) {
      if (fabBox && !pillHitsBar(Math.max(edge, fabBox[0] - pw - 6), pillY) && pillX + pw > fabBox[0] - 4 && cardX <= fabBox[0] - pw - 4 && pillY + ph <= botBound) {
        pillX = Math.max(edge, fabBox[0] - pw - 6);
      } else if (cardY - pillGap - ph >= 6) {
        pillY = cardY - pillGap - ph;
      } else {
        pillX = Math.max(edge, Math.min(W - pw - (fabBox ? 80 : 8), cardX));
        pillY = Math.max(4, botBound - ph);
      }
    }
    dotpill.style.left = `${Math.round(pillX)}px`;
    dotpill.style.top = `${Math.round(pillY)}px`;
    dotpill.style.transform = 'none';
    pillState = [pillX, pillY, pillX + pw, pillY + ph];
    window.__qwenCardMetrics = {
      gapTo3D: allKeepBoxes.length ? Math.min(...allKeepBoxes.map((b) => rectGap(cardState, b))) : rectGap(cardState, anchorBox),
      over3D: allKeepBoxes.reduce((s, b) => s + overArea(cardState, b) + overArea(pillState, b), 0),
    };
    view.hideUnderUI(['title', 'legend', 'views', 'dotcard', 'dotpill', 'bar', 'webgl-lost']);

    const hr = host.getBoundingClientRect();
    const pillRect = dotpill.getBoundingClientRect();
    const swRowEl = dotFormulaEl.querySelector('.sw.row');
    const swColEl = dotFormulaEl.querySelector('.sw.col');
    const valBoldEl = dotFormulaEl.querySelector('b');

    const elemPort = (el, fallbackFrac = 0.5) => {
      if (!el) return [pillState[0] + pw * fallbackFrac, (pillState[1] + pillState[3]) * 0.5];
      const r = el.getBoundingClientRect();
      return [(r.left + r.right) * 0.5 - hr.left, (r.top + r.bottom) * 0.5 - hr.top];
    };
    const pillBorderDock = (innerPt, targetPt) => {
      if (targetPt[0] < pillState[0] - 8) return [pillState[0], innerPt[1]];
      if (targetPt[0] > pillState[2] + 8) return [pillState[2], innerPt[1]];
      return targetPt[1] < (pillState[1] + pillState[3]) * 0.5
        ? [innerPt[0], pillState[1]]
        : [innerPt[0], pillState[3]];
    };

    const cardHard = [cardState[0] - 3, cardState[1] - 3, cardState[2] + 3, cardState[3] + 3];
    const pillInner = [pillState[0] + 3, pillState[1] + 3, pillState[2] - 3, pillState[3] - 3];
    const stemHard = pillInner[2] > pillInner[0] && pillInner[3] > pillInner[1] ? [cardHard, pillInner] : [cardHard];
    const curLabelBoxes = () =>
      (view.labels || [])
        .filter((l) => l.vis && l.rect)
        .map((l) => [l.rect.left - 3, l.rect.top - 2, l.rect.right + 3, l.rect.bottom + 2]);
    const lineDraw = vis.phase === 'pick' ? Math.max(0.9, ease(vis.phaseU * 2.2)) : 1;

    // 4. Curved read stems (lw, lx) & output arrow (lo) with perimeter detours around #dotcard + #dotpill
    const w3 = slicePoint2D(vis.stems?.w);
    if (w3 && w3[2]) {
      const wCol = strokeOf(onCard(P[vis.stems.w.comp]?.[1] || P.attn[1]));
      const dockW = pillBorderDock(elemPort(swRowEl, 0.28), w3);
      lw.style.stroke = wCol;
      syncLine(lw, routeBezier(w3, dockW, stemHard, curLabelBoxes(), 1), lineDraw, 0.95, false);
      pinW.style.background = wCol;
      pinW.style.display = 'block';
      pinW.style.left = `${Math.round(w3[0])}px`;
      pinW.style.top = `${Math.round(w3[1])}px`;
    }

    const x3 = slicePoint2D(vis.stems?.x);
    if (x3 && x3[2]) {
      const xCol = strokeOf(onCard(P[vis.stems.x.comp]?.[0] || P.attn[0]));
      const dockX = pillBorderDock(elemPort(swColEl, 0.52), x3);
      lx.style.stroke = xCol;
      syncLine(lx, routeBezier(x3, dockX, stemHard, curLabelBoxes(), -1), lineDraw, 0.95, false);
      pinX.style.background = xCol;
      pinX.style.display = 'block';
      pinX.style.left = `${Math.round(x3[0])}px`;
      pinX.style.top = `${Math.round(x3[1])}px`;
    }

    const o3 = slicePoint2D(vis.stems?.o);
    const showOut = vis.phase === 'sum' ? ease(vis.phaseU * 1.5) : vis.phase === 'place' || vis.phase === 'sweep' || vis.phase === 'done' ? 1 : 0;
    if (o3 && o3[2] && !ptInBox(o3, cardHard) && !ptInBox(o3, pillState)) {
      const oHex = onCard(P[vis.stems.o.comp]?.[0] || compAccent);
      const oStroke = strokeOf(oHex);
      targetCell.style.color = oStroke;
      targetCell.style.display = 'block';
      targetCell.style.left = `${Math.round(o3[0])}px`;
      targetCell.style.top = `${Math.round(o3[1])}px`;
      targetState = [o3[0] - 10, o3[1] - 10, o3[0] + 10, o3[1] + 10];
      if (showOut > 0.04) {
        const dockO = pillBorderDock(elemPort(valBoldEl, 0.82), o3);
        syncLine(lo, routeBezier(dockO, o3, stemHard, curLabelBoxes(), 1), showOut, 0.96, true);
      }
    }

    // Hide any .l / .trunc label crossed by active lw/lx/lo stems or overlapped by target reticle (using exact DOM rects)
    const activeLines = [lw, lx, lo].filter((ln) => ln.style.display === 'block' && ln._pts.length >= 2);
    const liveDomLabelBoxes = [];
    for (const l of view.labels || []) {
      const el = l.el;
      if (!el || el.classList.contains('off') || el.style.display === 'none' || el.offsetWidth <= 0) continue;
      const dr = el.getBoundingClientRect();
      const lb = [dr.left - hr.left - 3, dr.top - hr.top - 2, dr.right - hr.left + 3, dr.bottom - hr.top + 2];
      const hitTarget = targetState && overArea(lb, targetState) > 0;
      const hitStem = activeLines.some((ln) => {
        for (let i = 1; i < ln._pts.length; i++) {
          if (segHitsBox(ln._pts[i - 1], ln._pts[i], lb)) return true;
        }
        return false;
      });
      if (hitTarget || hitStem) {
        l.vis = false;
        l.rect = null;
        el.style.display = 'none';
      } else {
        liveDomLabelBoxes.push(lb);
      }
    }

    // 5. Seg 5 explicit V-bypass indicator below V block (seeded into badgeAvoid so runners never touch it)
    const bypassRects = [];
    if (vis.bypassV && data.B.V && W >= 520) {
      const vb = data.B.V;
      const [vx, vy, vok] = px3((vb.x0 + vb.x1) * 0.5, vb.y0 - 2.8, 0.3);
      if (vok && !ptInBox([vx, vy], cardState) && !ptInBox([vx, vy], pillState) && (!barRect || !ptInBox([vx, vy], barRect))) {
        const bx = Math.round(Math.max(48, Math.min(W - 48, vx)));
        const by = Math.round(Math.min(botBound - 14, vy + 8));
        const bRect = [bx - 42, by - 13, bx + 42, by + 13];
        if (!barRect || overArea(bRect, barRect) === 0) {
          bypassPill.style.display = 'block';
          bypassPill.style.left = `${bx}px`;
          bypassPill.style.top = `${by}px`;
          bypassRects.push(bRect);
        }
      }
    }

    // 6. Place runner & drop badges with full padded bounding-box collision avoidance
    const badgeAvoid = [
      [cardState[0] - 5, cardState[1] - 5, cardState[2] + 5, cardState[3] + 5],
      [pillState[0] - 5, pillState[1] - 5, pillState[2] + 5, pillState[3] + 5],
      ...(barRect ? [barRect] : []),
      ...(viewsBox ? [viewsBox] : []),
      ...(targetState ? [targetState] : []),
      ...tokBoxes,
      ...bypassRects,
      ...liveDomLabelBoxes,
    ];
    const placeBadgeOnLine = (badgeEl, line, baseFrac, text, bg, stroke) => {
      if (!line || line.style.display !== 'block' || line._len < 42 || !text) return;
      badgeEl.textContent = text;
      badgeEl.style.background = bg;
      badgeEl.style.borderColor = stroke;
      badgeEl.style.left = '0px';
      badgeEl.style.top = '0px';
      badgeEl.style.display = 'block';
      const hw = Math.max(18, (badgeEl.offsetWidth || 44) * 0.5 + 5);
      const hh = Math.max(12, (badgeEl.offsetHeight || 20) * 0.5 + 4);
      const baseS = line._len * baseFrac;
      for (const ds of [0, -14, 14, -28, 28, -42, 42]) {
        const s = Math.max(hw + 4, Math.min(line._len - hw - 4, baseS + ds));
        const [bx, by] = pointAtLen(line, s);
        const rBox = [bx - hw, by - hh, bx + hw, by + hh];
        if (rBox[0] < 6 || rBox[2] > W - 6 || rBox[1] < 6 || rBox[3] > botBound) continue;
        if (badgeAvoid.some((ob) => overArea(rBox, ob) > 0)) continue;
        badgeAvoid.push(rBox);
        badgeEl.style.left = `${Math.round(bx)}px`;
        badgeEl.style.top = `${Math.round(by)}px`;
        return;
      }
      badgeEl.style.display = 'none';
    };

    if (vis.phase === 'pull' || vis.phase === 'op' || vis.phase === 'sweep') {
      if (w3 && w3[2]) {
        const bgW = onCard(P[vis.stems.w.comp]?.[1] || P.attn[1]);
        placeBadgeOnLine(runW, lw, 0.24 + ((vis.phaseU * 1.4) % 1) * 0.52, vis.stems.w.valText, bgW, deep(bgW));
      }
      if (x3 && x3[2]) {
        const bgX = onCard(P[vis.stems.x.comp]?.[0] || P.attn[0]);
        placeBadgeOnLine(runX, lx, 0.28 + ((vis.phaseU * 1.4 + 0.28) % 1) * 0.5, vis.stems.x.valText, bgX, deep(bgX));
      }
    }
    if ((vis.phase === 'place' || vis.phase === 'sweep') && o3 && o3[2]) {
      const bgO = onCard(P[vis.stems.o.comp]?.[0] || compAccent);
      const dFrac = vis.phase === 'place' ? clamp01(0.2 + vis.phaseU * 0.62) : 0.52;
      placeBadgeOnLine(dropCell, lo, dFrac, vis.stems.o.dropText, bgO, deep(bgO));
    }

    // 7. 6-word column headers above primary 6-col active block (when not Seg 1)
    const hbId = seg.n === 1 ? null : seg.n === 2 ? 'embed_out' : (seg.writeIds || []).find((id) => data.B[id]?.orient === 'col' && data.B[id]?.div[0] === 6);
    const hb = hbId ? data.B[hbId] : null;
    const occupied = [...badgeAvoid];
    const lineHitsRect = (rBox) =>
      activeLines.some((ln) => {
        for (let i = 1; i < ln._pts.length; i++) if (segHitsBox(ln._pts[i - 1], ln._pts[i], rBox)) return true;
        return false;
      });
    if (hb && W >= 560) {
      const p0 = px3(hb.x0, hb.y1 + 1.8, 0.3);
      const p1 = px3(hb.x1, hb.y1 + 1.8, 0.3);
      if (p0[2] && p1[2] && Math.abs(p1[0] - p0[0]) / 6 >= 25) {
        for (let k = 0; k < 6; k++) {
          const [cx0, cy0, ok] = px3(hb.x0 + ((k + 0.5) / 6) * (hb.x1 - hb.x0), hb.y1 + 2.0, 0.3);
          const node = colWordNodes[k];
          if (!ok || cy0 < 28) continue;
          const rBox = [cx0 - 20, cy0 - 24, cx0 + 20, cy0 + 2];
          if (occupied.some((ob) => overArea(rBox, ob) > 0) || lineHitsRect(rBox)) continue;
          occupied.push(rBox);
          node.hidden = false;
          node.classList.toggle('now', k === vis.focusWord);
          node.style.left = `${Math.round(cx0)}px`;
          node.style.top = `${Math.round(cy0)}px`;
        }
      }
    }

    // 8. GLM-style 3D edge dimension brackets (6 个词, 每词 4096 维, 32 头 × 128)
    if (W >= 540 && vis.dims) {
      vis.dims.slice(0, DIMS.length).forEach(([bid, axisKind, txt], idx) => {
        const b = data.B[bid];
        const d = DIMS[idx];
        if (!b || !d) return;
        let a2, b2, nx = 0, ny = 0;
        if (axisKind === 'words') {
          a2 = px3(b.x0, b.y0, b.z1);
          b2 = px3(b.x1, b.y0, b.z1);
          ny = 1;
        } else if (axisKind === 'cols') {
          a2 = px3(b.x0, b.y1, b.z1);
          b2 = px3(b.x0, b.y0, b.z1);
          nx = -1;
        } else {
          a2 = px3(b.x1, b.y1, b.z1);
          b2 = px3(b.x1, b.y1, b.z0);
          nx = 0.7;
          ny = -0.7;
        }
        if (!a2[2] || !b2[2] || Math.hypot(b2[0] - a2[0], b2[1] - a2[1]) < 22) return;
        const off = 9;
        const p0 = [a2[0] + nx * off, a2[1] + ny * off];
        const p1 = [b2[0] + nx * off, b2[1] + ny * off];
        d.t.textContent = txt;
        d.t.style.display = 'block';
        const tw = d.t.offsetWidth || 68;
        const th = d.t.offsetHeight || 18;
        const mx = (p0[0] + p1[0]) * 0.5 + nx * (tw * 0.5 + 5) - tw * 0.5;
        const my = (p0[1] + p1[1]) * 0.5 + ny * (th * 0.5 + 4) - th * 0.5;
        const tBox = [mx - 3, my - 2, mx + tw + 3, my + th + 2];
        if (tBox[0] < 6 || tBox[2] > W - 6 || tBox[1] < 6 || tBox[3] > botBound || occupied.some((ob) => overArea(tBox, ob) > 0)) {
          d.t.style.display = 'none';
          return;
        }
        occupied.push(tBox);
        d.p.setAttribute(
          'd',
          `M${(p0[0] - nx * 3).toFixed(1)} ${(p0[1] - ny * 3).toFixed(1)} L${(p0[0] + nx * 3).toFixed(1)} ${(p0[1] + ny * 3).toFixed(1)} M${p0[0].toFixed(1)} ${p0[1].toFixed(1)} L${p1[0].toFixed(1)} ${p1[1].toFixed(1)} M${(p1[0] - nx * 3).toFixed(1)} ${(p1[1] - ny * 3).toFixed(1)} L${(p1[0] + nx * 3).toFixed(1)} ${(p1[1] + ny * 3).toFixed(1)}`,
        );
        d.p.style.display = 'block';
        d.t.style.left = `${Math.round(mx)}px`;
        d.t.style.top = `${Math.round(my)}px`;
      });
    }
  }

  function scheduleFrame() {
    if (disposed || rafId || document.hidden) return;
    rafId = requestAnimationFrame(frame);
  }

  viewsEl.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    if (btn.dataset.variant && btn.dataset.variant !== variant && onVariantChange) {
      onVariantChange(btn.dataset.variant);
    } else if (btn.dataset.cam) {
      setCamPreset(btn.dataset.cam);
    }
  }, { signal });
  controls.addEventListener('change', () => { dirty = true; scheduleFrame(); });
  const onVisChange = () => {
    if (document.hidden && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    else if (!document.hidden) { dirty = true; scheduleFrame(); }
  };
  document.addEventListener('visibilitychange', onVisChange, { signal });

  const ro = new ResizeObserver(() => {
    const r = host.getBoundingClientRect();
    const nw = Math.max(260, Math.round(r.width));
    const nh = Math.max(220, Math.round(r.height));
    if (nw === W && nh === H) return;
    W = nw;
    H = nh;
    syncResponsiveClasses();
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(nextDpr);
    renderer.setSize(W, H, false);
    look.setResolution(nextDpr, H);
    view.resize(W, H);
    if (lastSegN > 0 && activeFocusBlocks.length) {
      fitSegmentCamera(activeFocusBlocks);
    } else {
      const box = data.groupBoxes[activeCamKey] || data.bounds;
      view.fit(box, DEFAULT_DIR, 0.9, [0, 0], false, activeCamKey === 'whole' ? 0.94 : 0.88);
    }
    dirty = true;
    scheduleFrame();
  });
  ro.observe(host);

  setCamPreset('whole');

  const resolvedInitialStep = parseQwenStageStep(initialStep);
  if (mode === 'play' && resolvedInitialStep > 0) {
    const initSeg = QWEN_SEGMENTS[resolvedInitialStep - 1];
    if (initSeg) {
      focusSegment(initSeg, Math.max(0, initSeg.beats.length - 1), 1);
    }
  }

  function setTheme(nextTheme) {
    if (disposed) return;
    const normalized = nextTheme === 'basalt' ? 'basalt' : 'porcelain';
    if (normalized === currentTheme) return;
    currentTheme = normalized;
    applyThemeToScene(currentTheme);
    dirty = true;
    scheduleFrame();
  }

  function frame() {
    rafId = 0;
    if (disposed || document.hidden) return;
    const moved = controls.update();
    if (moved || dirty) {
      renderer.render(scene, camera);
      view.place();
      view.hideUnderUI(['title', 'legend', 'views', 'bar', 'webgl-lost']);
      deoverlapElidedLabels();
      renderComputationLens();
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
    setTheme,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      ac.abort();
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
      look.dispose?.();
      renderer.forceContextLoss?.();
      renderer.dispose();
      host.innerHTML = '';
    },
  };
}
