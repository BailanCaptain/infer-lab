import { Check, Copy, FlaskConical, RotateCcw } from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AscendCalcCardId,
  buildCurrentPlanCliHint,
  type DeployPlanReport,
  evaluateDeployPlan,
  GIB,
  MIB,
} from "../../sim/modelspec/deployCalculator";
import { clearHighlight, publishHighlight } from "./highlightBus";
import "../../design/lab-specimen.css";

export const SIMULATED_CLI_HEADER = "# [simulated: 自定义推演值，非官方默认基线]";

export type LabSpecimenVariant = "kv-memory" | "roofline" | "paged-attention";

export function resolveLabSpecimenVariant(pageId: string): LabSpecimenVariant | null {
  if (pageId === "kv-cache-memory-profiling") return "kv-memory";
  if (pageId === "roofline-and-metrics") return "roofline";
  if (pageId === "paged-attention") return "paged-attention";
  return null;
}

export function formatSimulatedCliCommand(command: string): string {
  return `${SIMULATED_CLI_HEADER}\n${command.trim()}`;
}

export interface LabSpecimenState {
  readonly modelId: "qwen3-8b" | "qwen3-30b-a3b";
  readonly cardId: AscendCalcCardId;
  readonly tpSize: 1 | 2 | 4 | 8;
  readonly gpuMemoryUtilization: number;
  readonly maxModelLen: number;
  readonly maxNumBatchedTokens: number;
}

export const SPECIMEN_BASELINE: LabSpecimenState = {
  modelId: "qwen3-8b",
  cardId: "a2-64g",
  tpSize: 1,
  gpuMemoryUtilization: 0.88,
  maxModelLen: 16384,
  maxNumBatchedTokens: 4096,
};

interface SpecimenMetrics {
  readonly plan: DeployPlanReport;
  readonly cliCommand: string;
  readonly totalHbmGiB: number;
  readonly requestedBudgetGiB: number;
  readonly headroomGiB: number;
  readonly weightsGiB: number;
  readonly activationGiB: number;
  readonly hcclGiB: number;
  readonly kvPoolGiB: number;
  readonly aclGraphGiB: number;
  readonly usableBlocks: number;
  readonly blockSize: number;
  readonly maxConcurrency: number;
  readonly isOom: boolean;
  readonly isHeadroomTight: boolean;
  readonly isModified: boolean;
}

export function computeLabSpecimenMetrics(state: LabSpecimenState): SpecimenMetrics {
  const isMoe = state.modelId === "qwen3-30b-a3b";
  const plan = evaluateDeployPlan({
    model: state.modelId,
    cardId: state.cardId,
    tpSize: state.tpSize,
    ppSize: 1,
    dpSize: 1,
    enableEp: isMoe && state.tpSize > 1,
    weightPrecision: "bf16",
    gpuMemoryUtilization: state.gpuMemoryUtilization,
    maxModelLen: state.maxModelLen,
    maxNumBatchedTokens: state.maxNumBatchedTokens,
    cudagraphMode: "FULL_DECODE_ONLY",
  });
  const cliCommand = buildCurrentPlanCliHint(plan);
  const totalBytes = Math.max(1, plan.totalHbmBytes);
  const weightsBytes = plan.stages[2].pointEstimateBytes;
  const activationBytes = plan.stages[3].pointEstimateBytes;
  const hcclBytes = plan.stages[4].pointEstimateBytes;
  const kvPoolBytes = Math.max(0, plan.stages[5].pointEstimateBytes);
  const aclGraphBytes = plan.aclGraphPointBytes;
  const q2 = plan.fourQuestions.q2Capacity;
  const safeMaxU = Math.min(0.98, Math.max(0.5, 1 - (aclGraphBytes + 512 * MIB) / totalBytes));
  const isOom = q2.oomStatus !== "fits";
  const isHeadroomTight = !isOom && (plan.headroomStatus !== "safe" || state.gpuMemoryUtilization > safeMaxU);
  const isModified =
    state.modelId !== SPECIMEN_BASELINE.modelId ||
    state.cardId !== SPECIMEN_BASELINE.cardId ||
    state.tpSize !== SPECIMEN_BASELINE.tpSize ||
    Math.abs(state.gpuMemoryUtilization - SPECIMEN_BASELINE.gpuMemoryUtilization) > 0.001 ||
    state.maxModelLen !== SPECIMEN_BASELINE.maxModelLen ||
    state.maxNumBatchedTokens !== SPECIMEN_BASELINE.maxNumBatchedTokens;

  return {
    plan,
    cliCommand,
    totalHbmGiB: totalBytes / GIB,
    requestedBudgetGiB: plan.requestedBytes / GIB,
    headroomGiB: plan.unbudgetedHeadroomBytes / GIB,
    weightsGiB: weightsBytes / GIB,
    activationGiB: activationBytes / GIB,
    hcclGiB: hcclBytes / GIB,
    kvPoolGiB: kvPoolBytes / GIB,
    aclGraphGiB: aclGraphBytes / GIB,
    usableBlocks: q2.usableBlocksPoint,
    blockSize: q2.effectiveBlockSize,
    maxConcurrency: q2.maxConcurrencyPoint,
    isOom,
    isHeadroomTight,
    isModified,
  };
}

function clampAndSnap(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, raw));
  const decimals = step < 1 ? Math.max(0, Math.ceil(-Math.log10(step))) : 0;
  return Number((Math.round(clamped / step) * step).toFixed(decimals));
}

interface SafeScrubbableProps {
  readonly label: string;
  readonly probeSymbol: string;
  readonly value: number;
  readonly baseline: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly pixelsPerStep?: number | undefined;
  readonly format: (value: number) => string;
  readonly onScrubLive: (next: number) => void;
  readonly onCommit: (next: number) => void;
  readonly onResetAll: () => void;
}

/**
 * 安全防劫持活数字：
 * - 裸左键拖动默认保留原生划词复制；
 * - 必须先单击解锁（armed）或按住 Alt 拖动才进入搓盘；
 * - 连续拖动期间零 React Commit，直接刷新自身文本与外部叶子 DOM ref，松手后才同步离散 state。
 */
