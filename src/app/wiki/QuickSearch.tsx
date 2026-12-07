import { Search } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { retrieve } from "../../content/wiki/index";
import type { Hit, RetrieveOptions } from "../../content/wiki/retrieve";
import type { RegistryEntry } from "../../content/wiki/schema";
import { applyTheme, getTheme, type ThemeMode, toggleTheme } from "../../design/theme";
import {
  buildHardwareDeployHrefFromCommand,
  matchDeployPresetModelKey,
} from "../model/hardwareDeployOverlay";
import {
  buildDoctorShareLink,
  sanitizeDiagnosticText,
  workbenchHandoffStore,
} from "../tools/workbenchHandoff";

const TYPE_LABEL: Record<string, string> = {
  concept: "概念",
  feature: "特性",
  param: "参数",
  source: "来源",
  pr: "PR",
  tool: "工具",
  "3d": "3D",
  cmd: "指令",
};

export type QuickSearchStatus = "idle" | "loading" | "ready" | "error";

export type QuickSearchCommandAction = {
  readonly kind: "theme";
  readonly mode: "toggle" | ThemeMode;
};

export interface OmniboxIntentCard {
  readonly id: string;
  readonly kind: "doctor" | "troubleshoot";
  readonly badge: string;
  readonly title: string;
  readonly summary: string;
  readonly route: string;
  readonly handoffLogText?: string | undefined;
}

export interface QuickSearchItem {
  id: string;
  title: string;
  type: string;
  typeLabel: string;
  summary: string;
  evidence: string;
  how: Hit["how"];
  route?: string | undefined;
  commandAction?: QuickSearchCommandAction | undefined;
}

export interface QuickSearchState {
  open: boolean;
  query: string;
  status: QuickSearchStatus;
  items: QuickSearchItem[];
  selectedIndex: number;
  error: string;
}

export interface QuickSearchKeyInput {
  key: string;
  isComposing?: boolean;
  keyCode?: number;
  preventDefault: () => void;
}

export interface QuickSearchDeps {
  search: (query: string, opts?: RetrieveOptions) => Promise<Hit[]>;
  getPages: () => readonly Pick<RegistryEntry, "id" | "type">[];
  onNavigate: (id: string) => void;
  onApplyTheme?: (mode: "toggle" | ThemeMode) => void;
  onRestoreFocus?: () => void;
  limit?: number;
}

export const OPEN_QUICK_SEARCH_EVENT = "wiki:open-quick-search";

export interface OpenQuickSearchDetail {
  query?: string | undefined;
  origin?: HTMLElement | null | undefined;
}

export function requestOpenQuickSearch(detail: OpenQuickSearchDetail = {}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<OpenQuickSearchDetail>(OPEN_QUICK_SEARCH_EVENT, { detail }));
}

export function isQuickSearchShortcut(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): boolean {
  return (
    (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k"
  );
}

const MODAL_TABBABLE_SELECTOR =
  'input:not([disabled]), button:not([disabled]):not([tabindex="-1"]), [href], [tabindex]:not([tabindex="-1"])';

export function getModalTabbableElements(container: ParentNode | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(MODAL_TABBABLE_SELECTOR));
}

export function nextModalFocusIndex(count: number, activeIndex: number, shiftKey: boolean): number {
  if (count <= 0) return -1;
  if (activeIndex < 0 || activeIndex >= count) {
    return shiftKey ? count - 1 : 0;
  }
  return shiftKey ? (activeIndex - 1 + count) % count : (activeIndex + 1) % count;
}

export interface ModalDialogKeyInput {
  key: string;
  shiftKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  focusableCount: number;
  activeFocusIndex: number;
  preventDefault: () => void;
  focusAt: (index: number) => void;
  onClose: () => void;
}

export function handleModalDialogKeyDown(event: ModalDialogKeyInput): boolean {
  if (event.isComposing || event.keyCode === 229) return false;
  if (event.key === "Escape") {
    event.preventDefault();
    event.onClose();
    return true;
  }
  if (event.key === "Tab") {
    const nextIdx = nextModalFocusIndex(
      event.focusableCount,
      event.activeFocusIndex,
      Boolean(event.shiftKey),
    );
    if (nextIdx >= 0) {
      event.preventDefault();
      event.focusAt(nextIdx);
      return true;
    }
    return false;
  }
  return false;
}

function makeActionItem(
  id: string,
  kind: "tool" | "3d",
  title: string,
  summary: string,
  route: string,
): QuickSearchItem {
  return {
    id,
    title,
    type: kind,
    typeLabel: kind === "3d" ? "3D" : "工具",
    summary,
    evidence: "",
    how: "exact",
    route,
  };
}

function stripHashPrefix(href: string | null): string | null {
  if (!href) return null;
  return href.startsWith("#") ? href.slice(1) : href;
}

interface OmniboxCommandSpec {
  readonly id: string;
  readonly keywords: readonly string[];
  readonly title: string;
  readonly summary: string;
  readonly route?: string | undefined;
  readonly commandAction?: QuickSearchCommandAction | undefined;
}

