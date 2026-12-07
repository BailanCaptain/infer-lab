import { getTheme, subscribeTheme, type ThemeMode } from "../../design/theme";

const BASALT_DEFAULTS = {
  paper: "#1a201e",
  canvas: "#131716",
  ink: "#eae7df",
  muted: "#9aa5a0",
  line: "#2f3a36",
  data: "#7ca4eb",
  result: "#58b99d",
  board: "#26302d",
  metal: "#34413d",
  chip: "#2b3b36",
  memory: "#30413c",
  weight: "#de8f84",
  weightSoft: "#4e3330",
  wire: "#556862",
  resid: ["#7ca4eb", "#243147"] as [string, string],
  norm: ["#6cc7ad", "#1f3c34"] as [string, string],
  kda: ["#a596de", "#302b47"] as [string, string],
  dense: ["#de8f84", "#472e2b"] as [string, string],
  embed: ["#d7a95f", "#403420"] as [string, string],
};

const PORCELAIN_DEFAULTS = {
  paper: "#fbfaf6",
  canvas: "#f5f2ea",
  ink: "#17211f",
  muted: "#54615d",
  line: "#d8d6ce",
  data: "#85a9ec",
  result: "#087f73",
  board: "#eff1ef",
  metal: "#e5e8e6",
  chip: "#286151",
  memory: "#495d7d",
  weight: "#e0948b",
  weightSoft: "#f1ccc7",
  wire: "#7c8782",
  resid: ["#85a9ec", "#dce7fa"] as [string, string],
  norm: ["#78c8b0", "#d8f1e9"] as [string, string],
  kda: ["#9d8ad9", "#e7e1f7"] as [string, string],
  dense: ["#e0948b", "#f6dfdc"] as [string, string],
  embed: ["#c79b4b", "#f4ead4"] as [string, string],
};

/** CSS tokens are the single source for the article's 2D and 3D colors, with porcelain/basalt parity. */
export function scenePalette(host: HTMLElement) {
  const theme: ThemeMode = getTheme();
  const isBasalt = theme === "basalt";
  const defaults = isBasalt ? BASALT_DEFAULTS : PORCELAIN_DEFAULTS;
  const css = typeof getComputedStyle === "function" ? getComputedStyle(host) : null;
  const read = (name: string, fallback: string) => {
    const raw = css?.getPropertyValue(`--scene-${name}`).trim();
    if (!raw) return fallback;
    // Guard against stale light-only scene tokens when active theme is basalt.
    if (
      isBasalt &&
      (raw.toLowerCase() === "#fbfaf6" || raw.toLowerCase() === "#f5f2ea" || raw.toLowerCase() === "#17211f")
    ) {
      return fallback;
    }
    return raw;
  };
  return {
    theme,
    isBasalt,
    paper: read("paper", defaults.paper),
    canvas: css?.getPropertyValue("--color-canvas").trim() || defaults.canvas,
    ink: read("ink", defaults.ink),
    muted: read("muted", defaults.muted),
    line: read("line", defaults.line),
    data: read("data", defaults.data),
    result: read("result", defaults.result),
    board: read("board", defaults.board),
    metal: read("metal", defaults.metal),
    chip: read("chip", defaults.chip),
    memory: read("memory", defaults.memory),
    weight: read("weight", defaults.weight),
    weightSoft: read("weight-soft", defaults.weightSoft),
    wire: read("wire", defaults.wire),
    resid: [read("resid", defaults.resid[0]), read("resid-soft", defaults.resid[1])] as [string, string],
    norm: [read("norm", defaults.norm[0]), read("norm-soft", defaults.norm[1])] as [string, string],
    kda: [read("kda", defaults.kda[0]), read("kda-soft", defaults.kda[1])] as [string, string],
    dense: [read("dense", defaults.dense[0]), read("dense-soft", defaults.dense[1])] as [string, string],
    embed: [read("embed", defaults.embed[0]), read("embed-soft", defaults.embed[1])] as [string, string],
  };
}

/** Subscribe a 3D scene to live porcelain <-> basalt theme switches (event + data-theme observer). */
export function subscribeSceneTheme(onChange: (theme: ThemeMode) => void): () => void {
  let current = getTheme();
  const notify = () => {
    const next = getTheme();
    if (next === current) return;
    current = next;
    onChange(next);
  };
  const unsub = subscribeTheme(notify);
  let observer: MutationObserver | null = null;
  if (
    typeof MutationObserver !== "undefined" &&
    typeof document !== "undefined" &&
    document.documentElement
  ) {
    observer = new MutationObserver(notify);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }
  return () => {
    unsub();
    observer?.disconnect();
  };
}
