// Deterministic numerical trace, continuous port-to-port handoffs, and on-stage 3D callout descriptors
// for all 16 steps of Qwen3-8B (Dense) and Qwen3-30B-A3B (128-choose-8 MoE).
// Mirrors buildQwenMoeHandCalcExample() in src/sim/model/qwenMoeExample.ts 1:1.
import { QWEN_TOKENS } from './qwen-spec.js';

export function computeQwenMoeHandCalc() {
  const logits = new Float32Array(128);
  for (let e = 0; e < 128; e++) {
    logits[e] = -1.6 + ((e * 17) % 13) * 0.05;
  }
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
    .sort((a, b) => (probs[b] - probs[a]) || (a - b))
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

// Complete 6x6 causal scaled dot-product matrix for Head 0 (every cell populated; j > i masked as -inf)
const RAW_6X6 = [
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
  return row.map((v, j) => (j <= i ? ex[j] / s : 0));
});

const sgn = (v, d = 3) => (v >= 0 ? `+${v.toFixed(d)}` : `−${Math.abs(v).toFixed(d)}`);

function matrix6x6Html(mode, activeRow = 5) {
  const words = QWEN_TOKENS.map((t) => t.text);
  const headCells = words.map((w, j) => `<th>${w}<small>p${j}</small></th>`).join('');
  const bodyRows = words.map((w, i) => {
    const isFocus = i === activeRow;
    const tds = words.map((_, j) => {
      if (j > i) {
        return mode === 'scores'
          ? `<td class="m-mask" title="因果掩码屏蔽未来词 j>${i}">−∞</td>`
          : `<td class="m-mask" title="被屏蔽未来词概率为 0">0.00</td>`;
      }
      const val = mode === 'scores' ? RAW_6X6[i][j].toFixed(2) : PROBS_6X6[i][j].toFixed(2);
      return `<td class="${isFocus ? 'm-hi' : ''}">${val}</td>`;
    }).join('');
    return `<tr class="${isFocus ? 'r-hi' : ''}"><th>${w}</th>${tds}</tr>`;
  }).join('');
  const legend = mode === 'scores'
    ? '整表已填齐：下三角 j≤i 为 Q′·K′ᵀ/√128 实算示意分，上三角 −∞ 表示因果掩码屏蔽未来词'
    : '整表已填齐：每行可见前缀概率之和严格 = 1.00（高亮末行「存」加权汇聚 V₀[0..5]）';
  return `<div class="q-mat-wrap"><table class="q-mat"><thead><tr><th>Q\\K</th>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table><div class="q-mat-note">${legend}</div></div>`;
}

function moeTableHtml(beatIdx) {
  const shown = [MOE_HAND_CALC.picks[0], MOE_HAND_CALC.picks[1], MOE_HAND_CALC.picks[2], MOE_HAND_CALC.picks[7]];
  const rows = shown.map((p) =>
    `<tr><td>#${p.id}</td><td>${p.logit.toFixed(2)}</td><td>${p.prob.toFixed(4)}</td><td class="m-hi">${p.weight.toFixed(4)}</td><td>[${sgn(p.sl[0], 2)}, ${sgn(p.sl[1], 2)}]</td><td>[${sgn(p.weighted[0], 3)}, ${sgn(p.weighted[1], 3)}]</td></tr>`
  ).join('');
  return `<div class="q-mat-wrap">
    <table class="q-mat q-moe">
      <thead><tr><th>选中专家</th><th>logit</th><th>Softmax</th><th>重归一 w_k</th><th>E_k 切片</th><th>w_k·E_k</th></tr></thead>
      <tbody>
        ${rows}
        <tr class="r-dots"><td colspan="6">⋯ 其余 4 个命中专家 (#83, #102, #36, #121) 同样按 w_k 加权；未选中 120 专家零计算 ⋯</td></tr>
      </tbody>
    </table>
    <div class="q-mat-note">${
      beatIdx === 0
        ? `Top-8 原始概率和 = <b>${MOE_HAND_CALC.top8RawSum.toFixed(4)}</b> → 除以该和重归一后 <b>Σw_k = 1.0000</b>（norm_topk_prob=true）`
        : `8 份 w_k·E_k(x) 归约相加 → <b>[${sgn(MOE_HAND_CALC.combined[0], 4)}, ${sgn(MOE_HAND_CALC.combined[1], 4)}]</b>（0 共享专家）`
    }</div>
  </div>`;
}