const OMNIBOX_COMMANDS: readonly OmniboxCommandSpec[] = [
  {
    id: "cmd:theme-toggle",
    keywords: ["theme", "toggle", "主题", "昼夜", "dark", "light"],
    title: "> theme — 切换主题（暖宣纸昼 Porcelain ↔ 玄武岩夜 Basalt）",
    summary: "一键在暖宣纸昼与玄武岩夜双极主题之间切换并持久化偏好",
    commandAction: { kind: "theme", mode: "toggle" },
  },
  {
    id: "cmd:theme-basalt",
    keywords: ["basalt", "theme basalt", "dark", "night", "玄武岩", "夜间", "暗色"],
    title: "> basalt — 切换至玄武岩夜（Basalt 暗色主题）",
    summary: "启用低眩光深暖玄武岩夜间双极主题",
    commandAction: { kind: "theme", mode: "basalt" },
  },
  {
    id: "cmd:theme-porcelain",
    keywords: ["porcelain", "theme porcelain", "light", "day", "暖宣纸", "昼", "浅色"],
    title: "> porcelain — 切换至暖宣纸昼（Porcelain 浅色主题）",
    summary: "启用暖宣纸纸面日间双极主题",
    commandAction: { kind: "theme", mode: "porcelain" },
  },
  {
    id: "cmd:tools",
    keywords: ["tools", "workbench", "工作台", "工具"],
    title: "> tools — 打开工程工作台",
    summary: "进入算容量、配置体检、调优开关雷达与故障排查全站工程台",
    route: "/tools",
  },
  {
    id: "cmd:doctor",
    keywords: ["doctor", "config", "体检", "配置体检"],
    title: "> doctor — 配置体检 Config Doctor",
    summary: "静态校验 vllm serve 命令参数冲突、静默改写与 P/D 联检",
    route: "/tools?tab=doctor",
  },
  {
    id: "cmd:calc",
    keywords: ["calc", "calculator", "算账", "算容量", "显存"],
    title: "> calc — 部署算账台 Deploy Calculator",
    summary: "7 级冷启动显存账目、并发容量与 Roofline 算力瓶颈推演",
    route: "/tools?tab=calculator",
  },
  {
    id: "cmd:radar",
    keywords: ["radar", "knobs", "开关", "雷达", "调优"],
    title: "> radar — 调优开关雷达 Ascend Knob Radar",
    summary: "按吞吐 / 延迟 / 显存目标筛选 vLLM-Ascend 核心开关与联动风险",
    route: "/tools?tab=knobs",
  },
  {
    id: "cmd:troubleshoot",
    keywords: ["troubleshoot", "logs", "timeline", "排障", "示波器", "故障"],
    title: "> troubleshoot — 排障示波器 Troubleshoot Workbench",
    summary: "粘贴多卡日志定位真实首错 Rank、剥离连坐超时与时序回放",
    route: "/tools?tab=troubleshoot",
  },
  {
    id: "cmd:wargame",
    keywords: ["wargame", "incident", "闯关", "实战"],
    title: "> wargame — 故障实战通关场 Incident WarGame",
    summary: "8 关真实故障场景防逃课判卷与源码锚点复盘",
    route: "/tools?tab=wargame",
  },
];

export function isOmniboxCommandQuery(rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  return trimmed.startsWith(">") || trimmed.startsWith("＞");
}

export function matchQuickSearchCommands(rawQuery: string): QuickSearchItem[] {
  if (!isOmniboxCommandQuery(rawQuery)) return [];
  const body = rawQuery.trim().slice(1).trim().toLowerCase();
  const matched = !body
    ? OMNIBOX_COMMANDS
    : OMNIBOX_COMMANDS.map((spec, idx) => {
        const hay = `${spec.title} ${spec.summary} ${spec.keywords.join(" ")}`.toLowerCase();
        const tokens = body.split(/\s+/);
        if (!tokens.every((tok) => hay.includes(tok))) return null;
        let rank = 3;
        if (spec.keywords.some((k) => k.toLowerCase() === body)) rank = 0;
        else if (spec.keywords.some((k) => k.toLowerCase().startsWith(body))) rank = 1;
        else if (spec.keywords.some((k) => k.toLowerCase().includes(body))) rank = 2;
        return { spec, rank, idx };
      })
        .filter((x): x is { spec: OmniboxCommandSpec; rank: number; idx: number } => x !== null)
        .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
        .map((x) => x.spec);
  const activeTheme = getTheme();
  return matched.map((spec) => {
    const isCurrentTheme =
      spec.commandAction?.kind === "theme" && spec.commandAction.mode !== "toggle"
        ? spec.commandAction.mode === activeTheme
        : false;
    return {
      id: spec.id,
      title: spec.title,
      type: "cmd",
      typeLabel: TYPE_LABEL.cmd ?? "指令",
      summary: isCurrentTheme ? `${spec.summary}（当前已启用）` : spec.summary,
      evidence: "",
      how: "exact",
      route: spec.route,
      commandAction: spec.commandAction,
    };
  });
}

export function detectOmniboxIntent(rawQuery: string): OmniboxIntentCard | null {
  const q = rawQuery.trim();
  if (!q || isOmniboxCommandQuery(q)) return null;

  const hasHardErrorSignal =
    /\b(?:ei0002|ei0006|ei0004|ei0009|ej0001|507015)\b|traceback\s*\(most recent call last\)|\btraceback\b|runtimeerror|outofmemoryerror|notify\s+wait\s+execute\s+timeout/i.test(
      q,
    );
  const hasHcclSignal = /(?:^|[^a-z0-9])hccl(?:$|[^a-z0-9_]|_)/i.test(q);
  const hasCliSignal =
    /\bvllm\s+serve\b|(?:--)?tensor[-_]parallel[-_]size\b|^(?:-tp|--tp)(?:\s|=|:|$)|--gpu-memory-utilization\b|--max-model-len\b|--max-num-batched-tokens\b|--enable-expert-parallel\b/i.test(
      q,
    );

  if (hasHardErrorSignal || (!hasCliSignal && hasHcclSignal)) {
    const { sanitized } = sanitizeDiagnosticText(q);
    const isPastedSnippet =
      sanitized.includes("\n") ||
      /traceback|runtimeerror|error|exception|rank\s*\d/i.test(sanitized) ||
      sanitized.length >= 24;
    const fixtureRoute = /\b(?:ei0002|ei0006|507015)\b/i.test(q)
      ? "/tools?tab=troubleshoot&fixture=multi-rank-hccl-rank3-fault"
      : hasHcclSignal
        ? "/tools?tab=troubleshoot&fixture=pure-hccl-timeout-no-primary"
        : "/tools?tab=troubleshoot";
    return {
      id: "intent:troubleshoot",
      kind: "troubleshoot",
      badge: "报错特征识别",
      title: "送入排障示波器 →",
      summary: isPastedSnippet
        ? "自动脱敏并载入报错上下文，剥离连坐超时、定位真实首错 Rank"
        : "命中昇腾报错 / 集合通信特征，打开排障示波器对照首错根因",
      route: isPastedSnippet ? "/tools?tab=troubleshoot" : fixtureRoute,
      handoffLogText: isPastedSnippet ? sanitized : undefined,
    };
  }

  if (hasCliSignal) {
    const isBareKeyword = /^vllm\s+serve$/i.test(q);
    const { sanitized } = sanitizeDiagnosticText(q);
    let doctorRoute = "/tools?tab=doctor";
    if (!isBareKeyword) {
      const cmdForDoctor = /\bvllm\s+serve\b/i.test(sanitized)
        ? sanitized
        : `vllm serve Qwen/Qwen3-32B ${sanitized.startsWith("-") ? sanitized : `--${sanitized}`}`;
      const shareRes = buildDoctorShareLink({
        topology: "single",
        hardwareFamily: "A2",
        version: "v0.30.0",
        modelHint: "auto",
        commandText: cmdForDoctor,
      });
      if (shareRes.ok) {
        doctorRoute = `/tools?${shareRes.params.toString()}`;
      }
    }
    return {
      id: "intent:doctor",
      kind: "doctor",
      badge: "启动参数识别",
      title: "送入配置体检 Config Doctor →",
      summary: "自动脱敏密钥与 IP，静态检查 TP/PP/EP 冲突、静默失效参数与推荐处方 Diff",
      route: doctorRoute,
    };
  }

  return null;
}

