import "../../design/tools.css";
import "../tools/AscendKnobRadarView.css";
import { ArrowLeft } from "lucide-react";
import {
  Component,
  type ComponentType,
  type LazyExoticComponent,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { ASCEND_KNOB_CATALOG } from "../../sim/knobs";
import { importDeployScripts } from "../../sim/modelspec/scriptImporter";
import { isAscendTargetVersion } from "../../sim/rules";
import type { WarGameScenario } from "../../sim/wargame/scenarios";
import { WARGAME_SCENARIOS } from "../../sim/wargame/scenarios";
import type { AiCoreLabViewProps } from "../tools/AiCoreLabView";
import type { AscendKnobRadarViewProps } from "../tools/AscendKnobRadarView";
import type { ConfigDoctorViewProps } from "../tools/ConfigDoctorView";
import type { DeployCalculatorViewProps } from "../tools/DeployCalculatorView";
import type { IncidentWarGameViewProps } from "../tools/IncidentWarGameView";
import type { TroubleshootWorkbenchViewProps } from "../tools/TroubleshootWorkbenchView";
import { WorkbenchTopShell } from "../tools/WorkbenchTopShell";
import {
  buildSharedTabParams,
  classifyUniversalWorkbenchInput,
  normalizeUniversalServeCommand,
  type SharedWorkbenchEnv,
  sharedWorkbenchEnvStore,
  useSharedWorkbenchEnv,
} from "../tools/workbenchContext";
import {
  applyControlledTabQueryUpdate,
  cardIdToHardwareFamily,
  preserveWikiBackParams,
  resolveToolsBackTarget,
  type WorkbenchTabId,
  workbenchHandoffStore,
} from "../tools/workbenchHandoff";

type ActiveToolTab = WorkbenchTabId | "knobs";

const pendingTestPreloads: Array<Promise<void>> = [];

function createLazyView<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>,
): LazyExoticComponent<ComponentType<P>> {
  let preloaded: { default: ComponentType<P> } | undefined;
  if (import.meta.env.MODE === "test") {
    pendingTestPreloads.push(
      loader().then((mod) => {
        preloaded = mod;
      }),
    );
  }
  return lazy(() => {
    if (preloaded) {
      const resolved = preloaded;
      return {
        // biome-ignore lint/suspicious/noThenProperty: React 19 lazy() requires a synchronous Thenable during Vitest SSR renderToStaticMarkup
        then(onfulfilled) {
          return Promise.resolve(onfulfilled ? onfulfilled(resolved) : (resolved as never));
        },
      } as PromiseLike<{ default: ComponentType<P> }> as Promise<{ default: ComponentType<P> }>;
    }
    return loader();
  });
}

const loadDeployCalculatorView = async (): Promise<{ default: ComponentType<DeployCalculatorViewProps> }> => {
  const { DeployCalculatorView } = await import("../tools/DeployCalculatorView");
  return { default: DeployCalculatorView };
};

const loadConfigDoctorView = async (): Promise<{ default: ComponentType<ConfigDoctorViewProps> }> => {
  const { ConfigDoctorView } = await import("../tools/ConfigDoctorView");
  return { default: ConfigDoctorView };
};

const loadTroubleshootWorkbenchView = async (): Promise<{
  default: ComponentType<TroubleshootWorkbenchViewProps>;
}> => {
  const { TroubleshootWorkbenchView } = await import("../tools/TroubleshootWorkbenchView");
  return { default: TroubleshootWorkbenchView };
};

const loadAiCoreLabView = async (): Promise<{ default: ComponentType<AiCoreLabViewProps> }> => {
  const { AiCoreLabView } = await import("../tools/AiCoreLabView");
  return { default: AiCoreLabView };
};

const loadIncidentWarGameView = async (): Promise<{ default: ComponentType<IncidentWarGameViewProps> }> => {
  const { IncidentWarGameView } = await import("../tools/IncidentWarGameView");
  return { default: IncidentWarGameView };
};

