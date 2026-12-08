import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import "./design/tokens.css";
import { initTheme } from "./design/theme";

initTheme();

const root = document.getElementById("root");
if (!root) throw new Error("#root 不存在");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Load heavy unicode-range CJK & 600-weight font slices asynchronously after first paint so
// synchronous render-blocking index.css stays lean (< 130 KB) while avoiding synthetic bolding.
const loadDeferredFonts = () => {
  void Promise.all([
    import("@fontsource/jetbrains-mono/600.css"),
    import("@fontsource/noto-sans-sc/400.css"),
    import("@fontsource/noto-sans-sc/500.css"),
    import("@fontsource/noto-sans-sc/600.css"),
    import("@fontsource/noto-sans-sc/700.css"),
    import("@fontsource/noto-serif-sc/500.css"),
    import("@fontsource/noto-serif-sc/600.css"),
  ]);
};

if (typeof window !== "undefined") {
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => loadDeferredFonts());
  } else {
    queueMicrotask(loadDeferredFonts);
  }
}