/**
 * 针对明确的报错特征码、核心 CLI 参数或预设模型名生成最多 2 条具名直达项（`工具` / `3D`）。
 * 仅作为列表候选项供用户按 Enter 或点击跳转，绝不自动重定向。
 */
export function matchQuickSearchActionItems(rawQuery: string): QuickSearchItem[] {
  const q = rawQuery.trim();
  if (!q) return [];
  const actions: QuickSearchItem[] = [];

  // 1. vllm serve 命令或关键字（严格先经 sanitizeDiagnosticText 脱敏，绝不将密钥/Token/IP 编入 URL）
  if (/\bvllm\s+serve\b/i.test(q)) {
    const isBareKeyword = /^vllm\s+serve$/i.test(q);
    if (isBareKeyword) {
      actions.push(
        makeActionItem(
          "action:doctor-vllm-serve",
          "tool",
          "打开配置体检台：检查 vllm serve 启动参数与耦合陷阱",
          "粘贴完整启动命令即可校验 TP/PP/EP 整除、量化精度与版本兼容",
          "/tools?tab=doctor",
        ),
      );
    } else {
      const { sanitized } = sanitizeDiagnosticText(q);
      const shareRes = buildDoctorShareLink({
        topology: "single",
        hardwareFamily: "A2",
        version: "v0.30.0",
        modelHint: "auto",
        commandText: sanitized,
      });
      const doctorRoute = shareRes.ok ? `/tools?${shareRes.params.toString()}` : "/tools?tab=doctor";
      actions.push(
        makeActionItem(
          "action:doctor-check-cmd",
          "tool",
          "送去配置体检台：体检这条 vllm serve 命令",
          "自动脱敏并带入当前命令，静态检查参数冲突、静默反量化与通信域隐患",
          doctorRoute,
        ),
      );
      const hwHref = stripHashPrefix(buildHardwareDeployHrefFromCommand(sanitized, { hardwareFamily: "A2" }));
      if (hwHref) {
        actions.push(
          makeActionItem(
            "action:hw3d-cmd",
            "3d",
            "在 3D 整机中透视此命令分片（Atlas A2 64G 参考）",
            "按命令中的模型与 TP/PP/DP/EP 展开单卡权重、KV 池与通信角色",
            hwHref,
          ),
        );
      }
    }
    return actions.slice(0, 2);
  }

  // 2. 明确报错特征码（507015 / EI0006 / HCCL / OOM / ACLGraph）
  if (/\b507015\b/i.test(q)) {
    actions.push(
      makeActionItem(
        "action:troubleshoot-507015",
        "tool",
        "故障排查工作台：定位 507015 / Runtime 算子异常首错卡",
        "按多卡时间戳还原真实首错 Rank，剥离次生连坐超时",
        "/tools?tab=troubleshoot&fixture=multi-rank-hccl-rank3-fault",
      ),
    );
  }
  if (/\bei0006\b|notify\s+wait\s+execute\s+timeout/i.test(q)) {
    actions.push(
      makeActionItem(
        "action:troubleshoot-ei0006",
        "tool",
        "故障排查工作台：甄别多卡 EI0006 超时假象与真凶 Rank",
        "自动比对各卡报错时间线，防止误把等待超时的从属卡当成根因",
        "/tools?tab=troubleshoot&fixture=multi-rank-hccl-rank3-fault",
      ),
    );
  }
  if (/\bei0002\b/i.test(q) && actions.length < 2) {
    actions.push(
      makeActionItem(
        "action:troubleshoot-ei0002",
        "tool",
        "排障示波器：诊断 EI0002 集合通信建链 / P2P 超时",
        "定位多卡建链超时、IP/端口不通或 Ranktable 初始化阻断",
        "/tools?tab=troubleshoot&fixture=multi-rank-hccl-rank3-fault",
      ),
    );
  }
  if (/\btraceback\b/i.test(q) && actions.length < 2) {
    actions.push(
      makeActionItem(
        "action:troubleshoot-traceback",
        "tool",
        "排障示波器：解析 Python Traceback 与昇腾算子栈帧",
        "自动脱敏凭据并提取首错 Rank、底层错误码与最小收敛处方",
        "/tools?tab=troubleshoot",
      ),
    );
  }
  if (/(?:^|[^a-z0-9])hccl(?:$|[^a-z0-9_]|_)/i.test(q) && actions.length < 2) {
    actions.push(
      makeActionItem(
        "action:troubleshoot-hccl",
        "tool",
        "故障排查工作台：诊断 HCCL 集合通信超时与通信域显存",
        "排查 EI0006 等待超时、跨机 RoCE 与通信域缓冲开销",
        "/tools?tab=troubleshoot&fixture=pure-hccl-timeout-no-primary",
      ),
      makeActionItem(
        "action:hw3d-hccl",
        "3d",
        "3D 硬件探索：查看昇腾机内 HCCS / 灵衢互联结构",
        "对照 Atlas 800T A2 / 800I A3 物理模组与集合通信分组",
        "/hardware?vendor=ascend&model=atlas-800t-a2&level=2",
      ),
    );
  }
  if (/(?:^|[^a-z0-9])oom(?:$|[^a-z0-9])|out\s+of\s+memory|outofmemoryerror/i.test(q) && actions.length < 2) {
    actions.push(
      makeActionItem(
        "action:troubleshoot-oom",
        "tool",
        "故障排查工作台：拆解权重期 / KV 期 / 录图期 NPU OOM",
        "区分冷启动权重溢出与 1−u 图捕获余量耗尽，给出直接收敛参数",
        "/tools?tab=troubleshoot&fixture=real-910b3-u090-aclgraph-oom",
      ),
      makeActionItem(
        "action:calc-oom",
        "tool",
        "部署算账台：核算权重、KV 池与 1−u 余量防 OOM",
        "调整 TP 档位、量化精度与 gpu_memory_utilization 观察显存水位",
        "/tools?tab=calculator",
      ),
    );
  }
  if (/\b(?:aclgraph|npugraph(?:_ex)?|capture_model)\b/i.test(q) && actions.length < 2) {
    actions.push(
      makeActionItem(
        "action:troubleshoot-aclgraph",
        "tool",
        "故障排查工作台：诊断 ACLGraph 图捕获冲突与余量溢出",
        "定位 capture_model 阶段显存穿透或 FA3 + FULL_DECODE_ONLY 互斥报错",
        "/tools?tab=troubleshoot&fixture=post-kv-aclgraph-oom",
      ),
    );
  }
  if (actions.length > 0) return actions.slice(0, 2);

  // 3. 核心 CLI 参数（--gpu-memory-utilization / --tensor-parallel-size / --max-num-batched-tokens）
  if (/(?:--)?gpu[-_]memory[-_]utilization\b/i.test(q)) {
    return [
      makeActionItem(
        "action:calc-gmu",
        "tool",
        "部署算账台：试算 gpu_memory_utilization (u) 与 1−u 余量",
        "直观查看调高 u 扩增 KV 池与挤占 ACLGraph 图捕获余量的跷跷板边界",
        "/tools?tab=calculator",
      ),
    ];
  }
  if (
    /(?:--)?tensor[-_]parallel[-_]size(?:\b|(?=[？?，,；;。！!]))|^(?:-tp|--tp)(?:$|\s|=|:|[？?，,；;。！!])/i.test(
      q,
    )
  ) {
    const isShortTpFlag = /^(?:-tp|--tp)(?:$|\s|=|:|[？?，,；;。！!])/i.test(q);
    const danglingBoundSep = /(?:(?:--)?tensor[-_]parallel[-_]size|^(?:-tp|--tp))\s*[=:]\s*$/i.test(q);
    const explicitArgMatch =
      /(?:(?:--)?tensor[-_]parallel[-_]size|^(?:-tp|--tp))(\s*=\s*|\s*:\s*|\s+)([^\s]+)/i.exec(q);
    const sep = explicitArgMatch?.[1] ?? "";
    const hasBoundSep = danglingBoundSep || /[=:]/.test(sep);
    const rawToken = explicitArgMatch?.[2] ?? "";
    const cleanedNumericMatch = /^(\d+)[?,;!？，；。！]*$/.exec(rawToken);
    const rawExplicitVal = cleanedNumericMatch ? cleanedNumericMatch[1]! : rawToken;
    const isNaturalQuestionSuffix =
      !isShortTpFlag &&
      !hasBoundSep &&
      /^(?:[?？]+$|(?:是|怎么|如何|什么|为什么|作用|含义|意思|默认(?!\d)))/.test(rawToken);
    const hasExplicitVal = hasBoundSep || (rawToken.length > 0 && !isNaturalQuestionSuffix);
    const parsedTp =
      hasExplicitVal && /^\d+$/.test(rawExplicitVal) ? Number.parseInt(rawExplicitVal, 10) : undefined;
    if (
      hasExplicitVal &&
      (parsedTp === undefined || !Number.isSafeInteger(parsedTp) || parsedTp < 1 || parsedTp > 64)
    ) {
      const { sanitized } = sanitizeDiagnosticText(q);
      const cmdForDoctor = /\bvllm\s+serve\b/i.test(sanitized)
        ? sanitized
        : `vllm serve Qwen/Qwen3-32B ${sanitized.startsWith("-") ? sanitized : `--${sanitized}`}`;
      const shareRes = buildDoctorShareLink({
        topology: "single",
        hardwareFamily: "A2",
        version: "v0.30.0",
        modelHint: "auto",
        commandText: cmdForDoctor,
      });
      const doctorRoute = shareRes.ok ? `/tools?${shareRes.params.toString()}` : "/tools?tab=doctor";
      return [
        makeActionItem(
          "action:doctor-check-cmd",
          "tool",
          "送去配置体检台：诊断 TP 张量并行度参数越界或格式异常",
          "显式指定的 TP 参数超出 1..64 合法整数范围，不在算账台或 3D 视图中静默改写为默认档位",
          doctorRoute,
        ),
      ];
    }
    const tpSize = parsedTp ?? 4;
    const hwCardId = tpSize > 8 ? "a3-die64g" : "a2-64g";
    const hwTitleHost = tpSize > 8 ? "Atlas A3 16-Die" : "Atlas 800T A2 整机";
    return [
      makeActionItem(
        "action:calc-tp",
        "tool",
        `部署算账台：对比 TP=${tpSize} 张量并行档位显存与吞吐`,
        "核算 QKV/MLP 列切行切、KV 头复制阈值与 HCCL All-Reduce 域开销",
        `/tools?tab=calculator&tp=${tpSize}`,
      ),
      makeActionItem(
        "action:hw3d-tp",
        "3d",
        `3D 硬件透视：查看 TP=${tpSize} 多卡权重与 KV 头切分`,
        `在 ${hwTitleHost}上点选任一 Rank 查看单卡分片卡`,
        stripHashPrefix(
          buildHardwareDeployHrefFromCommand(`vllm serve Qwen/Qwen3-32B -tp ${tpSize}`, {
            cardId: hwCardId,
            allowBlocked: true,
          }),
        ) ?? `/hardware?vendor=ascend&model=${tpSize > 8 ? "atlas-800i-a3" : "atlas-800t-a2"}&level=2`,
      ),
    ];
  }
  if (/(?:--)?max[-_]num[-_]batched[-_]tokens\b/i.test(q)) {
    return [
      makeActionItem(
        "action:calc-batched-tokens",
        "tool",
        "部署算账台：调节 max_num_batched_tokens 试算激活峰值",
        "评估单步批 token 上限对 profile_run 激活峰值与 Prefill 算力利用率的影响",
        "/tools?tab=calculator",
      ),
    ];
  }

  // 4. 预设模型名（与 hardwareDeployOverlay 共享严格边界匹配，拒绝 Distill / VL / V2 / V4 等混淆变体）
  const matchedPreset = matchDeployPresetModelKey(q, { allowShortMoeAlias: true });
  if (matchedPreset === "qwen3-235b-a22b") {
    const hw235 =
      stripHashPrefix(
        buildHardwareDeployHrefFromCommand(
          "vllm serve Qwen/Qwen3-235B-A22B -tp 8 -pp 2 --enable-expert-parallel --quantization w8a8_dynamic",
          { cardId: "a3-die64g" },
        ),
      ) ?? "/hardware?vendor=ascend&model=atlas-800i-a3&level=2";
    return [
      makeActionItem(
        "action:calc-qwen3-235b",
        "tool",
        "部署算账台：加载 Qwen3-235B-A22B 核算 TP/PP/EP 显存",
        "94 层 128 专家 Top-8 MoE 旗舰在 Atlas A2/A3 上的切分与容量推演",
        "/tools?tab=calculator&preset=qwen3-235b-a22b&card=a3-die64g&precision=w8a8_dynamic&tp=8&pp=2&ep=1",
      ),
      makeActionItem(
        "action:hw3d-qwen3-235b",
        "3d",
        "3D 硬件透视：查看 Qwen3-235B-A22B 在 Atlas A3 16-Die 分片",
        "点选双芯模组任一 Die 查看 PP 层段、KV 头复制与 EP 路由专家分布",
        hw235,
      ),
    ];
  }
  if (matchedPreset === "qwen3-30b-a3b") {
    return [
      makeActionItem(
        "action:calc-qwen3-30b-a3b",
        "tool",
        "部署算账台：加载 Qwen3-30B-A3B (MoE) 算显存与并发",
        "48 层 128 专家 Top-8 稀疏激活模型显存、EP 通信与推荐命令",
        "/tools?tab=calculator&preset=qwen3-30b-a3b&tp=2&ep=1",
      ),
      makeActionItem(
        "action:model3d-qwen3-30b-a3b",
        "3d",
        "3D 模型探索：播放 Qwen3-30B-A3B 专家路由与加权合回",
        "在三维前向舞台直观对照稠密 FFN 与 128 选 8 MoE 计算流",
        "/model?model=qwen3-8b&variant=30b-a3b",
      ),
    ];
  }
  if (matchedPreset === "qwen3-32b") {
    const hw32 =
      stripHashPrefix(
        buildHardwareDeployHrefFromCommand("vllm serve Qwen/Qwen3-32B -tp 2", { cardId: "a2-64g" }),
      ) ?? "/hardware?vendor=ascend&model=atlas-800t-a2&level=2";
    return [
      makeActionItem(
        "action:calc-qwen3-32b",
        "tool",
        "部署算账台：加载 Qwen3-32B 核算双卡/四卡 TP 方案",
        "64 层稠密主力模型在 Atlas A2/310P 上的显存预算与并发容量",
        "/tools?tab=calculator&preset=qwen3-32b&tp=2",
      ),
      makeActionItem(
        "action:hw3d-qwen3-32b",
        "3d",
        "3D 硬件透视：查看 Qwen3-32B 双卡 TP=2 权重与 KV 分片",
        "直观查看 64 层 GQA (64Q/8KV) 在两张 NPU 上的列切行切归属",
        hw32,
      ),
    ];
  }
  if (matchedPreset === "qwen3-8b") {
    return [
      makeActionItem(
        "action:calc-qwen3-8b",
        "tool",
        "部署算账台：加载 Qwen3-8B 试算单卡显存与最大并发",
        "36 层标准 GQA 主线模型显存瀑布、KV 块数与启动命令生成",
        "/tools?tab=calculator&preset=qwen3-8b",
      ),
      makeActionItem(
        "action:model3d-qwen3-8b",
        "3d",
        "3D 模型探索：逐拍播放 Qwen3-8B 完整前向计算",
        "从词表嵌入、QKV 注意力、读写 KV Cache 到采样输出全流程透视",
        "/model?model=qwen3-8b&variant=8b",
      ),
    ];
  }
  if (matchedPreset === "qwen3-0.6b") {
    return [
      makeActionItem(
        "action:calc-qwen3-0.6b",
        "tool",
        "部署算账台：加载 Qwen3-0.6B 试算轻量单卡显存与吞吐",
        "28 层共享词表轻量模型在 Atlas A2 / 310P 上的并发容量推演",
        "/tools?tab=calculator&preset=qwen3-0.6b",
      ),
      makeActionItem(
        "action:model3d-qwen3-0.6b",
        "3d",
        "3D 模型探索：对照 Qwen3 架构前向计算流",
        "逐拍查看词表嵌入、GQA 注意力与 SwiGLU FFN 数据流动",
        "/model?model=qwen3-8b&variant=8b",
      ),
    ];
  }
  if (matchedPreset === "deepseek-v3-mla") {
    const hwDs =
      stripHashPrefix(
        buildHardwareDeployHrefFromCommand(
          "vllm serve deepseek-ai/DeepSeek-V3 -tp 8 -pp 2 --enable-expert-parallel --quantization w8a8_dynamic",
          { cardId: "a3-die64g" },
        ),
      ) ?? "/hardware?vendor=ascend&model=atlas-800i-a3&level=2";
    return [
      makeActionItem(
        "action:calc-deepseek-v3",
        "tool",
        "部署算账台：加载 DeepSeek-V3 MLA 样例核算低秩缓存与 EP",
        "对比 61 层 MLA 潜向量全卡驻留、256 路由专家 + 共享专家显存账本",
        "/tools?tab=calculator&preset=deepseek-v3-mla&card=a3-die64g&precision=w8a8_dynamic&tp=8&pp=2&ep=1",
      ),
      makeActionItem(
        "action:hw3d-deepseek-v3",
        "3d",
        "3D 硬件透视：查看 DeepSeek-V3 在 Atlas A3 16-Die 切分",
        "点选任一 Die 查看 PP 余层分配（31+30 层）、MLA 潜向量与 EP 专家容量",
        hwDs,
      ),
    ];
  }

  return [];
}

