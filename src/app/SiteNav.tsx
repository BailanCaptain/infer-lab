import { BookOpen, Box, Cpu, House, Wrench } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";
import { Link, useLocation } from "react-router";
import { getReaderState, subscribeReader } from "../content/wiki/index";
import { resolveCanonicalPageId } from "../content/wiki/schema";
import { FIRST_PAGE_ID, useLastReadPageId } from "./wiki/readingProgressStore";
import { isPlainPrimaryLinkClick } from "./wiki/WikiLink";

const ENTRANCES = [
  { to: "/home", label: "首页", title: "首页", detail: "展开大模型推理之旅", icon: House, kind: "home" },
  {
    to: "/wiki",
    label: "主章节",
    title: "主章节",
    detail: "按主题阅读完整内容",
    icon: BookOpen,
    kind: "wiki",
  },
  {
    to: "/model",
    label: "模型",
    title: "模型探索",
    detail: "观察 Qwen3 与 GLM 的计算过程",
    icon: Box,
    kind: "3d",
    badge: "3D",
  },
  {
    to: "/hardware",
    label: "硬件",
    title: "硬件探索",
    detail: "从机柜走进芯片",
    icon: Cpu,
    kind: "3d",
    badge: "3D",
  },
  {
    to: "/tools",
    label: "部署与排障",
    title: "部署与排障",
    detail: "算卡数、检命令、查报错",
    icon: Wrench,
    kind: "workbench",
  },
] as const;

export function resolveSiteNavCurrent(pathname: string): string {
  if (
    pathname === "/chapters" ||
    pathname.startsWith("/chapters/") ||
    pathname.startsWith("/wiki") ||
    pathname === "/dev/atelier"
  ) {
    return "/wiki";
  }
  if (pathname.startsWith("/tools")) return "/tools";
  if (pathname === "/" || pathname === "/home" || pathname === "/archive/home") return "/home";
  return pathname;
}

export function SiteNav() {
  const { pathname, search } = useLocation();
  const current = resolveSiteNavCurrent(pathname);
  const { pages, skipped } = useSyncExternalStore(subscribeReader, getReaderState, getReaderState);
  const rawLastReadId = useLastReadPageId();
  const resolvedLastReadId = useMemo(() => {
    if (!rawLastReadId) return undefined;
    return resolveCanonicalPageId(pages, rawLastReadId, skipped);
  }, [rawLastReadId, pages, skipped]);
  const wikiTargetTo = `/wiki/${resolvedLastReadId ?? FIRST_PAGE_ID}`;
  const isHome = current === "/home";

  return (
    <nav className="site-nav" aria-label="全站导航">
      {ENTRANCES.map((item) => {
        const { to, label, title, detail, icon: Icon, kind } = item;
        const badge = "badge" in item ? item.badge : undefined;
        const active = current === to;
        const targetTo = kind === "wiki" ? wikiTargetTo : to;
        const cls = [
          active ? "active" : "",
          kind === "home" ? "is-nav-home" : "",
          kind === "3d" ? "is-nav-3d" : "",
          kind === "workbench" ? "is-nav-workbench" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <Link
            key={to}
            to={targetTo}
            aria-label={label}
            title={detail}
            className={cls || undefined}
            aria-current={active ? "page" : undefined}
            onClick={
              kind === "home" && isHome
                ? (event) => {
                    if (!isPlainPrimaryLinkClick(event)) return;
                    if (pathname === "/home" && !search) {
                      event.preventDefault();
                    }
                    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
                    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
                  }
                : undefined
            }
          >
            <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
            <strong>
              {title}
              {badge && (
                <span className="site-nav-tag" aria-hidden="true">
                  {badge}
                </span>
              )}
            </strong>
          </Link>
        );
      })}
    </nav>
  );
}
