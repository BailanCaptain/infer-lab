import { useDeferredValue, useMemo, useState } from "react";
import type { AscendCalcCardId } from "../../../sim/modelspec/deployCards";
import { EXTENDED_MODEL_PRESETS, type ResolvedModelSource } from "../../../sim/modelspec/modelResolution";
import { solveParetoFrontier } from "../../../sim/pareto/paretoSolver";
import type { EliminationCategory, ParetoPlanCandidate, ParetoSolverResult } from "../../../sim/pareto/types";
import type { AscendTargetVersion } from "../../../sim/rules/types";
import {
  computeParetoScatterLayout,
  extractHbmProofBreakdown,
  formatShortPlanTag,
} from "./paretoScatterLayout";

interface ClusterPreset {
  readonly id: string;
  readonly label: string;
  readonly hardwareId: AscendCalcCardId;
  readonly nodeCount: number;
  readonly cardsPerNode: number;
}

export const PARETO_CLUSTER_PRESETS: readonly ClusterPreset[] = [
  { id: "1x-a2-64g", label: "1× Atlas 800T A2 (8×64G)", hardwareId: "a2-64g", nodeCount: 1, cardsPerNode: 8 },
  {
    id: "2x-a2-64g",
    label: "2× Atlas 800T A2 (16×64G)",
    hardwareId: "a2-64g",
    nodeCount: 2,
    cardsPerNode: 8,
  },
  { id: "1x-a2-32g", label: "1× Atlas 800I A2 (8×32G)", hardwareId: "a2-32g", nodeCount: 1, cardsPerNode: 8 },
  {
    id: "1x-a3-die64g",
    label: "1× Atlas 800I A3 (16×64G Die)",
    hardwareId: "a3-die64g",
    nodeCount: 1,
    cardsPerNode: 16,
  },
  {
    id: "2x-a3-die64g",
    label: "2× Atlas 800I A3 (32×64G Die)",
    hardwareId: "a3-die64g",
    nodeCount: 2,
    cardsPerNode: 16,
  },
  {
    id: "1x-310p-24g",
    label: "1× Atlas 300I DUO 310P (8×24G 芯)",
    hardwareId: "310p-24g",
    nodeCount: 1,
    cardsPerNode: 8,
  },
  {
    id: "1x-950dt-128g",
    label: "1× Ascend 950DT A5 (8×144G)",
    hardwareId: "950dt-128g",
    nodeCount: 1,
    cardsPerNode: 8,
  },
];

const ELIMINATION_LABELS: Readonly<Record<EliminationCategory, string>> = {
  oom: "显存 OOM",
  "headroom-overflow": "1−u 裕度溢出",
  "deploy-blocker": "规则硬阻断",
  "pd-cross-pool-blocker": "PD 跨池冲突",
  "knob-trap": "陷阱参数冲突",
  "concurrency-capacity": "并发槽位不足",
};

interface WorkloadPreset {
  readonly id: "4k" | "8k" | "16k" | "32k";
  readonly label: string;
  readonly inputLen: number;
  readonly outputLen: number;
}

export const PARETO_WORKLOAD_PRESETS: readonly WorkloadPreset[] = [
  { id: "4k", label: "4K (3072+1024)", inputLen: 3072, outputLen: 1024 },
  { id: "8k", label: "8K (6144+2048)", inputLen: 6144, outputLen: 2048 },
  { id: "16k", label: "16K (12288+4096)", inputLen: 12288, outputLen: 4096 },
  { id: "32k", label: "32K (28672+4096)", inputLen: 28672, outputLen: 4096 },
];

function matchWorkloadPresetId(maxModelLen?: number): WorkloadPreset["id"] {
  if (!maxModelLen || maxModelLen <= 4096) return "4k";
  if (maxModelLen <= 8192) return "8k";
  if (maxModelLen <= 16384) return "16k";
  return "32k";
}

function findDefaultClusterPresetId(hardwareId: AscendCalcCardId): string {
  const exact = PARETO_CLUSTER_PRESETS.find((p) => p.hardwareId === hardwareId && p.nodeCount === 1);
  return exact?.id ?? "1x-a2-64g";
}

