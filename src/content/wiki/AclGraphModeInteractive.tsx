import { type KeyboardEvent, useId, useMemo, useState } from "react";
import { eduBtnStyle, type InteractiveDiagramProps, WikiEduSandboxShell } from "./WikiEduSandboxShell";

export const ACL_CAPTURE_MODES = ["NONE", "PIECEWISE", "FULL_DECODE_ONLY", "FULL_AND_PIECEWISE"] as const;
export const ACL_HARDWARE_PROFILES = ["qwen3-8b", "qwen3-0.6b-oom"] as const;

export type AclCaptureMode = (typeof ACL_CAPTURE_MODES)[number];
export type AclHardwareProfileId = (typeof ACL_HARDWARE_PROFILES)[number];
export type AclDiagramMode = "svg" | "sandbox";
export type BatchExecPath = "FULL_REPLAY" | "PIECEWISE_REPLAY" | "HOST_EAGER";

export const ASCEND_910B3_VISIBLE_GIB = 60.96;
const MIN_UTILIZATION = 0.82;
const MAX_UTILIZATION = 0.97;

interface ModeDemandSpec {
  readonly steadyGiB: number;
  readonly transientGiB: number;
  readonly basisTag: "实测" | "示意" | "无捕获";
  readonly detail: string;
}

interface HardwareProfileSpec {
  readonly id: AclHardwareProfileId;
  readonly shortLabel: string;
  readonly title: string;
  readonly nonKvFixedGiB: number;
  readonly weightsGiB: number;
  readonly defaultUtilization: number;
  readonly modes: Record<AclCaptureMode, ModeDemandSpec>;
  readonly hardwareFootnote: string;
}

const HARDWARE_PROFILES: Record<AclHardwareProfileId, HardwareProfileSpec> = {
  "qwen3-8b": {
    id: "qwen3-8b",
    shortLabel: "Qwen3-8B TP=1（实测）",
    title: "Qwen3-8B TP=1（910B3 实测基线）",
    nonKvFixedGiB: 15.53,
    weightsGiB: 15.29,
    defaultUtilization: 0.85,
    modes: {
      NONE: {
        steadyGiB: 0,
        transientGiB: 0,
        basisTag: "无捕获",
        detail: "--enforce-eager 关闭图捕获，录图显存为 0；成功试跑后仍打印扣 150 MiB 冗余的 KV 建议字节。",
      },
      PIECEWISE: {
        steadyGiB: 1.3,
        transientGiB: 0,
        basisTag: "示意",
        detail: "仅录分段子图（1.30 GiB 为相对实测双池 2.59 GiB 的示意拆算），注意力切口回 Host eager。",
      },
      FULL_DECODE_ONLY: {
        steadyGiB: 1.85,
        transientGiB: 0,
        basisTag: "示意",
        detail: "仅纯解码步录整图（1.85 GiB 为示意拆算，可叠 npugraph_ex），混合/Prefill 步退回 eager。",
      },
      FULL_AND_PIECEWISE: {
        steadyGiB: 2.59,
        transientGiB: 0,
        basisTag: "实测",
        detail:
          "910B3 u=0.85 INFO rank 0 实测：权重 15.29 GiB、KV 36.29 GiB，双池捕获前后空闲差值 2.59 GiB（22 s）；扩 TP=2/4/8 时反升至 2.92/3.10/3.21 GiB。",
      },
    },
    hardwareFootnote:
      "910B3 标称 64G、acl.rt.get_mem_info 可见 60.96 GiB；Qwen3-8B TP=1 u=0.85 实测 KV 36.29 GiB、双池录图 2.59 GiB（22 s）。",
  },
  "qwen3-0.6b-oom": {
    id: "qwen3-0.6b-oom",
    shortLabel: "Qwen3-0.6B（u=0.90 真机 OOM）",
    title: "Qwen3-0.6B 35 档（910B3 真机 OOM 现场）",
    nonKvFixedGiB: 1.39,
    weightsGiB: 1.2,
    defaultUtilization: 0.9,
    modes: {
      NONE: {
        steadyGiB: 0,
        transientGiB: 0,
        basisTag: "无捕获",
        detail: "关闭图捕获，无 35 档 FIA 捕获峰值，u=0.90 可正常启动，但逐算子下发会放大 TPOT。",
      },
      PIECEWISE: {
        steadyGiB: 2.1,
        transientGiB: 2.29,
        basisTag: "示意",
        detail: "真机 u=0.90 下 35 档 PIECEWISE 全部录完（分配器 reserved 升至 58.75 GiB），尚未触发 OOM。",
      },
      FULL_DECODE_ONLY: {
        steadyGiB: 2.8,
        transientGiB: 1.6,
        basisTag: "示意",
        detail: "省去 35 档分段子图池（示意值），减轻分配器 reserved 占用，给纯解码整图留出更多余量。",
      },
      FULL_AND_PIECEWISE: {
        steadyGiB: 3.9,
        transientGiB: 2.47,
        basisTag: "实测",
        detail:
          "真机 u=0.90 录完 35 档分段图后 reserved 达 58.75 GiB、仅剩 1.71 GiB，FULL 第 1/35 档 FIA 申请 1.98 GiB 当场 OOM（缺口 −0.27 GiB）；降到 u=0.82 后 21 s 稳态 3.90 GiB 通过。",
      },
    },
    hardwareFootnote:
      "真机实测：u=0.90 划 KV 53.47 GiB 后，reserved=58.75 GiB 仅余 1.71 GiB < FIA 1.98 GiB（−0.27 GiB OOM）；降 u=0.82 后 KV 48.59 GiB、3.90 GiB/21 s 全档通过。",
  },
};