const loadKnobRadarView = async (): Promise<{ default: ComponentType<AscendKnobRadarViewProps> }> => {
  const { AscendKnobRadarView } = await import("../tools/AscendKnobRadarView");
  return { default: AscendKnobRadarView };
};

const LazyDeployCalculatorView = createLazyView<DeployCalculatorViewProps>(loadDeployCalculatorView);
const LazyConfigDoctorView = createLazyView<ConfigDoctorViewProps>(loadConfigDoctorView);
const LazyTroubleshootWorkbenchView = createLazyView<TroubleshootWorkbenchViewProps>(
  loadTroubleshootWorkbenchView,
);
const LazyAiCoreLabView = createLazyView<AiCoreLabViewProps>(loadAiCoreLabView);
const LazyIncidentWarGameView = createLazyView<IncidentWarGameViewProps>(loadIncidentWarGameView);
const LazyKnobRadarView = createLazyView<AscendKnobRadarViewProps>(loadKnobRadarView);

if (import.meta.env.MODE === "test") {
  await Promise.all(pendingTestPreloads);
}

export interface ToolTabErrorBoundaryProps {
  tabId: ActiveToolTab;
  activeTab: ActiveToolTab;
  tabLabel: string;
  retryCount: number;
  onRetry: () => void;
  children: ReactNode;
}

interface ToolTabErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ToolTabErrorBoundary extends Component<ToolTabErrorBoundaryProps, ToolTabErrorBoundaryState> {
  override state: ToolTabErrorBoundaryState = { hasError: false, errorMessage: "" };

  static getDerivedStateFromError(error: unknown): ToolTabErrorBoundaryState {
    const message = error instanceof Error && error.message ? error.message : "模块加载或渲染出现异常";
    return { hasError: true, errorMessage: message };
  }

