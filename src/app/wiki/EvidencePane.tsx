import { AlertCircle, Check, Copy, ExternalLink, FileCode2, FileText, RefreshCw } from "lucide-react";
import { Fragment, type ReactNode, useState, useSyncExternalStore } from "react";
import {
  type createEvidenceViewController,
  type EvidenceEntry,
  resolveActiveEvidence,
} from "../../content/wiki/evidence-schema";
import {
  clearHighlight,
  getHighlight,
  matchProbeSymbol,
  normalizeProbeSymbol,
  publishHighlight,
  subscribeHighlight,
} from "./highlightBus";
import "../../design/lab-specimen.css";

const SOURCE_KEYWORDS = new Set([
  "def",
  "class",
  "return",
  "if",
  "elif",
  "else",
  "for",
  "while",
  "in",
  "import",
  "from",
  "as",
  "with",
  "try",
  "except",
  "finally",
  "raise",
  "assert",
  "yield",
  "async",
  "await",
  "pass",
  "break",
  "continue",
  "lambda",
  "and",
  "or",
  "not",
  "is",
  "None",
  "True",
  "False",
  "self",
  "cls",
  "const",
  "let",
  "var",
  "struct",
  "void",
  "int",
  "float",
  "bool",
  "auto",
  "typename",
  "template",
  "namespace",
]);