const MODE_META: Record<
  AclCaptureMode,
  {
    readonly label: string;
    readonly shortBtn: string;
    readonly speedBadge: string;
    readonly speedTone: "is-good" | "is-mid" | "is-bad";
    readonly decodePath: BatchExecPath;
    readonly mixedPath: BatchExecPath;
  }
> = {
  NONE: {
    label: "NONE (Eager)",
    shortBtn: "关闭 (NONE)",
    speedBadge: "逐算子下发 · 露空泡",
    speedTone: "is-bad",
    decodePath: "HOST_EAGER",
    mixedPath: "HOST_EAGER",
  },
  PIECEWISE: {
    label: "PIECEWISE",
    shortBtn: "分段 (PIECEWISE)",
    speedBadge: "分段打包 · 切口回 Host",
    speedTone: "is-mid",
    decodePath: "PIECEWISE_REPLAY",
    mixedPath: "PIECEWISE_REPLAY",
  },
  FULL_DECODE_ONLY: {
    label: "FULL_DECODE_ONLY",
    shortBtn: "仅 Decode 整图",
    speedBadge: "Decode 整图 · 可叠 npugraph_ex",
    speedTone: "is-good",
    decodePath: "FULL_REPLAY",
    mixedPath: "HOST_EAGER",
  },
  FULL_AND_PIECEWISE: {
    label: "FULL_AND_PIECEWISE",
    shortBtn: "双池默认 (O2)",
    speedBadge: "Decode 整图 + 混批分段",
    speedTone: "is-good",
    decodePath: "FULL_REPLAY",
    mixedPath: "PIECEWISE_REPLAY",
  },
};

export interface AclGraphRemediation {
  readonly maxSafeUtilization: number | null;
  readonly safeAlternativeModes: readonly AclCaptureMode[];
  readonly summaryText: string;
}

export interface AclGraphSandboxState {
  readonly profileId: AclHardwareProfileId;
  readonly profileTitle: string;
  readonly captureMode: AclCaptureMode;
  readonly modeLabel: string;
  readonly shortBtn: string;
  readonly speedBadge: string;
  readonly speedTone: "is-good" | "is-mid" | "is-bad";
  readonly utilization: number;
  readonly decodePath: BatchExecPath;
  readonly mixedPath: BatchExecPath;
  readonly nonKvFixedGiB: number;
  readonly budgetGiB: number;
  readonly kvPoolGiB: number;
  readonly headroomGiB: number;
  readonly steadyGraphGiB: number;
  readonly transientOverheadGiB: number;
  readonly captureDemandGiB: number;
  readonly basisTag: "实测" | "示意" | "无捕获";
  readonly isCaptureOom: boolean;
  readonly marginGiB: number;
  readonly note: string;
  readonly hardwareFootnote: string;
  readonly remediation: AclGraphRemediation;
}

function clampUtilization(raw: number): number {
  return Math.min(MAX_UTILIZATION, Math.max(MIN_UTILIZATION, Math.round(raw * 100) / 100));
}

