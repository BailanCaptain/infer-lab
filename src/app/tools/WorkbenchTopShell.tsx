import {
  ArrowRight,
  ChevronDown,
  ClipboardPaste,
  Cpu,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ASCEND_KNOB_CATALOG } from "../../sim/knobs";
import { ASCEND_CALC_CARDS, type AscendCalcCardId } from "../../sim/modelspec/deployCalculator";
import { MODEL_PRESETS } from "../../sim/modelspec/presets";
import type { AscendTargetVersion } from "../../sim/rules";
import { WARGAME_SCENARIOS, type WarGameScenario } from "../../sim/wargame/scenarios";
import {
  classifyUniversalWorkbenchInput,
  type SharedWorkbenchEnv,
  type UniversalInputClassification,
  type WorkbenchRouteTab,
} from "./workbenchContext";

const SHARED_MODEL_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  ...MODEL_PRESETS.map((p) => ({ id: p.id, label: p.name })),
  { id: "deepseek-v4-1-flash", label: "DeepSeek-V4.1-Flash" },
  { id: "glm-5-3-flash", label: "GLM-5.3-Flash" },
];

export interface WorkbenchTopShellProps {
  activeTab: WorkbenchRouteTab;
  lastCommandSubTab: "doctor" | "knobs";
  sharedEnv: SharedWorkbenchEnv;
  unmappedNote: string | null;
  onUpdateEnv: (patch: Partial<SharedWorkbenchEnv>) => void;
  onSelectTab: (tab: WorkbenchRouteTab) => void;
  onDispatchUniversalInput: (
    rawText: string,
    targetTab: "calculator" | "doctor" | "troubleshoot" | "knobs",
  ) => void;
  onLoadRealCase: (scenario: WarGameScenario, mode: "logs" | "command" | "wargame") => void;
  onDismissUnmappedNote: () => void;
}

