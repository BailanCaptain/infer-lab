// Deterministic visual computation trace for all 16 steps of Qwen3-8B (Dense) and Qwen3-30B-A3B (MoE).
// Drives GLM-class step-by-step cell pairing, curved stems (lw/lx/lo), gliding runners, drop reticles, and 6-word sweeps.
import { QWEN_TOKENS } from './qwen-spec.js';

export function computeQwenMoeHandCalc() {
  const logits = new Float32Array(128);
  for (let e = 0; e < 128; e++) logits[e] = -1.6 + ((e * 17) % 13) * 0.05;
  const featured = [
    [19, 3.4, [0.42, -0.18]],
    [57, 2.95, [0.31, 0.24]],
    [4, 2.65, [-0.15, 0.36]],
    [83, 2.4, [0.28, 0.12]],
    [102, 2.15, [-0.22, 0.19]],
    [36, 1.95, [0.16, -0.25]],
    [121, 1.8, [0.25, 0.08]],
    [68, 1.65, [-0.1, 0.21]],
  ];
  const sliceMap = new Map();
  for (const [id, l, sl] of featured) {
    logits[id] = l;
    sliceMap.set(id, sl);
  }
  let maxL = -Infinity;
  for (let i = 0; i < 128; i++) if (logits[i] > maxL) maxL = logits[i];
  let sumExp = 0;
  const exps = new Float32Array(128);
  for (let i = 0; i < 128; i++) {
    exps[i] = Math.exp(logits[i] - maxL);
    sumExp += exps[i];
  }
  const probs = new Float32Array(128);
  for (let i = 0; i < 128; i++) probs[i] = exps[i] / sumExp;
  const ids = Array.from({ length: 128 }, (_, i) => i)
    .sort((a, b) => probs[b] - probs[a] || a - b)
    .slice(0, 8);
  let top8RawSum = 0;
  for (const id of ids) top8RawSum += probs[id];
  let c0 = 0;
  let c1 = 0;
  const picks = ids.map((id, idx) => {
    const p = probs[id];
    const w = p / top8RawSum;
    const sl = sliceMap.get(id) || [0, 0];
    const w0 = w * sl[0];
    const w1 = w * sl[1];
    c0 += w0;
    c1 += w1;
    return { rank: idx + 1, id, logit: logits[id], prob: p, weight: w, sl, weighted: [w0, w1] };
  });
  return { top8RawSum, picks, combined: [c0, c1] };
}

export const MOE_HAND_CALC = computeQwenMoeHandCalc();

export const RAW_6X6 = [
  [1.42, null, null, null, null, null],
  [0.65, 1.58, null, null, null, null],
  [0.48, 0.92, 1.74, null, null, null],
  [0.31, 0.74, 1.15, 1.52, null, null],
  [0.26, 0.68, 1.08, 0.94, 1.66, null],
  [0.22, 0.84, 1.36, 0.62, 1.12, 1.48],
];

export const PROBS_6X6 = RAW_6X6.map((row, i) => {
  const valid = row.slice(0, i + 1);
  const mx = Math.max(...valid);
  const ex = valid.map((v) => Math.exp(v - mx));
  const s = ex.reduce((a, b) => a + b, 0);
  return row.map((_, j) => (j <= i ? ex[j] / s : 0));
});

export const sgn = (v, d = 3) => (v >= 0 ? `+${v.toFixed(d)}` : `−${Math.abs(v).toFixed(d)}`);
const wLbl = (j) => `第 ${j + 1} 词「${QWEN_TOKENS[j].text}」`;
const sweepWord = (u) => (u >= 0.84 ? 5 : Math.min(5, Math.floor((u / 0.84) * 6)));

// Deterministic per-word scalar sample so sweeping across 6 words updates live numbers cleanly
function wordShift(base, j, step = 0.09) {
  const delta = [0.24, -0.17, 0.13, -0.21, 0.08, 0][j] || 0;
  return base + delta * (step / 0.09);
}

// Standard 3-beat phase mapper: Beat 0 (pick -> pull -> op), Beat 1 (sum -> place), Beat 2 (6-word sweep -> done)
function stdPhase(beatIdx, f) {
  if (beatIdx === 0) {
    if (f < 0.24) return ['pick', f / 0.24];
    if (f < 0.62) return ['pull', (f - 0.24) / 0.38];
    return ['op', (f - 0.62) / 0.38];
  }
  if (beatIdx === 1) {
    if (f < 0.44) return ['sum', f / 0.44];
    return ['place', (f - 0.44) / 0.56];
  }
  return f < 0.84 ? ['sweep', f / 0.84] : ['done', (f - 0.84) / 0.16];
}

// Single-beat compact phase mapper for multi-stage segments (Seg 4, 5, 10, 12, 15)
function subPhase(f) {
  if (f < 0.03) return ['pick', f / 0.03];
  if (f < 0.48) return ['op', (f - 0.03) / 0.45];
  if (f < 0.82) return ['place', (f - 0.48) / 0.34];
  return ['done', (f - 0.82) / 0.18];
}