export function getStepLens(segN, beatIdx, beatFrac, spec) {
  const H = spec.hidden;
  const isMoe = spec.ffnKind === 'moe';
  const r = spec.gqaRatio;
  const nKV = spec.numKvHeads;

  switch (segN) {
    case 1: {
      const tokIdx = beatIdx === 0 ? 0 : beatIdx === 1 ? Math.min(5, Math.floor(beatFrac * 6)) : 5;
      const tk = QWEN_TOKENS[tokIdx];
      return {
        focusWord: tokIdx,
        shapeExplain: `[6] 表示 6 个词元的整数编号（1 词占 1 列，对应下方词向量 6 列）`,
        calcHtml: `<div class="q-kv-row"><span>当前切分词元 <b>#${tokIdx + 1}/6「${tk.text}」</b> → 词表行号 <b>${tk.id}</b></span></div>
          <div class="q-kv-sub">完整序列：[大:26288, 模型:104949, 推理:113272, 需要:85106, 显:99580, 存:24360]</div>`,
        handoffs: [
          { fromTopChip: tokIdx, toId: 'token_ids', toCol: tokIdx, chipText: `${tk.text} #${tk.id}`, comp: 'embed' },
        ],
        callouts: [
          { blockId: 'token_ids', side: 'r', role: '写入槽位', text: `6 个整数词表编号 [6]（1 词 1 列）` },
          { blockId: 'embed_out', side: 'r', role: '下一站槽位', text: `待查表填入词向量 X₀ [6, ${H}]` },
        ],
      };
    }
    case 2: {
      return {
        focusWord: 5,
        shapeExplain: `[6, ${H}] 表示 6 个词 × 每词 ${H} 个通道值（词表 E 缩绘省略 151,936 行）`,
        calcHtml: `<div class="q-kv-row"><span>末词「存」ID <b>24360</b> → 直接取 <b>E[24360, :]</b>（零矩阵乘开销）</span></div>
          <div class="q-kv-sub">示意切片 [c₀, c₁, …, c_${H - 1}] = <b>[+0.600, −0.800, …, +0.500]</b> → 落入第 6 列</div>`,
        handoffs: [
          { fromId: 'token_ids', fromCol: 5, toId: 'embed_out', toCol: 5, chipText: 'ID 24360', comp: 'embed' },
          { fromId: 'W_embed', toId: 'embed_out', toCol: 5, chipText: '[+0.60, −0.80]', comp: 'embed' },
          ...(beatIdx >= 2 ? [{ fromId: 'embed_out', fromCol: 5, toId: 'residual_in', toCol: 5, chipText: 'X₀ [6,' + H + ']', comp: 'resid' }] : []),
        ],
        callouts: [
          { blockId: 'W_embed', side: 't', role: '独立词表', text: `E [151936, ${H}]（与输出头不共享）` },
          { blockId: 'embed_out', side: 'r', role: '写入结果', text: `X₀ [+0.60, −0.80, …] 送入单路主干` },
        ],
      };
    }
    case 3: {
      return {
        focusWord: 5,
        shapeExplain: `单路残差 X₀ 原值留在右侧主干；左侧副本做逐词均方根归一化`,
        calcHtml: `<div class="q-kv-row"><span>「存」切片 x = [+0.60, −0.80] → x² = [0.36, 0.64]，<b>rms = 0.650</b></span></div>
          <div class="q-kv-sub">(x ÷ 0.650) ⊙ γ₁[1.04, 0.96] = [+0.923×1.04, −1.231×0.96] = <b>[+0.960, −1.182]</b></div>`,
        handoffs: [
          { fromId: 'residual_in', fromCol: 5, toId: 'x_attn', toCol: 5, chipText: '[+0.60, −0.80]', comp: 'resid' },
          { fromId: 'gamma_attn', toId: 'x_attn', toCol: 5, chipText: '⊙ γ₁ → [+0.96, −1.18]', comp: 'norm' },
        ],
        callouts: [
          { blockId: 'residual_in', side: 'r', role: '单路主干', text: `X₀ 原值保留旁路直通（对比 GLM 4路）` },
          { blockId: 'x_attn', side: 't', role: '归一化输出', text: `X_n [+0.960, −1.182] 尺度已拉齐` },
        ],
      };
    }
    case 4: {
      return {
        focusWord: 5,
        shapeExplain: `GQA ${r}:1 分组：32 个 Q 头（总宽 4096）对 ${nKV} 个 KV 头（每 ${r} 个 Q 头共读 1 组 KV）`,
        calcHtml: `<div class="q-kv-row"><span>头 0 点积示意：X_n · W_q₀ → <b>Q₀ = [+1.80, −2.40]</b>（共 32 头 × 128 维）</span></div>
          <div class="q-kv-sub">分组 KV₀：<b>K₀ = [+1.20, +0.90]</b>，<b>V₀ = [+0.45, −0.30]</b>（仅 ${nKV} 头，KV 显存省 ${r}×）</div>`,
        handoffs: beatIdx === 0
          ? [
              { fromId: 'x_attn', fromCol: 5, toId: 'Q', toCol: 5, chipText: 'X_n [+0.96, −1.18]', comp: 'norm' },
              { fromId: 'W_q', toId: 'Q', toCol: 5, chipText: 'Q₀ [+1.80, −2.40]', comp: 'attn' },
            ]
          : [
              { fromId: 'W_k', toId: 'K', toCol: 5, chipText: `K₀ [+1.20, +0.90] (${nKV}头)`, comp: 'attn' },
              { fromId: 'W_v', toId: 'V', toCol: 5, chipText: `V₀ [+0.45, −0.30] (${nKV}头)`, comp: 'attn' },
            ],
        callouts: [
          { blockId: 'Q', side: 'b', role: '查询头叠板', text: `32 头 × 128 维 = 4096${isMoe ? '（H=2048 升至 4096）' : ''}` },
          { blockId: 'K', side: 'b', role: `GQA ${r}:1`, text: `仅 ${nKV} 个 KV 头（Q₀..Q_${r - 1} 共读 KV₀）` },
        ],
      };
    }
    case 5: {
      return {
        focusWord: 5,
        shapeExplain: `Qwen3 标志设计：RoPE 前对每个 Q/K 头的 128 维独立做 RMSNorm；V 原值直通不归一`,
        calcHtml: `<div class="q-kv-row"><span>Q₀ [+1.80, −2.40] ÷ rms(1.50) ⊙ γ_q[1.00] → <b>Q̂₀ = [+1.200, −1.600]</b></span></div>
          <div class="q-kv-sub">K₀ [+1.20, +0.90] ÷ rms(0.75) ⊙ γ_k[1.00] → <b>K̂₀ = [+1.600, +1.200]</b> · V₀ [+0.45, −0.30] 不变</div>`,
        handoffs: beatIdx === 0
          ? [
              { fromId: 'Q', fromCol: 5, toId: 'Q_norm', toCol: 5, chipText: 'Q₀ [+1.80, −2.40]', comp: 'attn' },
              { fromId: 'q_norm', toId: 'Q_norm', toCol: 5, chipText: 'Q̂₀ [+1.20, −1.60]', comp: 'norm' },
            ]
          : [
              { fromId: 'K', fromCol: 5, toId: 'K_norm', toCol: 5, chipText: 'K₀ [+1.20, +0.90]', comp: 'attn' },
              { fromId: 'k_norm', toId: 'K_norm', toCol: 5, chipText: 'K̂₀ [+1.60, +1.20]', comp: 'norm' },
            ],
        callouts: [
          { blockId: 'Q_norm', side: 'r', role: '逐头归一 Q̂', text: `32 头各按 128 维拉齐幅值，抑止注意力漂移` },
          { blockId: 'K_norm', side: 'r', role: '逐头归一 K̂', text: `${nKV} 个 K 头同步归一；下方 V 跳过此步` },
        ],
      };
    }
    case 6: {
      return {
        focusWord: 5,
        shapeExplain: `每头 128 维配成 64 对二维分量，按位置角 φ = pos·(10⁶)^(-2k/128) 保模长旋转`,
        calcHtml: `<div class="q-kv-row"><span>词位 pos=5（「存」），第 k=16 对角 φ = 0.158 rad（cos=0.988, sin=0.157）</span></div>
          <div class="q-kv-sub">Q̂₀ [+1.200, −1.600] 旋转 → <b>Q′₀ = [+1.437, −1.391]</b>（旋转前后模长严格 = 2.000）</div>`,
        handoffs: [
          { fromId: 'Q_norm', fromCol: 5, toId: 'Q_rope', toCol: 5, chipText: 'rot(pos=5) → [+1.44, −1.39]', comp: 'attn' },
          { fromId: 'K_norm', fromCol: 5, toId: 'K_rope', toCol: 5, chipText: "K̂₀ → K'₀ 带位置角", comp: 'attn' },
        ],
        callouts: [
          { blockId: 'Q_rope', side: 'r', role: '位置编码 Q′', text: `θ=1,000,000 支持原生 40,960 上下文` },
          { blockId: 'K_rope', side: 'r', role: '位置编码 K′', text: `旋转后写入缓存，Decode 历史词免重算` },
        ],
      };
    }
    case 7: {
      return {
        focusWord: 5,
        shapeExplain: `KV Cache [6词, 2(K′+V), ${nKV}头, 128维]：常驻显存，增量生成每步追加 1 列`,
        calcHtml: `<div class="q-kv-row"><span>单词单层：2 × ${nKV}头 × 128维 × 2B(BF16) = <b>${spec.kvBytesPerTokenLayer} B (${spec.kvBytesPerTokenLayer / 1024} KiB)</b></span></div>
          <div class="q-kv-sub">全模型 ${spec.numLayers} 层合计 <b>${spec.kvKiBPerTokenTotal} KiB/词</b>（当前 6 词共 ${(spec.kvKiBPerTokenTotal * 6)} KiB，较 MHA 省 ${r}×）</div>`,
        handoffs: [
          { fromId: 'K_rope', fromCol: 5, toId: 'kv_cache', toCol: 5, chipText: `K' [6,${nKV},128]`, comp: 'attn' },
          { fromId: 'V', fromCol: 5, toId: 'kv_cache', toCol: 5, chipText: `V [6,${nKV},128] 直通`, comp: 'attn' },
        ],
        callouts: [
          { blockId: 'kv_cache', side: 'b', role: '常驻 KV 槽', text: `K′ 与 V 成对落槽 · ${spec.kvKiBPerTokenTotal} KiB/词` },
        ],
      };
    }
    case 8: {
      return {
        focusWord: 5,
        shapeExplain: `Scores [32头, 6查询词, 6键词]：头组 g=⌊h/${r}⌋ 索引共读 KV_g，不在 HBM 复制展开`,
        calcHtml: matrix6x6Html('scores', 5),
        handoffs: [
          { fromId: 'Q_rope', fromCol: 5, toId: 'attn_scores', toCol: 5, chipText: "Q' [6,32,128]", comp: 'attn' },
          { fromId: 'kv_cache', fromCol: 5, toId: 'attn_scores', toCol: 5, chipText: `共读 K' (${r}Q:1KV)`, comp: 'attn' },
        ],
        callouts: [
          { blockId: 'attn_scores', side: 'b', role: '因果掩码矩阵', text: `6×6 分数：j>i 置 −∞ 禁看未来词` },
        ],
      };
    }
    case 9: {
      return {
        focusWord: 5,
        shapeExplain: `逐行 Softmax 将注意力分数化为概率（每行Σ=1），加权求和 V_g 后把 32 头拼成 4096 维`,
        calcHtml: matrix6x6Html('probs', 5),
        handoffs: [
          { fromId: 'attn_scores', fromCol: 5, toId: 'attn_pv', toCol: 5, chipText: 'P[存] Σ=1.00', comp: 'attn' },
          { fromId: 'kv_cache', fromCol: 5, toId: 'attn_pv', toCol: 5, chipText: 'P·V → Ctx [6,4096]', comp: 'attn' },
        ],
        callouts: [
          { blockId: 'attn_pv', side: 'b', role: '32头拼接', text: `P·V 合头 → [6, 4096] 上下文向量` },
        ],
      };
    }
    case 10: {
      return {
        focusWord: 5,
        shapeExplain: `W_o [4096, ${H}] 跨头融合回隐藏维 ${H}，直接与旁路 X₀ 逐元素相加得 res₁`,
        calcHtml: `<div class="q-kv-row"><span>跨头投影：Ctx · W_o → <b>Attn = [+0.140, +0.260]</b>（形状 [6, ${H}]）</span></div>
          <div class="q-kv-sub">单路残差相加①：X₀ [+0.600, −0.800] + Attn [+0.140, +0.260] = <b>res₁ [+0.740, −0.540]</b></div>`,
        handoffs: beatIdx === 0
          ? [
              { fromId: 'attn_pv', fromCol: 5, toId: 'attn_out', toCol: 5, chipText: 'Ctx [6,4096]', comp: 'attn' },
              { fromId: 'W_o', toId: 'attn_out', toCol: 5, chipText: 'Attn [+0.14, +0.26]', comp: 'attn' },
            ]
          : [
              { fromId: 'attn_out', fromCol: 5, toId: 'residual_mid', toCol: 5, chipText: '+ Attn [+0.14, +0.26]', comp: 'attn' },
              { fromId: 'residual_in', fromCol: 5, toId: 'residual_mid', toCol: 5, chipText: 'res₁ [+0.74, −0.54]', comp: 'resid' },
            ],
        callouts: [
          { blockId: 'attn_out', side: 'b', role: '注意力增量', text: `W_o 压回 [6, ${H}]` },
          { blockId: 'residual_mid', side: 'r', role: '残差写回①', text: `res₁ = X₀ + Attn 写回单路主干` },
        ],
      };
    }
    case 11: {
      return {
        focusWord: 5,
        shapeExplain: `第二处 Pre-RMSNorm：从 res₁ 分叉读入做归一化，右侧主干 res₁ 保持原值继续向下`,
        calcHtml: `<div class="q-kv-row"><span>res₁ [+0.740, −0.540] → rms = <b>0.648</b></span></div>
          <div class="q-kv-sub">(res₁ ÷ 0.648) ⊙ γ₂[1.02, 0.98] = <b>X_ffn [+1.165, −0.817]</b></div>`,
        handoffs: [
          { fromId: 'residual_mid', fromCol: 5, toId: 'x_ffn', toCol: 5, chipText: 'res₁ [+0.74, −0.54]', comp: 'resid' },
          { fromId: 'gamma_ffn', toId: 'x_ffn', toCol: 5, chipText: 'X_ffn [+1.17, −0.82]', comp: 'norm' },
        ],
        callouts: [
          { blockId: 'residual_mid', side: 'r', role: '旁路保留', text: `res₁ 原值保留等待前馈出口相加` },
          { blockId: 'x_ffn', side: 't', role: '前馈入口', text: `X_ffn [6, ${H}] 归一化完成` },
        ],
      };
    }
    case 12: {
      if (isMoe) {
        return {
          focusWord: 5,
          shapeExplain: `128 路由专家选 Top-8（I_moe=768，norm_topk_prob=true 使 Σw=1.0000，0 共享专家）`,
          calcHtml: moeTableHtml(beatIdx),
          handoffs: beatIdx === 0
            ? [
                { fromId: 'x_ffn', fromCol: 5, toId: 'router_logits', toRow: 5, chipText: 'X_ffn → 128 打分', comp: 'router' },
                { fromId: 'router_logits', toId: 'topk_prob', toRow: 5, chipText: 'Top-8 重归一 Σw=1.0', comp: 'router' },
              ]
            : beatIdx === 1
              ? [
                  { fromId: 'topk_idx', toId: 'moe_gu', toRow: 5, chipText: '#19,#57,#4…(8专家)', comp: 'router' },
                  { fromId: 'moe_gu', toId: 'moe_h', toRow: 5, chipText: '8×SwiGLU [768]', comp: 'expert' },
                ]
              : [
                  { fromId: 'moe_h', toId: 'ffn_out', toCol: 5, chipText: 'Σ w_k·E_k', comp: 'expert' },
                  { fromId: 'topk_prob', toId: 'ffn_out', toCol: 5, chipText: `[${sgn(MOE_HAND_CALC.combined[0], 3)}, ${sgn(MOE_HAND_CALC.combined[1], 3)}]`, comp: 'router' },
                ],
          callouts: [
            { blockId: 'topk_prob', side: 'r', role: '路由重归一', text: `FP32 Softmax Top-8 · Σw = 1.0000` },
            { blockId: 'moe_h', side: 'l', role: '稀疏激活', text: `仅算 8/128 专家 (6.25%) · 0 共享专家` },
            { blockId: 'ffn_out', side: 'b', role: '加权汇总', text: `8 份专家贡献求和 → [6, 2048]` },
          ],
        };
      }
      return {
        focusWord: 5,
        shapeExplain: `稠密 SwiGLU：gate 与 up 升维 3× 至 12,288 维，逐通道门控相乘后压回 4,096 维（无截断）`,
        calcHtml: `<div class="q-kv-row"><span>通道 0：gate = +1.20 → SiLU(+1.20) = <b>+0.922</b>；乘 up(+0.80) → <b>h₀ = +0.738</b></span></div>
          <div class="q-kv-sub">通道 1：gate = −0.50 → SiLU(−0.50) = <b>−0.189</b>；乘 up(+1.10) → <b>h₁ = −0.208</b> → 乘 W_down 得 <b>[−0.120, +0.310]</b></div>`,
        handoffs: beatIdx === 0
          ? [
              { fromId: 'x_ffn', fromCol: 5, toId: 'gate_ffn', toRow: 5, chipText: 'gate [+1.20, −0.50]', comp: 'dense' },
              { fromId: 'x_ffn', fromCol: 5, toId: 'up_ffn', toRow: 5, chipText: 'up [+0.80, +1.10]', comp: 'dense' },
            ]
          : beatIdx === 1
            ? [
                { fromId: 'gate_ffn', toId: 'h_ffn', toRow: 5, chipText: 'SiLU(g) [+0.92, −0.19]', comp: 'dense' },
                { fromId: 'up_ffn', toId: 'h_ffn', toRow: 5, chipText: '⊙ up → [+0.74, −0.21]', comp: 'dense' },
              ]
            : [
                { fromId: 'h_ffn', toId: 'ffn_out', toCol: 5, chipText: 'h [6,12288]', comp: 'dense' },
                { fromId: 'W_down', toId: 'ffn_out', toCol: 5, chipText: 'FFN [−0.12, +0.31]', comp: 'dense' },
              ],
        callouts: [
          { blockId: 'h_ffn', side: 'l', role: '门控乘积', text: `SiLU(gate) ⊙ up [6, 12288]` },
          { blockId: 'ffn_out', side: 'b', role: '降维输出', text: `W_down 压回 [6, 4096]（100%全激活）` },
        ],
      };
    }
    case 13: {
      const ffnSlice = isMoe ? MOE_HAND_CALC.combined : [-0.12, 0.31];
      const out0 = 0.74 + ffnSlice[0];
      const out1 = -0.54 + ffnSlice[1];
      return {
        focusWord: 5,
        shapeExplain: `残差相加②：本层出口 X₁ [6, ${H}] 与本层入口 X₀ 形状完全一致，可直接接入下一同构层`,
        calcHtml: `<div class="q-kv-row"><span>res₁ [+0.740, −0.540] + FFN [${sgn(ffnSlice[0], 3)}, ${sgn(ffnSlice[1], 3)}]</span></div>
          <div class="q-kv-sub">= 第 0 层完整输出 <b>X₁ [${sgn(out0, 3)}, ${sgn(out1, 3)}]</b>（单路主干直通 L01）</div>`,
        handoffs: [
          { fromId: 'ffn_out', fromCol: 5, toId: 'residual_out', toCol: 5, chipText: `[${sgn(ffnSlice[0], 2)}, ${sgn(ffnSlice[1], 2)}]`, comp: isMoe ? 'expert' : 'dense' },
          { fromId: 'residual_mid', fromCol: 5, toId: 'residual_out', toCol: 5, chipText: `X₁ [${sgn(out0, 2)}, ${sgn(out1, 2)}]`, comp: 'resid' },
        ],
        callouts: [
          { blockId: 'residual_out', side: 'r', role: 'L00 层出口', text: `X₁ [6, ${H}] 交接至同构层堆叠` },
        ],
      };
    }
    case 14: {
      return {
        focusWord: 5,
        shapeExplain: `${spec.numLayers} 层完全同构（${isMoe ? '全部 48 层均为 128选8 MoE，0 稠密层' : '全部 36 层均为 GQA+SwiGLU'}），无异构混排`,
        calcHtml: `<div class="q-kv-row"><span>单路残差连续穿过 <b>L00 → L01 → … → L${spec.numLayers - 1}</b>（每层独立权重、独立 KV 槽）</span></div>
          <div class="q-kv-sub">全模型累计写入 KV Cache：6 词 × ${spec.kvKiBPerTokenTotal} KiB/词 = <b>${spec.kvKiBPerTokenTotal * 6} KiB</b></div>`,
        handoffs: [
          { fromId: 'residual_out', fromCol: 5, toId: 'layer_stack', toCol: 5, chipText: `X₁ → L01..L${spec.numLayers - 1}`, comp: 'resid' },
        ],
        callouts: [
          { blockId: 'layer_stack', side: 'r', role: '全同构堆叠', text: `共 ${spec.numLayers} 层同拓扑连续精炼表示` },
        ],
      };
    }
    case 15: {
      return {
        focusWord: 5,
        shapeExplain: `Prefill 阶段只需取第 6 词（「存」，pos=5）的归一化隐藏向量 [1, ${H}] 乘独立 W_head 打分`,
        calcHtml: `<div class="q-kv-row"><span>X_${spec.numLayers} → RMSNorm 得 <b>X_norm [6, ${H}]</b>，抽出末列 <b>X_norm[5] [1, ${H}]</b></span></div>
          <div class="q-kv-sub">乘非绑定输出头 W_head [${H}, 151936] → <b>logits [1, 151936]</b>（示意高分：「带宽」+8.42，「算力」+7.84）</div>`,
        handoffs: [
          { fromId: 'final_norm', fromCol: 5, toId: 'logits', chipText: '末词「存」[1,' + H + ']', comp: 'norm' },
          { fromId: 'W_lm_head', toId: 'logits', chipText: 'logits [1, 151936]', comp: 'embed' },
        ],
        callouts: [
          { blockId: 'final_norm', side: 't', role: '只取末词列', text: `第 6 列「存」已汇聚前 5 词上下文` },
          { blockId: 'W_lm_head', side: 'l', role: '非绑定权重', text: `tie_word_embeddings = false` },
        ],
      };
    }
    default: {
      return {
        focusWord: 5,
        shapeExplain: `候选概率为教学示意值（非训练权重真实预测）；选出新词后进入每次 1 词的增量 Decode`,
        calcHtml: `<div class="q-kv-row"><span>Softmax 示意概率：<b>「带宽」0.41</b> · 「算力」0.23 · 「优化」0.16 · 其余词合计 0.20（Σ=1.00）</span></div>
          <div class="q-kv-sub">选出新 token 后接回句尾 → 下一轮仅输入这 <b>1 个新词</b>，前 6 词直接复用常驻 KV Cache！</div>`,
        handoffs: [
          { fromId: 'logits', toId: 'probs_next', chipText: 'Softmax → 0.41「带宽」', comp: 'embed' },
        ],
        callouts: [
          { blockId: 'probs_next', side: 'r', role: '选出下一词', text: `示意选词完成 → 转入单步增量 Decode` },
        ],
      };
    }
  }
}