export function WorkbenchTopShell({
  activeTab,
  lastCommandSubTab,
  sharedEnv,
  unmappedNote,
  onUpdateEnv,
  onSelectTab,
  onDispatchUniversalInput,
  onLoadRealCase,
  onDismissUnmappedNote,
}: WorkbenchTopShellProps) {
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [intakeText, setIntakeText] = useState("");
  const [casePickerOpen, setCasePickerOpen] = useState(false);
  const [lastDispatchBanner, setLastDispatchBanner] = useState<string | null>(null);

  const detected: UniversalInputClassification | null = useMemo(
    () => classifyUniversalWorkbenchInput(intakeText),
    [intakeText],
  );

  const isCommandStation = activeTab === "doctor" || activeTab === "knobs";
  const streamlinedEnvHint: { testId: string; text: string } | null =
    activeTab === "calculator"
      ? {
          testId: "shared-env-calc-streamlined",
          text: "模型与昇腾卡型已在下方算容量工作台统一收口",
        }
      : activeTab === "doctor"
        ? {
            testId: "shared-env-doctor-streamlined",
            text: "硬件族与实例拓扑由下方控制",
          }
        : activeTab === "knobs"
          ? {
              testId: "shared-env-knobs-streamlined",
              text: "拓扑与芯片档位在下方配置",
            }
          : activeTab === "troubleshoot"
            ? {
                testId: "shared-env-troubleshoot-streamlined",
                text: "卡型与 3D 槽位双向同步",
              }
            : null;

  const handleDispatch = (overrideTab?: "calculator" | "doctor" | "troubleshoot" | "knobs") => {
    const trimmed = intakeText.trim();
    if (!trimmed) return;
    const target = overrideTab ?? detected?.targetTab ?? "troubleshoot";
    onDispatchUniversalInput(trimmed, target);
    const labelMap = {
      calculator: "① 算容量",
      doctor: "② 配参与体检 · 检查命令",
      knobs: "② 配参与体检 · 调优开关",
      troubleshoot: "③ 查故障",
    } as const;
    setLastDispatchBanner(`已识别并带入「${labelMap[target]}」`);
    setIntakeOpen(false);
    setIntakeText("");
  };

  return (
    <section className="wt-shell-top" aria-label="工作台主航道与快捷入口">
      {/* 1. 3-Station Main Chain + Independent WarGame */}
      <nav className="wt-station-nav-wrap" aria-label="工作台三站主链与实战闯关">
        <div className="wt-station-chain">
          <button
            type="button"
            aria-current={activeTab === "calculator" ? "page" : undefined}
            className={`wt-station-btn${activeTab === "calculator" ? " is-active" : ""}`}
            data-testid="tools-tab-calculator"
            onClick={() => onSelectTab("calculator")}
          >
            <span className="wt-station-step">①</span>
            <span className="wt-station-copy">
              <strong>算容量</strong>
              <small>几张卡 · KV 余量 · 3D</small>
            </span>
          </button>

          <ArrowRight size={14} className="wt-station-arrow" aria-hidden="true" />

          <button
            type="button"
            aria-current={isCommandStation ? "page" : undefined}
            className={`wt-station-btn${isCommandStation ? " is-active" : ""}`}
            data-testid="tools-station-command"
            onClick={() => onSelectTab(isCommandStation ? activeTab : lastCommandSubTab)}
          >
            <span className="wt-station-step">②</span>
            <span className="wt-station-copy">
              <strong>配参与体检</strong>
              <small>审命令 · 调 {ASCEND_KNOB_CATALOG.length} 项开关</small>
            </span>
          </button>

          <ArrowRight size={14} className="wt-station-arrow" aria-hidden="true" />

          <button
            type="button"
            aria-current={activeTab === "troubleshoot" ? "page" : undefined}
            className={`wt-station-btn${activeTab === "troubleshoot" ? " is-active" : ""}`}
            data-testid="tools-tab-troubleshoot"
            onClick={() => onSelectTab("troubleshoot")}
          >
            <span className="wt-station-step">③</span>
            <span className="wt-station-copy">
              <strong>查故障</strong>
              <small>贴日志找首错 · 3D 回放</small>
            </span>
          </button>
        </div>

        <button
          type="button"
          aria-current={activeTab === "wargame" ? "page" : undefined}
          className={`wt-station-btn is-wargame${activeTab === "wargame" ? " is-active" : ""}`}
          data-testid="tools-tab-wargame"
          onClick={() => onSelectTab("wargame")}
        >
          <Trophy size={16} aria-hidden="true" />
          <span className="wt-station-copy">
            <strong>故障实战闯关</strong>
            <small>{WARGAME_SCENARIOS.length} 关无卡真机演练</small>
          </span>
        </button>
      </nav>

      {/* 2. Global Shared Environment Bar + Universal Paste / Case Intake Strip */}
      <div className="wt-meta-strip">
        <div className="wt-shared-env" data-testid="workbench-shared-env-bar">
          <span className="wt-shared-env-label">
            <Cpu size={14} aria-hidden="true" />
            <span>{streamlinedEnvHint ? "规则基线" : "共享环境"}</span>
          </span>
          <label className="wt-shared-env-select-wrap" aria-label="共享版本基线">
            <select
              className="wt-shared-select"
              data-testid="shared-env-version"
              value={sharedEnv.version}
              onChange={(e) => onUpdateEnv({ version: e.target.value as AscendTargetVersion })}
            >
              <option value="v0.30.0">v0.30.0</option>
              <option value="v0.32.0rc">v0.32.0rc</option>
              <option value="v0.34.0">v0.34.0</option>
              <option value="main">main</option>
            </select>
          </label>
          {streamlinedEnvHint ? (
            <span className="wt-shared-env-hint" data-testid={streamlinedEnvHint.testId}>
              {streamlinedEnvHint.text}
            </span>
          ) : (
            <>
              <label className="wt-shared-env-select-wrap" aria-label="共享昇腾卡型">
                <select
                  className="wt-shared-select"
                  data-testid="shared-env-card"
                  value={sharedEnv.cardId}
                  onChange={(e) => onUpdateEnv({ cardId: e.target.value as AscendCalcCardId })}
                >
                  {ASCEND_CALC_CARDS.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.shortName} ({card.hbmGiB}G)
                    </option>
                  ))}
                </select>
              </label>
              <label className="wt-shared-env-select-wrap" aria-label="共享参考模型">
                <select
                  className="wt-shared-select"
                  data-testid="shared-env-model"
                  value={sharedEnv.modelPresetId}
                  onChange={(e) => onUpdateEnv({ modelPresetId: e.target.value })}
                >
                  {SHARED_MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </div>

        <div className="wt-intake-actions" data-testid="workbench-intake-strip">
          <button
            type="button"
            className={`wt-intake-toggle${intakeOpen ? " is-open" : ""}`}
            data-testid="workbench-intake-toggle"
            aria-expanded={intakeOpen}
            onClick={() => {
              setIntakeOpen((v) => !v);
              setCasePickerOpen(false);
            }}
          >
            <ClipboardPaste size={14} aria-hidden="true" />
            <span>粘贴 config / 命令 / 日志自动进站</span>
          </button>
          <button
            type="button"
            className={`wt-intake-toggle${casePickerOpen ? " is-open" : ""}`}
            data-testid="workbench-case-picker-toggle"
            aria-expanded={casePickerOpen}
            onClick={() => {
              setCasePickerOpen((v) => !v);
              setIntakeOpen(false);
            }}
          >
            <span>载入真实病历体验</span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Expandable Universal Paste Drawer */}
      {intakeOpen && (
        <div className="wt-intake-drawer" data-testid="workbench-intake-drawer">
          <textarea
            className="wt-textarea wt-intake-textarea"
            data-testid="workbench-intake-input"
            rows={4}
            placeholder="直接贴入 HuggingFace config.json、vllm serve 启动命令、报错堆栈 /metrics 或单个环境变量名（如 enable_fused_mc2），系统会自动识别并带你进入对应那一站…"
            value={intakeText}
            onChange={(e) => setIntakeText(e.target.value)}
          />
          <div className="wt-intake-foot">
            <div className="wt-intake-status">
              {detected ? (
                <>
                  <span className="wt-baseline-pill">{detected.badge}</span>
                  <span>{detected.summary}</span>
                </>
              ) : (
                <span>贴入任意现场材料后，可一键自动进站，也可手动点右侧按钮改选去向。</span>
              )}
            </div>
            <div className="wt-intake-btns">
              <button
                type="button"
                className="wt-assistant-btn"
                data-testid="workbench-intake-go"
                disabled={!intakeText.trim()}
                onClick={() => handleDispatch()}
              >
                {detected ? `进入推荐站 →` : "自动识别进站"}
              </button>
              {intakeText.trim() && (
                <>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    data-testid="workbench-intake-to-calculator"
                    onClick={() => handleDispatch("calculator")}
                  >
                    去 ① 算显存
                  </button>
                  <button type="button" className="wt-preset-btn" onClick={() => handleDispatch("doctor")}>
                    去 ② 检命令
                  </button>
                  <button type="button" className="wt-preset-btn" onClick={() => handleDispatch("knobs")}>
                    去 ② 查开关
                  </button>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    onClick={() => handleDispatch("troubleshoot")}
                  >
                    去 ③ 查故障
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Expandable Real-Case Picker (Reusing WarGame's 8 real scenarios as single source of truth) */}
      {casePickerOpen && (
        <div className="wt-case-picker" data-testid="workbench-case-picker">
          <div className="wt-case-picker-head">
            <strong>从 {WARGAME_SCENARIOS.length} 份真实生产病历选一例体验</strong>
            <span>每例都可载入排障日志、体检命令，或直接去闯关亲手修复</span>
          </div>
          <div className="wt-case-picker-grid">
            {WARGAME_SCENARIOS.map((sc) => (
              <div key={sc.id} className="wt-case-card">
                <div className="wt-case-card-top">
                  <span className="wt-baseline-pill">{sc.code}</span>
                  <span className="wt-case-card-hw">{sc.cardLabel}</span>
                </div>
                <strong className="wt-case-card-title">{sc.title}</strong>
                <div className="wt-case-card-actions">
                  <button
                    type="button"
                    className="wt-preset-btn"
                    data-testid={`load-case-log-${sc.id}`}
                    onClick={() => {
                      onLoadRealCase(sc, "logs");
                      setCasePickerOpen(false);
                    }}
                  >
                    载入日志查首错
                  </button>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    data-testid={`load-case-cmd-${sc.id}`}
                    onClick={() => {
                      onLoadRealCase(sc, "command");
                      setCasePickerOpen(false);
                    }}
                  >
                    载入命令去体检
                  </button>
                  <button
                    type="button"
                    className="wt-preset-btn"
                    onClick={() => {
                      onLoadRealCase(sc, "wargame");
                      setCasePickerOpen(false);
                    }}
                  >
                    直接闯关
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Feedback banners */}
      {lastDispatchBanner && (
        <div className="wt-handoff-banner" role="status">
          <span>{lastDispatchBanner}</span>
          <button type="button" className="wt-preset-btn" onClick={() => setLastDispatchBanner(null)}>
            知道了
          </button>
        </div>
      )}

      {unmappedNote && (
        <div className="wt-handoff-banner" data-testid="workbench-unmapped-note" role="status">
          <span>环境映射提示：{unmappedNote}</span>
          <button type="button" className="wt-preset-btn" onClick={onDismissUnmappedNote}>
            知道了
          </button>
        </div>
      )}

      {/* 3. Station ② Dual-Mode Switcher (Check Command <-> Tune Knobs) */}
      {isCommandStation && (
        <nav className="wt-cmd-mode-bar" aria-label="配参与体检双模式切换">
          <button
            type="button"
            aria-pressed={activeTab === "doctor"}
            className={`wt-cmd-mode-btn${activeTab === "doctor" ? " is-active" : ""}`}
            data-testid="tools-tab-doctor"
            onClick={() => onSelectTab("doctor")}
          >
            <ShieldCheck size={15} aria-hidden="true" />
            <span className="wt-cmd-mode-label">检查我的命令</span>
            <small className="wt-cmd-mode-sub">审冲突 · 静默改写 · 升级坑</small>
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "knobs"}
            className={`wt-cmd-mode-btn${activeTab === "knobs" ? " is-active" : ""}`}
            data-testid="tools-tab-knobs"
            onClick={() => onSelectTab("knobs")}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span className="wt-cmd-mode-label">按目标调优开关（{ASCEND_KNOB_CATALOG.length} 项）</span>
            <small className="wt-cmd-mode-sub">零命令直查 · 自动继承并行</small>
          </button>
        </nav>
      )}

      {/* Legacy ?tab=aicore notice banner */}
      {activeTab === "aicore" && (
        <div className="wt-handoff-banner" data-testid="aicore-relocated-banner" role="note">
          <span>
            <Wrench
              size={14}
              aria-hidden="true"
              style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }}
            />
            「芯片算子沙盘」已归位至硬件概念章节，当前旧链接继续兼容可用。
          </span>
          <Link className="wt-open-workbench" to="/wiki/ai-core">
            前往 AI Core 概念页完整阅读 →
          </Link>
        </div>
      )}
    </section>
  );
}