function SafeScrubbableNumber({
  label,
  probeSymbol,
  value,
  baseline,
  min,
  max,
  step,
  pixelsPerStep = 9,
  format,
  onScrubLive,
  onCommit,
  onResetAll,
}: SafeScrubbableProps) {
  const [armed, setArmed] = useState(false);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startValRef = useRef(value);
  const liveValRef = useRef(value);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const valSpanRef = useRef<HTMLSpanElement | null>(null);

  liveValRef.current = value;

  useEffect(() => {
    if (!armed) return;
    const onDocDown = (event: globalThis.PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setArmed(false);
      }
    };
    document.addEventListener("pointerdown", onDocDown);
    return () => document.removeEventListener("pointerdown", onDocDown);
  }, [armed]);

  const handlePointerDown = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return;
    const canDragNow = armed || event.altKey;
    if (!canDragNow) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    rootRef.current?.setAttribute("data-dragging", "true");
    startXRef.current = event.clientX;
    startValRef.current = liveValRef.current;
    publishHighlight({ source: "specimen", symbol: probeSymbol });
  };

  const handlePointerMove = (event: PointerEvent<HTMLSpanElement>) => {
    if (!draggingRef.current) return;
    const dx = event.clientX - startXRef.current;
    const factor = event.shiftKey ? 0.25 : 1;
    const next = clampAndSnap(startValRef.current + (dx / pixelsPerStep) * factor * step, min, max, step);
    if (next !== liveValRef.current) {
      liveValRef.current = next;
      if (valSpanRef.current) valSpanRef.current.textContent = format(next);
      rootRef.current?.setAttribute("data-modified", Math.abs(next - baseline) > 1e-6 ? "true" : "false");
      onScrubLive(next);
    }
  };

  const stopDrag = (event: PointerEvent<HTMLSpanElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    rootRef.current?.removeAttribute("data-dragging");
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onCommit(liveValRef.current);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setArmed(false);
      onResetAll();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setArmed((v) => !v);
      return;
    }
    const mult = event.shiftKey ? 5 : 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      next = clampAndSnap(liveValRef.current + step * mult, min, max, step);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      next = clampAndSnap(liveValRef.current - step * mult, min, max, step);
    } else if (event.key === "Home") {
      next = min;
    } else if (event.key === "End") {
      next = max;
    } else if (event.key === "0" || event.key === "Backspace") {
      next = baseline;
    }
    if (next !== null) {
      event.preventDefault();
      liveValRef.current = next;
      onCommit(next);
    }
  };

  const isModified = Math.abs(value - baseline) > 1e-6;

  return (
    <span
      ref={rootRef}
      role="spinbutton"
      tabIndex={0}
      className="ls-scrub"
      data-armed={armed ? "true" : undefined}
      data-modified={isModified ? "true" : undefined}
      aria-label={`${label}（单击解锁或按住 Alt 拖动调节，Shift 精调，双击或 Esc 复位为 ${format(baseline)}）`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={format(value)}
      title={
        armed
          ? `已解锁：左右拖动调节 ${label}（Shift 0.25× 精调 · 双击/Esc 复位）`
          : `单击解锁或按住 Alt 拖动调节 ${label}（默认保留划词复制）`
      }
      onClick={(event) => {
        if (!event.altKey) setArmed(true);
      }}
      onDoubleClick={() => {
        setArmed(false);
        onCommit(baseline);
      }}
      onMouseEnter={() => publishHighlight({ source: "specimen", symbol: probeSymbol })}
      onMouseLeave={() => clearHighlight("specimen")}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDrag}
      onPointerCancel={stopDrag}
      onKeyDown={handleKeyDown}
    >
      <span ref={valSpanRef}>{format(value)}</span>
      <span className="ls-scrub-hint" aria-hidden="true">
        {armed ? "↔" : "◇"}
      </span>
    </span>
  );
}

const CARD_OPTIONS: ReadonlyArray<{ readonly id: AscendCalcCardId; readonly label: string }> = [
  { id: "a2-64g", label: "A2 · 64G" },
  { id: "a3-die64g", label: "A3 · 双芯128G" },
  { id: "310p-24g", label: "310P · 24G" },
];

