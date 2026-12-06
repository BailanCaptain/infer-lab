import { useMemo, useState } from "react";
import { fmtBytes } from "../../../sim/modelspec/analyze";
import {
  type CalcEvidenceLevel,
  type DeployPlanReport,
  GIB,
  type PpStageCapacitySlice,
  type WeightAnatomyBreakdown,
} from "../../../sim/modelspec/deployCalculator";

export interface WeightAnatomyCardProps {
  plan: DeployPlanReport;
  title?: string | undefined;
  compact?: boolean | undefined;
  testId?: string | undefined;
}

type HbmBucketKey =
  | "attentionBytes"
  | "denseMlpBytes"
  | "routedExpertBytes"
  | "eplbRedundantBytes"
  | "sharedExpertBytes"
  | "embedLmHeadBytes"
  | "normRouterBytes"
  | "quantScaleBytes"
  | "nzPaddingBytes"
  | "engramNpuBytes";

interface AnatomyBucketMeta {
  readonly key: HbmBucketKey;
  readonly label: string;
  readonly shortLabel: string;
  readonly color: string;
  readonly desc: string;
}

const ANATOMY_BUCKETS: readonly AnatomyBucketMeta[] = [
  {
    key: "attentionBytes",
    label: "注意力投影（QKV/O · MLA · KDA · DSA）",
    shortLabel: "注意力投影",
    color: "var(--color-kv)",
    desc: "包含 Q/K/V/O 投影权重；MLA 含 q_a/q_b/kv_a/kv_b/o，KDA 含线性投影与短卷积，DSA 含稀疏索引器。",
  },
  {
    key: "denseMlpBytes",
    label: "稠密 FFN 层（Gate / Up / Down）",
    shortLabel: "稠密 FFN",
    color: "var(--color-token)",
    desc: "稠密模型全部层的 FFN，或 MoE 模型首 k 个稠密替换层（first_k_dense_replace）按 1/TP 切分。",
  },
  {
    key: "routedExpertBytes",
    label: "MoE 路由专家（基础槽）",
    shortLabel: "路由专家",
    color: "var(--color-weight)",
    desc: "EP 开启时按 EP=TP×DP×PCP 切分本卡逻辑专家；EP 关闭且 DP>1 时 FusedMoE 仍展平切分权重并跨 DP 通信。",
  },
  {
    key: "eplbRedundantBytes",
    label: "EPLB 冗余专家副本",
    shortLabel: "EPLB 冗余",
    color: "var(--color-accent)",
    desc: "开启 EPLB 冗余专家（num_redundant_experts > 0，仅 A3/950 支持）时额外常驻的物理热点专家副本。",
  },
  {
    key: "sharedExpertBytes",
    label: "MoE 共享专家",
    shortLabel: "共享专家",
    color: "var(--color-ep)",
    desc: "默认按 1/TP 切分；开启 enable_shared_expert_dp（且 EP=开、TP>1）时每卡全量复制以省 TP 通信。",
  },
  {
    key: "embedLmHeadBytes",
    label: "词表 Embed + LM Head",
    shortLabel: "词表 / Head",
    color: "var(--color-tp)",
    desc: "embed_tokens 驻留 PP 首段，lm_head 驻留 PP 末段（tie_word_embeddings=true 且 PP=1 时不重复计）。",
  },
  {
    key: "normRouterBytes",
    label: "Norm + Router Gate",
    shortLabel: "Norm / 路由",
    color: "var(--color-control)",
    desc: "RMSNorm、QK-Norm、MLA LayerNorm、final_norm 与 MoE Router Gate（保留浮点高精度，不量化）。",
  },
  {
    key: "quantScaleBytes",
    label: "量化 Scale / Offset 元数据",
    shortLabel: "量化 Scale",
    color: "var(--color-comm)",
    desc: "W8A8 per-channel、W4A8 group+channel 或 A5 MXFP8 1/32 E8M0 块缩放因子常驻显存。",
  },
  {
    key: "nzPaddingBytes",
    label: "FRACTAL_NZ 对齐填充",
    shortLabel: "NZ 填充",
    color: "var(--color-pcp)",
    desc: "16×16/16×32 分形排布产生的 [0%, 3%] 对齐冗余（点估 1.4%，310P 与 nz=2 全矩阵强制生效）。",
  },
  {
    key: "engramNpuBytes",
    label: "Engram NPU 常驻词表",
    shortLabel: "Engram HBM",
    color: "var(--color-dcp)",
    desc: "engram_cpu_offload=false 时按 ETP 切分常驻在 NPU HBM 中的条件记忆词表权重。",
  },
];