function computeAclGraphBudgetMetrics(
  captureMode: AclCaptureMode,
  rawUtilization: number,
  profileId: AclHardwareProfileId = "qwen3-8b",
) {
  const utilization = clampUtilization(rawUtilization);
  const profile = HARDWARE_PROFILES[profileId];
  const meta = MODE_META[captureMode];
  const demandSpec = profile.modes[captureMode];
  const budgetGiB = Number((ASCEND_910B3_VISIBLE_GIB * utilization).toFixed(2));
  const kvPoolGiB = Number(Math.max(0, budgetGiB - profile.nonKvFixedGiB).toFixed(2));
  const headroomGiB = Number((ASCEND_910B3_VISIBLE_GIB - budgetGiB).toFixed(2));
  const steadyGraphGiB = demandSpec.steadyGiB;
  const transientOverheadGiB = demandSpec.transientGiB;
  const captureDemandGiB = Number((steadyGraphGiB + transientOverheadGiB).toFixed(2));
  const marginGiB = Number((headroomGiB - captureDemandGiB).toFixed(2));
  const isCaptureOom = captureDemandGiB > headroomGiB;
  return {
    profile,
    meta,
    demandSpec,
    utilization,
    budgetGiB,
    kvPoolGiB,
    headroomGiB,
    steadyGraphGiB,
    transientOverheadGiB,
    captureDemandGiB,
    marginGiB,
    isCaptureOom,
  };
}

const REMEDIATION_MODE_PRIORITY: readonly AclCaptureMode[] = [
  "FULL_AND_PIECEWISE",
  "FULL_DECODE_ONLY",
  "PIECEWISE",
  "NONE",
];

export function computeAclGraphRemediation(
  captureMode: AclCaptureMode,
  rawUtilization: number,
  profileId: AclHardwareProfileId = "qwen3-8b",
): AclGraphRemediation {
  const current = computeAclGraphBudgetMetrics(captureMode, rawUtilization, profileId);
  if (!current.isCaptureOom) {
    return {
      maxSafeUtilization: current.utilization,
      safeAlternativeModes: [],
      summaryText: `余量富余 +${current.marginGiB.toFixed(2)} GiB（先按 u 切 KV 池，再从 F − u×T 录图）`,
    };
  }
  let maxSafeUtilization: number | null = null;
  for (let uPct = Math.round(MAX_UTILIZATION * 100); uPct >= Math.round(MIN_UTILIZATION * 100); uPct -= 1) {
    const probe = computeAclGraphBudgetMetrics(captureMode, uPct / 100, profileId);
    if (!probe.isCaptureOom) {
      maxSafeUtilization = probe.utilization;
      break;
    }
  }
  const safeAlternativeModes = REMEDIATION_MODE_PRIORITY.filter(
    (m) => m !== captureMode && !computeAclGraphBudgetMetrics(m, current.utilization, profileId).isCaptureOom,
  );
  const bestAltMode = safeAlternativeModes[0];
  const recommendedU =
    profileId === "qwen3-0.6b-oom" && captureMode === "FULL_AND_PIECEWISE" ? 0.82 : maxSafeUtilization;
  let summaryText: string;
  if (recommendedU !== null && bestAltMode !== undefined) {
    summaryText = `处方：下调 u ≤ ${recommendedU.toFixed(2)}，或切 ${bestAltMode}`;
  } else if (recommendedU !== null) {
    summaryText = `处方：下调 u ≤ ${recommendedU.toFixed(2)}（余量 ≥ ${current.captureDemandGiB.toFixed(2)}G）`;
  } else if (bestAltMode !== undefined) {
    summaryText = `处方：当前 u 下改用 ${bestAltMode}`;
  } else {
    summaryText = "处方：下调 u 至 0.82 或切 NONE (--enforce-eager)";
  }
  return { maxSafeUtilization: recommendedU, safeAlternativeModes, summaryText };
}

export function computeAclGraphSandboxState(
  captureMode: AclCaptureMode,
  rawUtilization: number,
  profileId: AclHardwareProfileId = "qwen3-8b",
): AclGraphSandboxState {
  const m = computeAclGraphBudgetMetrics(captureMode, rawUtilization, profileId);
  const remediation = computeAclGraphRemediation(captureMode, m.utilization, profileId);
  return {
    profileId,
    profileTitle: m.profile.title,
    captureMode,
    modeLabel: m.meta.label,
    shortBtn: m.meta.shortBtn,
    speedBadge: m.meta.speedBadge,
    speedTone: m.meta.speedTone,
    utilization: m.utilization,
    decodePath: m.meta.decodePath,
    mixedPath: m.meta.mixedPath,
    nonKvFixedGiB: m.profile.nonKvFixedGiB,
    budgetGiB: m.budgetGiB,
    kvPoolGiB: m.kvPoolGiB,
    headroomGiB: m.headroomGiB,
    steadyGraphGiB: m.steadyGraphGiB,
    transientOverheadGiB: m.transientOverheadGiB,
    captureDemandGiB: m.captureDemandGiB,
    basisTag: m.demandSpec.basisTag,
    isCaptureOom: m.isCaptureOom,
    marginGiB: m.marginGiB,
    note: m.demandSpec.detail,
    hardwareFootnote: m.profile.hardwareFootnote,
    remediation,
  };
}