function KvMemoryLabSpecimen() {
  const [state, setState] = useState<LabSpecimenState>(SPECIMEN_BASELINE);
  const [copied, setCopied] = useState(false);
  const stateRef = useRef<LabSpecimenState>(state);
  stateRef.current = state;

  const trenchRef = useRef<HTMLElement | null>(null);
  const deviationBarRef = useRef<HTMLDivElement | null>(null);
  const budgetTextRef = useRef<HTMLOutputElement | null>(null);
  const headroomTextRef = useRef<HTMLOutputElement | null>(null);
  const kvProseTextRef = useRef<HTMLOutputElement | null>(null);
  const kvValRef = useRef<HTMLOutputElement | null>(null);
  const blocksSubRef = useRef<HTMLSpanElement | null>(null);
  const concValRef = useRef<HTMLOutputElement | null>(null);
  const headroomValRef = useRef<HTMLOutputElement | null>(null);
  const aclSubRef = useRef<HTMLSpanElement | null>(null);
  const barWRef = useRef<HTMLDivElement | null>(null);
  const barActRef = useRef<HTMLDivElement | null>(null);
  const barHcclRef = useRef<HTMLDivElement | null>(null);
  const barKvRef = useRef<HTMLDivElement | null>(null);
  const barCutRef = useRef<HTMLDivElement | null>(null);
  const cliCodeRef = useRef<HTMLElement | null>(null);
  const liveCliRef = useRef<string>("");

  const metrics = useMemo(() => computeLabSpecimenMetrics(state), [state]);
  liveCliRef.current = metrics.cliCommand;

  /** 连续搓盘期间零 React Commit：直写叶子节点与 1:1 显存横截面条 */
  const syncLiveDom = useCallback((draft: LabSpecimenState) => {
    const m = computeLabSpecimenMetrics(draft);
    liveCliRef.current = m.cliCommand;
    if (trenchRef.current) {
      trenchRef.current.dataset.modified = m.isModified ? "true" : "false";
    }
    if (deviationBarRef.current) {
      deviationBarRef.current.hidden = !m.isModified;
    }
    if (budgetTextRef.current) budgetTextRef.current.textContent = `${m.requestedBudgetGiB.toFixed(2)} GiB`;
    if (headroomTextRef.current) headroomTextRef.current.textContent = `${m.headroomGiB.toFixed(2)} GiB`;
    if (kvProseTextRef.current) {
      kvProseTextRef.current.textContent = m.isOom ? "OOM（0.00 GiB）" : `${m.kvPoolGiB.toFixed(2)} GiB`;
    }
    if (kvValRef.current) {
      kvValRef.current.textContent = m.isOom ? "OOM 缺口" : `${m.kvPoolGiB.toFixed(2)} GiB`;
      kvValRef.current.style.color = m.isOom ? "var(--color-danger)" : "var(--color-kv)";
    }
    if (blocksSubRef.current) {
      blocksSubRef.current.textContent = m.isOom
        ? "预算不足以建立 KV 块池"
        : `${m.usableBlocks.toLocaleString()} 块 × ${m.blockSize} tok`;
    }
    if (concValRef.current) {
      concValRef.current.textContent = m.isOom ? "0 路" : `${m.maxConcurrency.toFixed(1)}×`;
    }
    if (headroomValRef.current) {
      headroomValRef.current.textContent = `${m.headroomGiB.toFixed(2)} GiB`;
      headroomValRef.current.style.color = m.isHeadroomTight ? "var(--color-accent)" : "var(--color-token)";
    }
    if (aclSubRef.current) {
      aclSubRef.current.textContent = `ACLGraph 需 ~${m.aclGraphGiB.toFixed(2)} GiB`;
    }
    const total = Math.max(0.01, m.totalHbmGiB);
    const pct = (v: number) => `${Math.max(0, Math.min(100, (v / total) * 100)).toFixed(2)}%`;
    if (barWRef.current) barWRef.current.style.width = pct(m.weightsGiB);
    if (barActRef.current) barActRef.current.style.width = pct(m.activationGiB);
    if (barHcclRef.current) barHcclRef.current.style.width = pct(m.hcclGiB);
    if (barKvRef.current) barKvRef.current.style.width = m.isOom ? "0%" : pct(m.kvPoolGiB);
    if (barCutRef.current) barCutRef.current.style.left = `${(draft.gpuMemoryUtilization * 100).toFixed(1)}%`;
    if (cliCodeRef.current) cliCodeRef.current.textContent = formatSimulatedCliCommand(m.cliCommand);
  }, []);

  const updatePatch = useCallback((patch: Partial<LabSpecimenState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetBaseline = useCallback(() => {
    setState(SPECIMEN_BASELINE);
  }, []);

  const handleCopyCli = () => {
    const payload = formatSimulatedCliCommand(liveCliRef.current);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(payload).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      });
    }
  };

  const total = Math.max(0.01, metrics.totalHbmGiB);
  const wPct = Math.min(100, (metrics.weightsGiB / total) * 100);
  const actPct = Math.min(100 - wPct, (metrics.activationGiB / total) * 100);
  const hcclPct = Math.min(100 - wPct - actPct, (metrics.hcclGiB / total) * 100);
  const kvPct = metrics.isOom
    ? 0
    : Math.min(100 - wPct - actPct - hcclPct, (metrics.kvPoolGiB / total) * 100);

  return (
    <section
      ref={trenchRef}
      className="ls-trench"
      data-testid="lab-specimen-root"
      data-modified={metrics.isModified ? "true" : "false"}
      aria-label="KV 显存预算交互推演匣"
      onKeyDown={(event) => {
        if (event.key === "Escape" && metrics.isModified) {
          event.preventDefault();
          resetBaseline();
        }
      }}
    >
      <header className="ls-head">
        <div className="ls-head-left">
          <span className="ls-nameplate">
            <FlaskConical size={12} aria-hidden="true" />
            LAB SPECIMEN
          </span>
          <span className="ls-title">KV 显存预算推演匣（物理隔离区 · 权威正文在下方保持静态只读）</span>
        </div>

        <div className="ls-controls-strip">
          <fieldset className="ls-seg" aria-label="推演模型">
            <span className="ls-seg-label">Model</span>
            {(["qwen3-8b", "qwen3-30b-a3b"] as const).map((mid) => (
              <button
                key={mid}
                type="button"
                className="ls-seg-btn"
                aria-pressed={state.modelId === mid}
                onClick={() =>
                  updatePatch({
                    modelId: mid,
                    tpSize: mid === "qwen3-30b-a3b" && state.tpSize === 1 ? 4 : state.tpSize,
                  })
                }
              >
                {mid === "qwen3-8b" ? "Qwen3-8B" : "30B-A3B"}
              </button>
            ))}
          </fieldset>

          <fieldset className="ls-seg" aria-label="推演卡型">
            <span className="ls-seg-label">NPU</span>
            {CARD_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                className="ls-seg-btn"
                aria-pressed={state.cardId === c.id}
                onClick={() => updatePatch({ cardId: c.id })}
              >
                {c.label}
              </button>
            ))}
          </fieldset>

          <fieldset className="ls-seg" aria-label="推演 TP">
            <span className="ls-seg-label">TP</span>
            {([1, 2, 4, 8] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                className="ls-seg-btn"
                aria-pressed={state.tpSize === tp}
                onClick={() => updatePatch({ tpSize: tp })}
              >
                {tp}
              </button>
            ))}
          </fieldset>
        </div>
      </header>

      <div
        ref={deviationBarRef}
        className="ls-deviation-bar"
        data-testid="lab-specimen-deviation"
        role="status"
        hidden={!metrics.isModified}
      >
        <span>Δ 非基准推演 · 当前数值为自定义试算（非官方 v0.30.0 静态基线）</span>
        <button
          type="button"
          className="ls-reset-btn"
          data-testid="lab-specimen-reset"
          onClick={resetBaseline}
        >
          <RotateCcw size={11} aria-hidden="true" />
          <span>Esc 一键复位</span>
        </button>
      </div>

      <div className="ls-body">
        <p className="ls-prose-box">
          在 <strong>{metrics.plan.spec.name}</strong> × <strong>{metrics.plan.card.shortName}</strong>（
          <code>TP={state.tpSize}</code>）下，单击解锁（或按住 <kbd>Alt</kbd> 拖拽）系数{" "}
          <SafeScrubbableNumber
            label="显存利用率 u"
            probeSymbol="gpu_memory_utilization"
            value={state.gpuMemoryUtilization}
            baseline={SPECIMEN_BASELINE.gpuMemoryUtilization}
            min={0.5}
            max={0.98}
            step={0.01}
            format={(v) => `u = ${v.toFixed(2)}`}
            onScrubLive={(gpuMemoryUtilization) => syncLiveDom({ ...stateRef.current, gpuMemoryUtilization })}
            onCommit={(gpuMemoryUtilization) => updatePatch({ gpuMemoryUtilization })}
            onResetAll={resetBaseline}
          />{" "}
          划出账内预算{" "}
          <output ref={budgetTextRef} className="ls-output-val">
            {metrics.requestedBudgetGiB.toFixed(2)} GiB
          </output>
          ，余下{" "}
          <output ref={headroomTextRef} className="ls-output-val">
            {metrics.headroomGiB.toFixed(2)} GiB
          </output>{" "}
          作为 <code>1 − u</code> 录图护城河；单步批预算{" "}
          <SafeScrubbableNumber
            label="单步最大批预算 max_num_batched_tokens"
            probeSymbol="max_num_batched_tokens"
            value={state.maxNumBatchedTokens}
            baseline={SPECIMEN_BASELINE.maxNumBatchedTokens}
            min={512}
            max={16384}
            step={512}
            format={(v) => `B = ${v.toLocaleString()}`}
            onScrubLive={(maxNumBatchedTokens) => syncLiveDom({ ...stateRef.current, maxNumBatchedTokens })}
            onCommit={(maxNumBatchedTokens) => updatePatch({ maxNumBatchedTokens })}
            onResetAll={resetBaseline}
          />{" "}
          与最大上下文{" "}
          <SafeScrubbableNumber
            label="最大上下文长度 max_model_len"
            probeSymbol="max_model_len"
            value={state.maxModelLen}
            baseline={SPECIMEN_BASELINE.maxModelLen}
            min={2048}
            max={65536}
            step={2048}
            format={(v) => `L = ${v.toLocaleString()}`}
            onScrubLive={(maxModelLen) => syncLiveDom({ ...stateRef.current, maxModelLen })}
            onCommit={(maxModelLen) => updatePatch({ maxModelLen })}
            onResetAll={resetBaseline}
          />{" "}
          下，最终可用 KV 物理块池为{" "}
          <output ref={kvProseTextRef} className="ls-output-val">
            {metrics.isOom ? "OOM（0.00 GiB）" : `${metrics.kvPoolGiB.toFixed(2)} GiB`}
          </output>
          。
        </p>

        <div className="ls-metrics">
          <div className="ls-metric-card">
            <span className="ls-metric-label">单卡可用 KV 池</span>
            <output
              ref={kvValRef}
              className="ls-metric-val"
              style={{ color: metrics.isOom ? "var(--color-danger)" : "var(--color-kv)" }}
            >
              {metrics.isOom ? "OOM 缺口" : `${metrics.kvPoolGiB.toFixed(2)} GiB`}
            </output>
            <span ref={blocksSubRef} className="ls-metric-sub">
              {metrics.isOom
                ? "预算不足以建立 KV 块池"
                : `${metrics.usableBlocks.toLocaleString()} 块 × ${metrics.blockSize} tok`}
            </span>
          </div>

          <div className="ls-metric-card">
            <span className="ls-metric-label">满长最大并发</span>
            <output ref={concValRef} className="ls-metric-val">
              {metrics.isOom ? "0 路" : `${metrics.maxConcurrency.toFixed(1)}×`}
            </output>
            <span className="ls-metric-sub">按 max_model_len 满载折算</span>
          </div>

          <div className="ls-metric-card">
            <span className="ls-metric-label">预算外 1 − u 余量</span>
            <output
              ref={headroomValRef}
              className="ls-metric-val"
              style={{ color: metrics.isHeadroomTight ? "var(--color-accent)" : "var(--color-token)" }}
            >
              {metrics.headroomGiB.toFixed(2)} GiB
            </output>
            <span ref={aclSubRef} className="ls-metric-sub">
              ACLGraph 需 ~{metrics.aclGraphGiB.toFixed(2)} GiB
            </span>
          </div>
        </div>

        <div className="ls-bar-track" role="img" aria-label="单卡显存 1:1 比例切分条">
          <div
            ref={barWRef}
            className="ls-bar-seg"
            style={{ width: `${wPct.toFixed(2)}%`, background: "var(--color-weight)" }}
            title="常驻权重"
          >
            {wPct > 12 ? "权重" : ""}
          </div>
          <div
            ref={barActRef}
            className="ls-bar-seg"
            style={{ width: `${actPct.toFixed(2)}%`, background: "var(--color-token)" }}
            title="试跑激活峰"
          >
            {actPct > 10 ? "激活" : ""}
          </div>
          <div
            ref={barHcclRef}
            className="ls-bar-seg"
            style={{ width: `${hcclPct.toFixed(2)}%`, background: "var(--color-comm)" }}
            title="HCCL/非 Torch"
          >
            {hcclPct > 10 ? "HCCL" : ""}
          </div>
          <div
            ref={barKvRef}
            className="ls-bar-seg"
            style={{ width: `${kvPct.toFixed(2)}%`, background: "var(--color-kv)" }}
            title="Paged KV 块池"
          >
            {kvPct > 12 ? "KV 块池" : ""}
          </div>
          <div
            ref={barCutRef}
            className="ls-bar-cut"
            style={{ left: `${(state.gpuMemoryUtilization * 100).toFixed(1)}%` }}
            aria-hidden="true"
          />
        </div>

        <div className="ls-cli-bar">
          <div className="ls-cli-top">
            <span>SIMULATED CLI（复制自动附非基线注释头）</span>
            <button
              type="button"
              className="ls-copy-btn"
              data-testid="lab-specimen-copy-cli"
              onClick={handleCopyCli}
            >
              {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              <span>{copied ? "已复制（含注释）" : "复制推演命令"}</span>
            </button>
          </div>
          <pre className="ls-cli-code">
            <code ref={cliCodeRef}>{formatSimulatedCliCommand(metrics.cliCommand)}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}

