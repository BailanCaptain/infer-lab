import { ArrowDown, ArrowRight, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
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

interface LandmarkProjection {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

type ExtendedCityScene = CityScene & {
  focusLandmark?: ((id: string | null) => void) | undefined;
};

interface LandmarkBookLink {
  readonly actId: string;
  readonly actLabel: string;
  readonly pageId: string;
  readonly pageLabel: string;
}

const LANDMARK_ORDER = ["scheduler", "engine", "cache", "gpu", "npu", "fabric"] as const;

const LANDMARK_BOOK_MAP: Readonly<Record<string, LandmarkBookLink>> = {
  scheduler: {
    actId: "act-2-inference",
    actLabel: "第二幕 · 推理系统",
    pageId: "continuous-batching",
    pageLabel: "连续批处理调度",
  },
  engine: {
    actId: "act-2-inference",
    actLabel: "第二幕 · 推理系统",
    pageId: "request-overview",
    pageLabel: "一条请求的完整旅程",
  },
  cache: {
    actId: "act-2-inference",
    actLabel: "第二幕 · 推理系统",
    pageId: "kv-cache-memory-profiling",
    pageLabel: "KV Cache 显存预算",
  },
  gpu: {
    actId: "act-1-model",
    actLabel: "第一幕 · 穿过模型",
    pageId: "attention-qkv",
    pageLabel: "Attention 与矩阵计算",
  },
  npu: {
    actId: "act-3-scale",
    actLabel: "第三幕 · 突破单卡",
    pageId: "hardware-devices",
    pageLabel: "昇腾硬件与 AI Core",
  },
  fabric: {
    actId: "act-3-scale",
    actLabel: "第三幕 · 突破单卡",
    pageId: "collective-communication",
    pageLabel: "HCCL 与多卡并行",
  },
};

const ORDERED_LANDMARKS = LANDMARK_ORDER.map((id) => city.landmarks.find((l) => l.id === id)).filter(
  (l): l is (typeof city.landmarks)[number] => Boolean(l),
);

/** 记录已在当前会话中访问过的首页历史条目 key，避免浏览器后退 POP 时覆盖 ScrollRestoration */
const visitedHomeLocationKeys = new Set<string>();

export function HomePage() {
  const heroRef = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const entrance = useRef<HTMLAnchorElement>(null);
  const directorySectionRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ExtendedCityScene | undefined>(undefined);
  const heroVisibleRef = useRef(true);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [touring, setTouring] = useState(false);
  const [activeLandmarkId, setActiveLandmarkId] = useState<string | null>(null);
  const [pinnedLandmarkId, setPinnedLandmarkId] = useState<string | null>(null);
  const [placardVisibleId, setPlacardVisibleId] = useState<string | null>(null);
  const projectionRef = useRef<LandmarkProjection | null>(null);
  const placardAnchorRef = useRef<HTMLDivElement | null>(null);
  const placardCardRef = useRef<HTMLElement | null>(null);
  const activeLandmarkRef = useRef<string | null>(null);
  activeLandmarkRef.current = activeLandmarkId;
  const pinnedRef = useRef<string | null>(null);
  pinnedRef.current = pinnedLandmarkId;

  const applyPlacardTransform = useCallback((proj: LandmarkProjection | null) => {
    const anchorEl = placardAnchorRef.current;
    if (!anchorEl || !proj) return;
    const hostEl = host.current;
    const stageWidth = hostEl?.clientWidth ?? 1000;
    const hostRect = hostEl?.getBoundingClientRect();
    const visibleRightEdge = hostRect ? Math.min(stageWidth, window.innerWidth - hostRect.left) : stageWidth;
    const alignRight = proj.x > visibleRightEdge - 276;
    const placeBelow = proj.y < 210;
    anchorEl.style.transform = `translate3d(${Math.round(proj.x)}px, ${Math.round(proj.y)}px, 0)`;
    anchorEl.classList.toggle("is-below", placeBelow);
    const cardEl = placardCardRef.current;
    if (cardEl) {
      cardEl.classList.toggle("is-align-right", alignRight);
      cardEl.classList.toggle("is-below", placeBelow);
    }
  }, []);

  const syncSceneSuspend = useCallback(() => {
    const hoverOrFocus = Boolean(entrance.current?.matches(":hover, :focus"));
    sceneRef.current?.suspend(!heroVisibleRef.current || hoverOrFocus);
  }, []);

  const clearTimers = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const clearLandmark = useCallback(() => {
    clearTimers();
    projectionRef.current = null;
    setPinnedLandmarkId(null);
    setActiveLandmarkId(null);
    setPlacardVisibleId(null);
    sceneRef.current?.focusLandmark?.(null);
  }, [clearTimers]);

  const focusLandmarkId = useCallback(
    (id: string, pin: boolean) => {
      clearTimers();
      setActiveLandmarkId(id);
      if (pin) setPinnedLandmarkId(id);
      sceneRef.current?.focusLandmark?.(id);
    },
    [clearTimers],
  );

  const handleLegendEnter = useCallback((id: string) => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (pinnedRef.current) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      hoverTimerRef.current = null;
      setActiveLandmarkId(id);
      sceneRef.current?.focusLandmark?.(id);
    }, 90);
  }, []);

  const handleLegendLeave = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (pinnedRef.current) return;
    leaveTimerRef.current = setTimeout(() => {
      leaveTimerRef.current = null;
      if (!pinnedRef.current) {
        projectionRef.current = null;
        setActiveLandmarkId(null);
        setPlacardVisibleId(null);
        sceneRef.current?.focusLandmark?.(null);
      }
    }, 150);
  }, []);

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
    const headerHeight = header ? header.getBoundingClientRect().height : 44;
    const top = Math.max(0, window.scrollY + element.getBoundingClientRect().top - headerHeight - 4);
    window.scrollTo({ top, behavior });
  }, []);

  useEffect(() => {
    if (navigationType === "POP" && visitedHomeLocationKeys.has(location.key)) return;
    const frame = requestAnimationFrame(() => {
      visitedHomeLocationKeys.add(location.key);
      if (sectionParam === "toc") {
        const target = document.getElementById("book-directory") ?? directorySectionRef.current;
        scrollToElement(target, "auto");
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [sectionParam, navigationType, location.key, scrollToElement]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clearTimers();
        projectionRef.current = null;
        setPinnedLandmarkId(null);
        setActiveLandmarkId(null);
        setPlacardVisibleId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearTimers]);

  useEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        heroVisibleRef.current = entries[0]?.isIntersecting ?? true;
        syncSceneSuspend();
      },
      { rootMargin: "-44px 0px 0px 0px", threshold: 0.05 },
    );
    observer.observe(heroEl);
    return () => observer.disconnect();
  }, [syncSceneSuspend]);

  useEffect(() => {
    document.title = "大模型推理之旅 · AI Infra";
    let cancelled = false;
    let interacted = false;
    let scene: ExtendedCityScene | undefined;
    import("../intro/cityScene")
      .then(({ createCityScene }) => {
        if (cancelled || !host.current) return;
        const callbacks = {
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
          onLandmarkSelect: (id: string | null) => {
            if (cancelled) return;
            clearTimers();
            if (id) {
              setActiveLandmarkId(id);
              setPinnedLandmarkId(id);
              scene?.focusLandmark?.(id);
            } else if (activeLandmarkRef.current !== null) {
              projectionRef.current = null;
              setActiveLandmarkId(null);
              setPinnedLandmarkId(null);
              setPlacardVisibleId(null);
              scene?.focusLandmark?.(null);
            }
          },
          onLandmarkProject: (proj: LandmarkProjection | null) => {
            if (cancelled) return;
            projectionRef.current = proj;
            const nextVisibleId = proj?.visible ? proj.id : null;
            setPlacardVisibleId((prev) => (prev === nextVisibleId ? prev : nextVisibleId));
            applyPlacardTransform(proj);
          },
        };
        scene = createCityScene(
          host.current,
          callbacks as Parameters<typeof createCityScene>[1],
        ) as ExtendedCityScene;
        sceneRef.current = scene;
        syncSceneSuspend();
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
      clearTimers();
      scene?.dispose();
      sceneRef.current = undefined;
    };
  }, [syncSceneSuspend, clearTimers, applyPlacardTransform]);

  const handleJumpDirectory = () => {
    const target = document.getElementById("book-directory") ?? directorySectionRef.current;
    const reduced =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scrollToElement(target, reduced ? "auto" : "smooth");
  };

  const activeLandmark = activeLandmarkId
    ? ORDERED_LANDMARKS.find((item) => item.id === activeLandmarkId)
    : undefined;
  const activeBookLink = activeLandmark ? LANDMARK_BOOK_MAP[activeLandmark.id] : undefined;
  const showPlacard = Boolean(activeLandmark && activeBookLink && placardVisibleId === activeLandmark.id);

  useLayoutEffect(() => {
    if (showPlacard && placardVisibleId && projectionRef.current) {
      applyPlacardTransform(projectionRef.current);
    }
  }, [showPlacard, placardVisibleId, applyPlacardTransform]);

  return (
    <main className="home-merged" id="main-content" tabIndex={-1} aria-label="大模型推理之旅与全书目录">
      <section className="inference-journey" ref={heroRef} aria-label="大模型推理之旅封面">
        <div className="city-stage" ref={host} data-testid="city-scene" />
        <div className="city-atmosphere" />

        {showPlacard && activeLandmark && activeBookLink && (
          <div className="city-placard-layer" aria-live="polite">
            <div ref={placardAnchorRef} className="city-placard-anchor">
              <span className="city-placard-dot" aria-hidden="true" />
              <span className="city-placard-plumb" aria-hidden="true" />
              <aside
                ref={placardCardRef}
                className="city-placard-card"
                data-testid={`city-placard-${activeLandmark.id}`}
                aria-label={`${activeLandmark.title}展签`}
                onMouseEnter={() => {
                  if (leaveTimerRef.current) {
                    clearTimeout(leaveTimerRef.current);
                    leaveTimerRef.current = null;
                  }
                }}
                onMouseLeave={handleLegendLeave}
              >
                <div className="city-placard-head">
                  <span className="city-placard-eyebrow">
                    {activeLandmark.brand} · {activeLandmark.english}
                  </span>
                  <button
                    type="button"
                    className="city-placard-close"
                    aria-label="收起地标展签"
                    onClick={clearLandmark}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
                <h2 className="city-placard-title">{activeLandmark.title}</h2>
                <p className="city-placard-desc">{activeLandmark.description}</p>
                <div className="city-placard-actions">
                  <Link
                    className="city-placard-link"
                    to={`/wiki/${activeBookLink.pageId}`}
                    onMouseEnter={() => prefetchPage(activeBookLink.pageId)}
                    onFocus={() => prefetchPage(activeBookLink.pageId)}
                  >
                    <span>查看对应章节</span>
                    <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    className="city-placard-act-btn"
                    onClick={() => {
                      clearLandmark();
                      const actEl = document.getElementById(`home-${activeBookLink.actId}`);
                      scrollToElement(actEl ?? directorySectionRef.current);
                    }}
                  >
                    {activeBookLink.actLabel}
                  </button>
                </div>
              </aside>
            </div>
          </div>
        )}

        <header className="city-intro">
          <p className="city-eyebrow">A JOURNEY INTO AI INFRA · V0.30.0</p>
          <h1>
            大模型<span>推理之旅</span>
          </h1>
          <p className="city-description">
            从一次计算，
            <br />
            走进大模型推理的世界。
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
              <ArrowRight size={17} strokeWidth={1.6} aria-hidden="true" />
            </Link>
            <button
              type="button"
              className="city-toc-jump"
              data-testid="home-jump-directory"
              onClick={handleJumpDirectory}
            >
              <span>浏览目录</span>
              <ArrowDown size={15} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="city-footer-bar">
          {status === "ready" && (
            <nav className="city-landmark-legend" aria-label="算力之城六大地标图例">
              <span className="city-legend-prefix">LANDMARKS</span>
              {ORDERED_LANDMARKS.map((landmark, idx) => {
                const isActive = activeLandmarkId === landmark.id;
                return (
                  <span key={landmark.id} className="city-legend-item">
                    {idx > 0 && (
                      <span className="city-legend-dot" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <button
                      type="button"
                      className="city-legend-btn"
                      aria-pressed={isActive}
                      data-testid={`city-legend-${landmark.id}`}
                      onMouseEnter={() => handleLegendEnter(landmark.id)}
                      onMouseLeave={handleLegendLeave}
                      onFocus={() => handleLegendEnter(landmark.id)}
                      onBlur={handleLegendLeave}
                      onClick={() => {
                        if (pinnedLandmarkId === landmark.id) {
                          clearLandmark();
                        } else {
                          focusLandmarkId(landmark.id, true);
                        }
                      }}
                    >
                      {landmark.title}
                    </button>
                  </span>
                );
              })}
            </nav>
          )}
          <div className="city-footer">
            <span>
              四幕两馆 · {toc.length} 章 · {pages.length} 篇 · 主基线 v0.30.0
            </span>
            {status === "ready" ? (
              <span className="city-interaction-hint">
                {touring ? "拖动旋转沙盘 · 点选地标看展签" : "拖动换个角度 · Esc 复位全景"}
              </span>
            ) : (
              <span role="status">
                {status === "loading" ? "正在展开城市…" : "场景暂未载入，仍可开始阅读"}
              </span>
            )}
          </div>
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
          initialCoreOnly={modeParam === undefined ? true : modeParam === "core-26"}
          embedded
          onPrefetchPage={prefetchPage}
        />
      </div>
    </main>
  );
}