function execPathShortLabel(kind: BatchExecPath): string {
  if (kind === "FULL_REPLAY") return "整图重放 · 0 空泡";
  if (kind === "PIECEWISE_REPLAY") return "分段重放 · 1 切口";
  return "Host 逐算子 · 露空泡";
}

function renderSvgExecLane(kind: BatchExecPath, laneY: number, arrowId: string) {
  const textY = laneY + 25;
  const midY = laneY + 20;
  if (kind === "FULL_REPLAY") {
    return (
      <g>
        <rect
          x="26"
          y={laneY}
          width="404"
          height="40"
          rx="7"
          fill="#ddf4ef"
          stroke="#087f73"
          strokeWidth="1.5"
        />
        <text x="228" y={textY} textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#17211f">
          1 次整图连续重放：线性 → 注意力 → FFN（0 空泡）
        </text>
      </g>
    );
  }
  if (kind === "PIECEWISE_REPLAY") {
    return (
      <g>
        <rect
          x="26"
          y={laneY}
          width="132"
          height="40"
          rx="6"
          fill="#e8edff"
          stroke="#4c65b6"
          strokeWidth="1.4"
        />
        <text x="92" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#17211f">
          子图 1 · 线性
        </text>
        <line
          x1="160"
          y1={midY}
          x2="174"
          y2={midY}
          stroke="#4c65b6"
          strokeWidth="1.6"
          markerEnd={`url(#${arrowId})`}
        />
        <rect
          x="176"
          y={laneY}
          width="104"
          height="40"
          rx="6"
          fill="#fff4cf"
          stroke="#c78300"
          strokeWidth="1.4"
          strokeDasharray="4 3"
        />
        <text x="228" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#17211f">
          注意力切口
        </text>
        <line
          x1="282"
          y1={midY}
          x2="296"
          y2={midY}
          stroke="#4c65b6"
          strokeWidth="1.6"
          markerEnd={`url(#${arrowId})`}
        />
        <rect
          x="298"
          y={laneY}
          width="132"
          height="40"
          rx="6"
          fill="#e8edff"
          stroke="#4c65b6"
          strokeWidth="1.4"
        />
        <text x="364" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#17211f">
          子图 2 · FFN
        </text>
      </g>
    );
  }
  return (
    <g>
      <rect
        x="26"
        y={laneY}
        width="76"
        height="40"
        rx="6"
        fill="#fff4cf"
        stroke="#c78300"
        strokeWidth="1.4"
      />
      <text x="64" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#17211f">
        算子 1
      </text>
      <rect
        x="108"
        y={laneY}
        width="74"
        height="40"
        rx="6"
        fill="#fff0e9"
        stroke="#b54237"
        strokeWidth="1.3"
        strokeDasharray="4 3"
      />
      <text x="145" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#b54237">
        空泡
      </text>
      <rect
        x="188"
        y={laneY}
        width="80"
        height="40"
        rx="6"
        fill="#fff4cf"
        stroke="#c78300"
        strokeWidth="1.4"
      />
      <text x="228" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#17211f">
        算子 2
      </text>
      <rect
        x="274"
        y={laneY}
        width="74"
        height="40"
        rx="6"
        fill="#fff0e9"
        stroke="#b54237"
        strokeWidth="1.3"
        strokeDasharray="4 3"
      />
      <text x="311" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#b54237">
        空泡
      </text>
      <rect
        x="354"
        y={laneY}
        width="76"
        height="40"
        rx="6"
        fill="#fff4cf"
        stroke="#c78300"
        strokeWidth="1.4"
      />
      <text x="392" y={textY} textAnchor="middle" fontSize="12" fontWeight="700" fill="#17211f">
        算子 3
      </text>
    </g>
  );
}

export interface AclGraphModeInteractiveProps extends InteractiveDiagramProps {
  readonly initialMode?: AclDiagramMode | undefined;
  readonly initialProfile?: AclHardwareProfileId | undefined;
  readonly initialCaptureMode?: AclCaptureMode | undefined;
  readonly initialUtilization?: number | undefined;
}

