import { useSyncExternalStore } from "react";
import { createStore, type StoreApi } from "zustand/vanilla";
import { parseVllmServeCommand } from "../../sim/doctor/cliParser";
import { ASCEND_KNOB_CATALOG, type KnobSandboxContext } from "../../sim/knobs";
import type { AscendCalcCardId } from "../../sim/modelspec/deployCalculator";
import type { AscendFamily, AscendTargetVersion } from "../../sim/rules";
import { cardIdToHardwareFamily } from "./workbenchHandoff";

export type WorkbenchRouteTab = "calculator" | "doctor" | "knobs" | "troubleshoot" | "wargame";

/** 任意有效正整数并行度上限（解除旧 1/2/4/8 离散枚举截断，保留安全界限） */
export const MAX_WORKBENCH_TOPOLOGY_INT = 512;

export function parsePositiveTopologyInt(value: unknown, max = MAX_WORKBENCH_TOPOLOGY_INT): number | null {
  const num =
    typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isSafeInteger(num) || num < 1 || num > max) return null;
  return num;
}

export interface ExactWorkbenchTopology {
  readonly tpSize: number;
  readonly ppSize: number;
  readonly dpSize: number;
  readonly epSize: number | null;
}

/** 全站入门标尺默认上下文（Qwen3-8B @ Atlas A2），用于参数页着陆与空白调优态 */
export const BASELINE_KNOB_CONTEXT: KnobSandboxContext = {
  version: "v0.30.0",
  soc: "A2",
  modelKind: "dense",
  graphMode: "FULL_DECODE_ONLY",
  tpSize: 1,
  dpSize: 1,
  ppSize: 1,
  epEnabled: false,
  sleepMode: false,
  rforkEnabled: false,
  loraEnabled: false,
  pdRole: "none",
};

export interface SharedWorkbenchEnv {
  cardId: AscendCalcCardId;
  hardwareFamily: AscendFamily;
  version: AscendTargetVersion;
  modelPresetId: string;
  tpSize: number;
  ppSize: number;
  dpSize: number;
  epSize: number | null;
  lastCommandText: string;
  lastCommandSource: string;
}

const DEFAULT_SHARED_ENV: SharedWorkbenchEnv = {
  cardId: "a2-64g",
  hardwareFamily: "A2",
  version: "v0.30.0",
  modelPresetId: "qwen3-8b",
  tpSize: 1,
  ppSize: 1,
  dpSize: 1,
  epSize: null,
  lastCommandText: "",
  lastCommandSource: "",
};

const FAMILY_TO_DEFAULT_CARD: Readonly<Record<AscendFamily, AscendCalcCardId>> = {
  A2: "a2-64g",
  A3: "a3-die64g",
  "310P": "310p-24g",
  A5: "950dt-128g",
};

export function familyToDefaultCardId(family: AscendFamily): AscendCalcCardId {
  return FAMILY_TO_DEFAULT_CARD[family] ?? "a2-64g";
}

export function inferKnobModelKindFromPreset(presetId: string): KnobSandboxContext["modelKind"] {
  const lower = presetId.toLowerCase();
  if (lower.includes("engram") || lower.includes("v4-1") || lower.includes("v4.1")) return "engram_moe";
  if (lower.includes("deepseek") || lower.includes("mla") || lower.includes("glm-5")) return "mla_moe";
  if (lower.includes("a3b") || lower.includes("a22b") || lower.includes("moe")) return "moe";
  return "dense";
}

export interface CommandDerivedKnobResult {
  readonly context: KnobSandboxContext;
  readonly topology: ExactWorkbenchTopology;
  readonly derivedLabels: readonly string[];
  readonly unmappedNotes: readonly string[];
  readonly matchedModel: string | null;
}

/** 剥离从运行日志复制出来的单行时间戳/INFO 前缀，确保 vllm serve 命令解析与反推不失效 */
export function normalizeUniversalServeCommand(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((line) =>
      line.replace(
        /^\s*\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?\s+(?:\[[^\]]+\]\s*)*(?:INFO|WARNING|WARN|DEBUG)?\s*(?=(?:vllm\s+serve|python3?\s+-m\s+vllm\.|export\s+[A-Z0-9_]+=))/i,
        "",
      ),
    )
    .join("\n")
    .trim();
}

