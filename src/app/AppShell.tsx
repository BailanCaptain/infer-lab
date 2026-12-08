import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Link, Outlet, ScrollRestoration, useLocation } from "react-router";
import { getReaderState, subscribeReader } from "../content/wiki/index";
import { DEFAULT_THEME, getTheme, subscribeTheme, toggleTheme } from "../design/theme";
import { SiteNav } from "./SiteNav";
import { useWikiAssistant, WikiAssistantProvider } from "./wiki/assistant-context";
import { WikiQuickSearch } from "./wiki/QuickSearch";
import { isPlainPrimaryLinkClick } from "./wiki/WikiLink";
import { WikiPanel } from "./wiki/WikiPanel";
import "../design/knowledge-reader.css";
import "../design/wiki.css";
import "../design/site.css";

function isHomePathname(pathname: string): boolean {
  return pathname === "/" || pathname === "/home" || pathname === "/archive/home";
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function isInspectorShortcut(event: KeyboardEvent): boolean {
  if (event.isComposing || event.keyCode === 229) return false;
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false;
  if (isEditableTarget(event.target)) return false;
  return event.key.toLowerCase() === "i";
}

function AppShellView({ reader, isHome }: { reader: boolean; isHome: boolean }) {
  const { pathname, search } = useLocation();
  const { pages, revision, mode } = useSyncExternalStore(subscribeReader, getReaderState, getReaderState);
  const assistant = useWikiAssistant();
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => DEFAULT_THEME);
  const isDark = theme === "basalt";
  const inspectorOpen = reader && assistant.panel !== "closed";
  const handleToggleTheme = useCallback(() => {
    toggleTheme();
  }, []);
  const handleToggleInspector = useCallback(
    (trigger?: HTMLElement | null) => {
      assistant.toggleInspector(trigger);
    },
    [assistant],
  );
  const [quickSearchSlot, setQuickSearchSlot] = useState<HTMLDivElement | null>(null);
  const [homeScrolled, setHomeScrolled] = useState(false);

  useEffect(() => {
    if (!isHome) {
      setHomeScrolled(false);
      return;
    }
    const update = () => setHomeScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [isHome]);

  // Global Cmd+I / Ctrl+I shortcut toggles the right 420px Inspector drawer.
  useEffect(() => {
    if (!reader) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isInspectorShortcut(event)) return;
      event.preventDefault();
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      handleToggleInspector(active);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reader, handleToggleInspector]);

  const showHeader = !reader && !isHome && !pathname.startsWith("/wiki") && !pathname.startsWith("/dev/");
  const panelClass = inspectorOpen ? ` is-panel-open is-panel-${assistant.panel}` : "";
  const homeClass = reader && isHome ? ` is-home-merged${homeScrolled ? " is-home-scrolled" : ""}` : "";
  const inspectorShortcut =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
      ? "⌘I"
      : "Ctrl I";

  return (
    <div
      className={`min-h-full bg-canvas text-ink${reader ? ` knowledge-reader${homeClass}${panelClass}` : showHeader ? " journey-shell" : ""}`}
      data-inspector={inspectorOpen ? "open" : undefined}
    >
      {/*
       * 换页时重置滚动位置。react-router 的 hash 路由不会自己做这件事：从一页的底部点链接
       * 跳到另一页，新页面沿用上一页的 scrollY，读者落在文章末尾。ScrollRestoration 在前进
       * （PUSH）时回到顶部，在后退（POP）时恢复原来的位置。
       * 带 `#锚点` 的链接由 WikiPage 的 useLocation 效果接着滚到对应标题。
       */}
      <ScrollRestoration />
      {reader && (
        <>
          <button
            type="button"
            className="reader-skip"
            onClick={() => document.getElementById("main-content")?.focus()}
          >
            跳到正文
          </button>
          <header className="reader-header is-optical">
            <Link
              className="reader-brand optical-brand"
              to="/"
              aria-label="大模型推理首页"
              onClick={(event) => {
                if (isHome && isPlainPrimaryLinkClick(event)) {
                  if (pathname === "/" && !search) {
                    event.preventDefault();
                  }
                  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
                  window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
                }
              }}
            >
              <svg className="optical-monogram" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <rect
                  x="1.5"
                  y="1.5"
                  width="15"
                  height="15"
                  rx="2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
                <rect x="4.5" y="4.5" width="4" height="4" fill="currentColor" />
                <rect
                  x="9.5"
                  y="4.5"
                  width="4"
                  height="4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1"
                />
                <rect
                  x="4.5"
                  y="9.5"
                  width="4"
                  height="4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1"
                />
                <rect x="9.5" y="9.5" width="4" height="4" fill="var(--color-accent)" />
              </svg>
              <span className="optical-brand-name">infer-lab</span>
              <span className="optical-brand-sep" aria-hidden="true">
                ·
              </span>
              <span className="optical-brand-ver">v0.30→main</span>
            </Link>

            <SiteNav />

            <div className="reader-header-end optical-header-tools">
              <div
                ref={setQuickSearchSlot}
                id="reader-quick-search-slot"
                className="reader-quick-search-slot"
              />
              <button
                type="button"
                className="reader-theme-toggle optical-tool-btn optical-theme-switch"
                data-testid="theme-toggle"
                aria-pressed={isDark}
                aria-label={isDark ? "切换为浅色日间模式" : "切换为深色夜间模式"}
                title={
                  isDark
                    ? "当前：深色夜间模式 · 点击切换浅色日间模式"
                    : "当前：浅色日间模式 · 点击切换深色夜间模式"
                }
                onClick={handleToggleTheme}
              >
                <span className="optical-cal-dot" aria-hidden="true" />
                <span className={`optical-cal-label${!isDark ? " is-active" : ""}`}>浅色</span>
                <span className="optical-cal-sep" aria-hidden="true">
                  ·
                </span>
                <span className={`optical-cal-label${isDark ? " is-active" : ""}`}>深色</span>
              </button>
              <button
                type="button"
                className={`optical-tool-btn optical-inspector-btn${inspectorOpen ? " is-active" : ""}`}
                data-testid="chat-open"
                aria-expanded={inspectorOpen}
                aria-label="打开源码与问答抽屉"
                title={`源码实证与知识库问答 (${inspectorShortcut})`}
                onClick={(event) => handleToggleInspector(event.currentTarget)}
              >
                <span className="optical-inspector-label">源码与问答</span>
                <kbd className="optical-kbd">{inspectorShortcut}</kbd>
              </button>
            </div>
          </header>
        </>
      )}
      {showHeader && (
        <>
          <button
            type="button"
            className="site-skip"
            onClick={(event) => {
              event.preventDefault();
              const main = document.getElementById("main-content");
              main?.setAttribute("tabindex", "-1");
              main?.focus();
            }}
          >
            跳到正文
          </button>
          <header className="site-header">
            <Link className="site-brand" to="/">
              <span>
                大模型推理之旅<small>A JOURNEY INTO AI INFRA</small>
              </span>
            </Link>
            <span className="site-header-note">从模型计算，到系统执行</span>
          </header>
        </>
      )}
      <Outlet />
      {reader && (
        <>
          <WikiQuickSearch
            pages={pages}
            revision={revision}
            slot={quickSearchSlot}
            onAfterNavigate={() => assistant.wikiHost?.onQuickSearchNavigate?.()}
          />
          <WikiPanel
            revision={revision}
            mode={mode}
            chat={assistant.chat}
            currentId={assistant.wikiHost?.currentId}
            evidenceController={assistant.wikiHost?.evidenceController ?? assistant.evidenceController}
            layout={assistant.panel}
            lastTriggerRef={assistant.lastTriggerRef}
            onLayout={assistant.setPanel}
            onRefresh={() => assistant.refresh()}
          />
        </>
      )}
    </div>
  );
}

export function AppShell() {
  const { pathname } = useLocation();
  const isHome = isHomePathname(pathname);
  const reader =
    isHome ||
    pathname.startsWith("/wiki") ||
    pathname.startsWith("/tools") ||
    ["/model", "/hardware"].includes(pathname);
  return (
    <WikiAssistantProvider active={reader}>
      <AppShellView reader={reader} isHome={isHome} />
    </WikiAssistantProvider>
  );
}
