import { BookOpen, Moon, Sun } from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Link, Outlet, ScrollRestoration, useLocation } from "react-router";
import { getReaderState, subscribeReader } from "../content/wiki/index";
import { DEFAULT_THEME, getTheme, subscribeTheme, toggleTheme } from "../design/theme";
import city from "./intro/city.json";
import { SiteNav } from "./SiteNav";
import { useWikiAssistant, WikiAssistantProvider } from "./wiki/assistant-context";
import { WikiQuickSearch } from "./wiki/QuickSearch";
import { isPlainPrimaryLinkClick } from "./wiki/WikiLink";
import { WikiPanel } from "./wiki/WikiPanel";
import "../design/site.css";
import "../design/knowledge-reader.css";
import "../design/wiki.css";

function isHomePathname(pathname: string): boolean {
  return pathname === "/" || pathname === "/home" || pathname === "/archive/home";
}

function AppShellView({ reader, isHome }: { reader: boolean; isHome: boolean }) {
  const { pathname, search } = useLocation();
  const { pages, revision, mode } = useSyncExternalStore(subscribeReader, getReaderState, getReaderState);
  const assistant = useWikiAssistant();
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => DEFAULT_THEME);
  const isDark = theme === "basalt";
  const handleToggleTheme = useCallback(() => {
    toggleTheme();
  }, []);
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

  const showHeader = !reader && !isHome && !pathname.startsWith("/wiki") && !pathname.startsWith("/dev/");
  const panelClass =
    reader && assistant.panel !== "closed" ? ` is-panel-open is-panel-${assistant.panel}` : "";
  const homeClass = reader && isHome ? ` is-home-merged${homeScrolled ? " is-home-scrolled" : ""}` : "";
  const legacyJourneyStyle = showHeader
    ? ({ "--journey-paper": city.palette.sky, "--journey-ink": city.palette.ink } as CSSProperties)
    : undefined;
  return (
    <div
      className={`min-h-full bg-canvas text-ink${reader ? ` knowledge-reader${homeClass}${panelClass}` : showHeader ? " journey-shell" : ""}`}
      style={legacyJourneyStyle}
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
          <header className="reader-header">
            <Link
              className="reader-brand"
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
              <BookOpen size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>
                AI Infra<small>大模型推理</small>
              </span>
            </Link>
            <div className="reader-header-end">
              <div
                ref={setQuickSearchSlot}
                id="reader-quick-search-slot"
                className="reader-quick-search-slot"
              />
              <SiteNav />
              <button
                type="button"
                className="reader-theme-toggle"
                data-testid="theme-toggle"
                aria-pressed={isDark}
                aria-label={isDark ? "切换暖宣纸昼模式" : "切换玄武岩夜模式"}
                title={isDark ? "当前：玄武岩夜 · 点击切换暖宣纸昼" : "当前：暖宣纸昼 · 点击切换玄武岩夜"}
                onClick={handleToggleTheme}
              >
                {isDark ? (
                  <Sun size={14} strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <Moon size={14} strokeWidth={1.8} aria-hidden="true" />
                )}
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
            evidenceController={assistant.wikiHost?.evidenceController}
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
    pathname === "/dev/atelier" ||
    ["/model", "/hardware"].includes(pathname);
  return (
    <WikiAssistantProvider active={reader}>
      <AppShellView reader={reader} isHome={isHome} />
    </WikiAssistantProvider>
  );
}