/**
 * 从真实 vllm serve 命令反向推导 KnobSandboxContext 与完整正整数拓扑（TP/PP/DP/EP）。
 * 支持任意合法正整数（如 TP=6 / PP=8 / DP=6 / EP=12），不做有损枚举截断；
 * 仅对非法非正整数或未识别图模式诚实写入 unmappedNotes。
 */
export function deriveKnobContextFromCommand(
  commandText: string,
  baseContext: KnobSandboxContext = BASELINE_KNOB_CONTEXT,
): CommandDerivedKnobResult {
  const trimmed = normalizeUniversalServeCommand(commandText);
  if (!trimmed) {
    return {
      context: baseContext,
      topology: {
        tpSize: baseContext.tpSize,
        ppSize: baseContext.ppSize ?? 1,
        dpSize: baseContext.dpSize,
        epSize: baseContext.epEnabled ? baseContext.tpSize * baseContext.dpSize : null,
      },
      derivedLabels: [],
      unmappedNotes: [],
      matchedModel: null,
    };
  }
  const parsed = parseVllmServeCommand(trimmed);
  const c = parsed.couplingInput;
  const derivedLabels: string[] = [];
  const unmappedNotes: string[] = [];

  let tpSize: number = baseContext.tpSize;
  if (c.tpSize !== undefined) {
    const validTp = parsePositiveTopologyInt(c.tpSize);
    if (validTp !== null) {
      tpSize = validTp;
      derivedLabels.push(`TP=${tpSize}`);
    } else {
      unmappedNotes.push(
        `命令中 TP=${c.tpSize} 不是有效正整数（1..${MAX_WORKBENCH_TOPOLOGY_INT}），暂保留 TP=${tpSize}`,
      );
    }
  }

  let dpSize: number = baseContext.dpSize;
  if (c.dpSize !== undefined) {
    const validDp = parsePositiveTopologyInt(c.dpSize);
    if (validDp !== null) {
      dpSize = validDp;
      derivedLabels.push(`DP=${dpSize}`);
    } else {
      unmappedNotes.push(
        `命令中 DP=${c.dpSize} 不是有效正整数（1..${MAX_WORKBENCH_TOPOLOGY_INT}），暂保留 DP=${dpSize}`,
      );
    }
  }

  let ppSize: number = baseContext.ppSize ?? 1;
  if (c.ppSize !== undefined) {
    const validPp = parsePositiveTopologyInt(c.ppSize);
    if (validPp !== null) {
      ppSize = validPp;
      derivedLabels.push(`PP=${ppSize}`);
    } else {
      unmappedNotes.push(
        `命令中 PP=${c.ppSize} 不是有效正整数（1..${MAX_WORKBENCH_TOPOLOGY_INT}），暂保留 PP=${ppSize}`,
      );
    }
  }

  let graphMode = baseContext.graphMode;
  if (parsed.enforceEager) {
    graphMode = "NONE";
    derivedLabels.push("图模式=NONE (--enforce-eager)");
  } else if (c.cudagraphMode) {
    if (
      c.cudagraphMode === "FULL_AND_PIECEWISE" ||
      c.cudagraphMode === "FULL_DECODE_ONLY" ||
      c.cudagraphMode === "PIECEWISE" ||
      c.cudagraphMode === "NONE"
    ) {
      graphMode = c.cudagraphMode;
      derivedLabels.push(`图模式=${graphMode}`);
    } else {
      unmappedNotes.push(`命令图模式为 ${c.cudagraphMode}（旋钮引擎暂未单列，保留 ${graphMode}）`);
    }
  }

  let modelKind = baseContext.modelKind;
  if (parsed.model && /engram|v4[.-]1/i.test(parsed.model)) {
    modelKind = "engram_moe";
    derivedLabels.push("模型=Engram+MoE");
  } else if (c.useMla || parsed.inferredHints.useMla) {
    modelKind = "mla_moe";
    derivedLabels.push("模型=MLA+MoE");
  } else if (c.isMoe || parsed.inferredHints.isMoe || c.enableExpertParallel) {
    modelKind = "moe";
    derivedLabels.push("模型=MoE");
  } else if (parsed.model) {
    modelKind = inferKnobModelKindFromPreset(parsed.model);
    derivedLabels.push(modelKind === "dense" ? "模型=Dense" : `模型=${modelKind}`);
  }

  let pdRole = baseContext.pdRole;
  if (c.kvRole === "kv_producer") {
    pdRole = "prefill";
    derivedLabels.push("PD=Prefill");
  } else if (c.kvRole === "kv_consumer") {
    pdRole = "decode";
    derivedLabels.push("PD=Decode");
  } else if (c.kvRole === "kv_both") {
    pdRole = "none";
    derivedLabels.push("PD=混部");
  }

  const isFullServeCmd = parsed.model !== null || /\bvllm\s+serve\b/i.test(trimmed);
  const epEnabled =
    c.enableExpertParallel !== undefined
      ? c.enableExpertParallel
      : isFullServeCmd
        ? false
        : baseContext.epEnabled;
  if (c.enableExpertParallel !== undefined) derivedLabels.push(epEnabled ? "EP=开" : "EP=关");
  const sleepMode = parsed.enableSleepMode ? true : isFullServeCmd ? false : baseContext.sleepMode;
  if (sleepMode) derivedLabels.push("Sleep=开");
  const loraEnabled =
    c.isLoraEnabled !== undefined ? c.isLoraEnabled : isFullServeCmd ? false : baseContext.loraEnabled;
  if (loraEnabled) derivedLabels.push("LoRA=开");
  const isRforkLoad = parsed.loadFormat?.toLowerCase() === "rfork";
  const rforkEnabled = isRforkLoad ? true : isFullServeCmd ? false : baseContext.rforkEnabled;
  if (rforkEnabled) derivedLabels.push("RFork=开");

  const epSize = epEnabled ? tpSize * dpSize : null;
  const nextContext: KnobSandboxContext = {
    ...baseContext,
    modelKind,
    graphMode,
    tpSize: tpSize as KnobSandboxContext["tpSize"],
    dpSize: dpSize as KnobSandboxContext["dpSize"],
    ppSize: ppSize as NonNullable<KnobSandboxContext["ppSize"]>,
    epEnabled,
    sleepMode,
    rforkEnabled,
    loraEnabled,
    pdRole,
  };

  return {
    context: nextContext,
    topology: { tpSize, ppSize, dpSize, epSize },
    derivedLabels,
    unmappedNotes,
    matchedModel: parsed.model,
  };
}