export function getStepVisual(segN, beatIdx, beatFrac, spec) {
  const H = spec.hidden;
  const isMoe = spec.ffnKind === 'moe';
  const r = spec.gqaRatio;
  const nKV = spec.numKvHeads;
  const f = Math.max(0, Math.min(1, beatFrac));

  switch (segN) {
    case 1: {
      const j = beatIdx === 0 ? 0 : beatIdx === 1 ? Math.min(5, Math.floor(f * 6)) : 5;
      const tk = QWEN_TOKENS[j];
      const [ph, pu] = beatIdx === 0 ? ['pick', f] : beatIdx === 1 ? ['place', (f * 6) % 1] : ['done', f];
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `01 · 输入分词 · ${wLbl(j)} → #${tk.id}`,
        wholeHtml: `<i>整块</i>原句 6 词 → <b>token_ids [6]</b>（1 词占 1 列）`,
        oneHtml: `<i>当前</i>「${tk.text}」查 151,936 词表 → 整数编号 <b>#${tk.id}</b> 落入第 ${j + 1} 列`,
        pill: { pre: 'BPE(', swX: 'embed', mid: `「${tk.text}」) → `, val: String(tk.id) },
        stems: {
          w: null,
          x: { tokChip: j, valText: tk.text, comp: 'embed' },
          o: { id: 'token_ids', col: j, dropText: String(tk.id), comp: 'embed' },
        },
        dims: [['token_ids', 'words', '6 个词编号']],
        tray: {
          kind: 'tok_chips',
          upto: beatIdx === 0 ? -1 : beatIdx === 1 ? j : 5,
          active: j,
          sumHtml: `6 列词元编号就位 → 准备按行号索引词嵌入表 <b>E [151936, ${H}]</b>`,
        },
      };
    }

    case 2: {
      const [ph, pu] = stdPhase(beatIdx, f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const tk = QWEN_TOKENS[j];
      const c0 = wordShift(0.6, j);
      const c1 = wordShift(-0.8, j, -0.07);
      const ready = ph === 'sum' || ph === 'place' || ph === 'sweep' || ph === 'done';
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `02 · 词表查表 · ${wLbl(j)} #${tk.id}`,
        wholeHtml: `<i>整块</i>ids <b>[6]</b> 查表 E <b>[151936, ${H}]</b> → X₀ <b>[6, ${H}]</b>`,
        oneHtml: `<i>${ph === 'sweep' ? '横扫' : '正在算'}</i>按编号 <b>#${tk.id}</b> 直取 E 第 ${tk.id} 行 → 第 ${j + 1} 列（0 次乘法）`,
        pill: { pre: 'E[', swW: 'embed', mid: ', ', swX: 'embed', post: ` #${tk.id}] = `, val: ready ? sgn(c0, 3) : '?' },
        stems: {
          w: { id: 'W_embed', rowFrac: 0.62, valText: sgn(c0, 3), comp: 'embed' },
          x: { id: 'token_ids', col: j, valText: `#${tk.id}`, comp: 'embed' },
          o: beatIdx >= 2 && f > 0.55
            ? { id: 'residual_in', col: j, dropText: sgn(c0, 2), comp: 'resid' }
            : { id: 'embed_out', col: j, dropText: sgn(c0, 3), comp: 'embed' },
        },
        dims: [['embed_out', 'words', '6 个词'], ['embed_out', 'cols', `每词 ${H} 维`]],
        tray: {
          kind: 'pairs',
          compW: 'embed',
          compX: 'embed',
          op: '→',
          rows: [
            [`E[#${tk.id}, 0]`, `第 ${j + 1} 列 c₀`, sgn(c0, 3)],
            [`E[#${tk.id}, 1]`, `第 ${j + 1} 列 c₁`, sgn(c1, 3)],
            [`E[#${tk.id}, 2]`, `第 ${j + 1} 列 c₂`, sgn(wordShift(0.31, j), 3)],
            [`E[#${tk.id}, ${H - 1}]`, `第 ${j + 1} 列末维`, sgn(wordShift(0.5, j), 3)],
          ],
          ellipsis: `⋮ 其余 ${H - 4} 维整行直取（与 LM Head 不共享权重）`,
          sumHtml: `抽出 <b>[${H}]</b> 词向量落入 X₀ 第 ${j + 1} 列，并送入右侧单路残差主干`,
        },
      };
    }

    case 3:
    case 11: {
      const isFfn = segN === 11;
      const srcId = isFfn ? 'residual_mid' : 'residual_in';
      const gId = isFfn ? 'gamma_ffn' : 'gamma_attn';
      const dstId = isFfn ? 'x_ffn' : 'x_attn';
      const x0 = isFfn ? 0.74 : 0.6;
      const x1 = isFfn ? -0.54 : -0.8;
      const rms = isFfn ? 0.648 : 0.65;
      const g0 = isFfn ? 1.02 : 1.04;
      const g1 = isFfn ? 0.98 : 0.96;
      const [ph, pu] = stdPhase(beatIdx, f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const vx0 = wordShift(x0, j, 0.06);
      const vx1 = wordShift(x1, j, -0.05);
      const y0 = (vx0 / rms) * g0;
      const y1 = (vx1 / rms) * g1;
      const sqMode = beatIdx === 0 && f < 0.62;
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `${isFfn ? '11 · 前馈前' : '03 · 注意力前'} RMSNorm · ${wLbl(j)}`,
        wholeHtml: `<i>整块</i>${isFfn ? 'res₁' : 'X₀'} <b>[6, ${H}]</b> ÷ rms ⊙ ${isFfn ? 'γ₂' : 'γ₁'} <b>[${H}]</b> → ${isFfn ? 'X_ffn' : 'X_n'} <b>[6, ${H}]</b>`,
        oneHtml: sqMode
          ? `<i>先求 rms</i>${wLbl(j)} <b>[${H}]</b> 逐维平方求均方根 → <b>rms = ${rms.toFixed(3)}</b>`
          : `<i>${ph === 'sweep' ? '横扫' : '再缩放'}</i>每个数 ÷ ${rms.toFixed(3)} × ${isFfn ? 'γ₂' : 'γ₁'} → 尺度拉齐（右侧主干原值保留）`,
        pill: sqMode
          ? { pre: 'rms(', swX: 'resid', mid: ') = √(mean(x²)+ε) = ', val: f > 0.42 ? rms.toFixed(3) : '?' }
          : { pre: '', swX: 'resid', mid: ` ÷ ${rms.toFixed(3)} × `, swW: 'norm', post: ' = ', val: beatIdx >= 1 || f > 0.8 ? sgn(y0, 3) : '?' },
        stems: {
          w: sqMode ? null : { id: gId, rowFrac: 0.25, valText: g0.toFixed(2), comp: 'norm' },
          x: { id: srcId, col: j, valText: sgn(vx0, 3), comp: 'resid' },
          o: { id: dstId, col: j, dropText: sgn(y0, 3), comp: 'norm' },
        },
        dims: [[dstId, 'words', '6 个词'], [dstId, 'cols', `每词 ${H} 维`]],
        tray: {
          kind: 'pairs',
          compW: sqMode ? 'resid' : 'norm',
          compX: 'resid',
          op: sqMode ? '²' : '×',
          singleSq: sqMode,
          rows: sqMode
            ? [
                [`${sgn(vx0, 3)}²`, '', (vx0 * vx0).toFixed(4)],
                [`${sgn(vx1, 3)}²`, '', (vx1 * vx1).toFixed(4)],
                [`+0.310²`, '', '0.0961'],
                [`−0.450²`, '', '0.2025'],
              ]
            : [
                [`${sgn(vx0, 2)}÷${rms.toFixed(2)}`, `γ=${g0.toFixed(2)}`, sgn(y0, 3)],
                [`${sgn(vx1, 2)}÷${rms.toFixed(2)}`, `γ=${g1.toFixed(2)}`, sgn(y1, 3)],
                [`+0.31÷${rms.toFixed(2)}`, `γ=1.01`, sgn((0.31 / rms) * 1.01, 3)],
                [`−0.45÷${rms.toFixed(2)}`, `γ=0.99`, sgn((-0.45 / rms) * 0.99, 3)],
              ],
          ellipsis: `⋮ 其余 ${H - 4} 维共用本词 rms = ${rms.toFixed(3)}`,
          sumHtml: `均方根 <b>rms = ${rms.toFixed(3)}</b> · 主干 ${isFfn ? 'res₁' : 'X₀'} 无损旁路直通`,
        },
      };
    }

    case 4: {
      const isKV = beatIdx === 1;
      const isSweep = beatIdx >= 2;
      const [ph, pu] = isSweep ? (f < 0.84 ? ['sweep', f / 0.84] : ['done', 1]) : subPhase(f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const hIdx = ph === 'sweep' ? Math.min(31, Math.floor(pu * 32)) : 0;
      const kvIdx = Math.floor(hIdx / r);
      const outVal = isKV ? wordShift(1.2, j, 0.08) : wordShift(1.8, j, 0.11);
      return {
        focusWord: j,
        focusHead: isKV ? kvIdx : hIdx,
        phase: ph,
        phaseU: pu,
        title: `04 · GQA 投影 · ${wLbl(j)} · ${isKV ? `共享 KV 头 ${kvIdx}/${nKV}` : `查询头 Q${hIdx}/32`}`,
        wholeHtml: `<i>整块</i>X_n <b>[6, ${H}]</b> → Q <b>[6, 32, 128]</b> · K,V <b>[6, ${nKV}, 128]</b>（${r}Q:1KV）`,
        oneHtml: isKV
          ? `<i>K/V 分组</i>X_n × W_k/W_v → 仅投出 <b>${nKV}</b> 个 KV 头（每 ${r} 个 Q 头共读 1 组 KV）`
          : `<i>${ph === 'sweep' ? '32头横扫' : '点积'}</i>X_n <b>[${H}]</b> · W_q 头 ${hIdx} 列 → <b>1</b> 个数`,
        pill: {
          pre: 'dot(',
          swW: 'attn',
          mid: isKV ? ' W_k, ' : ' W_q, ',
          swX: 'norm',
          post: ' X_n) = ',
          val: ph === 'pick' ? '?' : sgn(outVal, 3),
        },
        stems: {
          w: { id: isKV ? 'W_k' : 'W_q', head: isKV ? kvIdx : hIdx, valText: isKV ? '+0.42' : '+0.58', comp: 'attn' },
          x: { id: 'x_attn', col: j, valText: '+0.960', comp: 'norm' },
          o: { id: isKV ? 'K' : 'Q', col: j, head: isKV ? kvIdx : hIdx, dropText: sgn(outVal, 3), comp: 'attn' },
        },
        dims: [['Q', 'words', '6 个词'], ['Q', 'depth', '32 头 × 128'], ['K', 'depth', `${nKV} KV头 (${r}:1)`]],
        tray: {
          kind: 'pairs',
          compW: 'attn',
          compX: 'norm',
          op: '×',
          rows: isKV
            ? [
                ['+0.420', '+0.960', '+0.4032'],
                ['−0.350', '−1.182', '+0.4137'],
                ['+0.280', '+0.496', '+0.1389'],
                ['+0.310', '+0.788', '+0.2442'],
              ]
            : [
                ['+0.580', '+0.960', '+0.5568'],
                ['−0.620', '−1.182', '+0.7328'],
                ['+0.410', '+0.496', '+0.2034'],
                ['+0.390', '+0.788', '+0.3070'],
              ],
          ellipsis: `⋮ 其余 ${H - 4} 对乘积相加`,
          sumHtml: isKV
            ? `${H} 对乘加 = <b>${sgn(outVal, 3)}</b> · K/V 仅 ${nKV} 头，源头省 <b>${r}×</b> KV 显存`
            : `${H} 对乘加 = <b>${sgn(outVal, 3)}</b> · 32 头共 32×128 = 4096 维`,
        },
      };
    }

    case 5: {
      const isK = beatIdx === 1;
      const isSweep = beatIdx >= 2;
      const [ph, pu] = isSweep ? (f < 0.84 ? ['sweep', f / 0.84] : ['done', 1]) : subPhase(f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const hIdx = ph === 'sweep' ? Math.min(31, Math.floor(pu * 32)) : 0;
      const kvIdx = Math.floor(hIdx / r);
      const rms = isK ? 0.75 : 1.5;
      const outV = isK ? wordShift(1.6, j, 0.07) : wordShift(1.2, j, 0.08);
      return {
        focusWord: j,
        focusHead: isK ? kvIdx : hIdx,
        phase: ph,
        phaseU: pu,
        title: `05 · 逐头 QK-Norm · ${wLbl(j)} · ${isK ? `K 头 ${kvIdx}` : `Q 头 ${hIdx}`}`,
        wholeHtml: `<i>整块</i>Q/K 每头 <b>[128]</b> 独立 ÷ rms ⊙ γ_q/γ_k <b>[128]</b>（V 原值直通）`,
        oneHtml: `<i>${isK ? 'K 头归一' : 'Q 头归一'}</i>仅在本头 <b>128</b> 维内求 rms=${rms.toFixed(2)}，抑止深层注意力打分爆炸`,
        pill: {
          pre: '',
          swX: 'attn',
          mid: ` ÷ ${rms.toFixed(2)} × `,
          swW: 'norm',
          post: isK ? ' γ_k = ' : ' γ_q = ',
          val: ph === 'pick' ? '?' : sgn(outV, 3),
        },
        stems: {
          w: { id: isK ? 'k_norm' : 'q_norm', rowFrac: 0.5, valText: '1.00', comp: 'norm' },
          x: { id: isK ? 'K' : 'Q', col: j, head: isK ? kvIdx : hIdx, valText: isK ? '+1.20' : '+1.80', comp: 'attn' },
          o: { id: isK ? 'K_norm' : 'Q_norm', col: j, head: isK ? kvIdx : hIdx, dropText: sgn(outV, 3), comp: 'norm' },
        },
        dims: [['Q_norm', 'words', '6 个词'], ['Q_norm', 'depth', '32 头各 128 维']],
        bypassV: true,
        tray: {
          kind: 'pairs',
          compW: 'norm',
          compX: 'attn',
          op: '×',
          rows: isK
            ? [
                ['+1.20 ÷ 0.75', 'γ_k=1.00', '+1.600'],
                ['+0.90 ÷ 0.75', 'γ_k=1.00', '+1.200'],
                ['−0.60 ÷ 0.75', 'γ_k=1.02', '−0.816'],
                ['+0.45 ÷ 0.75', 'γ_k=0.98', '+0.588'],
              ]
            : [
                ['+1.80 ÷ 1.50', 'γ_q=1.00', '+1.200'],
                ['−2.40 ÷ 1.50', 'γ_q=1.00', '−1.600'],
                ['+0.90 ÷ 1.50', 'γ_q=1.01', '+0.606'],
                ['−1.20 ÷ 1.50', 'γ_q=0.99', '−0.792'],
              ],
          ellipsis: `⋮ 其余 124 维共用本头 rms = ${rms.toFixed(2)}`,
          sumHtml: `Qwen3 标志设计：RoPE 前逐头锁幅 · 下方 <b>V 跳过此步原值直通</b>`,
        },
      };
    }

    case 6: {
      const [ph, pu] = stdPhase(beatIdx, f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const phi = j * 0.0316; // pos * (10^6)^(-32/128) = pos * 0.03162 rad
      const cs = Math.cos(phi);
      const sn = Math.sin(phi);
      const q0 = 1.2 * cs - -1.6 * sn;
      const q1 = 1.2 * sn + -1.6 * cs;
      const isK = beatIdx === 1 && f > 0.55;
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `06 · 2D RoPE 旋转 · pos=${j}「${QWEN_TOKENS[j].text}」`,
        wholeHtml: `<i>整块</i>每头 128 维配成 <b>64 对</b>二维向量，按 φ = pos·(10⁶)^(-2k/128) 旋转`,
        oneHtml: `<i>pos=${j}</i>φ=${phi.toFixed(3)} rad (cos=${cs.toFixed(3)}, sin=${sn.toFixed(3)}) · 模长恒为 <b>2.000</b>`,
        pill: {
          pre: 'rot₂D(',
          swX: 'norm',
          mid: `, pos=${j}·θ) = `,
          val: ph === 'pick' ? '?' : `[${sgn(q0, 2)}, ${sgn(q1, 2)}]`,
        },
        stems: {
          w: null,
          x: { id: isK ? 'K_norm' : 'Q_norm', col: j, head: 0, valText: '[+1.20,−1.60]', comp: 'norm' },
          o: { id: isK ? 'K_rope' : 'Q_rope', col: j, head: 0, dropText: sgn(q0, 3), comp: 'attn' },
        },
        dims: [['Q_rope', 'words', 'pos 0..5'], ['Q_rope', 'depth', '64 对 × 32 头']],
        tray: {
          kind: 'rope',
          phi,
          pos: j,
          qIn: [1.2, -1.6],
          qOut: [q0, q1],
          rows: [
            ['1.20·cos−(−1.60)·sin', '', sgn(q0, 3)],
            ['1.20·sin+(−1.60)·cos', '', sgn(q1, 3)],
          ],
          sumHtml: `旋转前后模长 <b>√(q₀²+q₁²) = 2.000</b> · θ=1,000,000 原生支持长上下文`,
        },
      };
    }

    case 7: {
      const [ph, pu] = stdPhase(beatIdx, f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const kibLayer = spec.kvBytesPerTokenLayer / 1024;
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `07 · 写入 KV Cache · ${wLbl(j)} 槽位`,
        wholeHtml: `<i>整块</i>K′ <b>[6, ${nKV}, 128]</b> + V <b>[6, ${nKV}, 128]</b> → <b>KV [6, 2, ${nKV}, 128]</b>`,
        oneHtml: `<i>单词字节账</i>2(K+V)×${nKV}头×128×2B = <b>${kibLayer} KiB/词/层</b> · ${spec.numLayers} 层共 <b>${spec.kvKiBPerTokenTotal} KiB/词</b>`,
        pill: {
          pre: 'pack(',
          swW: 'attn',
          mid: ' K′, ',
          swX: 'attn',
          post: ` V) → `,
          val: `${spec.kvKiBPerTokenTotal} KiB/词`,
        },
        stems: {
          w: { id: 'K_rope', col: j, head: 0, valText: "K'₀[+1.44]", comp: 'attn' },
          x: { id: 'V', col: j, head: 0, valText: 'V₀[+0.45]', comp: 'attn' },
          o: { id: 'kv_cache', col: j, head: 0, dropText: `${kibLayer} KiB`, comp: 'attn' },
        },
        dims: [['kv_cache', 'words', '6 个历史槽'], ['kv_cache', 'depth', `${nKV} KV头 (${r}Q共读)`]],
        tray: {
          kind: 'bars',
          bars: [
            [`本模型 (${r}:1)`, spec.kvKiBPerTokenTotal / 576, `${spec.kvKiBPerTokenTotal} KiB/词`],
            ['标准 MHA (1:1)', 1.0, `${spec.kvKiBPerTokenTotal * r} KiB/词`],
            ['当前 6 词总计', Math.min(1, (spec.kvKiBPerTokenTotal * 6) / 1024), `${spec.kvKiBPerTokenTotal * 6} KiB`],
          ],
          sumHtml: `GQA ${r}:1 使 KV 显存直降 <b>${r}×</b> · 增量 Decode 直接读历史槽免重算`,
        },
      };
    }

    case 8: {
      const [ph, pu] = stdPhase(beatIdx, f);
      const qRow = ph === 'sweep' ? sweepWord(pu) : 5;
      const topScore = RAW_6X6[qRow][qRow].toFixed(2);
      return {
        focusWord: qRow,
        phase: ph,
        phaseU: pu,
        title: `08 · GQA 打分 + 因果掩码 · 查询${wLbl(qRow)}`,
        wholeHtml: `<i>整块</i>Q′ <b>[32, 6, 128]</b> 共读 K′ <b>[${nKV}, 6, 128]</b> ÷ √128 → S <b>[32, 6, 6]</b>`,
        oneHtml: `<i>分组 g=⌊h/${r}⌋</i>Q₀..Q_${r - 1} 零复制共读 K′₀；未来位置 <b>j &gt; ${qRow}</b> 置 <b>−∞</b>`,
        pill: {
          pre: '(',
          swX: 'attn',
          mid: ' Q′ · ',
          swW: 'attn',
          post: ') ÷ √128 = ',
          val: ph === 'pick' ? '?' : `+${topScore}`,
        },
        stems: {
          w: { id: 'kv_cache', col: qRow, head: 0, valText: "K'₀", comp: 'attn' },
          x: { id: 'Q_rope', col: qRow, head: 0, valText: "Q'₀", comp: 'attn' },
          o: { id: 'attn_scores', col: qRow, head: 0, dropText: `+${topScore}`, comp: 'attn' },
        },
        dims: [['attn_scores', 'words', '6 查询 × 6 键'], ['attn_scores', 'depth', '32 头因果矩阵']],
        tray: {
          kind: 'grid6',
          mode: 'scores',
          activeRow: qRow,
          sumHtml: `下三角 j≤${qRow} 实算缩放点积 · 上三角 <b>−∞</b> 严格屏蔽未来词`,
        },
      };
    }

    case 9: {
      const [ph, pu] = stdPhase(beatIdx, f);
      const qRow = ph === 'sweep' ? sweepWord(pu) : 5;
      const pRow = PROBS_6X6[qRow];
      const bars = QWEN_TOKENS.map((t, k) => [
        `${t.text}(p${k})`,
        pRow[k],
        k > qRow ? '0.00(掩码)' : pRow[k].toFixed(2),
      ]);
      return {
        focusWord: qRow,
        phase: ph,
        phaseU: pu,
        title: `09 · Softmax 概率与 P·V 合头 · ${wLbl(qRow)}`,
        wholeHtml: `<i>整块</i>Softmax(S) <b>[32, 6, 6]</b> × V <b>[${nKV}, 6, 128]</b> → 拼接 <b>[6, 4096]</b>`,
        oneHtml: `<i>逐行归一</i>可见前缀概率和 <b>Σp = 1.00</b>（−∞ → 0），加权求和 V₀ 后 32 头合拢`,
        pill: {
          pre: 'Σ Softmax(',
          swX: 'attn',
          mid: ') · ',
          swW: 'attn',
          post: ' V = ',
          val: ph === 'pick' ? '?' : '+0.412',
        },
        stems: {
          w: { id: 'kv_cache', col: qRow, head: 0, valText: 'V₀[+0.45]', comp: 'attn' },
          x: { id: 'attn_scores', col: qRow, head: 0, valText: `p=${pRow[qRow].toFixed(2)}`, comp: 'attn' },
          o: { id: 'attn_pv', col: qRow, head: 0, dropText: '+0.412', comp: 'attn' },
        },
        dims: [['attn_pv', 'words', '6 个词'], ['attn_pv', 'depth', '32 头拼为 4096']],
        tray: {
          kind: 'bars',
          bars,
          sumHtml: `32 个头的 128 维输出沿通道拼齐 → <b>Ctx [6, 4096]</b>`,
        },
      };
    }

    case 10: {
      const isAdd = beatIdx >= 1;
      const isSweep = beatIdx >= 2;
      const [ph, pu] = isSweep ? (f < 0.84 ? ['sweep', f / 0.84] : ['done', 1]) : subPhase(f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const attn0 = wordShift(0.14, j, 0.03);
      const x0 = wordShift(0.6, j, 0.06);
      const res0 = x0 + attn0;
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `10 · ${isAdd ? '单路残差相加①' : '输出投影 W_o'} · ${wLbl(j)}`,
        wholeHtml: isAdd
          ? `<i>整块</i>主干 X₀ <b>[6, ${H}]</b> + Attn <b>[6, ${H}]</b> → res₁ <b>[6, ${H}]</b>`
          : `<i>整块</i>Ctx <b>[6, 4096]</b> × W_o <b>[4096, ${H}]</b> → Attn <b>[6, ${H}]</b>`,
        oneHtml: isAdd
          ? `<i>逐维相加</i>右侧旁路 X₀ 与注意力增量直接相加写回单路主干（无 mHC 4 路混合）`
          : `<i>跨头融合</i>32 头拼接的 4096 维与 W_o 点积映射回隐藏维 <b>${H}</b>`,
        pill: isAdd
          ? { pre: '', swW: 'resid', mid: ' X₀ + ', swX: 'attn', post: ' Attn = ', val: ph === 'pick' ? '?' : sgn(res0, 3) }
          : { pre: 'dot(', swW: 'attn', mid: ' W_o, ', swX: 'attn', post: ' Ctx) = ', val: ph === 'pick' ? '?' : sgn(attn0, 3) },
        stems: isAdd
          ? {
              w: { id: 'residual_in', col: j, valText: sgn(x0, 3), comp: 'resid' },
              x: { id: 'attn_out', col: j, valText: sgn(attn0, 3), comp: 'attn' },
              o: { id: 'residual_mid', col: j, dropText: sgn(res0, 3), comp: 'resid' },
            }
          : {
              w: { id: 'W_o', rowFrac: 0.35, valText: '+0.22', comp: 'attn' },
              x: { id: 'attn_pv', col: j, head: 0, valText: '+0.412', comp: 'attn' },
              o: { id: 'attn_out', col: j, dropText: sgn(attn0, 3), comp: 'attn' },
            },
        dims: [['residual_mid', 'words', '6 个词'], ['residual_mid', 'cols', `单路 ${H} 维`]],
        tray: {
          kind: 'pairs',
          compW: isAdd ? 'resid' : 'attn',
          compX: 'attn',
          op: isAdd ? '+' : '×',
          rows: isAdd
            ? [
                [sgn(x0, 3), sgn(attn0, 3), sgn(res0, 3)],
                ['−0.800', '+0.260', '−0.540'],
                ['+0.310', '−0.090', '+0.220'],
                ['−0.450', '+0.150', '−0.300'],
              ]
            : [
                ['+0.220', '+0.412', '+0.0906'],
                ['−0.180', '−0.310', '+0.0558'],
                ['+0.150', '+0.240', '+0.0360'],
                ['−0.120', '+0.353', '−0.0424'],
              ],
          ellipsis: `⋮ 其余 ${isAdd ? H - 4 : 4092} 维`,
          sumHtml: isAdd
            ? `注意力半层闭环完成 → <b>res₁ = ${sgn(res0, 3)}</b> 留在主干进入前馈半层`
            : `4096 对乘加 = <b>${sgn(attn0, 3)}</b> · 准备向右汇入单路残差`,
        },
      };
    }

    case 12: {
      if (isMoe) {
        const [ph, pu] = beatIdx === 2 && f < 0.84 ? ['sweep', f / 0.84] : subPhase(f);
        const j = ph === 'sweep' ? sweepWord(pu) : 5;
        const p0 = MOE_HAND_CALC.picks[0];
        const p1 = MOE_HAND_CALC.picks[1];
        const p2 = MOE_HAND_CALC.picks[2];
        const p3 = MOE_HAND_CALC.picks[3];
        if (beatIdx === 0) {
          return {
            focusWord: j,
            phase: ph,
            phaseU: pu,
            title: `12 · 128选8 路由重归一 · ${wLbl(j)}`,
            wholeHtml: `<i>整块</i>X_ffn × W_router <b>[2048, 128]</b> → Top-8 重归一 <b>Σw = 1.0000</b>`,
            oneHtml: `<i>FP32 Softmax</i>Top-8 原始和 <b>${MOE_HAND_CALC.top8RawSum.toFixed(4)}</b> → 逐项 ÷ 该和使 Σw=1.0`,
            pill: {
              pre: 'Top8(Softmax(',
              swX: 'norm',
              mid: ' · ',
              swW: 'router',
              post: ')) ÷ 0.7526 = ',
              val: ph === 'pick' ? '?' : p0.weight.toFixed(3),
            },
            stems: {
              w: { id: 'W_router', rowFrac: 0.3, valText: `#${p0.id}`, comp: 'router' },
              x: { id: 'x_ffn', col: j, valText: '+1.165', comp: 'norm' },
              o: { id: 'topk_prob', row: j, dropText: p0.weight.toFixed(3), comp: 'router' },
            },
            dims: [['W_router', 'cols', '128 专家打分'], ['topk_prob', 'words', 'Top-8 权重']],
            tray: {
              kind: 'bars',
              bars: [
                [`#${p0.id} (p=${p0.prob.toFixed(2)})`, p0.weight / 0.35, `w=${p0.weight.toFixed(4)}`],
                [`#${p1.id} (p=${p1.prob.toFixed(2)})`, p1.weight / 0.35, `w=${p1.weight.toFixed(4)}`],
                [`#${p2.id} (p=${p2.prob.toFixed(2)})`, p2.weight / 0.35, `w=${p2.weight.toFixed(4)}`],
                [`#${p3.id}..#${MOE_HAND_CALC.picks[7].id}`, 0.82, '其余5专家'],
              ],
              sumHtml: `norm_topk_prob=true：<b>÷ ${MOE_HAND_CALC.top8RawSum.toFixed(4)} → Σw_k = 1.0000</b>（0 共享专家）`,
            },
          };
        }
        if (beatIdx === 1) {
          const kPick = Math.min(7, Math.floor(f * 8));
          const pk = MOE_HAND_CALC.picks[kPick];
          return {
            focusWord: j,
            focusHead: kPick,
            phase: ph,
            phaseU: pu,
            title: `12 · 稀疏唤醒 8/128 专家 · 当前 #${pk.id}`,
            wholeHtml: `<i>整块</i>仅唤醒 Top-8 专家执行 SwiGLU <b>[I_moe=768]</b>（120 专家零计算）`,
            oneHtml: `<i>第 ${kPick + 1}/8 份</i>读取专家 <b>#${pk.id}</b> 切片 → 输出 <b>[${sgn(pk.sl[0], 2)}, ${sgn(pk.sl[1], 2)}]</b>`,
            pill: {
              pre: 'SwiGLU_',
              swW: 'expert',
              mid: `#${pk.id}(`,
              swX: 'router',
              post: ') = ',
              val: sgn(pk.sl[0], 2),
            },
            stems: {
              w: { id: 'W_moe_gu', head: kPick, valText: `#${pk.id}`, comp: 'expert' },
              x: { id: 'topk_idx', row: j, valText: `idx=${pk.id}`, comp: 'router' },
              o: { id: 'moe_h', row: j, head: kPick, dropText: sgn(pk.sl[0], 2), comp: 'expert' },
            },
            dims: [['W_moe_gu', 'depth', '128 专家池'], ['moe_h', 'depth', '仅算 8 份']],
            tray: {
              kind: 'moe_chips',
              picks: MOE_HAND_CALC.picks,
              activeIdx: kPick,
              sumHtml: `激活参数比 <b>8/128 = 6.25%</b> · 无常驻共享专家支路`,
            },
          };
        }
        const comb0 = wordShift(MOE_HAND_CALC.combined[0], j, 0.03);
        return {
          focusWord: j,
          phase: ph,
          phaseU: pu,
          title: `12 · 8 专家加权归约 · ${wLbl(j)}`,
          wholeHtml: `<i>整块</i>Σ_{k=1..8} w_k · E_k(x) → <b>ffn_out [6, 2048]</b>`,
          oneHtml: `<i>${ph === 'sweep' ? '6词横扫' : '加权求和'}</i>8 份专家输出各乘重归一权重 w_k 相加（0 共享专家）`,
          pill: {
            pre: 'Σ₈ ',
            swX: 'router',
            mid: ' w_k · ',
            swW: 'expert',
            post: ' E_k = ',
            val: sgn(comb0, 4),
          },
          stems: {
            w: { id: 'moe_h', row: j, head: 0, valText: sgn(p0.sl[0], 2), comp: 'expert' },
            x: { id: 'topk_prob', row: j, valText: p0.weight.toFixed(3), comp: 'router' },
            o: { id: 'ffn_out', col: j, dropText: sgn(comb0, 3), comp: 'expert' },
          },
          dims: [['ffn_out', 'words', '6 个词'], ['ffn_out', 'cols', '每词 2048 维']],
          tray: {
            kind: 'pairs',
            compW: 'expert',
            compX: 'router',
            op: '×',
            rows: [
              [`E_#${p0.id} ${sgn(p0.sl[0], 2)}`, `w=${p0.weight.toFixed(3)}`, sgn(p0.weighted[0], 4)],
              [`E_#${p1.id} ${sgn(p1.sl[0], 2)}`, `w=${p1.weight.toFixed(3)}`, sgn(p1.weighted[0], 4)],
              [`E_#${p2.id} ${sgn(p2.sl[0], 2)}`, `w=${p2.weight.toFixed(3)}`, sgn(p2.weighted[0], 4)],
              [`E_#${p3.id} ${sgn(p3.sl[0], 2)}`, `w=${p3.weight.toFixed(3)}`, sgn(p3.weighted[0], 4)],
            ],
            ellipsis: `⋮ 其余 4 个命中专家 (#102, #36, #121, #68) 同累加`,
            sumHtml: `8 份 w_k·E_k 归约和 = <b>${sgn(comb0, 4)}</b>（0 共享专家）`,
          },
        };
      }

      // 8B Dense SwiGLU
      const [ph, pu] = beatIdx === 2 && f < 0.84 ? ['sweep', f / 0.84] : subPhase(f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      if (beatIdx === 0) {
        return {
          focusWord: j,
          phase: ph,
          phaseU: pu,
          title: `12 · SwiGLU 升维投影 · ${wLbl(j)}`,
          wholeHtml: `<i>整块</i>X_ffn <b>[6, 4096]</b> × W_gate, W_up → <b>[6, 12288]</b>（3× 升维）`,
          oneHtml: `<i>双路点积</i>同一输入同时投出门控支路 gate 与内容支路 up`,
          pill: { pre: 'dot(', swW: 'dense', mid: ' W_gate, ', swX: 'norm', post: ' X_ffn) = ', val: ph === 'pick' ? '?' : '+1.200' },
          stems: {
            w: { id: 'W_gate', rowFrac: 0.35, valText: '+0.48', comp: 'dense' },
            x: { id: 'x_ffn', col: j, valText: '+1.165', comp: 'norm' },
            o: { id: 'gate_ffn', row: j, dropText: '+1.200', comp: 'dense' },
          },
          dims: [['gate_ffn', 'cols', '中间维 12288'], ['gate_ffn', 'words', '6 个词']],
          tray: {
            kind: 'pairs',
            compW: 'dense',
            compX: 'norm',
            op: '×',
            rows: [
              ['+0.480', '+1.165', '+0.5592'],
              ['−0.390', '−0.817', '+0.3186'],
              ['+0.320', '+0.520', '+0.1664'],
              ['+0.250', '+0.623', '+0.1558'],
            ],
            ellipsis: '⋮ 其余 4092 对乘加 → gate₀ = +1.200, up₀ = +0.800',
            sumHtml: `升维至 <b>12,288</b> 维双支路（100% 稠密全激活）`,
          },
        };
      }
      if (beatIdx === 1) {
        return {
          focusWord: j,
          phase: ph,
          phaseU: pu,
          title: `12 · SiLU(gate) ⊙ up 门控相乘 · ${wLbl(j)}`,
          wholeHtml: `<i>整块</i>gate <b>[6, 12288]</b> ⊙ up <b>[6, 12288]</b> → h <b>[6, 12288]</b>`,
          oneHtml: `<i>逐维门控</i>SiLU(g) = g·σ(g) 无截断门控逐元素乘 up（对比 GLM ±10 限幅）`,
          pill: { pre: 'SiLU(', swW: 'dense', mid: ' gate) × ', swX: 'dense', post: ' up = ', val: ph === 'pick' ? '?' : '+0.738' },
          stems: {
            w: { id: 'gate_ffn', row: j, valText: '+1.200', comp: 'dense' },
            x: { id: 'up_ffn', row: j, valText: '+0.800', comp: 'dense' },
            o: { id: 'h_ffn', row: j, dropText: '+0.738', comp: 'dense' },
          },
          dims: [['h_ffn', 'cols', '12288 维逐对相乘']],
          tray: {
            kind: 'pairs',
            compW: 'dense',
            compX: 'dense',
            op: '×',
            rows: [
              ['SiLU(+1.20)', 'up=+0.80', '+0.738'],
              ['SiLU(−0.50)', 'up=+1.10', '−0.208'],
              ['SiLU(+0.90)', 'up=−0.40', '−0.256'],
              ['SiLU(+1.50)', 'up=+0.60', '+0.736'],
            ],
            ellipsis: '⋮ 其余 12,284 个通道同一位置一一相乘',
            sumHtml: `门控激活完成 → 准备乘 <b>W_down [12288, 4096]</b> 压回隐藏维`,
          },
        };
      }
      const dOut = wordShift(-0.12, j, -0.03);
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `12 · W_down 降维输出 · ${wLbl(j)}`,
        wholeHtml: `<i>整块</i>h <b>[6, 12288]</b> × W_down <b>[12288, 4096]</b> → FFN <b>[6, 4096]</b>`,
        oneHtml: `<i>${ph === 'sweep' ? '6词横扫' : '点积降维'}</i>12,288 维点积压回 4,096 维隐藏空间`,
        pill: { pre: 'dot(', swW: 'dense', mid: ' W_down, ', swX: 'dense', post: ' h) = ', val: sgn(dOut, 3) },
        stems: {
          w: { id: 'W_down', rowFrac: 0.4, valText: '−0.24', comp: 'dense' },
          x: { id: 'h_ffn', row: j, valText: '+0.738', comp: 'dense' },
          o: { id: 'ffn_out', col: j, dropText: sgn(dOut, 3), comp: 'dense' },
        },
        dims: [['ffn_out', 'words', '6 个词'], ['ffn_out', 'cols', '每词 4096 维']],
        tray: {
          kind: 'pairs',
          compW: 'dense',
          compX: 'dense',
          op: '×',
          rows: [
            ['−0.240', '+0.738', '−0.1771'],
            ['+0.190', '−0.208', '−0.0395'],
            ['−0.150', '−0.256', '+0.0384'],
            ['+0.079', '+0.736', '+0.0582'],
          ],
          ellipsis: '⋮ 其余 12,284 对乘加',
          sumHtml: `12,288 对乘加 = <b>${sgn(dOut, 3)}</b> · 写入 ffn_out [6, 4096]`,
        },
      };
    }

    case 13: {
      const [ph, pu] = stdPhase(beatIdx, f);
      const j = ph === 'sweep' ? sweepWord(pu) : 5;
      const ffn0 = isMoe ? MOE_HAND_CALC.combined[0] : -0.12;
      const ffn1 = isMoe ? MOE_HAND_CALC.combined[1] : 0.31;
      const r0 = wordShift(0.74, j, 0.05);
      const out0 = r0 + ffn0;
      const out1 = -0.54 + ffn1;
      const fComp = isMoe ? 'expert' : 'dense';
      return {
        focusWord: j,
        phase: ph,
        phaseU: pu,
        title: `13 · 单路残差相加② · ${wLbl(j)}`,
        wholeHtml: `<i>整块</i>res₁ <b>[6, ${H}]</b> + FFN <b>[6, ${H}]</b> → X₁ <b>[6, ${H}]</b>`,
        oneHtml: `<i>${ph === 'sweep' ? '6词横扫' : '本层出口'}</i>前馈增量向右汇入单路主干，形状与本层入口 X₀ 完全一致`,
        pill: {
          pre: '',
          swW: 'resid',
          mid: ' res₁ + ',
          swX: fComp,
          post: ' FFN = ',
          val: ph === 'pick' ? '?' : sgn(out0, 3),
        },
        stems: {
          w: { id: 'residual_mid', col: j, valText: sgn(r0, 3), comp: 'resid' },
          x: { id: 'ffn_out', col: j, valText: sgn(ffn0, 3), comp: fComp },
          o: { id: 'residual_out', col: j, dropText: sgn(out0, 3), comp: 'resid' },
        },
        dims: [['residual_out', 'words', '6 个词'], ['residual_out', 'cols', `L00 出口 ${H} 维`]],
        tray: {
          kind: 'pairs',
          compW: 'resid',
          compX: fComp,
          op: '+',
          rows: [
            [sgn(r0, 3), sgn(ffn0, 3), sgn(out0, 3)],
            ['−0.540', sgn(ffn1, 3), sgn(out1, 3)],
            ['+0.220', '+0.085', '+0.305'],
            ['−0.300', '−0.042', '−0.342'],
          ],
          ellipsis: `⋮ 其余 ${H - 4} 维逐元素相加`,
          sumHtml: `L00 完整输出 <b>X₁ = ${sgn(out0, 3)}</b> → 交接至同构层堆叠 L01`,
        },
      };
    }

    case 14: {
      const segU = (beatIdx + f) / 3;
      const maxL = spec.numLayers - 1;
      const curL = Math.max(1, Math.min(maxL, Math.round(segU * maxL)));
      const slabIdx = Math.min(11, Math.floor(segU * 12));
      const dstSlab = slabIdx === 0 ? 'layer_stack' : `layer_stack_${slabIdx}`;
      const cumKv = Math.round(((curL + 1) * spec.kvBytesPerTokenLayer) / 1024);
      return {
        focusWord: 5,
        phase: beatIdx === 0 ? 'pick' : beatIdx === 1 ? 'sweep' : 'done',
        phaseU: f,
        title: `14 · 全同构层堆叠 · 当前穿过 L${String(curL).padStart(2, '0')} / L${maxL}`,
        wholeHtml: `<i>整块</i>L00 → L01 → … → <b>L${maxL}</b>（共 ${spec.numLayers} 层 100% 同构拓扑）`,
        oneHtml: `<i>逐层精炼</i>每层独立权重 + 独立 KV 槽；累计 KV = <b>${cumKv} / ${spec.kvKiBPerTokenTotal} KiB/词</b>`,
        pill: {
          pre: 'L',
          swX: 'resid',
          mid: `00..${String(curL).padStart(2, '0')}(X) → `,
          val: `X_${curL + 1} [6, ${H}]`,
        },
        stems: {
          w: null,
          x: { id: 'residual_out', col: 5, valText: 'X₁', comp: 'resid' },
          o: { id: dstSlab, col: 5, dropText: `L${String(curL).padStart(2, '0')}`, comp: 'resid' },
        },
        dims: [['layer_stack', 'words', `${spec.numLayers} 层同构`]],
        tray: {
          kind: 'cascade',
          curL,
          numLayers: spec.numLayers,
          isMoe,
          cumKv,
          totalKv: spec.kvKiBPerTokenTotal,
          sumHtml: isMoe
            ? `48 层全部为 GQA 8:1 + 128选8 MoE（<b>0 稠密层 · 无异构混排</b>）`
            : `36 层全部为 GQA 4:1 + SwiGLU（<b>无线性注意力混排</b>）`,
        },
      };
    }

    case 15: {
      const isNorm = beatIdx === 0;
      const [ph, pu] = isNorm ? subPhase(f) : beatIdx === 1 ? subPhase(f) : ['done', f];
      return {
        focusWord: 5,
        phase: ph,
        phaseU: pu,
        title: isNorm ? `15 · 末层 RMSNorm · 锁定末词「存」` : `15 · 独立 LM Head 打分 · 151,936 词`,
        wholeHtml: isNorm
          ? `<i>整块</i>X_${spec.numLayers} <b>[6, ${H}]</b> → X_norm <b>[6, ${H}]</b> → 只取第 6 列 <b>[1, ${H}]</b>`
          : `<i>整块</i>X_norm[5] <b>[1, ${H}]</b> × W_head <b>[${H}, 151936]</b> → logits <b>[1, 151936]</b>`,
        oneHtml: isNorm
          ? `<i>只算末列</i>Prefill 前 5 列无需算词表打分，仅抽取末词「存」送入输出头`
          : `<i>非绑定权重</i>tie_word_embeddings=false，与输入词表 E 完全独立`,
        pill: isNorm
          ? { pre: 'RMSNorm(', swX: 'resid', mid: ')[5] = ', val: '+0.840' }
          : { pre: 'dot(', swW: 'embed', mid: ' W_head, ', swX: 'norm', post: ' X_norm[5]) = ', val: '+8.42' },
        stems: isNorm
          ? {
              w: null,
              x: { id: 'final_norm', col: 5, rowFrac: 0.15, valText: 'X_N[5]', comp: 'resid' },
              o: { id: 'final_norm', col: 5, rowFrac: 0.75, dropText: '+0.840', comp: 'norm' },
            }
          : {
              w: { id: 'W_lm_head', rowFrac: 0.32, valText: 'w_带宽', comp: 'embed' },
              x: { id: 'final_norm', col: 5, valText: '+0.840', comp: 'norm' },
              o: { id: 'logits', col: 0, dropText: '+8.42', comp: 'embed' },
            },
        dims: [['final_norm', 'words', '只抽第 6 列'], ['logits', 'cols', '151,936 候选词']],
        tray: {
          kind: 'pairs',
          compW: 'embed',
          compX: 'norm',
          op: '×',
          rows: isNorm
            ? [
                ['+0.899 ÷ 0.92', 'γ_f=1.02', '+0.997'],
                ['−0.381 ÷ 0.92', 'γ_f=0.98', '−0.406'],
                ['+0.750 ÷ 0.92', 'γ_f=1.03', '+0.840'],
                ['+0.410 ÷ 0.92', 'γ_f=1.00', '+0.446'],
              ]
            : [
                ['w_「带宽」', 'X_norm[5]', '+8.42'],
                ['w_「算力」', 'X_norm[5]', '+7.84'],
                ['w_「优化」', 'X_norm[5]', '+7.48'],
                ['w_「调度」', 'X_norm[5]', '+6.91'],
              ],
          ellipsis: isNorm ? `⋮ 其余 ${H - 4} 维（仅取第 6 词列）` : '⋮ 其余 151,932 个候选词同步点积打分',
          sumHtml: isNorm
            ? `末词「存」已汇聚前 5 词上下文 → 送入独立 <b>W_head</b>`
            : `全词表最高示意分：<b>「带宽」+8.42</b> · 「算力」+7.84`,
        },
      };
    }

    default: {
      const [ph, pu] = stdPhase(beatIdx, f);
      return {
        focusWord: 5,
        phase: ph,
        phaseU: pu,
        title: `16 · Softmax 选词与增量 Decode 循环`,
        wholeHtml: `<i>整块</i>Softmax(logits <b>[1, 151936]</b>) → Argmax 选出新词 → 单步 Decode`,
        oneHtml: `<i>闭环交接</i>下一轮仅输入 <b>1 个新词</b>，历史 6 词直接复用全层常驻 KV Cache`,
        pill: {
          pre: 'Argmax(Softmax(',
          swX: 'embed',
          mid: ')) → ',
          val: '「带宽」(0.41)',
        },
        stems: {
          w: null,
          x: { id: 'logits', col: 0, valText: '+8.42', comp: 'embed' },
          o: { id: 'probs_next', col: 0, dropText: '带宽 0.41', comp: 'embed' },
        },
        dims: [['logits', 'cols', '151,936 分数'], ['probs_next', 'cols', '选出 1 新词']],
        tray: {
          kind: 'bars',
          bars: [
            ['「带宽」+8.42', 0.41 / 0.45, '41.0% ✓'],
            ['「算力」+7.84', 0.23 / 0.45, '23.0%'],
            ['「优化」+7.48', 0.16 / 0.45, '16.0%'],
            ['其余词合计', 0.2 / 0.45, '20.0%'],
          ],
          sumHtml: `Prefill(6词) 完成 → 转入 <b>Decode(每次1词 + 读 ${spec.kvKiBPerTokenTotal * 6} KiB KV Cache)</b>`,
        },
      };
    }
  }
}

export function getStepLens(segN, beatIdx, beatFrac, spec) {
  return getStepVisual(segN, beatIdx, beatFrac, spec);
}