export interface RooflineSpecimenState {
  readonly chip: "a2" | "950dt";
  readonly precision: "BF16" | "W8A8";
  readonly mRows: number;
  readonly hiddenDim: number;
  readonly kvLen: number;
}

export const ROOFLINE_SPECIMEN_BASELINE: RooflineSpecimenState = {
  chip: "a2",
  precision: "BF16",
  mRows: 16,
  hiddenDim: 4096,
  kvLen: 4096,
};

export function computeRooflineSpecimenMetrics(state: RooflineSpecimenState) {
  const isW8 = state.precision === "W8A8";
  const bwTbs = state.chip === "950dt" ? 4.0 : 1.6;
  const peakTops = state.chip === "950dt" ? (isW8 ? 972 : 486) : isW8 ? 640 : 320;
  const ridge = peakTops / bwTbs;
  const flops = 2 * state.mRows * state.hiddenDim * state.hiddenDim;
  const weightBytes = (isW8 ? 1 : 2) * state.hiddenDim * state.hiddenDim;
  const actBytes = ((isW8 ? 1 : 2) + 2) * state.mRows * state.hiddenDim;
  const totalBytes = Math.max(1, weightBytes + actBytes);
  const intensity = flops / totalBytes;
  const achievedTops = Math.min(peakTops, intensity * bwTbs);
  const utilPct = (achievedTops / peakTops) * 100;
  const isComputeBound = intensity >= ridge;
  const weightSharePct = (weightBytes / totalBytes) * 100;
  const actSharePct = 100 - weightSharePct;
  const isModified =
    state.chip !== ROOFLINE_SPECIMEN_BASELINE.chip ||
    state.precision !== ROOFLINE_SPECIMEN_BASELINE.precision ||
    state.mRows !== ROOFLINE_SPECIMEN_BASELINE.mRows ||
    state.hiddenDim !== ROOFLINE_SPECIMEN_BASELINE.hiddenDim ||
    state.kvLen !== ROOFLINE_SPECIMEN_BASELINE.kvLen;
  const quantFlag = isW8 ? " --quantization ascend" : "";
  const cliCommand = `vllm serve Qwen/Qwen3-8B --max-num-batched-tokens ${Math.max(256, state.mRows * 16)} --max-model-len ${state.kvLen} --enable-mfu-metrics${quantFlag}`;
  return {
    bwTbs,
    peakTops,
    ridge,
    intensity,
    achievedTops,
    utilPct,
    isComputeBound,
    weightMiB: weightBytes / MIB,
    actMiB: actBytes / MIB,
    weightSharePct,
    actSharePct,
    unitLabel: isW8 ? "OP/B" : "FLOP/B",
    rateUnit: isW8 ? "TOP/s" : "TFLOP/s",
    isModified,
    cliCommand,
  };
}