  override componentDidUpdate(prevProps: ToolTabErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.activeTab !== this.props.activeTab) {
      this.setState({ hasError: false, errorMessage: "" });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: "" });
    this.props.onRetry();
  };

  private handleReloadPage = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      const repeatedFailure = this.props.retryCount > 0;
      return (
        <div
          className="wt-card"
          data-testid={`tools-tab-error-${this.props.tabId}`}
          role="alert"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            borderColor: "color-mix(in srgb, var(--color-danger) 45%, var(--color-line))",
            background: "color-mix(in srgb, var(--color-danger) 7%, var(--color-surface-elevated))",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <strong style={{ color: "var(--color-danger)", fontSize: 15 }}>
              「{this.props.tabLabel}」加载失败
            </strong>
            <span style={{ color: "var(--color-ink-muted)", fontSize: 13.5 }}>
              {repeatedFailure
                ? `${this.state.errorMessage}（模块初始化重试仍失败，浏览器模块缓存可能已锁定错误，建议完整刷新页面恢复；不影响切换到其他工具标签页）`
                : `${this.state.errorMessage}（不影响切换到其他工具标签页）`}
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className={repeatedFailure ? "wt-preset-btn" : "wt-assistant-btn"}
              data-testid={`tools-tab-retry-${this.props.tabId}`}
              onClick={this.handleRetry}
            >
              重新加载此工具
            </button>
            <button
              type="button"
              className={repeatedFailure ? "wt-assistant-btn" : "wt-preset-btn"}
              data-testid={`tools-tab-reload-${this.props.tabId}`}
              onClick={this.handleReloadPage}
            >
              完整刷新此页恢复
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function resolveToolTab(raw: string | null): ActiveToolTab {
  if (raw === "radar") return "knobs";
  if (
    raw === "doctor" ||
    raw === "troubleshoot" ||
    raw === "aicore" ||
    raw === "wargame" ||
    raw === "knobs"
  ) {
    return raw;
  }
  return "calculator";
}

export function ToolsPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveToolTab(searchParams.get("tab"));
  const activeTabRef = useRef<ActiveToolTab>(activeTab);
  const searchParamsRef = useRef<URLSearchParams>(searchParams);
  activeTabRef.current = activeTab;
  searchParamsRef.current = searchParams;
  const sharedEnv = useSharedWorkbenchEnv();
  const [lastCommandSubTab, setLastCommandSubTab] = useState<"doctor" | "knobs">(
    activeTab === "knobs" ? "knobs" : "doctor",
  );
  const [unmappedNote, setUnmappedNote] = useState<string | null>(null);
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<ActiveToolTab>>(() => new Set([activeTab]));
  const [retryNonce, setRetryNonce] = useState<Record<ActiveToolTab, number>>({
    calculator: 0,
    doctor: 0,
    troubleshoot: 0,
    aicore: 0,
    wargame: 0,
    knobs: 0,
  });

  const bumpRetry = (tab: ActiveToolTab) => {
    setRetryNonce((prev) => ({ ...prev, [tab]: prev[tab] + 1 }));
  };

  const CalculatorView = useMemo(
    () => (retryNonce.calculator === 0 ? LazyDeployCalculatorView : createLazyView(loadDeployCalculatorView)),
    [retryNonce.calculator],
  );
  const DoctorView = useMemo(
    () => (retryNonce.doctor === 0 ? LazyConfigDoctorView : createLazyView(loadConfigDoctorView)),
    [retryNonce.doctor],
  );
  const TroubleshootView = useMemo(
    () =>
      retryNonce.troubleshoot === 0
        ? LazyTroubleshootWorkbenchView
        : createLazyView(loadTroubleshootWorkbenchView),
    [retryNonce.troubleshoot],
  );
  const AiCoreView = useMemo(
    () => (retryNonce.aicore === 0 ? LazyAiCoreLabView : createLazyView(loadAiCoreLabView)),
    [retryNonce.aicore],
  );
  const WarGameView = useMemo(
    () => (retryNonce.wargame === 0 ? LazyIncidentWarGameView : createLazyView(loadIncidentWarGameView)),
    [retryNonce.wargame],
  );
  const KnobRadarView = useMemo(
    () => (retryNonce.knobs === 0 ? LazyKnobRadarView : createLazyView(loadKnobRadarView)),
    [retryNonce.knobs],
  );

  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
    if (activeTab === "doctor" || activeTab === "knobs") {
      setLastCommandSubTab(activeTab);
    }
  }, [activeTab]);

  const lastSyncedKnobsCommandRef = useRef<string>("");

  // Keep shared workbench env mirrored from active tab URL params when user edits inside a view
  useEffect(() => {
    const patch: Partial<SharedWorkbenchEnv> = {};
    const card = searchParams.get("card");
    const hw = searchParams.get("hw") ?? searchParams.get("soc");
    const ver = searchParams.get("ver") ?? searchParams.get("version");
    const preset = searchParams.get("preset");
    const tpRaw = searchParams.get("tp");
    if (
      card === "a2-64g" ||
      card === "a2-32g" ||
      card === "a3-die64g" ||
      card === "310p-24g" ||
      card === "950dt-128g"
    ) {
      patch.cardId = card;
    } else if (hw === "A2" || hw === "A3" || hw === "310P" || hw === "A5") {
      patch.hardwareFamily = hw;
    }
    if (isAscendTargetVersion(ver)) {
      patch.version = ver;
    }
    if (
      activeTab === "calculator" &&
      preset &&
      (preset === "qwen3-0.6b" ||
        preset === "qwen3-8b" ||
        preset === "qwen3-30b-a3b" ||
        preset === "qwen3-32b" ||
        preset === "qwen3-235b-a22b" ||
        preset === "deepseek-v4-1-flash" ||
        preset === "glm-5-3-flash")
    ) {
      patch.modelPresetId = preset;
    }
    if (tpRaw) {
      const tpNum = Number(tpRaw);
      if (Number.isSafeInteger(tpNum) && tpNum >= 1 && tpNum <= 64) {
        patch.tpSize = tpNum;
      }
    }
    if (Object.keys(patch).length > 0) {
      sharedWorkbenchEnvStore.update(patch);
    }
  }, [activeTab, searchParams]);

  const navigateToTab = useCallback(
    (next: ActiveToolTab, extra?: Record<string, string>, replace = true) => {
      const nextParams = new URLSearchParams();
      nextParams.set("tab", next);
      preserveWikiBackParams(nextParams, searchParamsRef.current);
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          nextParams.set(k, v);
        }
      }
      setSearchParams(nextParams, { replace });
    },
    [setSearchParams],
  );

  const handleSelectNavTab = useCallback(
    (next: ActiveToolTab) => {
      if (next === activeTabRef.current) return;
      const env = sharedWorkbenchEnvStore.getState();
      const mapped = buildSharedTabParams(next, env);
      setUnmappedNote(mapped.unmappedNote);
      if (next === "knobs") {
        const trimmedCmd = env.lastCommandText.trim();
        const syncSig = `${env.version}::${env.hardwareFamily}::${trimmedCmd}`;
        if (trimmedCmd && syncSig !== lastSyncedKnobsCommandRef.current) {
          lastSyncedKnobsCommandRef.current = syncSig;
          workbenchHandoffStore.sendToKnobs({
            commandText: trimmedCmd,
            hardwareFamily: env.hardwareFamily,
            version: env.version,
            sourceLabel: env.lastCommandSource || "当前启动命令",
          });
        }
      }
      navigateToTab(next, undefined, true);
    },
    [navigateToTab],
  );

  const handleUpdateSharedEnv = useCallback((patch: Partial<SharedWorkbenchEnv>) => {
    const nextEnv = sharedWorkbenchEnvStore.applyUserEnvChange(patch, "topbar");
    const mapped = buildSharedTabParams(activeTabRef.current, nextEnv);
    setUnmappedNote(mapped.unmappedNote);
  }, []);

  const handleDispatchUniversalInput = useCallback(
    (rawText: string, target: "calculator" | "doctor" | "troubleshoot" | "knobs") => {
      const env = sharedWorkbenchEnvStore.getState();
      setUnmappedNote(null);
      if (target === "calculator") {
        const classified = classifyUniversalWorkbenchInput(rawText);
        if (classified?.kind === "serve-command") {
          const cleanedCmd = normalizeUniversalServeCommand(rawText);
          const bundle = importDeployScripts({
            mode: "single",
            scriptText: cleanedCmd,
            version: env.version,
          });
          sharedWorkbenchEnvStore.update({ lastCommandText: cleanedCmd, lastCommandSource: "首屏万能粘贴" });
          workbenchHandoffStore.sendToCalculatorScript({
            topology: bundle.topology,
            ...(bundle.topology === "pd"
              ? {
                  prefillScriptText: bundle.prefill?.rawText ?? cleanedCmd,
                  decodeScriptText: bundle.decode?.rawText ?? "",
                }
              : { scriptText: cleanedCmd }),
            cardId:
              bundle.single?.extractedParams.suggestedCardId ??
              bundle.prefill?.extractedParams.suggestedCardId ??
              env.cardId,
            ...(bundle.decode?.extractedParams.suggestedCardId
              ? { decodeCardId: bundle.decode.extractedParams.suggestedCardId }
              : {}),
            version: env.version,
            sourceLabel: "首屏万能粘贴",
          });
        } else {
          workbenchHandoffStore.sendToCalculatorConfig({
            configJsonText: rawText,
            sourceLabel: "首屏万能粘贴",
          });
        }
        navigateToTab("calculator", undefined, true);
        return;
      }
      if (target === "doctor") {
        const cleanedCmd = normalizeUniversalServeCommand(rawText);
        const bundle = importDeployScripts({ mode: "single", scriptText: cleanedCmd, version: env.version });
        sharedWorkbenchEnvStore.update({ lastCommandText: cleanedCmd, lastCommandSource: "首屏万能粘贴" });
        if (bundle.topology === "pd" && bundle.prefill && bundle.decode) {
          const pFamily = bundle.prefill.extractedParams.suggestedCardId
            ? cardIdToHardwareFamily(bundle.prefill.extractedParams.suggestedCardId)
            : env.hardwareFamily;
          const dFamily = bundle.decode.extractedParams.suggestedCardId
            ? cardIdToHardwareFamily(bundle.decode.extractedParams.suggestedCardId)
            : env.hardwareFamily;
          workbenchHandoffStore.sendToDoctor({
            topology: "pd",
            commandText: bundle.prefill.rawText,
            decodeCommandText: bundle.decode.rawText,
            hardwareFamily: pFamily,
            decodeHardwareFamily: dFamily,
            version: env.version,
            sourceLabel: "首屏万能粘贴（P+D 双脚本）",
          });
        } else {
          workbenchHandoffStore.sendToDoctor({
            commandText: cleanedCmd,
            hardwareFamily: env.hardwareFamily,
            version: env.version,
            sourceLabel: "首屏万能粘贴",
          });
        }
        navigateToTab("doctor", undefined, true);
        return;
      }
      if (target === "knobs") {
        const classified = classifyUniversalWorkbenchInput(rawText);
        if (classified?.kind === "serve-command") {
          const cleanedCmd = normalizeUniversalServeCommand(rawText);
          lastSyncedKnobsCommandRef.current = `${env.version}::${env.hardwareFamily}::${cleanedCmd}`;
          sharedWorkbenchEnvStore.update({ lastCommandText: cleanedCmd, lastCommandSource: "首屏万能粘贴" });
          workbenchHandoffStore.sendToKnobs({
            commandText: cleanedCmd,
            hardwareFamily: env.hardwareFamily,
            version: env.version,
            sourceLabel: "首屏万能粘贴",
          });
        } else {
          const cleanQuery =
            rawText
              .replace(/^export\s+/i, "")
              .split(/[=\s]/)[0]
              ?.trim() ?? rawText.trim();
          workbenchHandoffStore.sendToKnobs({
            searchQuery: cleanQuery,
            hardwareFamily: env.hardwareFamily,
            version: env.version,
            sourceLabel: "首屏万能粘贴",
          });
        }
        navigateToTab("knobs", undefined, true);
        return;
      }
      workbenchHandoffStore.sendToTroubleshoot({
        logText: rawText,
        sourceLabel: "首屏万能粘贴",
      });
      navigateToTab("troubleshoot", undefined, true);
    },
    [navigateToTab],
  );

  const handleLoadRealCase = useCallback(
    (scenario: WarGameScenario, mode: "logs" | "command" | "wargame") => {
      setUnmappedNote(null);
      const targetVer = isAscendTargetVersion(scenario.version) ? scenario.version : "v0.30.0";
      sharedWorkbenchEnvStore.applyUserEnvChange(
        {
          cardId: scenario.cardId,
          hardwareFamily: scenario.hardwareFamily,
          version: targetVer,
          modelPresetId: scenario.mustKeep.targetModelPresetId,
          tpSize: scenario.mustKeep.tpSize,
          lastCommandText: scenario.initialCommand,
          lastCommandSource: `真实病历 ${scenario.code}`,
        },
        "topbar",
      );
      if (mode === "wargame") {
        navigateToTab("wargame", { case: scenario.id }, true);
        return;
      }
      if (mode === "command") {
        workbenchHandoffStore.sendToDoctor({
          commandText: scenario.initialCommand,
          topology: scenario.topology === "pd" ? "pd" : "single",
          decodeCommandText: scenario.initialDecodeCommand,
          decodeHardwareFamily: scenario.decodeHardwareFamily,
          hardwareFamily: scenario.hardwareFamily,
          version: targetVer,
          modelId: scenario.mustKeep.targetModelPresetId,
          sourceLabel: `真实病历 ${scenario.code} · ${scenario.title}`,
        });
        navigateToTab("doctor", undefined, true);
        return;
      }
      workbenchHandoffStore.sendToTroubleshoot({
        logText: scenario.telemetryText,
        attachedCommand: scenario.initialCommand,
        sourceLabel: `真实病历 ${scenario.code} · ${scenario.title}`,
      });
      navigateToTab("troubleshoot", undefined, true);
    },
    [navigateToTab],
  );

  const handleUpdateTabSearchParams = useCallback(
    (ownerTab: ActiveToolTab, tabParams: URLSearchParams, opts?: { replace?: boolean }) => {
      if (ownerTab === "knobs") {
        if (activeTabRef.current !== "knobs") return;
        const merged = new URLSearchParams();
        merged.set("tab", "knobs");
        preserveWikiBackParams(merged, searchParamsRef.current);
        for (const [k, v] of tabParams.entries()) {
          if (k === "tab" || k === "fromPage" || k === "fromAnchor") continue;
          merged.set(k, v);
        }
        if (merged.toString() === searchParamsRef.current.toString()) return;
        setSearchParams(merged, { replace: opts?.replace ?? true, preventScrollReset: true });
        return;
      }
      if (activeTabRef.current === "knobs") return;
      const merged = applyControlledTabQueryUpdate(
        activeTabRef.current,
        ownerTab,
        searchParamsRef.current,
        tabParams,
      );
      if (!merged) return;
      setSearchParams(merged, { replace: opts?.replace ?? true, preventScrollReset: true });
    },
    [setSearchParams],
  );

  const backTarget = resolveToolsBackTarget(searchParams);
  const backTo = backTarget.hash
    ? { pathname: backTarget.pathname, hash: backTarget.hash }
    : backTarget.pathname;

  const isTabMounted = (tab: ActiveToolTab) => activeTab === tab || visitedTabs.has(tab);

  return (
    <main id="main-content" className="wt-workbench" data-testid="tools-workbench" tabIndex={-1}>
      <header className="wt-workbench-head">
        <div className="wt-workbench-heading">
          <span className="wt-workbench-eyebrow">昇腾确定性验证工作台 · VLLM-ASCEND V0.30.0 / MAIN</span>
          <h1 className="wt-workbench-title">部署与排障工作台</h1>
          <p className="wt-workbench-desc">
            一套共享机器上下文串联上线三站（算容量 → 配参与体检 → 查故障），右侧附 {WARGAME_SCENARIOS.length}{" "}
            关真实生产故障无卡练兵场。
          </p>
        </div>
        <Link className="wt-workbench-back" to={backTo} data-testid="tools-back-to-wiki">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>{backTarget.fromPage ? `返回主章节 · ${backTarget.fromPage}` : "返回主章节"}</span>
        </Link>
      </header>

      <WorkbenchTopShell
        activeTab={activeTab}
        lastCommandSubTab={lastCommandSubTab}
        sharedEnv={sharedEnv}
        unmappedNote={unmappedNote}
        onUpdateEnv={handleUpdateSharedEnv}
        onSelectTab={handleSelectNavTab}
        onDispatchUniversalInput={handleDispatchUniversalInput}
        onLoadRealCase={handleLoadRealCase}
        onDismissUnmappedNote={() => setUnmappedNote(null)}
      />

      {isTabMounted("calculator") && (
        <div className="wt-workbench-pane" hidden={activeTab !== "calculator"}>
          <ToolTabErrorBoundary
            tabId="calculator"
            activeTab={activeTab}
            tabLabel="估算要几张卡（部署算账）"
            retryCount={retryNonce.calculator}
            onRetry={() => bumpRetry("calculator")}
          >
            <Suspense
              fallback={
                <div className="wt-pane-loading" role="status">
                  正在加载「估算要几张卡（部署算账）」…
                </div>
              }
            >
              <CalculatorView
                mode="full"
                title="估算要几张卡（部署算账）"
                summary="① 选模型 → ② 选卡与上下文 → ③ 看人话结论与复制命令；已有启动日志也可切到右上角「已有日志对账」核对偏差。"
                searchParams={searchParams}
                locationKey={location.key}
                onUpdateSearchParams={(params, opts) =>
                  handleUpdateTabSearchParams("calculator", params, opts)
                }
                onClearCalculatorShareParams={(nextSubMode, pushHistory) => {
                  if (activeTabRef.current !== "calculator") return;
                  navigateToTab(
                    "calculator",
                    nextSubMode === "static" ? undefined : { panel: nextSubMode },
                    !pushHistory,
                  );
                }}
                onNavigateToDoctor={() => navigateToTab("doctor")}
              />
            </Suspense>
          </ToolTabErrorBoundary>
        </div>
      )}

      {isTabMounted("doctor") && (
        <div className="wt-workbench-pane" hidden={activeTab !== "doctor"}>
          <ToolTabErrorBoundary
            tabId="doctor"
            activeTab={activeTab}
            tabLabel="检查启动命令（配置体检）"
            retryCount={retryNonce.doctor}
            onRetry={() => bumpRetry("doctor")}
          >
            <Suspense
              fallback={
                <div className="wt-pane-loading" role="status">
                  正在加载「检查启动命令（配置体检）」…
                </div>
              }
            >
              <DoctorView
                mode="full"
                isActive={activeTab === "doctor"}
                searchParams={searchParams}
                locationKey={location.key}
                onUpdateSearchParams={(params, opts) => handleUpdateTabSearchParams("doctor", params, opts)}
                onNavigateToKnobs={() => navigateToTab("knobs")}
                onNavigateToCalculator={() => navigateToTab("calculator")}
                title="检查启动命令（审处方 · 配置体检）"
                summary="粘贴单机或 P/D 分离的 vllm serve 命令，按 vllm-ascend 源码规则提前揪出参数冲突、会被悄悄改写的选项与版本升级兼容坑。"
              />
            </Suspense>
          </ToolTabErrorBoundary>
        </div>
      )}

      {isTabMounted("troubleshoot") && (
        <div className="wt-workbench-pane" hidden={activeTab !== "troubleshoot"}>
          <ToolTabErrorBoundary
            tabId="troubleshoot"
            activeTab={activeTab}
            tabLabel="分析报错日志（在线排障）"
            retryCount={retryNonce.troubleshoot}
            onRetry={() => bumpRetry("troubleshoot")}
          >
            <Suspense
              fallback={
                <div className="wt-pane-loading" role="status">
                  正在加载「分析报错日志（在线排障）」…
                </div>
              }
            >
              <TroubleshootView
                mode="full"
                isActive={activeTab === "troubleshoot"}
                searchParams={searchParams}
                locationKey={location.key}
                onUpdateSearchParams={(params, opts) =>
                  handleUpdateTabSearchParams("troubleshoot", params, opts)
                }
                title="分析报错日志（在线排障）"
                summary="粘贴真实报错日志、CANN/HCCL 错误码或 /metrics 指标，自动定位最早出错的卡（首错 Rank）；也可按需展开教学参考查看 6 类典型阻塞演示。"
                onNavigateToReconcile={() => navigateToTab("calculator", { panel: "reconcile" })}
                onNavigateToDoctor={() => navigateToTab("doctor")}
                onNavigateToKnobs={() => navigateToTab("knobs")}
                onNavigateToWarGame={(caseId) => navigateToTab("wargame", { case: caseId }, true)}
              />
            </Suspense>
          </ToolTabErrorBoundary>
        </div>
      )}

      {isTabMounted("aicore") && (
        <div className="wt-workbench-pane" hidden={activeTab !== "aicore"}>
          <ToolTabErrorBoundary
            tabId="aicore"
            activeTab={activeTab}
            tabLabel="芯片算子沙盘（微观原理演示 · AI Core）"
            retryCount={retryNonce.aicore}
            onRetry={() => bumpRetry("aicore")}
          >
            <Suspense
              fallback={
                <div className="wt-pane-loading" role="status">
                  正在加载「芯片算子沙盘（微观原理演示）」…
                </div>
              }
            >
              <AiCoreView
                mode="full"
                isActive={activeTab === "aicore"}
                searchParams={searchParams}
                locationKey={location.key}
                onUpdateSearchParams={(params, opts) => handleUpdateTabSearchParams("aicore", params, opts)}
                title="芯片算子沙盘（微观原理演示 · AI Core）"
                summary="配合硬件章节理解底层原理：切换双缓冲、算子融合与 910B/950 架构，直观观察数据搬运怎样省显存带宽、以及离群值如何影响量化精度。"
              />
            </Suspense>
          </ToolTabErrorBoundary>
        </div>
      )}

      {isTabMounted("wargame") && (
        <div className="wt-workbench-pane" hidden={activeTab !== "wargame"}>
          <ToolTabErrorBoundary
            tabId="wargame"
            activeTab={activeTab}
            tabLabel="生产故障通关场（实战闯关演练）"
            retryCount={retryNonce.wargame}
            onRetry={() => bumpRetry("wargame")}
          >
            <Suspense
              fallback={
                <div className="wt-pane-loading" role="status">
                  正在加载「生产故障通关场（实战闯关演练）」…
                </div>
              }
            >
              <WarGameView
                isActive={activeTab === "wargame"}
                searchParams={searchParams}
                locationKey={location.key}
                onUpdateSearchParams={(params, opts) => handleUpdateTabSearchParams("wargame", params, opts)}
                title="生产故障通关场（实战闯关演练）"
                summary={`${WARGAME_SCENARIOS.length} 道源自本仓源码 [C]、910B3 真机实测 [M] 与社区真实工单改编的生产故障关卡：先看现场日志或 /metrics 锁定首错根因，再亲手修复启动命令并通过确定性防逃课判卷。`}
              />
            </Suspense>
          </ToolTabErrorBoundary>
        </div>
      )}

      {isTabMounted("knobs") && (
        <div className="wt-workbench-pane" hidden={activeTab !== "knobs"}>
          <ToolTabErrorBoundary
            tabId="knobs"
            activeTab={activeTab}
            tabLabel="调优旋钮雷达（昇腾调参查字典与冲突模拟）"
            retryCount={retryNonce.knobs}
            onRetry={() => bumpRetry("knobs")}
          >
            <Suspense
              fallback={
                <div className="wt-pane-loading" role="status">
                  正在加载「调优旋钮雷达（昇腾调参查字典与冲突模拟）」…
                </div>
              }
            >
              <KnobRadarView
                mode="full"
                isActive={activeTab === "knobs"}
                searchParams={searchParams}
                locationKey={location.key}
                onUpdateSearchParams={(params, opts) => handleUpdateTabSearchParams("knobs", params, opts)}
                onNavigateToDoctor={() => navigateToTab("doctor")}
                onNavigateToCalculator={() => navigateToTab("calculator")}
                title={`按目标调优开关与冲突模拟（${ASCEND_KNOB_CATALOG.length} 项）`}
                summary={`零命令可直接按 6 大目标检索 ${ASCEND_KNOB_CATALOG.length} 项环境变量、additional_config 与核心 CLI 开关；刚贴过命令时自动推导并行与图模式，拼出命令自动经体检规则复核。`}
              />
            </Suspense>
          </ToolTabErrorBoundary>
        </div>
      )}
    </main>
  );
}