export function createQuickSearchController(deps: QuickSearchDeps) {
  let state: QuickSearchState = {
    open: false,
    query: "",
    status: "idle",
    items: [],
    selectedIndex: 0,
    error: "",
  };
  let requestSeq = 0;
  const listeners = new Set<() => void>();
  const emit = (patch: Partial<QuickSearchState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  const runQuery = async (rawQuery: string): Promise<void> => {
    const trimmed = rawQuery.trim();
    const seq = ++requestSeq;
    if (!trimmed) {
      emit({ query: rawQuery, status: "idle", items: [], selectedIndex: 0, error: "" });
      return;
    }
    if (isOmniboxCommandQuery(trimmed)) {
      const cmdItems = matchQuickSearchCommands(trimmed);
      emit({ query: rawQuery, status: "ready", items: cmdItems, selectedIndex: 0, error: "" });
      return;
    }
    emit({ query: rawQuery, status: "loading", items: [], selectedIndex: 0, error: "" });
    try {
      const hits = await deps.search(trimmed, { limit: deps.limit ?? 8 });
      if (seq !== requestSeq || !state.open) return;
      const typeById = new Map(deps.getPages().map((p) => [p.id, p.type]));
      const wikiItems: QuickSearchItem[] = hits.map((h) => {
        const type = typeById.get(h.id) ?? "concept";
        return {
          id: h.id,
          title: h.title,
          type,
          typeLabel: TYPE_LABEL[type] ?? type,
          summary: h.summary,
          evidence: h.evidence,
          how: h.how,
        };
      });
      const actionItems = matchQuickSearchActionItems(trimmed);
      const isLiteralServeCmd = /^vllm\s+serve\s+\S/i.test(trimmed);
      const isBareErrorCodeWithoutTitleHit =
        /^(?:507015|ei0006)$/i.test(trimmed) && wikiItems[0]?.how !== "exact";
      let items: QuickSearchItem[];
      if (actionItems.length === 0) {
        items = wikiItems;
      } else if (wikiItems.length === 0 || isLiteralServeCmd || isBareErrorCodeWithoutTitleHit) {
        items = [...actionItems, ...wikiItems];
      } else {
        items = [...wikiItems, ...actionItems];
      }
      emit({ status: "ready", items, selectedIndex: 0, error: "" });
    } catch (error) {
      if (seq !== requestSeq || !state.open) return;
      emit({
        status: "error",
        items: [],
        selectedIndex: 0,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const openSearch = (initialQuery = "") => {
    requestSeq++;
    const trimmed = initialQuery.trim();
    emit({ open: true, query: initialQuery, status: "idle", items: [], selectedIndex: 0, error: "" });
    if (trimmed) {
      void runQuery(initialQuery);
    }
  };

  const closeSearch = ({ restoreFocus = true }: { restoreFocus?: boolean } = {}) => {
    if (!state.open) return;
    requestSeq++;
    emit({ open: false, status: "idle", items: [], selectedIndex: 0, error: "" });
    if (restoreFocus) deps.onRestoreFocus?.();
  };

  const pickItem = (index: number) => {
    if (!state.open || state.status !== "ready") return;
    const item = state.items[index];
    if (!item) return;
    if (item.commandAction?.kind === "theme") {
      if (deps.onApplyTheme) {
        deps.onApplyTheme(item.commandAction.mode);
      } else if (item.commandAction.mode === "toggle") {
        toggleTheme();
      } else {
        applyTheme(item.commandAction.mode);
      }
      closeSearch({ restoreFocus: true });
      return;
    }
    closeSearch({ restoreFocus: false });
    deps.onNavigate(item.route ?? item.id);
  };

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    openSearch,
    closeSearch,
    setQuery: (nextQuery: string) => runQuery(nextQuery),
    selectIndex: (index: number) => {
      if (state.status !== "ready") return;
      if (index >= 0 && index < state.items.length && index !== state.selectedIndex) {
        emit({ selectedIndex: index });
      }
    },
    pickItem,
    retry: () => runQuery(state.query),
    onSnapshotChanged: () => {
      if (state.open && state.query.trim()) void runQuery(state.query);
    },
    handleKeyDown: (event: QuickSearchKeyInput): boolean => {
      if (!state.open || event.isComposing || event.keyCode === 229) return false;
      if (event.key === "ArrowDown") {
        if (state.status !== "ready" || !state.items.length) return false;
        event.preventDefault();
        emit({ selectedIndex: (state.selectedIndex + 1) % state.items.length });
        return true;
      }
      if (event.key === "ArrowUp") {
        if (state.status !== "ready" || !state.items.length) return false;
        event.preventDefault();
        emit({ selectedIndex: (state.selectedIndex - 1 + state.items.length) % state.items.length });
        return true;
      }
      if (event.key === "Enter") {
        if (state.status === "error" && state.query.trim()) {
          event.preventDefault();
          void runQuery(state.query);
          return true;
        }
        if (state.status === "ready" && state.items.length > 0 && state.items[state.selectedIndex]) {
          event.preventDefault();
          pickItem(state.selectedIndex);
          return true;
        }
        return false;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeSearch({ restoreFocus: true });
        return true;
      }
      return false;
    },
  };
}

export interface QuickSearchDialogProps {
  state: QuickSearchState;
  dialogRef?: React.RefObject<HTMLDivElement | null>;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  listRef?: React.RefObject<HTMLDivElement | null>;
  onQueryChange: (query: string) => void;
  onSelectIndex: (index: number) => void;
  onPickItem: (index: number) => void;
  onPickIntent?: ((card: OmniboxIntentCard) => void) | undefined;
  onRetry: () => void;
  onClose: () => void;
  onInputKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
}

export function QuickSearchDialog({
  state,
  dialogRef,
  inputRef,
  listRef,
  onQueryChange,
  onSelectIndex,
  onPickItem,
  onPickIntent,
  onRetry,
  onClose,
  onInputKeyDown,
}: QuickSearchDialogProps) {
  const hasReadyItems = state.status === "ready" && state.items.length > 0;
  const intentCard = state.status !== "idle" ? detectOmniboxIntent(state.query) : null;
  const isCmdMode = isOmniboxCommandQuery(state.query);
  const activeOptionId =
    hasReadyItems && state.items[state.selectedIndex]
      ? `wiki-quick-search-option-${state.items[state.selectedIndex]!.id}`
      : undefined;

  return (
    <div className="wiki-quick-search-backdrop" data-testid="wiki-quick-search-backdrop">
      <button
        type="button"
        tabIndex={-1}
        className="wiki-quick-search-backdrop-scrim"
        data-testid="wiki-quick-search-scrim"
        aria-label="关闭全库快捷搜索"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        className="wiki-quick-search-dialog"
        data-testid="wiki-quick-search-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="全库快捷搜索"
        onKeyDown={(event) => {
          const native = event.nativeEvent;
          const controls = getModalTabbableElements(event.currentTarget);
          const active =
            typeof document !== "undefined" && document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
          handleModalDialogKeyDown({
            key: event.key,
            shiftKey: event.shiftKey,
            isComposing: native.isComposing,
            keyCode: native.keyCode,
            focusableCount: controls.length,
            activeFocusIndex: active ? controls.indexOf(active) : -1,
            preventDefault: () => event.preventDefault(),
            focusAt: (idx) => controls[idx]?.focus({ preventScroll: true }),
            onClose,
          });
        }}
      >
        <div className="wiki-quick-search-bar">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="wiki-quick-search-input"
            role="combobox"
            aria-expanded={hasReadyItems}
            aria-controls="wiki-quick-search-listbox"
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label="搜索知识库全文"
            data-testid="wiki-quick-search-input"
            placeholder="搜索词条、输入 > 切换主题/直达工作台，或粘贴 vllm serve / 报错日志…"
            value={state.query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
          <button type="button" className="wiki-quick-search-esc" onClick={onClose} aria-label="关闭快捷搜索">
            Esc
          </button>
        </div>

        <div className="wiki-quick-search-body">
          {intentCard && (
            <button
              type="button"
              data-testid="wiki-quick-search-intent-card"
              data-intent-kind={intentCard.kind}
              data-intent-route={intentCard.route}
              onClick={() => onPickIntent?.(intentCard)}
              style={{
                width: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                gap: 4,
                marginBottom: 8,
                padding: "10px 12px",
                borderRadius: "var(--radius-field)",
                border: `1px solid ${
                  intentCard.kind === "troubleshoot"
                    ? "color-mix(in oklab, var(--color-danger) 46%, var(--color-line))"
                    : "color-mix(in oklab, var(--color-reader-accent) 48%, var(--color-line))"
                }`,
                background:
                  intentCard.kind === "troubleshoot" ? "var(--color-danger-soft)" : "var(--color-token-soft)",
                color: "var(--color-ink)",
                font: "inherit",
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <strong
                  style={{
                    fontSize: "var(--text-compact)",
                    fontWeight: 700,
                    color:
                      intentCard.kind === "troubleshoot"
                        ? "var(--color-danger-ink)"
                        : "var(--color-token-ink)",
                  }}
                >
                  {intentCard.title}
                </strong>
                <span
                  style={{
                    padding: "1px 7px",
                    borderRadius: 999,
                    border: "1px solid var(--color-line)",
                    background: "var(--color-surface-elevated)",
                    color: "var(--color-ink-2)",
                    fontSize: "var(--text-micro)",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  {intentCard.badge}
                </span>
              </span>
              <span
                style={{
                  fontSize: "var(--text-label)",
                  lineHeight: 1.45,
                  color: "var(--color-ink-muted)",
                }}
              >
                {intentCard.summary}
              </span>
            </button>
          )}

          {state.status === "idle" && (
            <p className="wiki-quick-search-hint">
              输入关键词检索全库（如 <code className="wiki-quick-search-code">RoPE</code>、
              <code className="wiki-quick-search-code">W8A8</code>、
              <code className="wiki-quick-search-code">AllReduce</code>、
              <code className="wiki-quick-search-code">--enforce-eager</code>），输入{" "}
              <code className="wiki-quick-search-code">&gt; theme</code> /{" "}
              <code className="wiki-quick-search-code">&gt; doctor</code> /{" "}
              <code className="wiki-quick-search-code">&gt; calc</code> 执行全站指令，或直接粘贴启动命令 /
              报错堆栈。
            </p>
          )}

          {state.status === "loading" && (
            <p className="wiki-quick-search-hint" role="status">
              正在载入检索索引并匹配…
            </p>
          )}

          {state.status === "error" && (
            <div className="wiki-quick-search-error" role="alert">
              <p className="wiki-quick-search-error-msg">{state.error || "检索索引加载失败，请重试。"}</p>
              <button
                type="button"
                className="wiki-quick-search-retry-btn"
                data-testid="wiki-quick-search-retry"
                onClick={onRetry}
              >
                重试加载
              </button>
            </div>
          )}

          {state.status === "ready" && state.items.length === 0 && (
            <p className="wiki-quick-search-hint" role="status">
              {isCmdMode
                ? "未匹配到指令，可尝试 > theme、> basalt、> porcelain、> doctor、> calc、> radar、> troubleshoot。"
                : `未找到与「${state.query.trim()}」匹配的页面，可尝试缩写、参数名或相近术语。`}
            </p>
          )}

          {hasReadyItems && (
            <div
              ref={listRef}
              id="wiki-quick-search-listbox"
              className="wiki-quick-search-list"
              role="listbox"
              aria-label="搜索结果"
            >
              {state.items.map((item, idx) => {
                const selected = idx === state.selectedIndex;
                return (
                  <button
                    key={item.id}
                    id={`wiki-quick-search-option-${item.id}`}
                    type="button"
                    tabIndex={-1}
                    role="option"
                    aria-selected={selected}
                    data-testid="wiki-quick-search-item"
                    className={`wiki-quick-search-item${selected ? " is-selected" : ""}`}
                    onMouseEnter={() => onSelectIndex(idx)}
                    onClick={() => onPickItem(idx)}
                  >
                    <span className="wiki-quick-search-item-head">
                      <strong className="wiki-quick-search-title">{item.title}</strong>
                      <span className="wiki-quick-search-badges">
                        <span
                          className={`wiki-quick-search-type${
                            item.type === "tool" ? " is-tool" : item.type === "3d" ? " is-3d" : ""
                          }`}
                          style={
                            item.type === "cmd"
                              ? {
                                  background: "var(--color-kv-soft)",
                                  color: "var(--color-kv-ink)",
                                  fontWeight: 600,
                                }
                              : undefined
                          }
                          data-testid={
                            item.type === "tool" || item.type === "3d"
                              ? "wiki-quick-search-action-badge"
                              : item.type === "cmd"
                                ? "wiki-quick-search-command-badge"
                                : undefined
                          }
                        >
                          {item.typeLabel}
                        </span>
                        {item.evidence ? (
                          <span className="wiki-quick-search-ev">{`[${item.evidence}]`}</span>
                        ) : null}
                      </span>
                    </span>
                    {item.summary && <span className="wiki-quick-search-summary">{item.summary}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <footer className="wiki-quick-search-foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>↵</kbd> 执行 / 打开
          </span>
          <span>
            <kbd>&gt;</kbd> 指令模式
          </span>
          <span>
            <kbd>Esc</kbd> 关闭
          </span>
        </footer>
      </div>
    </div>
  );
}

export function WikiQuickSearch({
  pages,
  revision,
  slot,
  onAfterNavigate,
}: {
  pages: readonly RegistryEntry[];
  revision: string;
  slot?: HTMLElement | null | undefined;
  onAfterNavigate?: (() => void) | undefined;
}) {
  const navigate = useNavigate();
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const afterNavRef = useRef(onAfterNavigate);
  afterNavRef.current = onAfterNavigate;

  const returnFocusRef = useRef<HTMLElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);

  const [controller] = useState(() =>
    createQuickSearchController({
      search: (q, opts) => retrieve(q, opts),
      getPages: () => pagesRef.current,
      onNavigate: (target) => {
        afterNavRef.current?.();
        navigate(target.startsWith("/") ? target : `/wiki/${target}`);
      },
      onRestoreFocus: () => {
        const target =
          returnFocusRef.current && document.contains(returnFocusRef.current)
            ? returnFocusRef.current
            : triggerBtnRef.current;
        returnFocusRef.current = null;
        requestAnimationFrame(() => {
          target?.focus({ preventScroll: true });
        });
      },
    }),
  );

  const [state, setState] = useState<QuickSearchState>(() => controller.getState());
  useEffect(() => controller.subscribe(() => setState(controller.getState())), [controller]);

  // Re-run active query cleanly if a live snapshot publication updates the revision while modal is open
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision intentionally triggers re-query on snapshot swap.
  useEffect(() => {
    controller.onSnapshotChanged();
  }, [controller, revision]);

  useLayoutEffect(() => {
    setHeaderSlot(slot ?? document.getElementById("reader-quick-search-slot"));
  }, [slot]);

  const openFromTrigger = (origin?: HTMLElement | null, initialQuery = "") => {
    returnFocusRef.current =
      origin ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : triggerBtnRef.current);
    controller.openSearch(initialQuery);
  };

  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (isQuickSearchShortcut(event)) {
        event.preventDefault();
        if (controller.getState().open) {
          controller.closeSearch({ restoreFocus: true });
        } else {
          openFromTrigger(document.activeElement instanceof HTMLElement ? document.activeElement : null);
        }
        return;
      }
      if (controller.getState().open && !event.defaultPrevented) {
        const controls = getModalTabbableElements(dialogRef.current);
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        handleModalDialogKeyDown({
          key: event.key,
          shiftKey: event.shiftKey,
          isComposing: event.isComposing,
          keyCode: event.keyCode,
          focusableCount: controls.length,
          activeFocusIndex: active ? controls.indexOf(active) : -1,
          preventDefault: () => event.preventDefault(),
          focusAt: (idx) => controls[idx]?.focus({ preventScroll: true }),
          onClose: () => controller.closeSearch({ restoreFocus: true }),
        });
      }
    };
    const onOpenCustom = (event: Event) => {
      const detail = (event as CustomEvent<OpenQuickSearchDetail>).detail;
      openFromTrigger(detail?.origin ?? null, typeof detail?.query === "string" ? detail.query.trim() : "");
    };
    window.addEventListener("keydown", onWindowKeyDown);
    window.addEventListener(OPEN_QUICK_SEARCH_EVENT, onOpenCustom);
    return () => {
      window.removeEventListener("keydown", onWindowKeyDown);
      window.removeEventListener(OPEN_QUICK_SEARCH_EVENT, onOpenCustom);
    };
  });

  useEffect(() => {
    if (!state.open) return;
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [state.open]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: status transitions (e.g. retry button unmounting) must keep focus inside modal.
  useLayoutEffect(() => {
    if (!state.open) return;
    const active = document.activeElement;
    if (!active || active === document.body || !dialogRef.current?.contains(active)) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [state.open, state.status]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: selectedIndex scroll sync runs when active option moves.
  useEffect(() => {
    if (!state.open) return;
    listRef.current
      ?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [state.open, state.selectedIndex]);

  const shortcutHint =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
      ? "⌘K"
      : "Ctrl K";

  const triggerButton = (
    <button
      ref={triggerBtnRef}
      type="button"
      className="reader-quick-search-trigger"
      data-testid="wiki-quick-search-trigger"
      aria-label="打开全库快捷搜索"
      aria-haspopup="dialog"
      aria-expanded={state.open}
      onClick={(event) => openFromTrigger(event.currentTarget)}
    >
      <Search size={15} aria-hidden="true" />
      <span>搜索全文</span>
      <kbd>{shortcutHint}</kbd>
    </button>
  );

  return (
    <>
      {headerSlot ? createPortal(triggerButton, headerSlot) : triggerButton}
      {state.open &&
        typeof document !== "undefined" &&
        createPortal(
          <QuickSearchDialog
            state={state}
            dialogRef={dialogRef}
            inputRef={inputRef}
            listRef={listRef}
            onQueryChange={(q) => void controller.setQuery(q)}
            onSelectIndex={(idx) => controller.selectIndex(idx)}
            onPickItem={(idx) => controller.pickItem(idx)}
            onPickIntent={(card) => {
              if (card.handoffLogText) {
                workbenchHandoffStore.sendToTroubleshoot({
                  logText: card.handoffLogText,
                  sourceLabel: "⌘K Omnibox",
                });
              }
              controller.closeSearch({ restoreFocus: false });
              afterNavRef.current?.();
              navigate(card.route);
            }}
            onRetry={() => {
              inputRef.current?.focus({ preventScroll: true });
              void controller.retry();
            }}
            onClose={() => controller.closeSearch({ restoreFocus: true })}
            onInputKeyDown={(event) => {
              const native = event.nativeEvent;
              controller.handleKeyDown({
                key: event.key,
                isComposing: native.isComposing,
                keyCode: native.keyCode,
                preventDefault: () => event.preventDefault(),
              });
            }}
          />,
          document.body,
        )}
    </>
  );
}