const EVIDENCE_BADGE: Readonly<Record<CalcEvidenceLevel, { text: string; cls: string }>> = {
  C: { text: "[C] 源码实证", cls: "is-c" },
  D: { text: "[D] 公式推导", cls: "is-d" },
  I: { text: "[I] 工程区间", cls: "is-i" },
};

function fmtGiBShort(bytes: number): string {
  const gib = bytes / GIB;
  if (gib >= 10) return `${gib.toFixed(2)} GiB`;
  if (gib >= 0.01) return `${gib.toFixed(3)} GiB`;
  return fmtBytes(bytes);
}

function getStageRoleLabel(slice: PpStageCapacitySlice, totalStages: number): string {
  if (totalStages <= 1) return "单段全层";
  if (slice.layerCount === 0) return "空段（无层）";
  const parts: string[] = [];
  if (slice.hasEmbedding) parts.push("首段 · Embed");
  if (slice.hasLmHead) parts.push("末段 · LM Head");
  if (parts.length === 0) parts.push("中间层段");
  return parts.join(" + ");
}

export function WeightAnatomyCard({
  plan,
  title = "单卡模块级权重解剖（Stage 3 组成）",
  compact = false,
  testId = "calc-weight-anatomy",
}: WeightAnatomyCardProps) {
  const slices = plan.fourQuestions.q2Capacity.ppStageSlices;
  const bottleneckIdx = useMemo(() => {
    if (!slices || slices.length <= 1) return 0;
    const hit = slices.findIndex((s) => s.isBottleneck);
    return hit >= 0 ? hit : 0;
  }, [slices]);

  const [selectedStage, setSelectedStage] = useState<number | null>(null);
  const [activeBucketKey, setActiveBucketKey] = useState<HbmBucketKey | null>(null);
  const [tableOpen, setTableOpen] = useState<boolean>(false);

  const effectiveStageIdx =
    selectedStage !== null && slices && selectedStage < slices.length ? selectedStage : bottleneckIdx;
  const activeSlice = slices && slices.length > 0 ? slices[effectiveStageIdx] : undefined;
  const anatomy: WeightAnatomyBreakdown = activeSlice?.weightAnatomy ?? plan.weightAnatomy;

  const nonZeroBuckets = useMemo(() => {
    const total = Math.max(1, anatomy.totalPointBytes);
    return ANATOMY_BUCKETS.map((meta) => {
      const bytes = anatomy[meta.key];
      const pct = (bytes / total) * 100;
      const evidence = anatomy.evidenceTags[meta.key];
      return { ...meta, bytes, pct, evidence };
    }).filter((item) => item.bytes > 0);
  }, [anatomy]);

  const focusedBucket = useMemo(() => {
    if (activeBucketKey) {
      const found = nonZeroBuckets.find((b) => b.key === activeBucketKey);
      if (found) return found;
    }
    if (nonZeroBuckets.length === 0) return null;
    return nonZeroBuckets.reduce((max, item) => (item.bytes > max.bytes ? item : max), nonZeroBuckets[0]!);
  }, [activeBucketKey, nonZeroBuckets]);

  const s = plan.inputSummary;
  const hasMultiplePp = Boolean(slices && slices.length > 1);
  const sharedDpActive = Boolean(plan.isMoe && s.enableEp && s.tpSize > 1 && s.enableSharedExpertDp);
  const eplbRedundantCount = s.numRedundantExperts ?? 0;
  const hasEplbBlocker = plan.fourQuestions.q1Fit.blockers.some((b) => b.id.includes("eplb"));

  return (
    <section
      className={`wt-anatomy-card${compact ? " is-compact" : ""}`}
      data-testid={testId}
      aria-label={title}
    >
      <div className="wt-anatomy-head">
        <div className="wt-anatomy-head-main">
          <strong className="wt-anatomy-title">{title}</strong>
          <div className="wt-anatomy-badges">
            <span className="wt-anatomy-total-pill" data-testid={`${testId}-total`}>
              {fmtGiBShort(anatomy.totalPointBytes)}
            </span>
            <span className="wt-baseline-pill">{s.effectiveWeightPrecision}</span>
            {sharedDpActive && <span className="wt-anatomy-tag is-ep">shared_expert_dp 全量复制</span>}
            {anatomy.eplbRedundantBytes > 0 && eplbRedundantCount > 0 && !hasEplbBlocker && (
              <span className="wt-anatomy-tag is-accent">EPLB +{eplbRedundantCount} 冗余专家</span>
            )}
            {anatomy.engramHostDramBytes > 0 && (
              <span className="wt-anatomy-tag is-host">
                Host DRAM 卸载 {fmtGiBShort(anatomy.engramHostDramBytes)}/机 [C]
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          className="wt-preset-btn wt-anatomy-toggle-btn"
          data-testid={`${testId}-toggle-table`}
          onClick={() => setTableOpen((v) => !v)}
        >
          {tableOpen ? "收起字节明细" : "展开字节明细"}
        </button>
      </div>

      {hasMultiplePp && slices && (
        <div className="wt-anatomy-pp-tabs" role="tablist" aria-label="按 PP Stage 切换单卡权重解剖">
          {slices.map((sl) => {
            const isSelected = sl.stageIndex === effectiveStageIdx;
            const layerLabel = sl.layerCount > 0 ? `L${sl.layerStart}–L${sl.layerEnd}` : "0 层";
            return (
              <button
                key={sl.stageIndex}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`${testId}-pp-${sl.stageIndex}`}
                className={`wt-anatomy-pp-pill${isSelected ? " is-active" : ""}${sl.isBottleneck ? " is-bottleneck" : ""}`}
                onClick={() => setSelectedStage(sl.stageIndex)}
              >
                <span className="wt-anatomy-pp-id">
                  PP#{sl.stageIndex}
                  {sl.isBottleneck && <em>瓶颈</em>}
                </span>
                <span className="wt-anatomy-pp-meta">
                  {layerLabel} · {fmtGiBShort(sl.weightAnatomy.totalPointBytes)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {activeSlice && hasMultiplePp && (
        <div className="wt-anatomy-stage-context">
          <span>
            当前检视 <strong>PP#{activeSlice.stageIndex}</strong>（
            {getStageRoleLabel(activeSlice, slices?.length ?? 1)}，共 {activeSlice.layerCount} 层）
          </span>
          <span className="mono">
            本段权重 {fmtGiBShort(activeSlice.wPointBytes)} · 可用 KV 池{" "}
            {fmtGiBShort(activeSlice.kvPoolPointBytes)}
          </span>
        </div>
      )}

      {/* Interactive 10-Bucket Stacked Bar */}
      <div className="wt-anatomy-bar-wrap">
        <div className="wt-anatomy-bar" role="img" aria-label="单卡权重模块级构成堆叠条">
          {nonZeroBuckets.map((bucket) => {
            const isFocused = focusedBucket?.key === bucket.key;
            const visualWidth = Math.max(bucket.pct, 0.8);
            return (
              <button
                key={bucket.key}
                type="button"
                className={`wt-anatomy-seg${isFocused ? " is-focused" : ""}`}
                style={{ width: `${visualWidth}%`, background: bucket.color }}
                title={`${bucket.shortLabel}: ${fmtGiBShort(bucket.bytes)} (${bucket.pct.toFixed(1)}%)`}
                onMouseEnter={() => setActiveBucketKey(bucket.key)}
                onFocus={() => setActiveBucketKey(bucket.key)}
                onClick={() => setActiveBucketKey(bucket.key)}
              >
                <span className="sr-only">
                  {bucket.shortLabel} {fmtGiBShort(bucket.bytes)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Focused Inspector Strip */}
        {focusedBucket && (
          <div className="wt-anatomy-inspector" data-testid={`${testId}-inspector`}>
            <div className="wt-anatomy-inspector-head">
              <span className="wt-anatomy-swatch" style={{ background: focusedBucket.color }} />
              <strong>{focusedBucket.label}</strong>
              <span className={`wt-ev-pill ${EVIDENCE_BADGE[focusedBucket.evidence].cls}`}>
                {EVIDENCE_BADGE[focusedBucket.evidence].text}
              </span>
              <span className="wt-anatomy-inspector-val mono">
                {fmtGiBShort(focusedBucket.bytes)}（{focusedBucket.pct.toFixed(1)}%）
              </span>
            </div>
            <p className="wt-anatomy-inspector-desc">{focusedBucket.desc}</p>
          </div>
        )}
      </div>

      {/* Interactive Legend Grid */}
      <div className={`wt-anatomy-legend${compact ? " is-compact" : ""}`}>
        {nonZeroBuckets.map((bucket) => {
          const isFocused = focusedBucket?.key === bucket.key;
          return (
            <button
              key={bucket.key}
              type="button"
              className={`wt-anatomy-legend-item${isFocused ? " is-focused" : ""}`}
              onMouseEnter={() => setActiveBucketKey(bucket.key)}
              onClick={() => setActiveBucketKey(bucket.key)}
            >
              <span className="wt-anatomy-swatch" style={{ background: bucket.color }} />
              <span className="wt-anatomy-legend-name">{bucket.shortLabel}</span>
              <span className="wt-anatomy-legend-val mono">{fmtGiBShort(bucket.bytes)}</span>
              <span className="wt-anatomy-legend-pct mono">{bucket.pct.toFixed(1)}%</span>
              <span className={`wt-ev-mini ${EVIDENCE_BADGE[bucket.evidence].cls}`}>[{bucket.evidence}]</span>
            </button>
          );
        })}
      </div>

      {/* Expandable Exact Byte Table */}
      {tableOpen && (
        <div className="wt-table-wrap wt-anatomy-table-wrap" data-testid={`${testId}-table`}>
          <table className="wt-table">
            <thead>
              <tr>
                <th>权重模块</th>
                <th style={{ textAlign: "right" }}>单卡点估</th>
                <th style={{ textAlign: "right" }}>占比</th>
                <th>证据</th>
                <th>切分与构成说明</th>
              </tr>
            </thead>
            <tbody>
              {nonZeroBuckets.map((b) => (
                <tr key={b.key}>
                  <td>
                    <span className="wt-anatomy-table-name">
                      <span className="wt-anatomy-swatch" style={{ background: b.color }} />
                      <strong>{b.shortLabel}</strong>
                    </span>
                  </td>
                  <td style={{ textAlign: "right" }} className="mono">
                    <strong>{fmtGiBShort(b.bytes)}</strong>
                  </td>
                  <td style={{ textAlign: "right" }} className="mono">
                    {b.pct.toFixed(1)}%
                  </td>
                  <td>
                    <span className={`wt-ev-pill ${EVIDENCE_BADGE[b.evidence].cls}`}>
                      {EVIDENCE_BADGE[b.evidence].text}
                    </span>
                  </td>
                  <td style={{ color: "var(--color-ink-muted)" }}>{b.desc}</td>
                </tr>
              ))}
              <tr className="wt-anatomy-sum-row">
                <td>
                  <strong>单卡 HBM 权重合计（Stage 3 守恒闭环）</strong>
                </td>
                <td style={{ textAlign: "right" }} className="mono">
                  <strong>{fmtGiBShort(anatomy.totalPointBytes)}</strong>
                </td>
                <td style={{ textAlign: "right" }} className="mono">
                  <strong>100.0%</strong>
                </td>
                <td>
                  <span className="wt-ev-pill is-d">[C/D] 守恒</span>
                </td>
                <td style={{ color: "var(--color-ink-muted)" }}>
                  10 项 HBM 桶精确加和等于 Stage 3 单卡权重点估
                  {anatomy.engramHostDramBytes > 0
                    ? `（另含 Host DRAM 卸载 ${fmtGiBShort(anatomy.engramHostDramBytes)}/机，不占 NPU HBM）`
                    : ""}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