function RooflineLabSpecimen() {
  const [state, setState] = useState<RooflineSpecimenState>(ROOFLINE_SPECIMEN_BASELINE);
  const [copied, setCopied] = useState(false);
  const stateRef = useRef<RooflineSpecimenState>(state);
  stateRef.current = state;

  const trenchRef = useRef<HTMLElement | null>(null);
  const deviationBarRef = useRef<HTMLDivElement | null>(null);
  const proseIntensityRef = useRef<HTMLOutputElement | null>(null);
  const proseRegimeRef = useRef<HTMLOutputElement | null>(null);
  const intensityValRef = useRef<HTMLOutputElement | null>(null);
  const ridgeSubRef = useRef<HTMLSpanElement | null>(null);
  const topsValRef = useRef<HTMLOutputElement | null>(null);
  const utilSubRef = useRef<HTMLSpanElement | null>(null);
  const weightPctValRef = useRef<HTMLOutputElement | null>(null);
  const bytesSubRef = useRef<HTMLSpanElement | null>(null);
  const barWRef = useRef<HTMLDivElement | null>(null);
  const barActRef = useRef<HTMLDivElement | null>(null);
  const cliCodeRef = useRef<HTMLElement | null>(null);
  const liveCliRef = useRef("");

  const m = useMemo(() => computeRooflineSpecimenMetrics(state), [state]);
  liveCliRef.current = m.cliCommand;

  const syncLiveDom = useCallback((draft: RooflineSpecimenState) => {
    const next = computeRooflineSpecimenMetrics(draft);
    liveCliRef.current = next.cliCommand;
    if (trenchRef.current) trenchRef.current.dataset.modified = next.isModified ? "true" : "false";
    if (deviationBarRef.current) deviationBarRef.current.hidden = !next.isModified;
    if (proseIntensityRef.current) {
      proseIntensityRef.current.textContent = `${next.intensity.toFixed(1)} ${next.unitLabel}`;
    }
    if (proseRegimeRef.current) {
      proseRegimeRef.current.textContent = next.isComputeBound ? "算力平顶区" : "HBM 带宽斜坡区";
    }
    if (intensityValRef.current) {
      intensityValRef.current.textContent = `${next.intensity.toFixed(1)} ${next.unitLabel}`;
      intensityValRef.current.style.color = next.isComputeBound
        ? "var(--color-token)"
        : "var(--color-accent)";
    }
    if (ridgeSubRef.current) {
      ridgeSubRef.current.textContent = `脊点 ${next.ridge.toFixed(1)} ${next.unitLabel}`;
    }
    if (topsValRef.current) {
      topsValRef.current.textContent = `${next.achievedTops.toFixed(1)} ${next.rateUnit}`;
    }
    if (utilSubRef.current) {
      utilSubRef.current.textContent = `屋顶利用率 ${next.utilPct.toFixed(1)}% (峰值 ${next.peakTops})`;
    }
    if (weightPctValRef.current) weightPctValRef.current.textContent = `${next.weightSharePct.toFixed(1)}%`;
    if (bytesSubRef.current) {
      bytesSubRef.current.textContent = `权重 ${next.weightMiB.toFixed(1)}M / 激活 ${next.actMiB.toFixed(2)}M`;
    }
    if (barWRef.current) barWRef.current.style.width = `${next.weightSharePct.toFixed(2)}%`;
    if (barActRef.current) barActRef.current.style.width = `${next.actSharePct.toFixed(2)}%`;
    if (cliCodeRef.current) cliCodeRef.current.textContent = formatSimulatedCliCommand(next.cliCommand);
  }, []);

  const updatePatch = useCallback((patch: Partial<RooflineSpecimenState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);
  const resetBaseline = useCallback(() => setState(ROOFLINE_SPECIMEN_BASELINE), []);

  const handleCopyCli = () => {
    const payload = formatSimulatedCliCommand(liveCliRef.current);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(payload).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      });
    }
  };

  return (
    <section
      ref={trenchRef}
      className="ls-trench"
      data-testid="lab-specimen-root"
      data-variant="roofline"
      data-modified={m.isModified ? "true" : "false"}
      aria-label="Roofline 算术强度交互推演匣"
      onKeyDown={(event) => {
        if (event.key === "Escape" && m.isModified) {
          event.preventDefault();
          resetBaseline();
        }
      }}
    >
      <header className="ls-head">
        <div className="ls-head-left">
          <span className="ls-nameplate">
            <FlaskConical size={12} aria-hidden="true" />
            LAB SPECIMEN
          </span>
          <span className="ls-title">Roofline 算术强度推演匣（物理隔离区 · 权威正文在下方保持静态只读）</span>
        </div>
        <div className="ls-controls-strip">
          <fieldset className="ls-seg" aria-label="芯片带宽标尺">
            <span className="ls-seg-label">NPU</span>
            {(["a2", "950dt"] as const).map((chip) => (
              <button
                key={chip}
                type="button"
                className="ls-seg-btn"
                aria-pressed={state.chip === chip}
                onClick={() => updatePatch({ chip })}
              >
                {chip === "a2" ? "A2 · 1.6TB/s" : "950DT · 4.0TB/s"}
              </button>
            ))}
          </fieldset>
          <fieldset className="ls-seg" aria-label="矩阵精度">
            <span className="ls-seg-label">Prec</span>
            {(["BF16", "W8A8"] as const).map((precision) => (
              <button
                key={precision}
                type="button"
                className="ls-seg-btn"
                aria-pressed={state.precision === precision}
                onClick={() => updatePatch({ precision })}
              >
                {precision}
              </button>
            ))}
          </fieldset>
        </div>
      </header>
      <div
        ref={deviationBarRef}
        className="ls-deviation-bar"
        data-testid="lab-specimen-deviation"
        role="status"
        hidden={!m.isModified}
      >
        <span>Δ 非基准推演 · 当前数值为自定义试算（非官方 v0.30.0 静态基线）</span>
        <button
          type="button"
          className="ls-reset-btn"
          data-testid="lab-specimen-reset"
          onClick={resetBaseline}
        >
          <RotateCcw size={11} aria-hidden="true" />
          <span>Esc 一键复位</span>
        </button>
      </div>
      <div className="ls-body">
        <p className="ls-prose-box">
          在 <strong>{state.chip === "950dt" ? "昇腾 950DT" : "Atlas 800T A2"}</strong> ×{" "}
          <strong>{state.precision}</strong> 下，单击解锁（或按住 <kbd>Alt</kbd> 拖拽）批词元行数{" "}
          <SafeScrubbableNumber
            label="批词元行数 M"
            probeSymbol="max_num_batched_tokens"
            value={state.mRows}
            baseline={ROOFLINE_SPECIMEN_BASELINE.mRows}
            min={1}
            max={512}
            step={1}
            format={(v) => `M = ${v}`}
            onScrubLive={(mRows) => syncLiveDom({ ...stateRef.current, mRows })}
            onCommit={(mRows) => updatePatch({ mRows })}
            onResetAll={resetBaseline}
          />
          、投影维度{" "}
          <SafeScrubbableNumber
            label="投影维度 H"
            probeSymbol="hidden_size"
            value={state.hiddenDim}
            baseline={ROOFLINE_SPECIMEN_BASELINE.hiddenDim}
            min={2048}
            max={8192}
            step={1024}
            format={(v) => `H = ${v}`}
            onScrubLive={(hiddenDim) => syncLiveDom({ ...stateRef.current, hiddenDim })}
            onCommit={(hiddenDim) => updatePatch({ hiddenDim })}
            onResetAll={resetBaseline}
          />{" "}
          与目标上下文{" "}
          <SafeScrubbableNumber
            label="目标上下文长度 max_model_len"
            probeSymbol="max_model_len"
            value={state.kvLen}
            baseline={ROOFLINE_SPECIMEN_BASELINE.kvLen}
            min={512}
            max={32768}
            step={512}
            format={(v) => `L = ${v.toLocaleString()}`}
            onScrubLive={(kvLen) => syncLiveDom({ ...stateRef.current, kvLen })}
            onCommit={(kvLen) => updatePatch({ kvLen })}
            onResetAll={resetBaseline}
          />
          ，当前单层投影算术强度为{" "}
          <output ref={proseIntensityRef} className="ls-output-val">
            {`${m.intensity.toFixed(1)} ${m.unitLabel}`}
          </output>
          ，落入{" "}
          <output ref={proseRegimeRef} className="ls-output-val">
            {m.isComputeBound ? "算力平顶区" : "HBM 带宽斜坡区"}
          </output>
          。
        </p>
        <div className="ls-metrics">
          <div className="ls-metric-card">
            <span className="ls-metric-label">单步算术强度 I</span>
            <output
              ref={intensityValRef}
              className="ls-metric-val"
              style={{ color: m.isComputeBound ? "var(--color-token)" : "var(--color-accent)" }}
            >
              {`${m.intensity.toFixed(1)} ${m.unitLabel}`}
            </output>
            <span ref={ridgeSubRef} className="ls-metric-sub">
              {`脊点 ${m.ridge.toFixed(1)} ${m.unitLabel}`}
            </span>
          </div>
          <div className="ls-metric-card">
            <span className="ls-metric-label">理想可达算力</span>
            <output ref={topsValRef} className="ls-metric-val">
              {`${m.achievedTops.toFixed(1)} ${m.rateUnit}`}
            </output>
            <span ref={utilSubRef} className="ls-metric-sub">
              {`屋顶利用率 ${m.utilPct.toFixed(1)}% (峰值 ${m.peakTops})`}
            </span>
          </div>
          <div className="ls-metric-card">
            <span className="ls-metric-label">HBM 权重流量占比</span>
            <output ref={weightPctValRef} className="ls-metric-val">
              {`${m.weightSharePct.toFixed(1)}%`}
            </output>
            <span ref={bytesSubRef} className="ls-metric-sub">
              {`权重 ${m.weightMiB.toFixed(1)}M / 激活 ${m.actMiB.toFixed(2)}M`}
            </span>
          </div>
        </div>
        <div className="ls-bar-track" role="img" aria-label="HBM 搬运中权重与激活流量比例条">
          <div
            ref={barWRef}
            className="ls-bar-seg"
            style={{ width: `${m.weightSharePct.toFixed(2)}%`, background: "var(--color-weight)" }}
          >
            {m.weightSharePct > 18 ? "权重搬运" : ""}
          </div>
          <div
            ref={barActRef}
            className="ls-bar-seg"
            style={{ width: `${m.actSharePct.toFixed(2)}%`, background: "var(--color-token)" }}
          >
            {m.actSharePct > 14 ? "激活" : ""}
          </div>
        </div>
        <div className="ls-cli-bar">
          <div className="ls-cli-top">
            <span>SIMULATED CLI（复制自动附非基线注释头）</span>
            <button
              type="button"
              className="ls-copy-btn"
              data-testid="lab-specimen-copy-cli"
              onClick={handleCopyCli}
            >
              {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              <span>{copied ? "已复制（含注释）" : "复制推演命令"}</span>
            </button>
          </div>
          <pre className="ls-cli-code">
            <code ref={cliCodeRef}>{formatSimulatedCliCommand(m.cliCommand)}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}

export interface PagedSpecimenState {
  readonly blockSize: 16 | 64 | 128;
  readonly enablePrefixCaching: boolean;
  readonly numSeqs: number;
  readonly seqLen: number;
  readonly sharedPrefix: number;
}

export const PAGED_SPECIMEN_BASELINE: PagedSpecimenState = {
  blockSize: 128,
  enablePrefixCaching: true,
  numSeqs: 32,
  seqLen: 1800,
  sharedPrefix: 512,
};

/** Qwen3-8B BF16 GQA (36 层 × 8 KV 头 × 128 维 × K/V × 2B = 147,456 B/tok → 128 tok = 18 MiB/块) */
const QWEN3_8B_KV_BYTES_PER_TOKEN = 36 * 8 * 128 * 2 * 2;

export function computePagedSpecimenMetrics(state: PagedSpecimenState) {
  const blocksPerSeq = Math.ceil(state.seqLen / state.blockSize);
  const sharedBlocks = state.enablePrefixCaching
    ? Math.floor(Math.min(state.sharedPrefix, state.seqLen) / state.blockSize)
    : 0;
  const savedBlocks = Math.max(0, state.numSeqs - 1) * sharedBlocks;
  const unsharedBlocks = state.numSeqs * blocksPerSeq;
  const physicalBlocks = Math.max(1, unsharedBlocks - savedBlocks);
  const blockMiB = (state.blockSize * QWEN3_8B_KV_BYTES_PER_TOKEN) / MIB;
  const totalKvGiB = (physicalBlocks * blockMiB) / 1024;
  const tailWasteTokensPerSeq = blocksPerSeq * state.blockSize - state.seqLen;
  const totalCapacityTokens = physicalBlocks * state.blockSize;
  const totalWasteTokens = state.numSeqs * tailWasteTokensPerSeq;
  const wastePct = totalCapacityTokens > 0 ? (totalWasteTokens / totalCapacityTokens) * 100 : 0;
  const sharedPct = unsharedBlocks > 0 ? (savedBlocks / unsharedBlocks) * 100 : 0;
  const activeTokens = Math.max(0, totalCapacityTokens - totalWasteTokens - sharedBlocks * state.blockSize);
  const sharedBarPct =
    totalCapacityTokens > 0 ? ((sharedBlocks * state.blockSize) / totalCapacityTokens) * 100 : 0;
  const activeBarPct = totalCapacityTokens > 0 ? (activeTokens / totalCapacityTokens) * 100 : 0;
  const wasteBarPct = Math.max(0, 100 - sharedBarPct - activeBarPct);
  const isModified =
    state.blockSize !== PAGED_SPECIMEN_BASELINE.blockSize ||
    state.enablePrefixCaching !== PAGED_SPECIMEN_BASELINE.enablePrefixCaching ||
    state.numSeqs !== PAGED_SPECIMEN_BASELINE.numSeqs ||
    state.seqLen !== PAGED_SPECIMEN_BASELINE.seqLen ||
    state.sharedPrefix !== PAGED_SPECIMEN_BASELINE.sharedPrefix;
  const prefixFlag = state.enablePrefixCaching ? " --enable-prefix-caching" : " --no-enable-prefix-caching";
  const cliCommand = `vllm serve Qwen/Qwen3-8B --block-size ${state.blockSize} --max-num-seqs ${state.numSeqs} --max-model-len ${Math.max(2048, state.seqLen)}${prefixFlag}`;
  return {
    blocksPerSeq,
    sharedBlocks,
    savedBlocks,
    physicalBlocks,
    blockMiB,
    totalKvGiB,
    tailWasteTokensPerSeq,
    wastePct,
    sharedPct,
    sharedBarPct,
    activeBarPct,
    wasteBarPct,
    isModified,
    cliCommand,
  };
}

function PagedAttentionLabSpecimen() {
  const [state, setState] = useState<PagedSpecimenState>(PAGED_SPECIMEN_BASELINE);
  const [copied, setCopied] = useState(false);
  const stateRef = useRef<PagedSpecimenState>(state);
  stateRef.current = state;

  const trenchRef = useRef<HTMLElement | null>(null);
  const deviationBarRef = useRef<HTMLDivElement | null>(null);
  const proseBlocksRef = useRef<HTMLOutputElement | null>(null);
  const proseWasteRef = useRef<HTMLOutputElement | null>(null);
  const blocksValRef = useRef<HTMLOutputElement | null>(null);
  const kvSubRef = useRef<HTMLSpanElement | null>(null);
  const wasteValRef = useRef<HTMLOutputElement | null>(null);
  const tailSubRef = useRef<HTMLSpanElement | null>(null);
  const savedValRef = useRef<HTMLOutputElement | null>(null);
  const savedSubRef = useRef<HTMLSpanElement | null>(null);
  const barSharedRef = useRef<HTMLDivElement | null>(null);
  const barActiveRef = useRef<HTMLDivElement | null>(null);
  const barWasteRef = useRef<HTMLDivElement | null>(null);
  const cliCodeRef = useRef<HTMLElement | null>(null);
  const liveCliRef = useRef("");

  const m = useMemo(() => computePagedSpecimenMetrics(state), [state]);
  liveCliRef.current = m.cliCommand;

  const syncLiveDom = useCallback((draft: PagedSpecimenState) => {
    const next = computePagedSpecimenMetrics(draft);
    liveCliRef.current = next.cliCommand;
    if (trenchRef.current) trenchRef.current.dataset.modified = next.isModified ? "true" : "false";
    if (deviationBarRef.current) deviationBarRef.current.hidden = !next.isModified;
    if (proseBlocksRef.current)
      proseBlocksRef.current.textContent = `${next.physicalBlocks.toLocaleString()} 块`;
    if (proseWasteRef.current) proseWasteRef.current.textContent = `${next.tailWasteTokensPerSeq} tok`;
    if (blocksValRef.current) blocksValRef.current.textContent = `${next.physicalBlocks.toLocaleString()} 块`;
    if (kvSubRef.current) {
      kvSubRef.current.textContent = `${next.totalKvGiB.toFixed(2)} GiB (${next.blockMiB.toFixed(2)} MiB/块)`;
    }
    if (wasteValRef.current) wasteValRef.current.textContent = `${next.wastePct.toFixed(1)}%`;
    if (tailSubRef.current) {
      tailSubRef.current.textContent = `尾块余 ${next.tailWasteTokensPerSeq} / ${draft.blockSize} tok`;
    }
    if (savedValRef.current) savedValRef.current.textContent = `${next.savedBlocks.toLocaleString()} 块`;
    if (savedSubRef.current) {
      savedSubRef.current.textContent = `前缀共享省 ${next.sharedPct.toFixed(1)}% 显存`;
    }
    if (barSharedRef.current) barSharedRef.current.style.width = `${next.sharedBarPct.toFixed(2)}%`;
    if (barActiveRef.current) barActiveRef.current.style.width = `${next.activeBarPct.toFixed(2)}%`;
    if (barWasteRef.current) barWasteRef.current.style.width = `${next.wasteBarPct.toFixed(2)}%`;
    if (cliCodeRef.current) cliCodeRef.current.textContent = formatSimulatedCliCommand(next.cliCommand);
  }, []);

  const updatePatch = useCallback((patch: Partial<PagedSpecimenState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);
  const resetBaseline = useCallback(() => setState(PAGED_SPECIMEN_BASELINE), []);

  const handleCopyCli = () => {
    const payload = formatSimulatedCliCommand(liveCliRef.current);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(payload).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      });
    }
  };

  return (
    <section
      ref={trenchRef}
      className="ls-trench"
      data-testid="lab-specimen-root"
      data-variant="paged-attention"
      data-modified={m.isModified ? "true" : "false"}
      aria-label="PagedAttention 物理块表与内部碎片交互推演匣"
      onKeyDown={(event) => {
        if (event.key === "Escape" && m.isModified) {
          event.preventDefault();
          resetBaseline();
        }
      }}
    >
      <header className="ls-head">
        <div className="ls-head-left">
          <span className="ls-nameplate">
            <FlaskConical size={12} aria-hidden="true" />
            LAB SPECIMEN
          </span>
          <span className="ls-title">
            PagedAttention 物理块表推演匣（物理隔离区 · 权威正文在下方保持静态只读）
          </span>
        </div>
        <div className="ls-controls-strip">
          <fieldset className="ls-seg" aria-label="物理块大小 block_size">
            <span className="ls-seg-label">Block</span>
            {([16, 64, 128] as const).map((blockSize) => (
              <button
                key={blockSize}
                type="button"
                className="ls-seg-btn"
                aria-pressed={state.blockSize === blockSize}
                onClick={() => updatePatch({ blockSize })}
              >
                {blockSize === 128 ? "128 (昇腾默认)" : `${blockSize}`}
              </button>
            ))}
          </fieldset>
          <fieldset className="ls-seg" aria-label="前缀缓存开关">
            <span className="ls-seg-label">Prefix</span>
            {([true, false] as const).map((enablePrefixCaching) => (
              <button
                key={String(enablePrefixCaching)}
                type="button"
                className="ls-seg-btn"
                aria-pressed={state.enablePrefixCaching === enablePrefixCaching}
                onClick={() => updatePatch({ enablePrefixCaching })}
              >
                {enablePrefixCaching ? "共享开启" : "关闭共享"}
              </button>
            ))}
          </fieldset>
        </div>
      </header>
      <div
        ref={deviationBarRef}
        className="ls-deviation-bar"
        data-testid="lab-specimen-deviation"
        role="status"
        hidden={!m.isModified}
      >
        <span>Δ 非基准推演 · 当前数值为自定义试算（非官方 v0.30.0 静态基线）</span>
        <button
          type="button"
          className="ls-reset-btn"
          data-testid="lab-specimen-reset"
          onClick={resetBaseline}
        >
          <RotateCcw size={11} aria-hidden="true" />
          <span>Esc 一键复位</span>
        </button>
      </div>
      <div className="ls-body">
        <p className="ls-prose-box">
          以 <strong>Qwen3-8B (BF16)</strong> × <code>block_size={state.blockSize}</code>{" "}
          核算，单击解锁（或按住 <kbd>Alt</kbd> 拖拽）并发请求{" "}
          <SafeScrubbableNumber
            label="并发请求数 max_num_seqs"
            probeSymbol="max_num_seqs"
            value={state.numSeqs}
            baseline={PAGED_SPECIMEN_BASELINE.numSeqs}
            min={1}
            max={256}
            step={1}
            format={(v) => `N = ${v}`}
            onScrubLive={(numSeqs) => syncLiveDom({ ...stateRef.current, numSeqs })}
            onCommit={(numSeqs) => updatePatch({ numSeqs })}
            onResetAll={resetBaseline}
          />
          、平均序列长度{" "}
          <SafeScrubbableNumber
            label="平均序列长度"
            probeSymbol="max_model_len"
            value={state.seqLen}
            baseline={PAGED_SPECIMEN_BASELINE.seqLen}
            min={256}
            max={16384}
            step={64}
            format={(v) => `L = ${v.toLocaleString()}`}
            onScrubLive={(seqLen) => syncLiveDom({ ...stateRef.current, seqLen })}
            onCommit={(seqLen) => updatePatch({ seqLen })}
            onResetAll={resetBaseline}
          />{" "}
          与公共前缀{" "}
          <SafeScrubbableNumber
            label="公共系统前缀长度"
            probeSymbol="enable_prefix_caching"
            value={state.sharedPrefix}
            baseline={PAGED_SPECIMEN_BASELINE.sharedPrefix}
            min={0}
            max={4096}
            step={128}
            format={(v) => `P = ${v.toLocaleString()}`}
            onScrubLive={(sharedPrefix) => syncLiveDom({ ...stateRef.current, sharedPrefix })}
            onCommit={(sharedPrefix) => updatePatch({ sharedPrefix })}
            onResetAll={resetBaseline}
          />
          ，实际仅占{" "}
          <output ref={proseBlocksRef} className="ls-output-val">
            {`${m.physicalBlocks.toLocaleString()} 块`}
          </output>
          ，单条请求内部尾块浪费严格收敛在{" "}
          <output ref={proseWasteRef} className="ls-output-val">
            {`${m.tailWasteTokensPerSeq} tok`}
          </output>
          （&lt; 1 块）。
        </p>
        <div className="ls-metrics">
          <div className="ls-metric-card">
            <span className="ls-metric-label">实际占用物理块</span>
            <output ref={blocksValRef} className="ls-metric-val" style={{ color: "var(--color-kv)" }}>
              {`${m.physicalBlocks.toLocaleString()} 块`}
            </output>
            <span ref={kvSubRef} className="ls-metric-sub">
              {`${m.totalKvGiB.toFixed(2)} GiB (${m.blockMiB.toFixed(2)} MiB/块)`}
            </span>
          </div>
          <div className="ls-metric-card">
            <span className="ls-metric-label">尾块内部碎片率</span>
            <output ref={wasteValRef} className="ls-metric-val" style={{ color: "var(--color-weight)" }}>
              {`${m.wastePct.toFixed(1)}%`}
            </output>
            <span ref={tailSubRef} className="ls-metric-sub">
              {`尾块余 ${m.tailWasteTokensPerSeq} / ${state.blockSize} tok`}
            </span>
          </div>
          <div className="ls-metric-card">
            <span className="ls-metric-label">前缀共享省下物理块</span>
            <output ref={savedValRef} className="ls-metric-val" style={{ color: "var(--color-token)" }}>
              {`${m.savedBlocks.toLocaleString()} 块`}
            </output>
            <span ref={savedSubRef} className="ls-metric-sub">
              {`前缀共享省 ${m.sharedPct.toFixed(1)}% 显存`}
            </span>
          </div>
        </div>
        <div className="ls-bar-track" role="img" aria-label="物理块池中共享前缀、私有有效块与尾块碎片比例条">
          <div
            ref={barSharedRef}
            className="ls-bar-seg"
            style={{ width: `${m.sharedBarPct.toFixed(2)}%`, background: "var(--color-token)" }}
          >
            {m.sharedBarPct > 12 ? "共享前缀" : ""}
          </div>
          <div
            ref={barActiveRef}
            className="ls-bar-seg"
            style={{ width: `${m.activeBarPct.toFixed(2)}%`, background: "var(--color-kv)" }}
          >
            {m.activeBarPct > 18 ? "私有有效 KV 块" : ""}
          </div>
          <div
            ref={barWasteRef}
            className="ls-bar-seg"
            style={{ width: `${m.wasteBarPct.toFixed(2)}%`, background: "var(--color-weight)" }}
          >
            {m.wasteBarPct > 12 ? "尾碎片" : ""}
          </div>
        </div>
        <div className="ls-cli-bar">
          <div className="ls-cli-top">
            <span>SIMULATED CLI（复制自动附非基线注释头）</span>
            <button
              type="button"
              className="ls-copy-btn"
              data-testid="lab-specimen-copy-cli"
              onClick={handleCopyCli}
            >
              {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              <span>{copied ? "已复制（含注释）" : "复制推演命令"}</span>
            </button>
          </div>
          <pre className="ls-cli-code">
            <code ref={cliCodeRef}>{formatSimulatedCliCommand(m.cliCommand)}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}

export function LabSpecimen({
  variant = "kv-memory",
}: {
  readonly variant?: LabSpecimenVariant | undefined;
}) {
  if (variant === "roofline") return <RooflineLabSpecimen />;
  if (variant === "paged-attention") return <PagedAttentionLabSpecimen />;
  return <KvMemoryLabSpecimen />;
}