export type UniversalInputKind = "config-json" | "serve-command" | "logs-or-metrics" | "knob-query";

export interface UniversalInputClassification {
  readonly kind: UniversalInputKind;
  readonly targetTab: Extract<WorkbenchRouteTab, "calculator" | "doctor" | "troubleshoot" | "knobs">;
  readonly badge: string;
  readonly summary: string;
}

const KNOWN_KNOB_NAMES = new Set(
  ASCEND_KNOB_CATALOG.flatMap((k) => {
    const names = [k.name.toLowerCase()];
    if (k.jsonPath) names.push(k.jsonPath.toLowerCase(), k.jsonPath.split(".").at(-1)!.toLowerCase());
    if (k.cliFlag) names.push(k.cliFlag.toLowerCase());
    return names;
  }),
);

/** 统一万能粘贴输入分类器：识别 config.json / 启动命令 / 报错日志或指标 / 单个调优参数 */
export function classifyUniversalWorkbenchInput(rawText: string): UniversalInputClassification | null {
  const text = rawText.trim();
  if (!text) return null;

  // 1. HuggingFace config.json
  if (text.startsWith("{") && text.endsWith("}")) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      if (
        obj &&
        typeof obj === "object" &&
        !Array.isArray(obj) &&
        ("hidden_size" in obj || "num_hidden_layers" in obj || "model_type" in obj || "architectures" in obj)
      ) {
        return {
          kind: "config-json",
          targetTab: "calculator",
          badge: "HuggingFace config.json",
          summary: "已识别为模型结构配置 → 自动带入「① 算容量」计算卡数与显存",
        };
      }
    } catch {
      // Not valid JSON; continue classifying
    }
  }

  // 2. Hard Error Logs / Traceback / Ascend error codes / Prometheus /metrics
  const hasExplicitErrorOrMetrics =
    /\b(Traceback|RuntimeError|ValueError|AssertionError|ACL_ERROR|EI000\d|EZ\d{4}|EE\d{4}|5070\d{2}|HCCL_E_|SIGKILL|exitcode:\s*-?\d+|EngineCoreProc|Available KV cache memory|vllm:kv_cache_usage_perc|vllm:num_requests_waiting|vllm:num_preemptions)\b/i.test(
      text,
    ) || /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}.*\b(ERROR|CRITICAL)\b/m.test(text);

  if (hasExplicitErrorOrMetrics) {
    return {
      kind: "logs-or-metrics",
      targetTab: "troubleshoot",
      badge: "报错日志 / 指标",
      summary: "已识别为报错日志或 /metrics → 自动带入「③ 查故障」定位首错 Rank",
    };
  }

  // 3. vllm serve command / shell export script (checked before generic INFO timestamp logs)
  const looksLikeServeCmd =
    /\bvllm\s+serve\b|\bpython3?\s+-m\s+vllm\.entrypoints\b|--tensor-parallel-size|--additional-config|--compilation-config|--gpu-memory-utilization/i.test(
      text,
    ) ||
    (/^\s*export\s+[A-Z0-9_]+=/m.test(text) && text.includes("\n"));

  if (looksLikeServeCmd) {
    const serveMatches = text.match(/\bvllm\s+serve\b|\bpython3?\s+-m\s+vllm\.entrypoints\b/gi);
    const isPdPair =
      (serveMatches?.length ?? 0) >= 2 || (/kv_producer/i.test(text) && /kv_consumer/i.test(text));
    return {
      kind: "serve-command",
      targetTab: "doctor",
      badge: isPdPair ? "vllm serve P+D 双脚本" : "vllm serve 启动命令",
      summary: isPdPair
        ? "已识别为 P+D 双启动脚本 → 可直接进「② 配参与体检」联检，或点右侧「去 ① 算显存」做 PD 双池算账"
        : "已识别为启动命令 → 默认进「② 配参与体检」核验冲突，也可点右侧「去 ① 算显存」反算卡数",
    };
  }

  // 3b. Generic timestamped INFO/WARNING log lines (without vllm serve)
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}.*\b(WARNING|INFO)\b/m.test(text)) {
    return {
      kind: "logs-or-metrics",
      targetTab: "troubleshoot",
      badge: "运行日志",
      summary: "已识别为运行日志 → 自动带入「③ 查故障」分析启动或运行状态",
    };
  }

  // 4. Short parameter / env var lookup
  const singleToken =
    text
      .replace(/^export\s+/i, "")
      .split(/[=\s]/)[0]
      ?.trim() ?? "";
  if (
    text.length <= 96 &&
    !text.includes("\n") &&
    (KNOWN_KNOB_NAMES.has(singleToken.toLowerCase()) ||
      /^(VLLM_ASCEND_|HCCL_|ASCEND_|PYTORCH_NPU_|enable_|weight_nz|cudagraph)/i.test(singleToken))
  ) {
    return {
      kind: "knob-query",
      targetTab: "knobs",
      badge: "参数 / 环境变量名",
      summary: `已识别为调优参数「${singleToken}」→ 自动带入「② 调优开关」检索冲突`,
    };
  }

  // Default safe fallback: short single-line queries go to knob search; multi-line dumps go to troubleshoot
  if (!text.includes("\n") && text.length <= 48) {
    return {
      kind: "knob-query",
      targetTab: "knobs",
      badge: "调优关键词",
      summary: `按关键词检索 ${ASCEND_KNOB_CATALOG.length} 项调优开关与环境变量（可随时切到其他站）`,
    };
  }
  return {
    kind: "logs-or-metrics",
    targetTab: "troubleshoot",
    badge: "现场文本 / 日志",
    summary: "已按现场日志带入「③ 查故障」（若这是启动命令可一键切去 ② 体检）",
  };
}