export function AclGraphModeInteractive({
  id,
  safeSvg,
  caption,
  scrollRef,
  scrollable,
  onScroll,
  initialMode = "sandbox",
  initialProfile = "qwen3-8b",
  initialCaptureMode = "FULL_AND_PIECEWISE",
  initialUtilization = HARDWARE_PROFILES[initialProfile].defaultUtilization,
}: AclGraphModeInteractiveProps) {
  const [mode, setMode] = useState<AclDiagramMode>(initialMode);
  const [profileId, setProfileId] = useState<AclHardwareProfileId>(initialProfile);
  const [captureMode, setCaptureMode] = useState<AclCaptureMode>(initialCaptureMode);
  const [utilization, setUtilization] = useState<number>(initialUtilization);
  const sliderId = useId();
  const state = useMemo(
    () => computeAclGraphSandboxState(captureMode, utilization, profileId),
    [captureMode, utilization, profileId],
  );

  const selectProfile = (next: AclHardwareProfileId) => {
    setMode("sandbox");
    setProfileId(next);
    setUtilization(HARDWARE_PROFILES[next].defaultUtilization);
  };

  const selectCaptureMode = (next: AclCaptureMode) => {
    setMode("sandbox");
    setCaptureMode(next);
  };

  const selectUtilization = (next: number) => {
    setMode("sandbox");
    setUtilization(clampUtilization(next));
  };

  const applySafeRemediation = () => {
    setMode("sandbox");
    if (state.remediation.maxSafeUtilization !== null) {
      setUtilization(state.remediation.maxSafeUtilization);
    } else if (state.remediation.safeAlternativeModes[0]) {
      setCaptureMode(state.remediation.safeAlternativeModes[0]);
    } else {
      setCaptureMode("NONE");
      setUtilization(0.82);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (typeof HTMLInputElement !== "undefined" && event.target instanceof HTMLInputElement) return;
    if (
      scrollable &&
      typeof Element !== "undefined" &&
      event.target instanceof Element &&
      event.target.classList.contains("wiki-diagram-svg") &&
      (event.key === "ArrowLeft" || event.key === "ArrowRight")
    ) {
      return;
    }
    const modeIdx = ACL_CAPTURE_MODES.indexOf(captureMode);
    switch (event.key) {
      case "0":
      case "Escape":
        event.preventDefault();
        setMode("svg");
        break;
      case "ArrowRight":
        event.preventDefault();
        selectCaptureMode(ACL_CAPTURE_MODES[Math.min(3, modeIdx + 1)]!);
        break;
      case "ArrowLeft":
        event.preventDefault();
        selectCaptureMode(ACL_CAPTURE_MODES[Math.max(0, modeIdx - 1)]!);
        break;
    }
  };

  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const arrowId = `${id}-${uid}-acl-arrow`;
  const hatchId = `${id}-${uid}-acl-hatch`;
  const tankTop = 50;
  const tankH = 186;
  const pxPerGiB = tankH / ASCEND_910B3_VISIBLE_GIB;
  const headroomH = Number((state.headroomGiB * pxPerGiB).toFixed(1));
  const fixedH = Number((state.nonKvFixedGiB * pxPerGiB).toFixed(1));
  const kvH = Number(Math.max(0, tankH - headroomH - fixedH).toFixed(1));
  const budgetY = Number((tankTop + headroomH).toFixed(1));
  const fixedTopY = Number((tankTop + headroomH + kvH).toFixed(1));
  const steadyH = Number(Math.min(tankH, state.steadyGraphGiB * pxPerGiB).toFixed(1));
  const totalDemandH = Number(Math.min(tankH, state.captureDemandGiB * pxPerGiB).toFixed(1));
  const transientH = Number(Math.max(0, totalDemandH - steadyH).toFixed(1));
  const demandEndY = Number((tankTop + totalDemandH).toFixed(1));
  const isSafePreset = mode === "sandbox" && Math.abs(state.utilization - 0.82) < 0.005;
  const isOomRepro =
    mode === "sandbox" &&
    profileId === "qwen3-0.6b-oom" &&
    captureMode === "FULL_AND_PIECEWISE" &&
    Math.abs(state.utilization - 0.9) < 0.005;

  return (
    <WikiEduSandboxShell
      id={id}
      caption={caption}
      safeSvg={safeSvg}
      mode={mode}
      onToggleMode={setMode}
      scrollRef={scrollRef}
      scrollable={scrollable}
      onScroll={onScroll}
      kickerTag="交互沙盘 · 910B3 实测显存账"
      kickerTitle="ACLGraph 图捕获 × gpu_memory_utilization (u)"
      question={
        <>
          为什么把 <span className="mono">u</span> 调高到 0.90 过了试跑与分段图，却在 FULL 录图期 OOM？
        </>
      }
      toolbarLabel="ACLGraph 捕获模式、实测机型与显存利用率沙盘控制"
      onToolbarKeyDown={handleKeyDown}
      extraRootAttrs={{
        "data-profile": profileId,
        "data-capture-mode": captureMode,
        "data-oom": state.isCaptureOom ? "true" : "false",
      }}
      toolbar={
        <>
          <fieldset className="wiki-edu-btn-row" aria-label="910B3 实测模型切换">
            {ACL_HARDWARE_PROFILES.map((pid) => {
              const active = mode === "sandbox" && profileId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  className="wiki-edu-btn"
                  data-testid={`acl-profile-${pid}`}
                  aria-pressed={active}
                  style={eduBtnStyle(active, pid === "qwen3-0.6b-oom" ? "accent" : "teal")}
                  onClick={() => selectProfile(pid)}
                >
                  {HARDWARE_PROFILES[pid].shortLabel}
                </button>
              );
            })}
          </fieldset>

          <fieldset className="wiki-edu-btn-row" aria-label="捕获模式切换">
            {ACL_CAPTURE_MODES.map((m) => {
              const active = mode === "sandbox" && captureMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  className="wiki-edu-btn"
                  data-testid={`acl-mode-${m}`}
                  aria-pressed={active}
                  aria-current={active ? "step" : undefined}
                  style={eduBtnStyle(active, "dark")}
                  onClick={() => selectCaptureMode(m)}
                >
                  {MODE_META[m].shortBtn}
                </button>
              );
            })}
          </fieldset>

          <fieldset className="wiki-edu-btn-row" aria-label="显存利用率 u 调节">
            <label
              htmlFor={sliderId}
              className={`wiki-edu-slider-chip${state.isCaptureOom ? " is-oom" : ""}`}
            >
              <span className="mono">{`u = ${state.utilization.toFixed(2)}`}</span>
              <input
                id={sliderId}
                type="range"
                min={82}
                max={97}
                step={1}
                value={Math.round(state.utilization * 100)}
                data-testid="acl-utilization-slider"
                aria-valuetext={`gpu-memory-utilization ${state.utilization.toFixed(2)}`}
                onPointerDown={() => setMode("sandbox")}
                onChange={(e) => selectUtilization(Number(e.target.value) / 100)}
              />
            </label>
            <button
              type="button"
              className="wiki-edu-btn"
              data-testid="acl-u-safe"
              aria-pressed={isSafePreset}
              style={eduBtnStyle(isSafePreset, "teal")}
              onClick={() => selectUtilization(0.82)}
            >
              稳妥 u=0.82
            </button>
            <button
              type="button"
              className="wiki-edu-btn"
              data-testid="acl-u-oom"
              aria-pressed={isOomRepro}
              style={eduBtnStyle(isOomRepro, "accent")}
              onClick={() => {
                setMode("sandbox");
                setProfileId("qwen3-0.6b-oom");
                setCaptureMode("FULL_AND_PIECEWISE");
                setUtilization(0.9);
              }}
            >
              复现 0.6B u=0.90 真机 OOM
            </button>
          </fieldset>
        </>
      }
      takeawayBadge={state.isCaptureOom ? "捕获期 OOM 触发" : `显存账本安全（${state.basisTag}）`}
      takeawayTone={state.isCaptureOom ? "danger" : "default"}
      takeaway={
        state.isCaptureOom ? (
          <>
            <strong>捕获期 OOM</strong>：<span className="mono">{`u=${state.utilization.toFixed(2)}`}</span>{" "}
            仅留 <strong>{`${state.headroomGiB.toFixed(2)} GiB`}</strong>（<span className="mono">1−u</span>
            ），扛不住 <strong>{`${state.captureDemandGiB.toFixed(2)} GiB`}</strong> 录图峰值
            {state.transientOverheadGiB > 0
              ? `（稳态 ${state.steadyGraphGiB.toFixed(2)}G + 分配器 reserved/FIA 瞬时 +${state.transientOverheadGiB.toFixed(2)}G）`
              : ""}
            ，缺口 <strong>{`−${Math.abs(state.marginGiB).toFixed(2)} GiB`}</strong>。
            {state.remediation.summaryText}。
          </>
        ) : (
          <>
            <strong>{state.profileTitle}</strong>：
            <span className="mono">{`u=${state.utilization.toFixed(2)}`}</span> 划出 KV 池{" "}
            <strong>{`${state.kvPoolGiB.toFixed(2)} GiB`}</strong>，顶部 <span className="mono">1−u</span>{" "}
            余量 <strong>{`${state.headroomGiB.toFixed(2)} GiB`}</strong> 可容纳{" "}
            <strong>{`${state.captureDemandGiB.toFixed(2)} GiB`}</strong> 录图需求（{state.basisTag}，富余{" "}
            <strong>{`+${state.marginGiB.toFixed(2)} GiB`}</strong>）。
          </>
        )
      }
      kpi={`录图 ${state.captureDemandGiB.toFixed(2)}G / 留白 ${state.headroomGiB.toFixed(2)}G`}
      detailsSummary="查看 910B3 真机实测数据、v0.30.0 三大图路径与 207008 红线"
      detailsContent={
        <>
          <p style={{ margin: "0 0 6px" }}>
            <strong>{state.modeLabel}</strong>：{state.note}
          </p>
          <p style={{ margin: "0 0 6px" }}>
            <strong>v0.30.0 规则</strong>：除四档模式外，还支持全批 <span className="mono">FULL</span> 与{" "}
            <span className="mono">ACLGraphWrapper</span> /{" "}
            <span className="mono">BreakableACLGraphWrapper</span> / <span className="mono">XliteGraph</span>{" "}
            三路径；录图占用来自空闲余量 <span className="mono">F − u×T</span>
            （受缓存分配器 <span className="mono">reserved</span> 放大）。
          </p>
          <p style={{ margin: 0 }}>
            <strong>排障提示</strong>：成功录图后日志按 <span className="mono">non_kv_memory</span> 扣{" "}
            <strong>150 MiB</strong> 冗余打印 KV 字节建议（正式参数{" "}
            <span className="mono">--kv-cache-memory-bytes</span>）；报错 <span className="mono">207008</span>{" "}
            且含 <span className="mono">stream resource</span> 表示流资源耗尽，须缩减捕获档位。
          </p>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <svg
          viewBox="0 0 840 272"
          width="840"
          height="272"
          style={{ width: "100%", height: "auto", display: "block" }}
          role="img"
          aria-label={`ACLGraph ${state.profileTitle} ${state.modeLabel} 执行轨道与 910B3 显存水箱对照（u=${state.utilization.toFixed(2)}）`}
        >
          <defs>
            <marker
              id={arrowId}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0,1 L9,5 L0,9 z" fill="#4c65b6" />
            </marker>
            <pattern
              id={hatchId}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill={state.isCaptureOom ? "#fff0e9" : "#f7e7f2"} />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke={state.isCaptureOom ? "#b54237" : "#9a4b86"}
                strokeWidth="2.2"
              />
            </pattern>
          </defs>

          <rect
            x="10"
            y="8"
            width="434"
            height="256"
            rx="10"
            fill="#fbfaf6"
            stroke="#d8d8cf"
            strokeWidth="1.4"
          />
          <text x="26" y="32" fontSize="13" fontWeight="700" fill="#17211f">
            ① 执行轨道：算子下发 vs 图重放
          </text>
          <text x="430" y="32" textAnchor="end" fontSize="12" fontWeight="700" fill="#087f73">
            {state.speedBadge}
          </text>

          <text x="26" y="62" fontSize="12" fontWeight="700" fill="#17211f">
            纯 Decode 步
          </text>
          <text x="430" y="62" textAnchor="end" fontSize="12" fill="#66716d">
            {execPathShortLabel(state.decodePath)}
          </text>
          {renderSvgExecLane(state.decodePath, 70, arrowId)}

          <text x="26" y="142" fontSize="12" fontWeight="700" fill="#17211f">
            混合 / Prefill 步
          </text>
          <text x="430" y="142" textAnchor="end" fontSize="12" fill="#66716d">
            {execPathShortLabel(state.mixedPath)}
          </text>
          {renderSvgExecLane(state.mixedPath, 150, arrowId)}

          <text x="26" y="220" fontSize="12" fill="#66716d">
            v0.30.0 另含 FULL 及 BreakableACLGraph / XliteGraph
          </text>
          <text x="26" y="242" fontSize="12" fill="#66716d">
            默认上限 min(seqs×query, 512) · 流超限报 207008
          </text>

          <rect
            x="456"
            y="8"
            width="374"
            height="256"
            rx="10"
            fill={state.isCaptureOom ? "#fff0e9" : "#fbfaf6"}
            stroke={state.isCaptureOom ? "#b54237" : "#d8d8cf"}
            strokeWidth="1.5"
          />
          <text x="472" y="32" fontSize="13" fontWeight="700" fill="#17211f">
            ② 910B3 水箱 (可见 60.96G) 与录图侧尺
          </text>

          <rect
            x="472"
            y={tankTop}
            width="120"
            height={headroomH}
            fill="#ffffff"
            stroke="#d8d8cf"
            strokeWidth="1.2"
          />
          <rect
            x="472"
            y={budgetY}
            width="120"
            height={kvH}
            fill="#e8edff"
            stroke="#4c65b6"
            strokeWidth="1.3"
          />
          <rect
            x="472"
            y={fixedTopY}
            width="120"
            height={fixedH}
            fill="#ece9df"
            stroke="#d8d8cf"
            strokeWidth="1.2"
          />
          <rect
            x="472"
            y={tankTop}
            width="120"
            height={tankH}
            rx="6"
            fill="none"
            stroke={state.isCaptureOom ? "#b54237" : "#66716d"}
            strokeWidth="1.6"
          />

          <text
            x="532"
            y={Math.round(budgetY + kvH / 2 - 4)}
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#17211f"
          >
            KV 缓存池
          </text>
          <text
            x="532"
            y={Math.round(budgetY + kvH / 2 + 14)}
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#4c65b6"
          >
            {`${state.kvPoolGiB.toFixed(2)} GiB`}
          </text>
          {fixedH >= 24 ? (
            <text
              x="532"
              y={Math.round(fixedTopY + fixedH / 2 + 4)}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              fill="#66716d"
            >
              {`非 KV ${state.nonKvFixedGiB.toFixed(2)}G`}
            </text>
          ) : (
            <text x="532" y="254" textAnchor="middle" fontSize="12" fontWeight="700" fill="#66716d">
              {`非 KV ${state.nonKvFixedGiB.toFixed(2)}G`}
            </text>
          )}

          <rect
            x="608"
            y={tankTop}
            width="38"
            height={tankH}
            rx="5"
            fill="#ffffff"
            stroke="#d8d8cf"
            strokeWidth="1.2"
          />
          {steadyH > 0 && (
            <rect
              x="608"
              y={tankTop}
              width="38"
              height={steadyH}
              rx="3"
              fill={state.isCaptureOom ? "#b54237" : "#9a4b86"}
              stroke={state.isCaptureOom ? "#b54237" : "#9a4b86"}
            />
          )}
          {transientH > 0 && (
            <rect
              x="608"
              y={tankTop + steadyH}
              width="38"
              height={transientH}
              fill={`url(#${hatchId})`}
              stroke={state.isCaptureOom ? "#b54237" : "#9a4b86"}
              strokeWidth="1.1"
              strokeDasharray="3 2"
            />
          )}
          <line
            x1="466"
            y1={budgetY}
            x2="654"
            y2={budgetY}
            stroke="#e85b32"
            strokeWidth="2"
            strokeDasharray="5 3"
          />
          {totalDemandH > 0 && (
            <line x1="604" y1={demandEndY} x2="652" y2={demandEndY} stroke="#17211f" strokeWidth="1.5" />
          )}

          <text x="662" y="68" fontSize="12" fontWeight="700" fill="#17211f">
            {`留白 1−u：${state.headroomGiB.toFixed(2)} GiB`}
          </text>
          <text x="662" y="102" fontSize="12" fontWeight="700" fill="#9a4b86">
            {`稳态图：${state.steadyGraphGiB.toFixed(2)}G（${state.basisTag}）`}
          </text>
          <text x="662" y="130" fontSize="12" fill={state.transientOverheadGiB > 0 ? "#b54237" : "#66716d"}>
            {state.transientOverheadGiB > 0
              ? `分配器+FIA：+${state.transientOverheadGiB.toFixed(2)}G`
              : "分配器尖峰：未叠加"}
          </text>
          <text
            x="662"
            y="164"
            fontSize="12"
            fontWeight="700"
            fill={state.isCaptureOom ? "#b54237" : "#087f73"}
          >
            {state.isCaptureOom
              ? `缺口 −${Math.abs(state.marginGiB).toFixed(2)} GiB`
              : `富余 +${state.marginGiB.toFixed(2)} GiB`}
          </text>
          <text x="662" y="198" fontSize="12" fill="#e85b32" fontWeight="700">
            {`预算 u=${state.utilization.toFixed(2)} (${state.budgetGiB.toFixed(2)}G)`}
          </text>
          <text x="662" y="232" fontSize="12" fill={state.isCaptureOom ? "#b54237" : "#66716d"}>
            {state.isCaptureOom ? "状态：侧尺刺破预算线!" : "状态：侧尺稳居留白内"}
          </text>
        </svg>

        {state.isCaptureOom && (
          <button
            type="button"
            className="wiki-edu-fix-btn"
            data-testid="acl-apply-remediation"
            style={{ background: "#b54237", borderColor: "#b54237", color: "#ffffff" }}
            onClick={applySafeRemediation}
          >
            {state.remediation.maxSafeUtilization !== null
              ? `一键调到安全水位 u = ${state.remediation.maxSafeUtilization.toFixed(2)}`
              : state.remediation.summaryText}
          </button>
        )}
      </div>
    </WikiEduSandboxShell>
  );
}