function buildCopyCommandText(plan: ParetoPlanCandidate): string {
  if (plan.topology.mode === "disaggregated_pd" && plan.cli.prefillCommand && plan.cli.decodeCommand) {
    return `# Prefill 实例\n${plan.cli.prefillCommand}\n\n# Decode 实例\n${plan.cli.decodeCommand}`;
  }
  return plan.cli.primaryCommand;
}

function formatVerdictHeadline(plan: ParetoPlanCandidate, result: ParetoSolverResult): string {
  const ttft = Math.round(plan.metrics.estimatedTtftMs);
  const tpot = plan.metrics.estimatedTpotMs.toFixed(1);
  const head = plan.metrics.safetyHeadroomGiB.toFixed(1);
  const prefix = plan.meetsSla
    ? "推荐方案"
    : result.slaMeetingCount === 0
      ? "最接近可行方案（未满足严格 SLA）"
      : "当前检视方案（超出 SLA 目标）";
  return `${prefix}：${plan.topology.label} · 预估 TTFT ${ttft}ms / TPOT ${tpot}ms · 安全余量 ${head} GiB`;
}

export interface ParetoSolverPanelProps {
  readonly initialModelId: string;
  readonly resolvedCustomModel?: ResolvedModelSource | undefined;
  readonly initialHardwareId: AscendCalcCardId;
  readonly initialMaxModelLen?: number | undefined;
  readonly version: AscendTargetVersion;
  readonly onHandoffPlanToDoctor: (plan: ParetoPlanCandidate, result: ParetoSolverResult) => void;
  readonly onSyncSelection?: ((modelId: string, hardwareId: AscendCalcCardId) => void) | undefined;
}

