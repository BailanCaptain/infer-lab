import { useSyncExternalStore } from "react";
import { parseVllmServeCommand } from "../../sim/doctor/cliParser";
import { ASCEND_KNOB_CATALOG, type KnobSandboxContext, type KnobVersionTarget } from "../../sim/knobs";
import type { AscendCalcCardId } from "../../sim/modelspec/deployCalculator";
import {
  type AscendFamily,
  type AscendTargetVersion,
  isAscendTargetVersion,
  type RuleVersion,
} from "../../sim/rules";
import { cardIdToHardwareFamily } from "./workbenchHandoff";

export type WorkbenchRouteTab = "calculator" | "doctor" | "knobs" | "troubleshoot" | "wargame" | "aicore";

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
  lastCommandText: string;
  lastCommandSource: string;
}

const DEFAULT_SHARED_ENV: SharedWorkbenchEnv = {
  cardId: "a2-64g",
  hardwareFamily: "A2",
  version: "v0.30.0",
  modelPresetId: "qwen3-8b",
  tpSize: 1,
  lastCommandText: "",
  lastCommandSource: "",
};

const FAMILY_TO_DEFAULT_CARD: Readonly<Record<AscendFamily, AscendCalcCardId>> = {
  A2: "a2-64g",
  A3: "a3-die64g",
  "310P": "310p-24g",
  A5: "950dt-128g",
};

const VALID_KNOB_TP = new Set<KnobSandboxContext["tpSize"]>([1, 2, 4, 8, 16]);
const VALID_KNOB_DP = new Set<KnobSandboxContext["dpSize"]>([1, 2, 4, 8]);
const VALID_KNOB_PP = new Set<NonNullable<KnobSandboxContext["ppSize"]>>([1, 2, 4]);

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
 * 从真实 vllm serve 命令反向推导 KnobSandboxContext，只映射能从命令确定解析出的维度；
 * 超出旋钮沙盘离散枚举范围的值（如 TP=6 / PP=8 / FULL）明确记录到 unmappedNotes，不静默回落。
 */