/** 切站时无损携带共享环境与任意合法正整数并行拓扑（TP/PP/DP/EP） */
export function buildSharedTabParams(
  targetTab: WorkbenchRouteTab,
  env: SharedWorkbenchEnv,
): { params: Record<string, string>; unmappedNote: string | null } {
  const safeTp = parsePositiveTopologyInt(env.tpSize);
  const safePp = parsePositiveTopologyInt(env.ppSize);
  const safeDp = parsePositiveTopologyInt(env.dpSize);
  const safeEp = env.epSize !== null ? parsePositiveTopologyInt(env.epSize) : null;

  if (targetTab === "calculator") {
    const params: Record<string, string> = {
      card: env.cardId,
      preset: env.modelPresetId,
    };
    if (safeTp !== null) params.tp = String(safeTp);
    if (safePp !== null && safePp > 1) params.pp = String(safePp);
    if (safeDp !== null && safeDp > 1) params.dp = String(safeDp);
    if (safeEp !== null) params.ep = String(safeEp);
    return { params, unmappedNote: null };
  }
  if (targetTab === "doctor") {
    return {
      params: {
        hw: env.hardwareFamily,
        ver: env.version,
      },
      unmappedNote: null,
    };
  }
  if (targetTab === "knobs") {
    const params: Record<string, string> = {
      ver: env.version,
      soc: env.hardwareFamily,
      model: inferKnobModelKindFromPreset(env.modelPresetId),
    };
    if (safeTp !== null) params.tp = String(safeTp);
    if (safePp !== null && safePp > 1) params.pp = String(safePp);
    if (safeDp !== null && safeDp > 1) params.dp = String(safeDp);
    if (safeEp !== null) params.ep = String(safeEp);
    return { params, unmappedNote: null };
  }
  return { params: {}, unmappedNote: null };
}