export function ParetoSolverPanel({
  initialModelId,
  resolvedCustomModel,
  initialHardwareId,
  initialMaxModelLen,
  version,
  onHandoffPlanToDoctor,
  onSyncSelection,
}: ParetoSolverPanelProps) {
  const validInitialModel = useMemo(() => {
    if (EXTENDED_MODEL_PRESETS.some((m) => m.id === initialModelId)) return initialModelId;
    return "qwen3-30b-a3b";
  }, [initialModelId]);

  const [modelId, setModelId] = useState<string>(validInitialModel);
  const [useCustomResolved, setUseCustomResolved] = useState<boolean>(Boolean(resolvedCustomModel));
  const [clusterId, setClusterId] = useState<string>(() => findDefaultClusterPresetId(initialHardwareId));
  const [workloadId, setWorkloadId] = useState<WorkloadPreset["id"]>(() =>
    matchWorkloadPresetId(initialMaxModelLen),
  );
  const [targetTtftMs, setTargetTtftMs] = useState<number>(600);
  const [targetTpotMs, setTargetTpotMs] = useState<number>(30);
  const [concurrency, setConcurrency] = useState<number>(64);
  const deferredTtftMs = useDeferredValue(targetTtftMs);
  const deferredTpotMs = useDeferredValue(targetTpotMs);
  const deferredConcurrency = useDeferredValue(concurrency);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const cluster = useMemo(
    () => PARETO_CLUSTER_PRESETS.find((c) => c.id === clusterId) ?? PARETO_CLUSTER_PRESETS[0]!,
    [clusterId],
  );
  const workload = useMemo(
    () => PARETO_WORKLOAD_PRESETS.find((w) => w.id === workloadId) ?? PARETO_WORKLOAD_PRESETS[0]!,
    [workloadId],
  );

  const result = useMemo<ParetoSolverResult>(
    () =>
      solveParetoFrontier({
        modelId,
        ...(useCustomResolved && resolvedCustomModel ? { resolvedModel: resolvedCustomModel } : {}),
        hardwareId: cluster.hardwareId,
        nodeCount: cluster.nodeCount,
        cardsPerNode: cluster.cardsPerNode,
        version,
        targetTtftMs: deferredTtftMs,
        targetTpotMs: deferredTpotMs,
        concurrency: deferredConcurrency,
        inputLen: workload.inputLen,
        outputLen: workload.outputLen,
        options: { includeDisaggregatedPd: true },
      }),
    [
      modelId,
      useCustomResolved,
      resolvedCustomModel,
      cluster.hardwareId,
      cluster.nodeCount,
      cluster.cardsPerNode,
      workload.inputLen,
      workload.outputLen,
      version,
      deferredTtftMs,
      deferredTpotMs,
      deferredConcurrency,
    ],
  );

  const activePlan = useMemo<ParetoPlanCandidate | null>(() => {
    if (selectedPlanId) {
      const found = result.feasiblePlans.find((p) => p.id === selectedPlanId);
      if (found) return found;
    }
    return result.picks.balanced ?? result.slaFrontierPlans[0] ?? result.frontierPlans[0] ?? null;
  }, [result, selectedPlanId]);

  const scatter = useMemo(
    () => computeParetoScatterLayout(result, activePlan?.id ?? null),
    [result, activePlan?.id],
  );

  const hbmProof = useMemo(() => (activePlan ? extractHbmProofBreakdown(activePlan) : null), [activePlan]);

  const namedPicks = useMemo(() => {
    const raw: Array<{
      readonly roleKey: string;
      readonly roleLabel: string;
      readonly plan: ParetoPlanCandidate | null;
    }> = [
      { roleKey: "balanced", roleLabel: "综合均衡推荐", plan: result.picks.balanced },
      { roleKey: "lowestTtft", roleLabel: "最低首字延迟", plan: result.picks.lowestTtft },
      { roleKey: "highestThroughput", roleLabel: "最高集群吞吐", plan: result.picks.highestThroughput },
      { roleKey: "mostCompact", roleLabel: "最省卡数方案", plan: result.picks.mostCompact },
    ];
    const deduped: Array<{
      readonly roleKey: string;
      readonly roleLabel: string;
      readonly plan: ParetoPlanCandidate;
    }> = [];
    for (const item of raw) {
      if (!item.plan) continue;
      const existing = deduped.find((d) => d.plan.id === item.plan!.id);
      if (existing) {
        if (!existing.roleLabel.includes(item.roleLabel)) {
          deduped[deduped.indexOf(existing)] = {
            ...existing,
            roleLabel: `${existing.roleLabel} · ${item.roleLabel}`,
          };
        }
      } else {
        deduped.push({ roleKey: item.roleKey, roleLabel: item.roleLabel, plan: item.plan });
      }
    }
    return deduped;
  }, [result.picks]);

  const handleCopyCli = () => {
    if (!activePlan) return;
    const text = buildCopyCommandText(activePlan);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(activePlan.id);
  };

  return (
    <section className="wt-pareto-shell" data-testid="pareto-solver-panel" aria-label="按 SLA 自动配参">
      {/* 1. Calm 4-Control Intent Strip */}
      <div className="wt-pareto-intent-bar" data-testid="pareto-intent-bar">
        <label className="wt-pareto-control">
          <span className="wt-field-label">目标模型</span>
          <select
            className="wt-select"
            data-testid="pareto-model-select"
            value={useCustomResolved && resolvedCustomModel ? "__custom__" : modelId}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "__custom__") {
                setUseCustomResolved(true);
              } else {
                setUseCustomResolved(false);
                setModelId(v);
                setSelectedPlanId(null);
                onSyncSelection?.(v, cluster.hardwareId);
              }
            }}
          >
            {resolvedCustomModel && (
              <option value="__custom__">当前自定义：{resolvedCustomModel.displayName}</option>
            )}
            {EXTENDED_MODEL_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </label>

        <label className="wt-pareto-control">
          <span className="wt-field-label">可用昇腾集群</span>
          <select
            className="wt-select"
            data-testid="pareto-cluster-select"
            value={cluster.id}
            onChange={(e) => {
              const nextCluster =
                PARETO_CLUSTER_PRESETS.find((c) => c.id === e.target.value) ?? PARETO_CLUSTER_PRESETS[0]!;
              setClusterId(nextCluster.id);
              setSelectedPlanId(null);
              onSyncSelection?.(modelId, nextCluster.hardwareId);
            }}
          >
            {PARETO_CLUSTER_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>

        <label className="wt-pareto-control">
          <span className="wt-field-label">上下文窗口（输入+输出）</span>
          <select
            className="wt-select"
            data-testid="pareto-workload-select"
            value={workload.id}
            onChange={(e) => {
              setWorkloadId(e.target.value as WorkloadPreset["id"]);
              setSelectedPlanId(null);
            }}
          >
            {PARETO_WORKLOAD_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>

        <label className="wt-pareto-slider-field">
          <span className="wt-pareto-slider-head">
            <span className="wt-field-label">目标首字 TTFT</span>
            <strong className="wt-pareto-slider-val" data-testid="pareto-ttft-value">
              ≤ {targetTtftMs} ms
            </strong>
          </span>
          <input
            type="range"
            className="wt-pareto-range"
            data-testid="pareto-ttft-slider"
            min={100}
            max={4000}
            step={50}
            value={targetTtftMs}
            onChange={(e) => {
              setTargetTtftMs(Number(e.target.value));
              setSelectedPlanId(null);
            }}
          />
        </label>

        <div className="wt-pareto-slider-pair">
          <label className="wt-pareto-slider-field">
            <span className="wt-pareto-slider-head">
              <span className="wt-field-label">目标 TPOT</span>
              <strong className="wt-pareto-slider-val" data-testid="pareto-tpot-value">
                ≤ {targetTpotMs} ms
              </strong>
            </span>
            <input
              type="range"
              className="wt-pareto-range"
              data-testid="pareto-tpot-slider"
              min={5}
              max={80}
              step={1}
              value={targetTpotMs}
              onChange={(e) => {
                setTargetTpotMs(Number(e.target.value));
                setSelectedPlanId(null);
              }}
            />
          </label>
          <label className="wt-pareto-slider-field">
            <span className="wt-pareto-slider-head">
              <span className="wt-field-label">目标并发</span>
              <strong className="wt-pareto-slider-val" data-testid="pareto-concurrency-value">
                {concurrency} req
              </strong>
            </span>
            <input
              type="range"
              className="wt-pareto-range"
              data-testid="pareto-concurrency-slider"
              min={8}
              max={256}
              step={8}
              value={concurrency}
              onChange={(e) => {
                setConcurrency(Number(e.target.value));
                setSelectedPlanId(null);
              }}
            />
          </label>
        </div>
      </div>

      {/* 2. Primary Focal Hero — Immediate Answer in 3 Seconds */}
      {activePlan ? (
        <div
          className={`wt-pareto-hero ${activePlan.meetsSla ? "is-pass" : "is-warn"}`}
          data-testid="pareto-hero"
        >
          <div className="wt-pareto-hero-top">
            <div className="wt-pareto-hero-title-group">
              <span
                className={`wt-badge-judgment ${activePlan.meetsSla ? "is-pass" : "is-warn"}`}
                data-testid="pareto-sla-badge"
              >
                {activePlan.meetsSla ? "SLA 达标" : "未达严苛 SLA"}
              </span>
              <span className="wt-badge-scope">
                {activePlan.topology.mode === "disaggregated_pd" ? "PD 分离" : "混部单池"} ·{" "}
                {activePlan.topology.totalCardsUsed} 逻辑卡
              </span>
              <span className="wt-baseline-pill">
                共遍历 {result.totalEnumerated} 组 · 可行 {result.feasibleCount} · 前沿{" "}
                {result.frontierPlans.length}
              </span>
            </div>
            <div className="wt-pareto-hero-actions">
              <button
                type="button"
                className="wt-preset-btn"
                data-testid="pareto-copy-cli"
                onClick={handleCopyCli}
              >
                {copiedId === activePlan.id ? "已复制启动命令" : "复制最优启动命令"}
              </button>
              <button
                type="button"
                className="wt-assistant-btn"
                data-testid="pareto-handoff-doctor"
                onClick={() => onHandoffPlanToDoctor(activePlan, result)}
              >
                送入 ② 命令审方复核 →
              </button>
            </div>
          </div>

          <h3 className="wt-pareto-hero-headline" data-testid="pareto-verdict-headline">
            {formatVerdictHeadline(activePlan, result)}
          </h3>

          {result.slaDiagnostic && !activePlan.meetsSla && (
            <p className="wt-pareto-hero-diag" data-testid="pareto-sla-diagnostic">
              {result.slaDiagnostic}
            </p>
          )}

          <div className="wt-pareto-kpi-row">
            <div className="wt-pareto-kpi">
              <span className="wt-verdict-label">预估首字 TTFT</span>
              <strong className="wt-verdict-value">
                {Math.round(activePlan.metrics.estimatedTtftMs)} ms
              </strong>
              <span className="wt-verdict-sub">
                {activePlan.slaSlack.ttftMarginMs >= 0
                  ? `余量 ${Math.round(activePlan.slaSlack.ttftMarginMs)} ms`
                  : `超出 ${Math.round(Math.abs(activePlan.slaSlack.ttftMarginMs))} ms`}
              </span>
            </div>
            <div className="wt-pareto-kpi">
              <span className="wt-verdict-label">预估单字 TPOT</span>
              <strong className="wt-verdict-value">{activePlan.metrics.estimatedTpotMs.toFixed(1)} ms</strong>
              <span className="wt-verdict-sub">
                {activePlan.metrics.decodeRegime === "memory-bound" ? "带宽受限" : "算力受限"} ·{" "}
                {activePlan.slaSlack.tpotMarginMs >= 0
                  ? `余量 ${activePlan.slaSlack.tpotMarginMs.toFixed(1)} ms`
                  : `超出 ${Math.abs(activePlan.slaSlack.tpotMarginMs).toFixed(1)} ms`}
              </span>
            </div>
            <div className="wt-pareto-kpi">
              <span className="wt-verdict-label">集群吞吐</span>
              <strong className="wt-verdict-value">
                {Math.round(activePlan.metrics.estimatedThroughputTokPerSec).toLocaleString()} tok/s
              </strong>
              <span className="wt-verdict-sub">
                单卡 {Math.round(activePlan.metrics.throughputPerCardTokPerSec)} tok/s · 最大并发{" "}
                {Math.floor(activePlan.metrics.maxSupportedConcurrency).toLocaleString()} req
              </span>
            </div>
            <div className="wt-pareto-kpi">
              <span className="wt-verdict-label">单卡安全余量</span>
              <strong className="wt-verdict-value">
                {activePlan.metrics.safetyHeadroomGiB.toFixed(2)} GiB
              </strong>
              <span className="wt-verdict-sub">
                KV 池 {activePlan.metrics.kvPoolGiBPerRank.toFixed(1)} GiB/卡 · HBM 占用{" "}
                {Math.round(activePlan.metrics.hbmUtilizationRatio * 100)}%
              </span>
            </div>
          </div>

          <pre className="wt-pd-cli-pre wt-pareto-cli-pre" data-testid="pareto-cli-preview">
            {buildCopyCommandText(activePlan)}
          </pre>
        </div>
      ) : (
        <div className="wt-pareto-hero is-danger" data-testid="pareto-hero-empty">
          <div className="wt-pareto-hero-title-group">
            <span className="wt-badge-judgment is-danger">无可行部署方案</span>
            <span className="wt-baseline-pill">已拦截 {result.eliminated.length} 组高危/OOM 拓扑</span>
          </div>
          <h3 className="wt-pareto-hero-headline" data-testid="pareto-verdict-headline">
            当前集群（{cluster.label}）无法无阻断部署 {result.input.modelName}
          </h3>
          {result.slaDiagnostic && (
            <p className="wt-pareto-hero-diag" data-testid="pareto-sla-diagnostic">
              {result.slaDiagnostic}
            </p>
          )}
        </div>
      )}

      {/* 3. Calm Secondary Evidence Split Grid (Scatter | HBM Safety Proof + Picks) */}
      {activePlan && (
        <div className="wt-pareto-evidence-grid">
          <div className="wt-pareto-pane">
            <div className="wt-pareto-pane-head">
              <span className="wt-editor-title">Pareto 延迟前沿（TTFT × TPOT，左下角更优）</span>
              <span className="wt-section-meta">点击前沿节点切换检视</span>
            </div>
            <svg
              className="wt-pareto-svg"
              data-testid="pareto-scatter-svg"
              viewBox={`0 0 ${scatter.width} ${scatter.height}`}
              role="img"
              aria-label="TTFT 与 TPOT Pareto 前沿散点图"
            >
              {/* Plot frame & hairline grid */}
              {scatter.xTicks.map((tv) => {
                const px =
                  scatter.padLeft +
                  ((tv - scatter.xMin) / Math.max(1e-6, scatter.xMax - scatter.xMin)) *
                    (scatter.width - scatter.padLeft - scatter.padRight);
                return (
                  <g key={`xt-${tv}`}>
                    <line
                      x1={px}
                      x2={px}
                      y1={scatter.padTop}
                      y2={scatter.height - scatter.padBottom}
                      stroke="var(--color-line)"
                      strokeWidth={1}
                    />
                    <text
                      x={px}
                      y={scatter.height - scatter.padBottom + 14}
                      textAnchor="middle"
                      fontSize={10}
                      fontFamily="var(--font-mono)"
                      fill="var(--color-ink-faint)"
                    >
                      {Math.round(tv)}
                    </text>
                  </g>
                );
              })}
              {scatter.yTicks.map((tv) => {
                const py =
                  scatter.padTop +
                  (scatter.height - scatter.padTop - scatter.padBottom) -
                  ((tv - scatter.yMin) / Math.max(1e-6, scatter.yMax - scatter.yMin)) *
                    (scatter.height - scatter.padTop - scatter.padBottom);
                return (
                  <g key={`yt-${tv}`}>
                    <line
                      x1={scatter.padLeft}
                      x2={scatter.width - scatter.padRight}
                      y1={py}
                      y2={py}
                      stroke="var(--color-line)"
                      strokeWidth={1}
                    />
                    <text
                      x={scatter.padLeft - 6}
                      y={py + 3.5}
                      textAnchor="end"
                      fontSize={10}
                      fontFamily="var(--font-mono)"
                      fill="var(--color-ink-faint)"
                    >
                      {tv.toFixed(0)}
                    </text>
                  </g>
                );
              })}

              {/* SLA Target Quadrant */}
              {scatter.slaBoxVisible && (
                <g>
                  <rect
                    x={scatter.padLeft}
                    y={scatter.slaY}
                    width={Math.max(0, scatter.slaX - scatter.padLeft)}
                    height={Math.max(0, scatter.height - scatter.padBottom - scatter.slaY)}
                    fill="var(--color-token)"
                    fillOpacity={0.07}
                  />
                  {scatter.slaWatermark && (
                    <text
                      x={scatter.slaWatermark.textX}
                      y={scatter.slaWatermark.textY}
                      fontSize={9.5}
                      fontWeight={600}
                      fontFamily="var(--font-mono)"
                      fill="var(--color-token-ink)"
                      style={{ pointerEvents: "none" }}
                    >
                      SLA 达标区
                    </text>
                  )}
                </g>
              )}
              <line
                x1={scatter.slaX}
                x2={scatter.slaX}
                y1={scatter.padTop}
                y2={scatter.height - scatter.padBottom}
                stroke="var(--color-token)"
                strokeDasharray="4 3"
                strokeWidth={1.1}
              />
              <line
                x1={scatter.padLeft}
                x2={scatter.width - scatter.padRight}
                y1={scatter.slaY}
                y2={scatter.slaY}
                stroke="var(--color-token)"
                strokeDasharray="4 3"
                strokeWidth={1.1}
              />

              {/* Pareto frontier curve */}
              {scatter.frontierPolyline && (
                <polyline
                  points={scatter.frontierPolyline}
                  fill="none"
                  stroke="var(--color-ink-muted)"
                  strokeWidth={1.35}
                  strokeLinejoin="round"
                />
              )}

              {/* Dominated feasible plans (calm background context) */}
              {scatter.points
                .filter((pt) => !pt.isFrontier)
                .map((pt) => (
                  <circle
                    key={pt.plan.id}
                    cx={pt.x}
                    cy={pt.y}
                    r={3}
                    fill="var(--color-ink-faint)"
                    fillOpacity={0.35}
                  >
                    <title>
                      {`${pt.plan.topology.label} (TTFT ${Math.round(pt.plan.metrics.estimatedTtftMs)}ms / TPOT ${pt.plan.metrics.estimatedTpotMs.toFixed(1)}ms)`}
                    </title>
                  </circle>
                ))}

              {/* Leader ticks for nudged labels */}
              {scatter.labels
                .filter((lb) => lb.needsLeader)
                .map((lb) => (
                  <line
                    key={`ldr-${lb.planId}`}
                    x1={lb.anchorX}
                    y1={lb.anchorY}
                    x2={lb.leaderEndX}
                    y2={lb.leaderEndY}
                    stroke="var(--color-line-strong)"
                    strokeWidth={0.9}
                  />
                ))}

              {/* Frontier clickable points */}
              {scatter.points
                .filter((pt) => pt.isFrontier || pt.isSelected)
                .map((pt) => {
                  const fill = pt.isSelected
                    ? "var(--color-accent)"
                    : pt.plan.meetsSla
                      ? "var(--color-token)"
                      : "var(--color-weight)";
                  return (
                    // biome-ignore lint/a11y/useSemanticElements: SVG <g> cannot use HTML <button>
                    <g
                      key={pt.plan.id}
                      role="button"
                      tabIndex={0}
                      className="wt-pareto-dot"
                      data-testid={`pareto-dot-${pt.plan.id}`}
                      aria-label={`选择方案 ${pt.plan.topology.label}`}
                      onClick={() => setSelectedPlanId(pt.plan.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedPlanId(pt.plan.id);
                        }
                      }}
                    >
                      {pt.isSelected && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={8.5}
                          fill="none"
                          stroke="var(--color-accent)"
                          strokeWidth={1.5}
                          strokeOpacity={0.65}
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={pt.isSelected ? 5.2 : 4.2}
                        fill={fill}
                        stroke="var(--color-surface)"
                        strokeWidth={1.4}
                      />
                    </g>
                  );
                })}

              {/* Collision-free haloed frontier labels */}
              {scatter.labels.map((lb) => {
                const isActive = lb.planId === activePlan.id;
                return (
                  <text
                    key={`lbl-${lb.planId}`}
                    x={lb.textX}
                    y={lb.textY}
                    fontSize={9.5}
                    fontWeight={isActive ? 700 : 600}
                    fontFamily="var(--font-mono)"
                    fill={isActive ? "var(--color-accent)" : "var(--color-ink-2)"}
                    stroke="var(--color-surface)"
                    strokeWidth={3.2}
                    paintOrder="stroke fill"
                    style={{ pointerEvents: "none" }}
                  >
                    {lb.text}
                  </text>
                );
              })}

              {/* Axis captions */}
              <text
                x={(scatter.padLeft + scatter.width - scatter.padRight) / 2}
                y={scatter.height - 6}
                textAnchor="middle"
                fontSize={10.5}
                fontFamily="var(--font-mono)"
                fill="var(--color-ink-muted)"
              >
                TTFT 首字延迟 (ms) →
              </text>
              <text
                x={14}
                y={(scatter.padTop + scatter.height - scatter.padBottom) / 2}
                textAnchor="middle"
                fontSize={10.5}
                fontFamily="var(--font-mono)"
                fill="var(--color-ink-muted)"
                transform={`rotate(-90 14 ${(scatter.padTop + scatter.height - scatter.padBottom) / 2})`}
              >
                TPOT (ms/tok)
              </text>
            </svg>
          </div>

          {/* Right Pane: 7-Stage HBM Safety Proof Bar + Named Picks */}
          <div className="wt-pareto-pane">
            {hbmProof && (
              <div className="wt-pareto-hbm-block" data-testid="pareto-hbm-proof">
                <div className="wt-pareto-pane-head">
                  <span className="wt-editor-title">7 级显存安全证明 · {hbmProof.poolLabel}</span>
                  <span className="wt-pareto-kvblocks-badge" data-testid="pareto-kv-blocks">
                    {hbmProof.kvBlocks.toLocaleString()} KV BLOCKS · u=
                    {hbmProof.gpuMemoryUtilization.toFixed(2)}
                    {hbmProof.note ? ` · ${hbmProof.note}` : ""}
                  </span>
                </div>
                <div className="wt-anatomy-bar" role="img" aria-label="7 级显存占比条">
                  {hbmProof.segments.map((seg) => (
                    <span
                      key={seg.key}
                      style={{
                        width: `${Math.max(seg.pct, seg.gib > 0 ? 1.2 : 0)}%`,
                        background: seg.toneVar,
                      }}
                      title={`${seg.label}: ${seg.gib} GiB (${seg.pct}%)`}
                    />
                  ))}
                </div>
                <div className="wt-pareto-hbm-ledger" data-testid="pareto-hbm-7stage-ledger">
                  {hbmProof.segments.map((seg) => (
                    <span key={seg.key} className="wt-pareto-hbm-row">
                      <span className="wt-pareto-hbm-label">
                        <span className="wt-anatomy-swatch" style={{ background: seg.toneVar }} />
                        <span>{seg.label}</span>
                      </span>
                      <strong className="wt-pareto-hbm-val">{seg.gib.toFixed(1)} GiB</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="wt-pareto-picks-block" data-testid="pareto-picks-list">
              <div className="wt-pareto-pane-head">
                <span className="wt-editor-title">关键前沿备选方案</span>
                <span className="wt-section-meta">按业务偏好一键切换</span>
              </div>
              <div className="wt-pareto-picks-rows">
                {namedPicks.map(({ roleKey, roleLabel, plan }) => {
                  const selected = plan.id === activePlan.id;
                  return (
                    <button
                      key={roleKey}
                      type="button"
                      data-testid={`pareto-pick-${roleKey}`}
                      className={`wt-pareto-pick-row${selected ? " is-active" : ""}`}
                      onClick={() => setSelectedPlanId(plan.id)}
                    >
                      <span className="wt-pareto-pick-main">
                        <strong className="wt-pareto-pick-role">{roleLabel}</strong>
                        <span className="wt-pareto-pick-tag">{formatShortPlanTag(plan)}</span>
                      </span>
                      <span className="wt-pareto-pick-metrics">
                        TTFT {Math.round(plan.metrics.estimatedTtftMs)}ms · TPOT{" "}
                        {plan.metrics.estimatedTpotMs.toFixed(1)}ms ·{" "}
                        {Math.round(plan.metrics.estimatedThroughputTokPerSec)} tok/s ·{" "}
                        {plan.topology.totalCardsUsed}卡
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Progressive Disclosure Footer (Collapsed by Default) */}
      {result.eliminated.length > 0 && (
        <details className="wt-pareto-eliminated" data-testid="pareto-eliminated-details">
          <summary className="wt-pareto-eliminated-summary">
            <span>
              已自动拦截并剔除 <strong>{result.eliminated.length}</strong> 组高危 / OOM 拓扑（OOM{" "}
              {result.eliminationSummary.oom + result.eliminationSummary["headroom-overflow"]} · 规则阻断{" "}
              {result.eliminationSummary["deploy-blocker"] +
                result.eliminationSummary["pd-cross-pool-blocker"]}{" "}
              · 陷阱参数 {result.eliminationSummary["knob-trap"]} · 并发不足{" "}
              {result.eliminationSummary["concurrency-capacity"]}）
            </span>
            <span className="wt-advanced-summary-cta">展开查看剔除依据</span>
          </summary>
          <div className="wt-table-wrap wt-pareto-eliminated-body">
            <table className="wt-table">
              <thead>
                <tr>
                  <th>候选拓扑</th>
                  <th>拦截类型</th>
                  <th>根因依据</th>
                </tr>
              </thead>
              <tbody>
                {result.eliminated.slice(0, 40).map((item) => (
                  <tr key={item.id}>
                    <td>
                      <code>{item.topologyLabel}</code>
                    </td>
                    <td>
                      <span className="wt-badge-judgment is-danger">{ELIMINATION_LABELS[item.category]}</span>
                    </td>
                    <td>{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