export function deriveKnobContextFromCommand(
  commandText: string,
  baseContext: KnobSandboxContext = BASELINE_KNOB_CONTEXT,
): CommandDerivedKnobResult {
  const trimmed = normalizeUniversalServeCommand(commandText);
  if (!trimmed) {
    return { context: baseContext, derivedLabels: [], unmappedNotes: [], matchedModel: null };
  }
  const parsed = parseVllmServeCommand(trimmed);
  const c = parsed.couplingInput;
  const derivedLabels: string[] = [];
  const unmappedNotes: string[] = [];

  let tpSize = baseContext.tpSize;
  if (c.tpSize !== undefined) {
    if (VALID_KNOB_TP.has(c.tpSize as KnobSandboxContext["tpSize"])) {
      tpSize = c.tpSize as KnobSandboxContext["tpSize"];
      derivedLabels.push(`TP=${tpSize}`);
    } else {
      unmappedNotes.push(`命令为 TP=${c.tpSize}（旋钮引擎仅支持 1/2/4/8/16，暂保留 TP=${tpSize}）`);
    }
  }

  let dpSize = baseContext.dpSize;
  if (c.dpSize !== undefined) {
    if (VALID_KNOB_DP.has(c.dpSize as KnobSandboxContext["dpSize"])) {
      dpSize = c.dpSize as KnobSandboxContext["dpSize"];
      derivedLabels.push(`DP=${dpSize}`);
    } else {
      unmappedNotes.push(`命令为 DP=${c.dpSize}（旋钮引擎仅支持 1/2/4/8，暂保留 DP=${dpSize}）`);
    }
  }

  let ppSize: NonNullable<KnobSandboxContext["ppSize"]> = baseContext.ppSize ?? 1;
  if (c.ppSize !== undefined) {
    if (VALID_KNOB_PP.has(c.ppSize as NonNullable<KnobSandboxContext["ppSize"]>)) {
      ppSize = c.ppSize as NonNullable<KnobSandboxContext["ppSize"]>;
      derivedLabels.push(`PP=${ppSize}`);
    } else {
      unmappedNotes.push(`命令为 PP=${c.ppSize}（旋钮引擎仅支持 1/2/4，暂保留 PP=${ppSize}）`);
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

  const nextContext: KnobSandboxContext = {
    ...baseContext,
    modelKind,
    graphMode,
    tpSize,
    dpSize,
    ppSize,
    epEnabled,
    sleepMode,
    rforkEnabled,
    loraEnabled,
    pdRole,
  };

  return { context: nextContext, derivedLabels, unmappedNotes, matchedModel: parsed.model };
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

/** 切站时携带共享环境参数，同时返回无法精确映射的诚实说明 */
export function buildSharedTabParams(
  targetTab: WorkbenchRouteTab,
  env: SharedWorkbenchEnv,
): { params: Record<string, string>; unmappedNote: string | null } {
  if (targetTab === "calculator") {
    const params: Record<string, string> = {
      card: env.cardId,
      preset: env.modelPresetId,
    };
    if (env.tpSize >= 1 && env.tpSize <= 64) {
      params.tp = String(env.tpSize);
    }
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
    let unmappedNote: string | null = null;
    if (VALID_KNOB_TP.has(env.tpSize as KnobSandboxContext["tpSize"])) {
      params.tp = String(env.tpSize);
    } else if (env.tpSize > 1) {
      unmappedNote = `当前 TP=${env.tpSize} 不在旋钮枚举（1/2/4/8/16）中，已保留原 TP 并提示核对`;
    }
    return { params, unmappedNote };
  }
  return { params: {}, unmappedNote: null };
}

export type SharedEnvChangeSource = "topbar" | "calculator" | "doctor" | "knobs";

export interface SharedWorkbenchUserPatch {
  readonly seq: number;
  readonly source: SharedEnvChangeSource;
  readonly patch: Readonly<Partial<SharedWorkbenchEnv>>;
  readonly touchedKeys: ReadonlySet<keyof SharedWorkbenchEnv>;
}

export function createSharedWorkbenchEnvStore() {
  let state: SharedWorkbenchEnv = { ...DEFAULT_SHARED_ENV };
  const touchedKeys = new Set<keyof SharedWorkbenchEnv>();
  let lastUserPatch: SharedWorkbenchUserPatch = {
    seq: 0,
    source: "topbar",
    patch: {},
    touchedKeys: new Set(),
  };
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const l of listeners) l();
  };

  const applyPatchInternal = (
    patch: Partial<SharedWorkbenchEnv>,
    isUserEdit: boolean,
    source: SharedEnvChangeSource = "topbar",
  ): SharedWorkbenchEnv => {
    let nextCardId = patch.cardId ?? state.cardId;
    let nextFamily = patch.hardwareFamily ?? state.hardwareFamily;
    if (patch.cardId && !patch.hardwareFamily) {
      nextFamily = cardIdToHardwareFamily(patch.cardId);
    } else if (patch.hardwareFamily && !patch.cardId && patch.hardwareFamily !== state.hardwareFamily) {
      nextCardId = familyToDefaultCardId(patch.hardwareFamily);
    }
    const next: SharedWorkbenchEnv = {
      ...state,
      ...patch,
      cardId: nextCardId,
      hardwareFamily: nextFamily,
    };
    const envFieldsChanged =
      next.cardId !== state.cardId ||
      next.hardwareFamily !== state.hardwareFamily ||
      next.version !== state.version ||
      next.modelPresetId !== state.modelPresetId;
    const changed =
      envFieldsChanged ||
      next.tpSize !== state.tpSize ||
      next.lastCommandText !== state.lastCommandText ||
      next.lastCommandSource !== state.lastCommandSource;

    if (!changed && !(isUserEdit && source === "topbar")) {
      return state;
    }
    state = next;
    if (isUserEdit && (source === "topbar" || envFieldsChanged)) {
      const effectivePatch: Partial<SharedWorkbenchEnv> = {
        ...patch,
        ...(patch.cardId ? { cardId: nextCardId, hardwareFamily: nextFamily } : {}),
        ...(patch.hardwareFamily ? { cardId: nextCardId, hardwareFamily: nextFamily } : {}),
      };
      for (const key of Object.keys(effectivePatch) as Array<keyof SharedWorkbenchEnv>) {
        if (effectivePatch[key] !== undefined) touchedKeys.add(key);
      }
      lastUserPatch = {
        seq: lastUserPatch.seq + 1,
        source,
        patch: effectivePatch,
        touchedKeys: new Set(touchedKeys),
      };
    }
    emit();
    return state;
  };

  return {
    getState: (): SharedWorkbenchEnv => state,
    getLastUserPatch: (): SharedWorkbenchUserPatch => lastUserPatch,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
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
      state = { ...DEFAULT_SHARED_ENV };
      touchedKeys.clear();
      lastUserPatch = { seq: 0, source: "topbar", patch: {}, touchedKeys: new Set() };
      emit();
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

export function toKnobVersion(ver: RuleVersion): KnobVersionTarget {
  return isAscendTargetVersion(ver) ? ver : "v0.30.0";
}