export type SharedEnvChangeSource = "topbar" | "calculator" | "doctor" | "knobs" | "troubleshoot";

export interface SharedWorkbenchUserPatch {
  readonly seq: number;
  readonly source: SharedEnvChangeSource;
  readonly patch: Readonly<Partial<SharedWorkbenchEnv>>;
  readonly touchedKeys: ReadonlySet<keyof SharedWorkbenchEnv>;
}

interface WorkbenchEnvZustandState {
  env: SharedWorkbenchEnv;
  touchedKeys: ReadonlySet<keyof SharedWorkbenchEnv>;
  lastUserPatch: SharedWorkbenchUserPatch;
}

export interface SharedWorkbenchEnvStoreApi {
  readonly store: StoreApi<WorkbenchEnvZustandState>;
  getState: () => SharedWorkbenchEnv;
  getLastUserPatch: () => SharedWorkbenchUserPatch;
  subscribe: (listener: () => void) => () => void;
  update: (patch: Partial<SharedWorkbenchEnv>) => SharedWorkbenchEnv;
  applyUserEnvChange: (
    patch: Partial<SharedWorkbenchEnv>,
    source?: SharedEnvChangeSource,
  ) => SharedWorkbenchEnv;
  reset: () => void;
}

function sanitizeEnvPatch(
  prev: SharedWorkbenchEnv,
  patch: Partial<SharedWorkbenchEnv>,
): { next: SharedWorkbenchEnv; normalizedPatch: Partial<SharedWorkbenchEnv> } {
  let nextCardId = patch.cardId ?? prev.cardId;
  let nextFamily = patch.hardwareFamily ?? prev.hardwareFamily;
  if (patch.cardId && !patch.hardwareFamily) {
    nextFamily = cardIdToHardwareFamily(patch.cardId);
  } else if (patch.hardwareFamily && !patch.cardId && patch.hardwareFamily !== prev.hardwareFamily) {
    nextCardId = familyToDefaultCardId(patch.hardwareFamily);
  }

  const nextTp =
    patch.tpSize !== undefined ? (parsePositiveTopologyInt(patch.tpSize) ?? prev.tpSize) : prev.tpSize;
  const nextPp =
    patch.ppSize !== undefined ? (parsePositiveTopologyInt(patch.ppSize) ?? prev.ppSize) : prev.ppSize;
  const nextDp =
    patch.dpSize !== undefined ? (parsePositiveTopologyInt(patch.dpSize) ?? prev.dpSize) : prev.dpSize;
  const nextEp =
    patch.epSize === null
      ? null
      : patch.epSize !== undefined
        ? (parsePositiveTopologyInt(patch.epSize) ?? prev.epSize)
        : prev.epSize;

  const normalizedPatch: Partial<SharedWorkbenchEnv> = {
    ...patch,
    ...(patch.cardId || patch.hardwareFamily ? { cardId: nextCardId, hardwareFamily: nextFamily } : {}),
    ...(patch.tpSize !== undefined ? { tpSize: nextTp } : {}),
    ...(patch.ppSize !== undefined ? { ppSize: nextPp } : {}),
    ...(patch.dpSize !== undefined ? { dpSize: nextDp } : {}),
    ...(patch.epSize !== undefined ? { epSize: nextEp } : {}),
  };

  const next: SharedWorkbenchEnv = {
    ...prev,
    ...normalizedPatch,
    cardId: nextCardId,
    hardwareFamily: nextFamily,
    tpSize: nextTp,
    ppSize: nextPp,
    dpSize: nextDp,
    epSize: nextEp,
  };
  return { next, normalizedPatch };
}

