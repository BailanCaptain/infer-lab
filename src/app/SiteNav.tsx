import { BookOpen, Box, Cpu, House, Wrench } from "lucide-react";
import { Link, useLocation } from "react-router";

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
  if (pathname === "/chapters" || pathname.startsWith("/wiki")) return "/wiki";
  if (pathname.startsWith("/tools")) return "/tools";
  if (pathname === "/" || pathname === "/archive/home") return "/home";
  return pathname;
}

export function SiteNav() {
  const { pathname } = useLocation();
  const current = resolveSiteNavCurrent(pathname);
  return (
    <nav className="site-nav" aria-label="全站导航">
      {ENTRANCES.map((item) => {
        const { to, label, title, detail, icon: Icon, kind } = item;
        const badge = "badge" in item ? item.badge : undefined;
        const active = current === to;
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
            to={to}
            aria-label={label}
            className={cls || undefined}
            aria-current={active ? "page" : undefined}
          >
            <Icon size={20} aria-hidden="true" />
            <span>
              <strong>
                {title}
                {badge && (
                  <span className="site-nav-tag" aria-hidden="true">
                    {badge}
                  </span>
                )}
              </strong>
              <small>{detail}</small>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
