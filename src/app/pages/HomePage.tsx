import { ArrowDown, ArrowRight } from "lucide-react";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, useLocation, useNavigationType } from "react-router";
import { ensurePage, getReaderState, subscribeReader } from "../../content/wiki/index";
import { pageShortTitle } from "../../content/wiki/param-display";
import { resolveCanonicalPageId } from "../../content/wiki/schema";
import { buildToc } from "../../content/wiki/toc";
import city from "../intro/city.json";
import type { CityScene } from "../intro/cityScene";
import { FIRST_PAGE_ID, Landing } from "../wiki/BookDirectory";
import { useLastReadPageId } from "../wiki/readingProgressStore";
import "../../design/city.css";

/** 记录已在当前会话中访问过的首页历史条目 key，避免浏览器后退 POP 时覆盖 ScrollRestoration */
const visitedHomeLocationKeys = new Set<string>();

export function HomePage() {
  const heroRef = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const entrance = useRef<HTMLAnchorElement>(null);
  const directorySectionRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CityScene | undefined>(undefined);
  const heroVisibleRef = useRef(true);

  const syncSceneSuspend = useCallback(() => {
    const hoverOrFocus = Boolean(entrance.current?.matches(":hover, :focus"));
    sceneRef.current?.suspend(!heroVisibleRef.current || hoverOrFocus);
  }, []);

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [touring, setTouring] = useState(false);

  const location = useLocation();
  const navigationType = useNavigationType();
  const { pages, skipped } = useSyncExternalStore(subscribeReader, getReaderState, getReaderState);
  const toc = useMemo(() => buildToc(pages), [pages]);
  const rawLastReadId = useLastReadPageId();

  const resumeEntry = useMemo(() => {
    if (!rawLastReadId) return undefined;
    const canonical = resolveCanonicalPageId(pages, rawLastReadId, skipped);
    if (!canonical) return undefined;
    return pages.find((p) => p.id === canonical);
  }, [rawLastReadId, pages, skipped]);

  const primaryTargetId = resumeEntry?.id ?? FIRST_PAGE_ID;
  const primaryLabel = resumeEntry ? `继续阅读 · ${pageShortTitle(resumeEntry)}` : "开始阅读 · 第 01 篇";

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const sectionParam = searchParams.get("section");
  const focusParam = searchParams.get("focus") ?? undefined;
  const rawMode = searchParams.get("mode");
  const modeParam = rawMode === "core-26" || rawMode === "all" || rawMode === "params" ? rawMode : undefined;

  const prefetchPage = useCallback((targetId: string | undefined) => {
    if (!targetId) return;
    void ensurePage(targetId).catch(() => {});
  }, []);

  const scrollToElement = useCallback((element: HTMLElement | null, behavior: ScrollBehavior = "smooth") => {
    if (!element) return;
    const header = document.querySelector<HTMLElement>(".reader-header");
    const headerHeight = header ? header.getBoundingClientRect().height : 80;
    const top = Math.max(0, window.scrollY + element.getBoundingClientRect().top - headerHeight - 8);
    window.scrollTo({ top, behavior });
  }, []);

  // 从正文/旧路由或直链带着 ?section=toc 来到合体首页时自动定位到全景与目录区；
  // 浏览器后退/前进（POP 回到已访问过的历史条目）时完全尊重 ScrollRestoration，不抢滚。
  // 必须在 requestAnimationFrame 回调内登记 visitedHomeLocationKeys，
  // 避免 React StrictMode 首次双挂载时 pass #1 提前写入导致 pass #2 误跳过自动滚动。
  useEffect(() => {
    if (navigationType === "POP" && visitedHomeLocationKeys.has(location.key)) return;
    const frame = requestAnimationFrame(() => {
      visitedHomeLocationKeys.add(location.key);
      if (sectionParam === "toc") {
        scrollToElement(directorySectionRef.current, "auto");
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [sectionParam, navigationType, location.key, scrollToElement]);

  // 滚出首屏 3D 封面区时自动挂起 WebGL 环绕绘制，避免阅读下方目录时白耗 GPU。
  useEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        heroVisibleRef.current = entries[0]?.isIntersecting ?? true;
        syncSceneSuspend();
      },
      { threshold: 0.05 },
    );
    observer.observe(heroEl);
    return () => observer.disconnect();
  }, [syncSceneSuspend]);

  useEffect(() => {
    document.title = "大模型推理之旅 · AI Infra";
    let cancelled = false;
    let interacted = false;
    let scene: CityScene | undefined;
    import("../intro/cityScene")
      .then(({ createCityScene }) => {
        if (cancelled || !host.current) return;
        scene = createCityScene(host.current, {
          onLoad: () => {
            setStatus("ready");
            if (!interacted) setTouring(scene?.tour(true) ?? false);
          },
          onProgress: () => {},
          onError: () => setStatus("error"),
          onInteract: () => {
            interacted = true;
            setTouring(false);
          },
        });
        sceneRef.current = scene;
        syncSceneSuspend();
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = undefined;
    };
  }, [syncSceneSuspend]);

  const handleJumpDirectory = () => {
    const target = document.getElementById("book-directory") ?? directorySectionRef.current;
    const reduced =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scrollToElement(target, reduced ? "auto" : "smooth");
  };

  return (
    <main
      className="home-merged"
      id="main-content"
      tabIndex={-1}
      aria-label="大模型推理之旅与全书目录"
      style={{ "--city-paper": city.palette.sky, "--city-ink": city.palette.ink } as CSSProperties}
    >
      <section className="inference-journey" ref={heroRef} aria-label="大模型推理之旅封面">
        <div className="city-stage" ref={host} data-testid="city-scene" />
        <div className="city-atmosphere" />
        <header className="city-intro">
          <p className="city-eyebrow">A JOURNEY INTO AI INFRA</p>
          <h1>
            大模型<span>推理之旅</span>
          </h1>
          <p className="city-description">
            从一次计算，走进大模型推理的世界——
            <br />
            一本带 3D 交互、源码核对与昇腾排障工作台的工程专著。
          </p>
          <div className="city-actions">
            <Link
              className="city-enter wiki-start-link"
              to={`/wiki/${primaryTargetId}`}
              data-testid="wiki-start-link"
              ref={entrance}
              onMouseEnter={() => {
                syncSceneSuspend();
                prefetchPage(primaryTargetId);
              }}
              onMouseLeave={syncSceneSuspend}
              onFocus={() => {
                syncSceneSuspend();
                prefetchPage(primaryTargetId);
              }}
              onBlur={syncSceneSuspend}
            >
              <span>{primaryLabel}</span>
              <ArrowRight size={19} strokeWidth={1.6} aria-hidden="true" />
            </Link>
            <button
              type="button"
              className="city-toc-jump"
              data-testid="home-jump-directory"
              onClick={handleJumpDirectory}
            >
              <ArrowDown size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>浏览四幕目录（{pages.length} 篇）</span>
            </button>
          </div>
        </header>
        <div className="city-footer">
          <span>
            四幕两馆 · {toc.length} 章 · {pages.length} 篇 · 主基线 v0.30.0
          </span>
          {status === "ready" ? (
            <span className="city-interaction-hint">
              {touring ? "自动环绕 · 拖动旋转 · 滚轮向下看目录" : "拖动城市换角度 · 滚轮向下看目录"}
            </span>
          ) : (
            <span role="status">{status === "loading" ? "正在展开城市…" : "场景暂未载入，仍可开始阅读"}</span>
          )}
        </div>
      </section>

      <div
        id="home-directory-section"
        ref={directorySectionRef}
        className="home-directory-body"
        data-testid="home-directory-section"
      >
        <Landing
          count={pages.length}
          toc={toc}
          focusId={focusParam}
          mode={modeParam}
          embedded
          onPrefetchPage={prefetchPage}
        />
      </div>
    </main>
  );
}
