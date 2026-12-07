export type ThemeMode = "porcelain" | "basalt";

export const THEME_STORAGE_KEY = "infer-lab-theme";
export const THEME_CHANGE_EVENT = "infer-theme-change";
export const DEFAULT_THEME: ThemeMode = "porcelain";

export interface ThemePalette {
  readonly theme: ThemeMode;
  readonly canvas: string;
  readonly surface: string;
  readonly surfaceSunken: string;
  readonly surfaceElevated: string;
  readonly ink: string;
  readonly inkMuted: string;
  readonly inkFaint: string;
  readonly line: string;
  readonly readerAccent: string;
  readonly accent: string;
}

const FALLBACK_PALETTES: Readonly<Record<ThemeMode, Omit<ThemePalette, "theme">>> = {
  porcelain: {
    canvas: "#f5f2ea",
    surface: "#fbfaf6",
    surfaceSunken: "#ece9df",
    surfaceElevated: "#ffffff",
    ink: "#17211f",
    inkMuted: "#54615d",
    inkFaint: "#6e7975",
    line: "#d8d6ce",
    readerAccent: "#286151",
    accent: "#d9532f",
  },
  basalt: {
    canvas: "#131716",
    surface: "#1a201e",
    surfaceSunken: "#0f1312",
    surfaceElevated: "#212926",
    ink: "#eae7df",
    inkMuted: "#9aa5a0",
    inkFaint: "#727e79",
    line: "#2c3532",
    readerAccent: "#58b99d",
    accent: "#ef6b48",
  },
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "porcelain" || value === "basalt";
}

function readStoredTheme(): ThemeMode | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function getTheme(): ThemeMode {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const attr = document.documentElement?.dataset?.theme;
  if (isThemeMode(attr)) return attr;
  return readStoredTheme() ?? DEFAULT_THEME;
}

export function applyTheme(theme: ThemeMode, options?: { persist?: boolean; emit?: boolean }): ThemeMode {
  const next: ThemeMode = isThemeMode(theme) ? theme : DEFAULT_THEME;
  const persist = options?.persist ?? true;
  const emit = options?.emit ?? true;

  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = next;
    if (document.documentElement.style) {
      document.documentElement.style.colorScheme = next === "basalt" ? "dark" : "light";
    }
  }

  if (persist && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota / private-mode restrictions.
    }
  }

  if (emit && typeof window !== "undefined" && typeof CustomEvent === "function") {
    const event = new CustomEvent(THEME_CHANGE_EVENT, {
      bubbles: true,
      detail: { theme: next },
    });
    if (typeof document !== "undefined" && typeof document.documentElement?.dispatchEvent === "function") {
      document.documentElement.dispatchEvent(event);
    } else if (typeof window.dispatchEvent === "function") {
      window.dispatchEvent(event);
    }
  }

  return next;
}

export function initTheme(): ThemeMode {
  const initial = getTheme();
  return applyTheme(initial, { persist: false, emit: false });
}

export function toggleTheme(): ThemeMode {
  const next: ThemeMode = getTheme() === "basalt" ? "porcelain" : "basalt";
  return applyTheme(next);
}

export function subscribeTheme(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const onThemeEvent = () => listener();
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    const synced = isThemeMode(event.newValue) ? event.newValue : DEFAULT_THEME;
    applyTheme(synced, { persist: false, emit: false });
    listener();
  };

  window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
  window.addEventListener("storage", onStorage);

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver === "function" && typeof document !== "undefined" && document.documentElement) {
    observer = new MutationObserver(() => listener());
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }

  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.removeEventListener("storage", onStorage);
    observer?.disconnect();
  };
}

export function readThemeColor(cssVarName: string, fallback = ""): string {
  if (typeof window === "undefined" || typeof document === "undefined" || !document.documentElement) {
    return fallback;
  }
  const normalized = cssVarName.startsWith("--") ? cssVarName : `--${cssVarName}`;
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(normalized).trim();
  return value || fallback;
}

export function getThemePalette(): ThemePalette {
  const theme = getTheme();
  const fb = FALLBACK_PALETTES[theme];
  return {
    theme,
    canvas: readThemeColor("--color-canvas", fb.canvas),
    surface: readThemeColor("--color-surface", fb.surface),
    surfaceSunken: readThemeColor("--color-surface-sunken", fb.surfaceSunken),
    surfaceElevated: readThemeColor("--color-surface-elevated", fb.surfaceElevated),
    ink: readThemeColor("--color-ink", fb.ink),
    inkMuted: readThemeColor("--color-ink-muted", fb.inkMuted),
    inkFaint: readThemeColor("--color-ink-faint", fb.inkFaint),
    line: readThemeColor("--color-line", fb.line),
    readerAccent: readThemeColor("--color-reader-accent", fb.readerAccent),
    accent: readThemeColor("--color-accent", fb.accent),
  };
}