export function createSharedWorkbenchEnvStore(): SharedWorkbenchEnvStoreApi {
  const initialState = (): WorkbenchEnvZustandState => ({
    env: { ...DEFAULT_SHARED_ENV },
    touchedKeys: new Set<keyof SharedWorkbenchEnv>(),
    lastUserPatch: {
      seq: 0,
      source: "topbar",
      patch: {},
      touchedKeys: new Set<keyof SharedWorkbenchEnv>(),
    },
  });

  const store = createStore<WorkbenchEnvZustandState>(initialState);

  const applyPatchInternal = (
    patch: Partial<SharedWorkbenchEnv>,
    isUserEdit: boolean,
    source: SharedEnvChangeSource = "topbar",
  ): SharedWorkbenchEnv => {
    const current = store.getState();
    const prev = current.env;
    const { next, normalizedPatch } = sanitizeEnvPatch(prev, patch);
    const envFieldsChanged =
      next.cardId !== prev.cardId ||
      next.hardwareFamily !== prev.hardwareFamily ||
      next.version !== prev.version ||
      next.modelPresetId !== prev.modelPresetId;
    const topologyChanged =
      next.tpSize !== prev.tpSize ||
      next.ppSize !== prev.ppSize ||
      next.dpSize !== prev.dpSize ||
      next.epSize !== prev.epSize;
    const changed =
      envFieldsChanged ||
      topologyChanged ||
      next.lastCommandText !== prev.lastCommandText ||
      next.lastCommandSource !== prev.lastCommandSource;

    if (!changed && !(isUserEdit && source === "topbar")) {
      return prev;
    }

    if (isUserEdit && (source === "topbar" || envFieldsChanged || topologyChanged)) {
      const nextTouched = new Set(current.touchedKeys);
      for (const key of Object.keys(normalizedPatch) as Array<keyof SharedWorkbenchEnv>) {
        if (normalizedPatch[key] !== undefined) nextTouched.add(key);
      }
      store.setState({
        env: next,
        touchedKeys: nextTouched,
        lastUserPatch: {
          seq: current.lastUserPatch.seq + 1,
          source,
          patch: normalizedPatch,
          touchedKeys: new Set(nextTouched),
        },
      });
    } else {
      store.setState({ env: next });
    }
    return store.getState().env;
  };

  return {
    store,
    getState: (): SharedWorkbenchEnv => store.getState().env,
    getLastUserPatch: (): SharedWorkbenchUserPatch => store.getState().lastUserPatch,
    subscribe: (listener: () => void) => store.subscribe(() => listener()),
    /** Passive URL/metadata mirror into the shared env bar without triggering cross-view overwrite */
    update(patch: Partial<SharedWorkbenchEnv>): SharedWorkbenchEnv {
      return applyPatchInternal(patch, false, "topbar");
    },
    /** Explicit user edit from topbar or inside a station — propagates non-destructively across stations */
    applyUserEnvChange(
      patch: Partial<SharedWorkbenchEnv>,
      source: SharedEnvChangeSource = "topbar",
    ): SharedWorkbenchEnv {
      return applyPatchInternal(patch, true, source);
    },
    reset(): void {
      store.setState(initialState(), true);
    },
  };
}

export const sharedWorkbenchEnvStore = createSharedWorkbenchEnvStore();

export function useSharedWorkbenchEnv(): SharedWorkbenchEnv {
  return useSyncExternalStore(
    sharedWorkbenchEnvStore.subscribe,
    sharedWorkbenchEnvStore.getState,
    sharedWorkbenchEnvStore.getState,
  );
}