const SOURCE_TOKEN_RE =
  /(#.*$|\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

function renderHighlightedLine(
  text: string,
  highlightSyntax: boolean,
  symbolSet: ReadonlySet<string>,
): ReactNode {
  if (!highlightSyntax && symbolSet.size === 0) return text;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  SOURCE_TOKEN_RE.lastIndex = 0;
  let match = SOURCE_TOKEN_RE.exec(text);
  while (match !== null) {
    const start = match.index;
    const token = match[0];
    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }
    let cls: string | null = null;
    if (highlightSyntax && (token.startsWith("#") || token.startsWith("//"))) {
      cls = "wiki-ev-tok-cmt";
    } else if (highlightSyntax && (token.startsWith('"') || token.startsWith("'"))) {
      cls = "wiki-ev-tok-str";
    } else if (highlightSyntax && token[0]! >= "0" && token[0]! <= "9") {
      cls = "wiki-ev-tok-num";
    } else if (symbolSet.has(normalizeProbeSymbol(token))) {
      cls = "wiki-ev-tok-sym";
    } else if (highlightSyntax && SOURCE_KEYWORDS.has(token)) {
      cls = "wiki-ev-tok-kw";
    }
    if (cls) {
      parts.push(
        <span key={start} className={cls}>
          {token}
        </span>,
      );
    } else {
      parts.push(<Fragment key={start}>{token}</Fragment>);
    }
    lastIndex = start + token.length;
    match = SOURCE_TOKEN_RE.exec(text);
  }
  if (lastIndex === 0) return text;
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

export type EvidenceViewController = ReturnType<typeof createEvidenceViewController>;

const UNAVAILABLE_REASON_TEXT: Record<string, string> = {
  "out-of-range": "引用行号超出该固定版本文件的有效行范围，离线摘录未展示越界内容。",
  "missing-file": "该固定提交下未找到目标路径对应的源码文件。",
  "invalid-commit": "本地受配置仓库中未找到该钉住提交的对象记录。",
  "unknown-repo": "该仓库未在本地 seeds 配置中登记，无法读取离线源码且不猜测外部仓库地址。",
  "missing-raw": "本地原文快照文件缺失。",
  "tampered-raw": "本地原文快照 SHA-256 完整性校验未通过，已拦截展示。",
  "unpublished-raw": "该原文快照未被已发布正式页引用，按公开边界不予展示。",
  "invalid-raw-ref": "原文快照引用格式或行号不合法。",
};

function formatRangeSummary(entry: EvidenceEntry): string | null {
  if (entry.kind === "repo" && entry.status === "ok") {
    const hasExplicitRange = entry.ref.includes("#L");
    if (!hasExplicitRange && entry.totalLines > entry.lines.length) {
      return `显示前 1–${entry.lineEnd} 行（共 ${entry.totalLines} 行 · 未指定行号范围，仅截取前 ${entry.lineEnd} 行预览）`;
    }
    if (!hasExplicitRange) {
      return `第 1–${entry.lineEnd} 行（共 ${entry.totalLines} 行 · 整文件引用）`;
    }
    return entry.lineStart === entry.lineEnd
      ? `第 ${entry.lineStart} 行（共 ${entry.totalLines} 行）`
      : `第 ${entry.lineStart}–${entry.lineEnd} 行（共 ${entry.totalLines} 行）`;
  }
  if (entry.kind === "raw" && entry.status === "ok") {
    return entry.lineStart === entry.lineEnd
      ? `第 ${entry.lineStart} 行（共 ${entry.totalLines} 行 · SHA-256 已核验）`
      : `第 ${entry.lineStart}–${entry.lineEnd} 行（共 ${entry.totalLines} 行 · SHA-256 已核验）`;
  }
  if (entry.status === "unavailable") {
    const parts: string[] = [];
    if (entry.lineStart !== undefined && entry.lineEnd !== undefined) {
      parts.push(
        entry.lineStart === entry.lineEnd
          ? `请求第 ${entry.lineStart} 行`
          : `请求第 ${entry.lineStart}–${entry.lineEnd} 行`,
      );
    }
    if (entry.totalLines !== undefined) parts.push(`文件共 ${entry.totalLines} 行`);
    return parts.length > 0 ? parts.join(" · ") : null;
  }
  return null;
}

function kindLabelOf(entry: EvidenceEntry): string {
  if (entry.kind === "repo") return "固定提交源码";
  if (entry.kind === "raw") return "已核对原文快照";
  return "外部参考链接";
}

function CopyRefButton({ value }: { value: string }) {
  const [status, setStatus] = useState<"idle" | "ok" | "err">("idle");
  return (
    <button
      type="button"
      className="wiki-evpane-copy"
      data-testid="evidence-copy-ref"
      title="复制文件路径引用"
      onClick={() => {
        const mark = (next: "ok" | "err") => {
          setStatus(next);
          setTimeout(() => setStatus("idle"), 1600);
        };
        if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(value).then(
            () => mark("ok"),
            () => mark("err"),
          );
          return;
        }
        mark("err");
      }}
    >
      {status === "ok" ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
      <span>{status === "ok" ? "已复制" : status === "err" ? "复制受限" : "复制路径"}</span>
    </button>
  );
}

export function EvidencePane({
  id,
  hidden,
  controller,
}: {
  id: string;
  hidden: boolean;
  controller: EvidenceViewController;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const probe = useSyncExternalStore(subscribeHighlight, getHighlight, getHighlight);
  const active = resolveActiveEvidence(state);
  const entry = active.entry;
  const sourceNumber = state.target?.kind === "source" ? state.target.sourceIndex + 1 : undefined;
  const totalSources = state.pack?.pageSources.length ?? 0;
  const rangeSummary = entry ? formatRangeSummary(entry) : null;
  const activeSymbols = new Set<string>();
  for (const sym of active.selectedPin?.symbols ?? []) {
    const norm = normalizeProbeSymbol(sym);
    if (norm) activeSymbols.add(norm);
  }
  if (probe?.symbol) {
    const norm = normalizeProbeSymbol(probe.symbol);
    if (norm) activeSymbols.add(norm);
  }

  return (
    <div
      id={id}
      className="wiki-evpane"
      role="tabpanel"
      aria-label="证据"
      data-testid="evidence-pane"
      hidden={hidden}
    >
      <div className="wiki-evpane-bar">
        <span className="wiki-evpane-title">
          <FileCode2 size={14} aria-hidden="true" />
          <span>离线源码与原文证据</span>
        </span>
        {sourceNumber !== undefined && totalSources > 0 && (
          <span className="wiki-evpane-counter" data-testid="evidence-source-index">
            来源 #{sourceNumber} / {totalSources}
          </span>
        )}
        {state.target?.kind === "diagram" && active.diagramGroup && active.diagramGroup.pins.length > 0 && (
          <span className="wiki-evpane-counter" data-testid="evidence-pin-index">
            图符号 #{(active.selectedPin?.pinIndex ?? 0) + 1} / {active.diagramGroup.pins.length}
          </span>
        )}
      </div>

      <div className="wiki-evpane-scroll">
        {(state.status === "idle" || !state.target) && (
          <div className="wiki-evpane-empty" data-testid="evidence-empty">
            <span className="eyebrow">OFFLINE EVIDENCE</span>
            <strong className="wiki-evpane-empty-title">点按角标或来源列表，就地核对固定源码</strong>
            <p className="wiki-evpane-empty-hint">
              点击正文中的编号角标（如 <code>[C1]</code>、<code>[S1]</code>
              ）、配图右下角「对照源码」或文末「查看来源」条目，即可在此核对固定提交的真实行号摘录或已存原文快照。
            </p>
            <div className="wiki-evpane-empty-ways" aria-hidden="true">
              <span>
                <code>[C1]</code> 正文与算式角标
              </span>
              <span>
                <code>对照源码</code> 配图符号锚点
              </span>
            </div>
          </div>
        )}

        {state.status === "loading" && state.target && (
          <div className="wiki-evpane-loading" role="status" data-testid="evidence-loading">
            <span className="wiki-evpane-loading-label">正在读取当前页面的离线证据摘录…</span>
            <div className="wiki-evpane-loading-box" aria-hidden="true">
              <div className="wiki-evpane-loading-head">
                <span className="wiki-panel-skeleton-bar is-short" />
                <span className="wiki-panel-skeleton-bar is-mid" />
              </div>
              <div className="wiki-evpane-loading-lines">
                <span className="wiki-panel-skeleton-bar" />
                <span className="wiki-panel-skeleton-bar is-mid" />
                <span className="wiki-panel-skeleton-bar" />
              </div>
            </div>
          </div>
        )}

        {state.status === "error" && (
          <div className="wiki-evpane-error" role="alert" data-testid="evidence-error">
            <p className="wiki-panel-error">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{state.error || "证据资料加载失败，请检查连接后重试。"}</span>
            </p>
            <button
              type="button"
              className="wiki-evpane-retry"
              data-testid="evidence-retry"
              onClick={() => void controller.retry()}
            >
              <RefreshCw size={13} aria-hidden="true" /> 重试读取
            </button>
          </div>
        )}

        {state.status === "ready" &&
          state.target?.kind === "diagram" &&
          (!active.diagramGroup || active.diagramGroup.pins.length === 0) && (
            <div className="wiki-evpane-card" data-testid="evidence-diagram-empty">
              <strong className="wiki-evpane-card-title">该示意图未绑定源码符号定位（pins）</strong>
              <p className="wiki-evpane-card-desc">
                这张教学图用于表达结构或运算关系，未声明独立的源码行锚点；如需核对本页事实出处，可点击正文角标或文末「查看来源」列表。
              </p>
              {active.diagramGroup?.caption && (
                <span className="wiki-evpane-muted">{active.diagramGroup.caption}</span>
              )}
            </div>
          )}

        {state.status === "ready" && state.target && state.target.kind !== "diagram" && !entry && (
          <div className="wiki-evpane-card" data-testid="evidence-unavailable">
            <strong className="wiki-evpane-card-title">未找到对应来源记录</strong>
            <p className="wiki-evpane-card-desc">当前页面证据包中不存在该编号的来源条目。</p>
          </div>
        )}

        {state.status === "ready" && entry && (
          <div className="wiki-evpane-detail">
            {active.diagramGroup && active.diagramGroup.pins.length > 0 && (
              <div className="wiki-evpane-pins" data-testid="evidence-pins">
                <span className="wiki-evpane-pins-label">图来源（{active.diagramGroup.caption}）</span>
                <div className="wiki-evpane-pins-list">
                  {active.diagramGroup.pins.map((pin) => {
                    const selected = active.selectedPin?.pinIndex === pin.pinIndex;
                    const afterColon = pin.ref.includes(":")
                      ? pin.ref.slice(pin.ref.indexOf(":") + 1)
                      : pin.ref;
                    const fileAndRange = afterColon.split("/").slice(-1)[0] ?? afterColon;
                    return (
                      <button
                        key={pin.pinIndex}
                        type="button"
                        data-testid={`evidence-pin-${pin.pinIndex}`}
                        title={pin.ref}
                        className={`wiki-evpane-pin${selected ? " is-selected" : ""}`}
                        aria-pressed={selected}
                        onMouseEnter={() =>
                          publishHighlight({
                            source: "evidence",
                            symbol: pin.symbols[0] ?? null,
                            diagramId: active.diagramGroup?.diagramId,
                            pinIndex: pin.pinIndex,
                          })
                        }
                        onMouseLeave={() => clearHighlight("evidence")}
                        onClick={() => {
                          controller.selectPin(pin.pinIndex);
                          publishHighlight({
                            source: "evidence",
                            symbol: pin.symbols[0] ?? null,
                            diagramId: active.diagramGroup?.diagramId,
                            pinIndex: pin.pinIndex,
                          });
                        }}
                      >
                        {pin.symbols.join(" / ")} · {fileAndRange}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div
              className={`wiki-evpane-frame${
                (entry.kind === "repo" || entry.kind === "raw") && entry.status === "ok" ? " has-code" : ""
              }`}
            >
              <div className="wiki-evpane-meta">
                <div className="wiki-evpane-badges">
                  <span className={`wiki-evpane-kind is-${entry.kind}`}>{kindLabelOf(entry)}</span>
                  {entry.kind === "repo" && (
                    <span className="wiki-evpane-commit">
                      {entry.repo}@{entry.commit.slice(0, 8)}
                    </span>
                  )}
                  {entry.kind === "repo" &&
                    (entry.versionRefs.length > 0 ? (
                      entry.versionRefs.map((ver) => (
                        <span key={ver} className="wiki-evpane-ver" data-testid="evidence-version">
                          {ver}
                        </span>
                      ))
                    ) : (
                      <span className="wiki-evpane-ver is-muted">固定提交</span>
                    ))}
                </div>
                {active.selectedPin && (
                  <span className="wiki-evpane-symbols" data-testid="evidence-pin-symbols">
                    定位符号：{active.selectedPin.symbols.join("、")}
                  </span>
                )}
                <div className="wiki-evpane-path-row">
                  <code className="wiki-evpane-path">
                    {entry.kind === "repo"
                      ? entry.path
                      : entry.kind === "raw"
                        ? (entry.path ?? entry.ref)
                        : entry.externalHref}
                  </code>
                  {entry.kind !== "url" && <CopyRefButton value={entry.ref} />}
                </div>
                {rangeSummary && (
                  <span className="wiki-evpane-range" data-testid="evidence-range">
                    {rangeSummary}
                  </span>
                )}
              </div>

              {(entry.kind === "repo" || entry.kind === "raw") && entry.status === "ok" && (
                <div className="wiki-evpane-codebox" data-testid="evidence-lines">
                  {entry.lines.map((line) => {
                    const isSymbolHit =
                      activeSymbols.size > 0 &&
                      [...activeSymbols].some((sym) => matchProbeSymbol(line.text, sym));
                    return (
                      <div
                        key={line.number}
                        className="wiki-evpane-row"
                        data-line={line.number}
                        data-symbol-hit={isSymbolHit ? "true" : undefined}
                      >
                        <span className="wiki-evpane-ln">{line.number}</span>
                        <span className="wiki-evpane-code">
                          {renderHighlightedLine(line.text, entry.kind === "repo", activeSymbols)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {entry.kind === "url" && (
              <div className="wiki-evpane-card" data-testid="evidence-external">
                <strong className="wiki-evpane-card-title">
                  <FileText size={15} aria-hidden="true" /> 外部参考网页（无本地离线快照）
                </strong>
                <p className="wiki-evpane-card-desc">
                  该来源为外部网页链接，知识库未保存其本地离线快照，也不会在阅读时自动联网抓取未知网页内容。
                </p>
                <a className="wiki-evpane-extbtn" href={entry.externalHref} target="_blank" rel="noreferrer">
                  打开外部来源 <ExternalLink size={13} aria-hidden="true" />
                </a>
              </div>
            )}

            {entry.status === "unavailable" && (
              <div className="wiki-evpane-card is-unavailable" data-testid="evidence-unavailable">
                <strong className="wiki-evpane-card-title">离线摘录暂不可用</strong>
                <p className="wiki-evpane-card-desc">
                  {UNAVAILABLE_REASON_TEXT[entry.reason] ?? "该来源当前无法在本地核对。"}
                </p>
                <code className="wiki-evpane-rawref">{entry.ref}</code>
              </div>
            )}

            <div className="wiki-evpane-foot">
              {entry.kind === "repo" &&
                (entry.externalHref ? (
                  <a
                    className="wiki-evpane-extlink"
                    href={entry.externalHref}
                    target="_blank"
                    rel="noreferrer"
                  >
                    在 GitHub 查看固定提交 <ExternalLink size={13} aria-hidden="true" />
                  </a>
                ) : (
                  <span className="wiki-evpane-muted">未配置外部代码仓库地址</span>
                ))}
              {entry.kind === "raw" && entry.rawViewerHref && (
                <a
                  className="wiki-evpane-extlink"
                  href={entry.rawViewerHref}
                  target="_blank"
                  rel="noreferrer"
                >
                  打开独立原文快照页 <ExternalLink size={13} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
