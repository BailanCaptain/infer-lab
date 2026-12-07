import { mountHardwareViewer } from './viewer.js';

const HARDWARE_BASE_CSS = `
:host {
  display: block;
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  font-family: var(--journey-font-sans, "Inter Variable", "Noto Sans SC", system-ui, sans-serif);
}
* { box-sizing: border-box; }
button, input, select { font: inherit; }
button { cursor: pointer; border: 0; color: inherit; background: transparent; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible {
  outline: 2px solid var(--rust);
  outline-offset: 3px;
}
button:disabled { opacity: 0.38; cursor: default; }

.hw-root {
  --reader-paper: #faf8f3;
  --reader-sidebar: #f2efe7;
  --reader-accent: #286151;
  --reader-accent-hover: #1d4b3e;
  --reader-active: #e4eee9;
  --reader-line: #dcd9cf;
  --page: var(--reader-paper);
  --card: #ffffff;
  --paper: #fcfcfa;
  --line: var(--reader-line);
  --line2: #bdc9bf;
  --ink: #242d27;
  --ink2: #435348;
  --muted: #69766d;
  --soft: var(--reader-active);
  --rust: var(--reader-accent);
  position: relative;
  width: 100%;
  height: 100%;
  margin: 0;
  overflow: hidden;
  font-family: var(--journey-font-sans, "Inter Variable", "Noto Sans SC", system-ui, sans-serif);
  color: var(--ink);
  background: var(--reader-sidebar);
  color-scheme: light;
}

.hw-root[data-theme="basalt"] {
  --reader-paper: #161b19;
  --reader-sidebar: #101413;
  --reader-accent: #58b99d;
  --reader-accent-hover: #74cfb4;
  --reader-active: #1e312b;
  --reader-line: #2a3431;
  --page: #131716;
  --card: #1a201e;
  --paper: #1a201e;
  --line: #2d3734;
  --line2: #41504b;
  --ink: #eae7df;
  --ink2: #c5ccc7;
  --muted: #98a49f;
  --soft: #1f2c28;
  --rust: #58b99d;
  color: var(--ink);
  background: #131716;
  color-scheme: dark;
}

#stage, header, .dock, .viewtools, .transport, .actions, .component-list, .model-picker {
  -webkit-user-select: none;
  user-select: none;
}
#stage { position: absolute; inset: 0; overflow: hidden; }
canvas { display: block; touch-action: none; }

#callouts { position: absolute; inset: 0; pointer-events: none; z-index: 2; overflow: hidden; }
#callout-lines { position: absolute; inset: 0; width: 100%; height: 100%; }
.callout-tag {
  position: absolute;
  max-width: 196px;
  padding: 6px 10px;
  border-radius: 5px;
  background: rgba(251, 249, 243, 0.93);
  border: 1px solid rgba(120, 136, 123, 0.38);
  box-shadow: 0 4px 14px rgba(30, 42, 35, 0.08);
  transform: translate(-50%, -50%);
  transition: opacity 0.18s ease;
}
.callout-tag b { display: block; font-size: 11.5px; font-weight: 600; color: #233129; line-height: 1.35; margin-bottom: 2px; }
.callout-tag small { display: block; font-size: 10.5px; color: #5c6b60; line-height: 1.4; }
#hover-pill {
  position: absolute;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(33, 46, 38, 0.9);
  color: #faf7ef;
  font-size: 11.5px;
  letter-spacing: 0.2px;
  white-space: nowrap;
  pointer-events: none;
  transform: translate(-50%, -135%);
  box-shadow: 0 4px 12px rgba(20, 30, 24, 0.18);
  z-index: 3;
}
#hover-pill[hidden], #callouts[hidden] { display: none; }

header {
  position: absolute; top: 24px; left: 32px; right: 32px;
  display: flex; align-items: center; justify-content: space-between;
  pointer-events: none; z-index: 4;
}
.brand { display: flex; gap: 12px; align-items: center; }
.seal {
  background: var(--rust); color: #fff; padding: 6px 10px; border-radius: 6px;
  letter-spacing: 1px; font: 600 12px/1.2 var(--journey-font-sans, sans-serif);
}
.brand h1 { font-family: var(--journey-font-sans, sans-serif); font-size: 20px; letter-spacing: 0.5px; font-weight: 600; margin: 0 0 2px; color: #17211f; }
.brand small { font-size: 10.5px; letter-spacing: 1.2px; color: #66716d; }
.vendors {
  pointer-events: auto; display: flex; background: #fcfcfaf0; border: 1px solid #e0e5dc;
  padding: 4px; gap: 4px; box-shadow: 0 5px 20px rgba(23, 33, 31, 0.05); border-radius: 6px;
}
.vendors button { font-size: 12px; padding: 8px 14px; letter-spacing: 0.3px; border-radius: 4px; font-weight: 500; }
.vendors .active { background: #e6eee7; color: #286151; font-weight: 600; }

.step-note { position: absolute; top: 92px; left: 34px; font-size: 12px; color: #435348; letter-spacing: 0.2px; z-index: 2; pointer-events: none; }
.panel {
  position: absolute; right: 28px; top: 88px; bottom: 28px; width: 328px;
  background: #fcfcfaf5; border: 1px solid #e0e5dc; padding: 20px 22px;
  box-shadow: 0 12px 30px rgba(23, 33, 31, 0.06); overflow-y: auto; z-index: 4; border-radius: 8px;
}
.model-picker { margin: 0 0 16px; padding-bottom: 14px; border-bottom: 1px solid #e0e5dc; }
.model-picker[hidden] { display: none; }
.model-picker-label { display: block; font-size: 11.5px; color: #66716d; margin-bottom: 8px; font-weight: 500; letter-spacing: 0.3px; }
.model-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.model-grid button {
  text-align: left; padding: 8px 9px; border-radius: 6px; border: 1px solid #e0e5dc; background: #f4f5f1;
  transition: border-color 0.15s, background 0.15s;
}
.model-grid button:hover:not(.active) { border-color: #286151; background: #e6eee7; }
.model-grid button.active { border-color: var(--rust); background: #e6eee7; }
.model-grid button b { display: block; font-size: 12px; font-weight: 600; color: #242d27; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.model-grid button.active b { color: var(--rust); }
.model-grid button small { display: block; font-size: 10.5px; color: #66716d; margin-top: 2px; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.eyebrow { font-size: 11px; letter-spacing: 1px; color: #69766d; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.eyebrow span.badge { font-size: 10.5px; letter-spacing: 0; padding: 2px 7px; border-radius: 999px; background: #f4f5f1; border: 1px solid #e0e5dc; color: #435348; font-weight: 500; }
.panel h2 { font: 600 20px/1.35 var(--journey-font-sans, sans-serif); letter-spacing: 0; margin: 10px 0; }
.panel p { font-size: 13px; line-height: 1.78; color: #435348; margin: 0; }
.facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 8px; border-top: 1px solid #e0e5dc; margin-top: 16px; padding-top: 14px; }
.facts div { min-width: 0; }
.facts small { display: block; font-size: 11px; color: #69766d; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.facts b { display: block; font: 600 14.5px/1.3 var(--journey-font-sans, sans-serif); color: #242d27; }
.actions { display: flex; gap: 7px; margin-top: 18px; }
.actions button { padding: 9px 12px; font-size: 12.5px; border: 1px solid #e0e5dc; flex: 1; border-radius: 5px; font-weight: 500; }
.actions .primary { background: #286151; color: #fff; border-color: #286151; }
.component-list { margin-top: 14px; display: flex; flex-wrap: wrap; gap: 5px; }
.component-list button { font-size: 11.5px; padding: 6px 9px; background: #f4f5f1; border-radius: 4px; border: 1px solid #e0e5dc; }
.component-list button:hover:not(.active) { border-color: #286151; }
.component-list button.active { background: #e6eee7; border-color: var(--rust); color: var(--rust); font-weight: 600; }
.panel .boundary { font-size: 11.5px; line-height: 1.7; margin-top: 14px; color: #69766d; padding: 9px 11px; background: #f4f5f1; border: 1px solid #e0e5dc; border-radius: 6px; }
.wiki-links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.wiki-links:empty { display: none; }
.wiki-links a { display: inline-flex; align-items: center; gap: 3px; padding: 4px 8px; border-radius: 4px; background: #f4f5f1; border: 1px solid #e0e5dc; color: #435348; font-size: 11.5px; text-decoration: none; }
.wiki-links a:hover { border-color: var(--rust); color: var(--rust); background: #e6eee7; }
.panel a.source-link { display: inline-block; margin-top: 12px; color: #286151; font-size: 11.5px; text-decoration: none; border-bottom: 1px solid #bdc9bf; }

.dock {
  position: absolute; bottom: 38px; left: 50%; transform: translateX(-50%);
  display: flex; background: #fcfcfaf5; border: 1px solid #e0e5dc; padding: 4px 6px;
  box-shadow: 0 8px 24px rgba(23, 33, 31, 0.07); border-radius: 6px; gap: 4px; z-index: 4;
}
.dock button { min-width: 80px; padding: 8px 12px; border-radius: 4px; }
.dock button span { display: block; font: 16px Georgia, serif; margin-bottom: 3px; color: #69766d; }
.dock button b { font-size: 11.5px; font-weight: 500; letter-spacing: 0.3px; }
.dock button.active { background: #286151; color: #fff; }
.dock button.active span { color: #fff; }

.transport {
  position: absolute; bottom: 124px; left: 50%; transform: translateX(-50%);
  display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: center;
  background: #fcfcfaf2; border: 1px solid #e0e5dc; padding: 8px 14px; font-size: 11.5px; border-radius: 6px; z-index: 4;
}
.transport[hidden] { display: none; }
input[type="range"] { accent-color: var(--rust); width: 150px; cursor: pointer; }
.spread-presets { display: flex; gap: 4px; }
.spread-presets button { padding: 3px 8px; font-size: 11px; border-radius: 4px; border: 1px solid #e0e5dc; background: #fcfcfa; color: #435348; }
.spread-presets button:hover { border-color: var(--rust); color: var(--rust); background: #e6eee7; }

.die-flow-bar {
  position: absolute; bottom: 118px; left: calc((100vw - 416px) / 2); transform: translateX(-50%);
  display: flex; flex-direction: column; gap: 6px; align-items: center;
  max-width: min(680px, calc(100vw - 448px)); background: #fcfcfaf5; border: 1px solid #e0e5dc;
  padding: 8px 12px; font-size: 11.5px; border-radius: 8px; box-shadow: 0 6px 20px rgba(23, 33, 31, 0.06); z-index: 4;
}
.die-flow-bar[hidden] { display: none !important; }
.die-flow-row { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; justify-content: center; }
.die-flow-modes { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; }
.die-flow-modes button {
  padding: 4px 9px; font-size: 11.5px; font-weight: 500; border-radius: 5px;
  border: 1px solid #e0e5dc; background: #f4f5f1; color: #435348;
  transition: border-color 0.15s, background 0.15s, color 0.15s;
}
.die-flow-modes button:hover:not(.active) { border-color: var(--rust); color: var(--rust); background: #e6eee7; }
.die-flow-modes button.active { background: var(--rust); border-color: var(--rust); color: #fff; font-weight: 600; }
.die-flow-ctrl { display: flex; align-items: center; gap: 6px; padding-left: 8px; border-left: 1px solid #e0e5dc; }
.die-flow-ctrl[hidden] { display: none; }
.die-flow-ctrl button { padding: 3px 9px; font-size: 11.5px; font-weight: 500; border-radius: 4px; border: 1px solid #d8d8cf; background: #fcfcfa; color: #242d27; }
.die-flow-ctrl button:hover { border-color: var(--rust); color: var(--rust); background: #e6eee7; }
.die-flow-ctrl input[type="range"] { width: 108px; accent-color: var(--rust); cursor: pointer; }
.die-flow-ctrl output { min-width: 34px; text-align: right; font-family: var(--journey-font-mono, "JetBrains Mono", Consolas, monospace); font-size: 11px; color: #66716d; font-variant-numeric: tabular-nums; }
.die-flow-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 12px; font-size: 11.5px; color: #435348; line-height: 1.45; padding-top: 4px; border-top: 1px solid #ece9df; width: 100%; }
.die-flow-meta[hidden] { display: none; }
.die-flow-stage { font-weight: 600; color: #17211f; }
.die-flow-legend { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; color: #66716d; font-size: 11px; }
.die-flow-dot { display: inline-flex; align-items: center; gap: 4px; }
.die-flow-dot i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; flex: none; }
.die-flow-note { font-size: 10.5px; color: #66716d; padding: 1px 6px; border-radius: 999px; background: #ece9df; border: 1px solid #d8d8cf; }

.footer { position: absolute; bottom: 12px; left: 35px; right: 35px; display: flex; justify-content: space-between; color: #69766d; font-size: 10.5px; letter-spacing: 0.5px; z-index: 3; }
.footer a { color: inherit; text-decoration: none; margin-left: 14px; }
.viewtools { position: absolute; left: 32px; bottom: 48px; display: flex; gap: 5px; z-index: 4; }
.viewtools button { padding: 7px 11px; font-size: 11.5px; background: #fcfcfaf5; border: 1px solid #e0e5dc; border-radius: 4px; }
.viewtools button[aria-pressed="true"] { background: #286151; border-color: #286151; color: #fff; }

.loading { position: absolute; inset: 0; display: grid; place-content: center; background: #f4f5f1; z-index: 8; gap: 14px; text-align: center; }
.loading[hidden] { display: none; }
.loading b { font: 600 22px var(--journey-font-sans, sans-serif); letter-spacing: 1px; color: #17211f; }
.loading span { font-size: 12.5px; color: #66716d; }
.loading button { justify-self: center; padding: 8px 16px; border-radius: 5px; background: var(--rust); color: #fff; font-size: 12.5px; }
.stage-label { position: absolute; left: 40px; top: 152px; font: 12.5px Georgia, serif; letter-spacing: 2px; color: #808a78; z-index: 2; pointer-events: none; }
.hint { position: absolute; left: 40px; bottom: 104px; font-size: 10.5px; color: #65725f; max-width: 235px; line-height: 1.65; z-index: 2; pointer-events: none; }

/* Diagram kit */
#diagram { margin: 16px 0 12px; padding: 13px 0 9px; border-top: 1px solid #cbd0bd; border-bottom: 1px solid #cbd0bd; }
.diagram-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: #4a6654; letter-spacing: 1px; margin-bottom: 6px; }
.diagram-heading button { white-space: nowrap; border: 1px solid #c7cdb9; padding: 4px 6px; font-size: 10px; }
#diagram svg { display: block; width: 100%; height: auto; overflow: visible; font-family: var(--journey-font-sans, sans-serif); }
.diagram-node { cursor: pointer; outline: none; }
.diagram-node:hover rect, .diagram-node:focus rect { stroke: #a9553e; stroke-width: 2; }
.panel .diagram-note { font-size: 12px; line-height: 1.8; color: #7b8272; margin: 6px 0 0; }
.diagram-key p { font-size: 13px !important; line-height: 1.7 !important; margin: 7px 0 !important; }
.diagram-key b { font-weight: 500; color: #4a6654; }
.panel #diagram.diagram-expanded {
  position: fixed; z-index: 30; left: 50%; top: 55px; transform: translateX(-50%);
  width: min(720px, 94vw); max-height: calc(100vh - 95px); overflow: auto;
  background: #f5f0e2; padding: 22px 28px; box-shadow: 0 12px 60px #34423840; border: 1px solid #c7cdb9;
}
.panel #diagram.diagram-expanded svg { max-height: none; min-height: 0; }
.panel #diagram.diagram-expanded .diagram-note { font-size: 14px; }
.panel #diagram.diagram-expanded .diagram-heading { font-size: 14px; }
.panel:has(.diagram-expanded) { overflow: visible; }
`;

const HARDWARE_SITE_AND_DEPLOY_CSS = `
/* Site reading workspace layout (.hw-root[data-site]) */
.hw-root[data-site] {
  --rust: var(--reader-accent);
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 372px;
  grid-template-rows: 60px minmax(0, 1fr) auto auto;
  height: 100%;
  background: var(--reader-sidebar);
}
.hw-root[data-site] .brand,
.hw-root[data-site] .footer,
.hw-root[data-site] .stage-label,
.hw-root[data-site] .hint { display: none; }
.hw-root[data-site] #stage {
  position: relative; inset: auto; grid-column: 1; grid-row: 2;
  min-height: 0; min-width: 0; background: var(--reader-sidebar);
}
.hw-root[data-site] header {
  position: static; grid-column: 2; grid-row: 1; justify-content: center;
  border-left: 1px solid var(--reader-line); border-bottom: 1px solid var(--reader-line);
  background: var(--reader-paper);
}
.hw-root[data-site] .vendors { background: var(--reader-sidebar); border-color: var(--reader-line); padding: 3px; gap: 3px; border-radius: 6px; box-shadow: none; }
.hw-root[data-site] .vendors button { padding: 7px 16px; font-size: var(--journey-text-compact, 12.5px); letter-spacing: 0; border-radius: 4px; }
.hw-root[data-site] .vendors .active { background: var(--reader-active); color: var(--reader-accent); font-weight: 600; }
.hw-root[data-site] .step-note {
  position: static; grid-column: 1; grid-row: 2; align-self: start; justify-self: center; z-index: 2;
  margin: 10px 20px 0; padding: 4px 14px; max-width: calc(100% - 40px); pointer-events: none;
  border-radius: 999px; background: rgba(251, 250, 246, 0.86); border: 1px solid rgba(200, 208, 198, 0.6);
  color: var(--ink2); font-size: var(--journey-text-compact, 12.5px); line-height: 1.5; letter-spacing: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: opacity 0.14s ease;
}
.hw-root[data-site]:has(.loading[data-mode="switching"]:not([hidden])) .step-note { opacity: 0; }
.hw-root[data-site] .panel:has(#diagram) {
  position: static; grid-column: 2; grid-row: 2 / 5;
  display: flex; flex-direction: column;
  width: auto; max-width: none; max-height: none; min-height: 0; min-width: 0;
  margin: 0; padding: 20px 22px 80px; overflow-y: auto;
  border: 0; border-left: 1px solid var(--reader-line); border-radius: 0;
  background: var(--reader-paper); box-shadow: none;
}
.hw-root[data-site] .panel > * { flex-shrink: 0; }
.hw-root[data-site] .model-picker { order: 0; margin: 0 0 16px; padding-bottom: 14px; border-color: var(--reader-line); }
.hw-root[data-site] .model-picker-label { color: var(--muted); font-size: var(--journey-text-label, 12px); margin-bottom: 8px; }
.hw-root[data-site] .model-grid button { background: var(--reader-sidebar); border-color: var(--reader-line); border-radius: 6px; padding: 8px 10px; }
.hw-root[data-site] .model-grid button:hover:not(.active) { border-color: var(--reader-accent); background: var(--reader-active); }
.hw-root[data-site] .model-grid button.active { background: var(--reader-active); border-color: var(--reader-accent); }
.hw-root[data-site] .model-grid button b { font-size: var(--journey-text-compact, 12.5px); color: var(--ink); }
.hw-root[data-site] .model-grid button.active b { color: var(--reader-accent); }
.hw-root[data-site] .model-grid button small { font-size: 11.5px; color: var(--muted); }
.hw-root[data-site] .panel .eyebrow { order: 1; color: var(--muted); letter-spacing: 0.5px; font-size: var(--journey-text-label, 12px); }
.hw-root[data-site] .eyebrow span.badge { background: var(--reader-sidebar); color: var(--ink2); border: 1px solid var(--reader-line); font-size: 11.5px; }
.hw-root[data-site] .panel h2 { order: 2; margin: 10px 0; font-size: 20px; font-weight: 600; letter-spacing: 0; color: var(--ink); }
.hw-root[data-site] #description { order: 3; }
.hw-root[data-site] .panel .facts { order: 4; margin: 16px 0 0; padding-top: 14px; border-color: var(--reader-line); }
.hw-root[data-site] .facts b { font-size: 14.5px; font-weight: 600; color: var(--ink); }
.hw-root[data-site] .panel .actions { order: 5; margin-top: 16px; }
.hw-root[data-site] .actions button { border-color: var(--reader-line); border-radius: 5px; font-size: var(--journey-text-compact, 12.5px); }
.hw-root[data-site] .actions .primary { background: var(--reader-accent); color: white; border-color: var(--reader-accent); }
.hw-root[data-site] #components { order: 6; max-height: none; overflow: visible; }
.hw-root[data-site] #components:empty { display: none; }
.hw-root[data-site] .component-list button { font-size: var(--journey-text-compact, 12.5px); background: var(--reader-sidebar); border-color: var(--reader-line); border-radius: 4px; }
.hw-root[data-site] .component-list button.active { color: var(--reader-accent); background: var(--reader-active); border-color: var(--reader-accent); font-weight: 600; }
.hw-root[data-site] #diagram { order: 7; margin: 20px 0 0; padding: 14px 0; border-color: var(--reader-line); }
.hw-root[data-site] .diagram-heading { color: var(--reader-accent); }
.hw-root[data-site] .diagram-heading button { border-color: var(--reader-line); border-radius: 3px; }
.hw-root[data-site] .panel #diagram .diagram-heading { font-size: var(--journey-text-body, 14px); }
.hw-root[data-site] .panel #diagram .diagram-heading button { font-size: var(--journey-text-compact, 12.5px); }
.hw-root[data-site] .panel #diagram .diagram-note { font-size: var(--journey-text-body, 14px); }
.hw-root[data-site] .panel #diagram .diagram-key p { font-size: var(--journey-text-body, 14px) !important; }
.hw-root[data-site] .panel #diagram.diagram-expanded { padding: 20px; background: var(--reader-paper); border-color: var(--reader-line); }
.hw-root[data-site] .panel .boundary { order: 8; display: block; margin: 14px 0 0; background: var(--reader-sidebar); border: 1px solid var(--reader-line); }
.hw-root[data-site] #wikilinks { order: 9; margin-top: 12px; }
.hw-root[data-site] #wikilinks a { background: var(--reader-sidebar); border-color: var(--reader-line); color: var(--ink2); font-size: 12px; }
.hw-root[data-site] #wikilinks a:hover { border-color: var(--reader-accent); color: var(--reader-accent); background: var(--reader-active); }
.hw-root[data-site] #source { order: 10; align-self: start; margin-top: 12px; }
.hw-root[data-site] .dock {
  position: static; grid-column: 1; grid-row: 1; transform: none;
  justify-self: center; align-self: center; max-width: calc(100% - 20px);
  align-items: stretch; gap: 3px; padding: 3px; margin: 0;
  background: var(--reader-paper); border: 1px solid var(--reader-line);
  box-shadow: none; border-radius: 6px;
}
.hw-root[data-site] .dock button { min-width: 0; min-height: 36px; flex: 0 1 auto; padding: 6px 14px; border: 1px solid transparent; border-radius: 4px; }
.hw-root[data-site] .dock button span { display: none; }
.hw-root[data-site] .dock button b { font-size: var(--journey-text-compact, 12.5px); font-weight: 500; line-height: 20px; letter-spacing: 0; white-space: nowrap; }
.hw-root[data-site] .dock button.active { color: white; background: var(--reader-accent); border-color: var(--reader-accent); }
.hw-root[data-site] .dock button:hover:not(.active),
.hw-root[data-site] .viewtools button:hover { border-color: var(--reader-accent); background: var(--reader-active); color: var(--reader-accent); }
.hw-root[data-site] .viewtools {
  position: static; grid-column: 1; grid-row: 3; flex-direction: row; flex-wrap: wrap;
  justify-self: center; justify-content: center; align-self: center;
  max-width: calc(100% - 20px); margin: 8px auto; padding: 3px; gap: 3px;
  background: var(--reader-paper); border: 1px solid var(--reader-line); border-radius: 6px;
}
.hw-root[data-site] .viewtools button {
  min-height: 34px; padding: 6px 12px; font-size: var(--journey-text-compact, 12.5px); font-weight: 500; line-height: 20px;
  background: transparent; border: 1px solid transparent; border-radius: 4px;
}
.hw-root[data-site] .viewtools button[aria-pressed="true"] { background: var(--reader-accent); border-color: var(--reader-accent); color: white; }
.hw-root[data-site] .transport {
  position: static; grid-column: 1; grid-row: 4; transform: none;
  justify-content: center; padding: 0 16px 10px; background: transparent; border: 0;
  font-size: var(--journey-text-compact, 12.5px); color: var(--muted);
}
.hw-root[data-site] .die-flow-bar {
  position: static; grid-column: 1; grid-row: 4; transform: none;
  justify-self: center; width: calc(100% - 24px); max-width: 760px;
  margin: 0 12px 10px; padding: 7px 12px;
  background: var(--reader-paper); border: 1px solid var(--reader-line);
  box-shadow: none; border-radius: 6px;
}
.hw-root[data-site] .die-flow-modes button { background: var(--reader-sidebar); border-color: var(--reader-line); color: var(--ink2); font-size: 12px; }
.hw-root[data-site] .die-flow-modes button:hover:not(.active) { border-color: var(--reader-accent); color: var(--reader-accent); background: var(--reader-active); }
.hw-root[data-site] .die-flow-modes button.active { background: var(--reader-accent); border-color: var(--reader-accent); color: #fff; }
.hw-root[data-site] .die-flow-ctrl input[type="range"] { accent-color: var(--reader-accent); }
.hw-root[data-site] .transport input[type="range"] { width: min(210px, 34vw); accent-color: var(--reader-accent); }
.hw-root[data-site] .spread-presets button { background: var(--reader-paper); border-color: var(--reader-line); color: var(--ink2); font-size: 12px; }
.hw-root[data-site] .spread-presets button:hover { border-color: var(--reader-accent); color: var(--reader-accent); background: var(--reader-active); }
.hw-root[data-site] .panel p { font-size: var(--journey-text-body, 14px); color: var(--ink2); }
.hw-root[data-site] .panel .boundary,
.hw-root[data-site] .panel a.source-link,
.hw-root[data-site] .facts small { font-size: var(--journey-text-label, 12px); color: var(--muted); }
.hw-root[data-site] .loading { background: var(--reader-sidebar); }
.hw-root[data-site] .loading[data-mode="switching"]:not([hidden]) {
  position: relative; inset: auto; grid-column: 1; grid-row: 2;
  align-self: start; justify-self: center; margin-top: 10px;
  display: inline-flex; align-items: center; gap: 8px;
  padding: 5px 14px; border-radius: 999px;
  border: 1px solid rgba(40, 97, 81, 0.2);
  background: rgba(252, 252, 250, 0.96);
  box-shadow: 0 6px 20px rgba(21, 30, 28, 0.08);
  backdrop-filter: blur(8px);
  pointer-events: none;
}
.hw-root[data-site] .loading[data-mode="switching"]:not([hidden])::before {
  content: ""; width: 7px; height: 7px; border-radius: 50%;
  background: var(--reader-accent); flex: none;
  animation: hw-switch-pulse 1s ease-in-out infinite;
}
@keyframes hw-switch-pulse {
  0%, 100% { opacity: 0.35; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.1); }
}
@media (prefers-reduced-motion: reduce) {
  .hw-root[data-site] .loading[data-mode="switching"]:not([hidden])::before { animation: none; }
}
.hw-root[data-site] .loading[data-mode="switching"]:not([hidden]) b {
  font: 600 12.5px/1.4 var(--journey-font-sans, sans-serif); letter-spacing: 0; color: var(--reader-accent);
}
.hw-root[data-site] .loading[data-mode="switching"]:not([hidden]) span { font-size: 12.5px; color: var(--ink2); }
.hw-root[data-site] .loading[data-mode="error"]:not([hidden]) { background: rgba(244, 245, 241, 0.9); backdrop-filter: blur(4px); }

/* Deploy banner & stage tags */
#deploy-labels { position: absolute; inset: 0; pointer-events: none; z-index: 2; overflow: hidden; }
#deploy-labels[hidden], #deploy-banner[hidden] { display: none !important; }
.deploy-rank-tag {
  position: absolute; padding: 2px 6px; border-radius: 999px;
  background: rgba(251, 250, 246, 0.92); border: 1px solid #d8d8cf; color: #17211f;
  font: 600 10.5px/1.3 var(--journey-font-mono, "JetBrains Mono", Consolas, monospace);
  font-variant-numeric: tabular-nums; white-space: nowrap;
  transform: translate(-50%, -100%); box-shadow: 0 2px 8px rgba(23, 33, 31, 0.1);
}
.deploy-rank-tag.is-oom { border-color: #b54237; background: #fff0e9; color: #8f3229; }
#deploy-banner {
  position: absolute; top: 82px; left: 32px; z-index: 5;
  display: inline-flex; align-items: center; gap: 8px;
  max-width: min(820px, calc(100vw - 392px)); min-height: 38px; padding: 4px 10px;
  border-radius: 999px; background: rgba(251, 250, 246, 0.95); border: 1px solid #d5d8cf;
  box-shadow: 0 6px 18px rgba(23, 33, 31, 0.08); color: #17211f; font-size: 12px; line-height: 1.35;
  backdrop-filter: blur(8px); pointer-events: auto; white-space: nowrap;
}
.deploy-capsule-group { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
.deploy-capsule-group.is-summary { flex: 1 1 auto; overflow: hidden; }
.deploy-capsule-group.is-actions { flex: none; }
.deploy-capsule-sep { width: 1px; height: 16px; background: #d8d8cf; flex: none; }
.deploy-capsule-badge { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; background: #286151; color: #fff; white-space: nowrap; }
.deploy-capsule-summary { font-family: var(--journey-font-mono, "JetBrains Mono", Consolas, monospace); font-size: 11.5px; font-weight: 600; color: #17211f; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.deploy-capsule-status { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; white-space: nowrap; flex: none; }
.deploy-capsule-status.is-oom { background: #fff0e9; color: #8f3229; border: 1px solid rgba(181, 66, 55, 0.45); }
.deploy-capsule-status.is-warn { background: #fff4cf; color: #936300; border: 1px solid rgba(199, 131, 0, 0.4); }
.deploy-action-btn { padding: 3px 9px; border-radius: 999px; background: var(--reader-accent, #286151); color: #fff; font-size: 11.5px; font-weight: 600; border: 1px solid var(--reader-accent, #286151); cursor: pointer; white-space: nowrap; transition: opacity 0.15s; }
.deploy-action-btn:hover { opacity: 0.9; }
.hw-root[data-deploy="true"] .step-note,
.hw-root[data-deploy="true"] .stage-label,
.hw-root[data-level="4"] .hint { display: none; }
.hw-root[data-site] #deploy-banner {
  position: static; grid-column: 1; grid-row: 2; align-self: start; justify-self: center;
  width: auto; max-width: calc(100% - 24px); margin: 8px 12px 0;
}

@media (max-width: 1020px) {
  .hw-root[data-site] .die-flow-ctrl { padding-left: 0; border-left: 0; }
}
@media (max-width: 850px) {
  .hw-root[data-site] .loading[data-mode="switching"]:not([hidden]) {
    position: fixed; top: 14px; left: 50%; transform: translateX(-50%); margin-top: 0;
  }
  .hw-root[data-site] { display: flex; flex-direction: column; overflow-y: auto; }
  .hw-root[data-site] header { min-height: 46px; flex: none; order: 0; border-left: 0; }
  .hw-root[data-site] #deploy-banner {
    order: 1; display: flex; flex-wrap: wrap; justify-content: space-between;
    width: calc(100% - 20px); max-width: none; margin: 6px 10px 0; padding: 5px 10px;
    border-radius: 12px; min-height: 36px; white-space: normal;
  }
  .hw-root[data-site] .deploy-capsule-group { flex-wrap: wrap; }
  .hw-root[data-site] .deploy-capsule-group.is-summary { flex: 1 1 200px; }
  .hw-root[data-site] .deploy-capsule-sep { display: none; }
  .hw-root[data-site] .dock { flex: none; order: 1; margin: 8px auto 0; max-width: calc(100% - 12px); padding: 2px; gap: 2px; }
  .hw-root[data-site] .dock button { padding: 5px 6px; min-height: 32px; }
  .hw-root[data-site] .dock button b { font-size: 12px; }
  .hw-root[data-site] .step-note { display: none; }
  .hw-root[data-site] #stage { flex: none; height: 46svh; min-height: 270px; order: 2; }
  .hw-root[data-site] .callout-tag { max-width: 145px; padding: 4px 7px; }
  .hw-root[data-site] .callout-tag small { display: none; }
  .hw-root[data-site] .viewtools { order: 3; margin: 6px auto; }
  .hw-root[data-site] .viewtools button { padding: 5px 8px; min-height: 32px; font-size: 12px; }
  .hw-root[data-site] .transport { flex: none; justify-content: center; order: 4; padding-bottom: 8px; }
  .hw-root[data-site] .die-flow-bar { flex: none; order: 4; width: calc(100% - 16px); max-width: none; margin: 0 8px 8px; padding: 6px 8px; }
  .hw-root[data-site] .die-flow-ctrl { padding-left: 0; border-left: 0; }
  .hw-root[data-site] .panel:has(#diagram) { flex: none; width: 100%; padding: 20px; border-left: 0; border-top: 1px solid var(--reader-line); order: 5; }
}
@media (max-width: 560px) {
  .deploy-rank-tag { padding: 1px 4px; font-size: 9.5px; }
  .deploy-macro-tag { padding: 3px 6px; font-size: 10px; }
  .deploy-macro-corridor { padding: 4px 8px; font-size: 10px; }
  .deploy-roce-tag { font-size: 9.5px; padding: 1px 6px; }
}
`;

const HARDWARE_BASALT_CSS = `
/* Basalt Night bipolar optical theme */
.hw-root[data-theme="basalt"] header .brand h1,
.hw-root[data-theme="basalt"] .panel h2,
.hw-root[data-theme="basalt"] .facts b,
.hw-root[data-theme="basalt"] .model-grid button b,
.hw-root[data-theme="basalt"] .die-flow-stage,
.hw-root[data-theme="basalt"] .callout-tag b,
.hw-root[data-theme="basalt"] .loading b,
.hw-root[data-theme="basalt"] .deploy-capsule-summary { color: #eae7df; }

.hw-root[data-theme="basalt"] header .brand small,
.hw-root[data-theme="basalt"] .step-note,
.hw-root[data-theme="basalt"] .stage-label,
.hw-root[data-theme="basalt"] .hint,
.hw-root[data-theme="basalt"] .footer,
.hw-root[data-theme="basalt"] .eyebrow,
.hw-root[data-theme="basalt"] .panel p,
.hw-root[data-theme="basalt"] .facts small,
.hw-root[data-theme="basalt"] .model-picker-label,
.hw-root[data-theme="basalt"] .model-grid button small,
.hw-root[data-theme="basalt"] .panel .boundary,
.hw-root[data-theme="basalt"] .callout-tag small,
.hw-root[data-theme="basalt"] .die-flow-meta,
.hw-root[data-theme="basalt"] .die-flow-legend,
.hw-root[data-theme="basalt"] .loading span { color: #9aa5a0; }

.hw-root[data-theme="basalt"] .vendors,
.hw-root[data-theme="basalt"] .panel,
.hw-root[data-theme="basalt"] .dock,
.hw-root[data-theme="basalt"] .die-flow-bar,
.hw-root[data-theme="basalt"] .viewtools,
.hw-root[data-theme="basalt"] .callout-tag,
.hw-root[data-theme="basalt"] #deploy-banner,
.hw-root[data-theme="basalt"] .deploy-rank-tag {
  background: rgba(26, 32, 30, 0.94);
  border-color: #2f3a36;
  color: #eae7df;
}
.hw-root[data-theme="basalt"] .viewtools button { color: #d6deda; }
.hw-root[data-theme="basalt"] .loading { background: #131716; color: #eae7df; }
.hw-root[data-theme="basalt"][data-site] .step-note { background: rgba(26, 32, 30, 0.9); border-color: #34413d; color: #d6deda; }
.hw-root[data-theme="basalt"][data-site] .loading[data-mode="switching"]:not([hidden]) {
  background: rgba(26, 32, 30, 0.96);
  border-color: rgba(88, 185, 157, 0.38);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
}
.hw-root[data-theme="basalt"][data-site] .loading[data-mode="switching"]:not([hidden]) span { color: #d6deda; }
.hw-root[data-theme="basalt"][data-site] .loading[data-mode="error"]:not([hidden]) { background: rgba(19, 23, 22, 0.92); }
.hw-root[data-theme="basalt"] .model-picker,
.hw-root[data-theme="basalt"] .facts,
.hw-root[data-theme="basalt"] .die-flow-ctrl,
.hw-root[data-theme="basalt"] .die-flow-meta { border-color: #2f3a36; }
.hw-root[data-theme="basalt"] .model-grid button,
.hw-root[data-theme="basalt"] .eyebrow span.badge,
.hw-root[data-theme="basalt"] .actions button,
.hw-root[data-theme="basalt"] .component-list button,
.hw-root[data-theme="basalt"] .panel .boundary,
.hw-root[data-theme="basalt"] .wiki-links a,
.hw-root[data-theme="basalt"] .spread-presets button,
.hw-root[data-theme="basalt"] .die-flow-modes button,
.hw-root[data-theme="basalt"] .die-flow-ctrl button,
.hw-root[data-theme="basalt"] .die-flow-note {
  background: #212926;
  border-color: #34413d;
  color: #d6deda;
}
.hw-root[data-theme="basalt"] .vendors .active,
.hw-root[data-theme="basalt"] .model-grid button.active,
.hw-root[data-theme="basalt"] .component-list button.active {
  background: #1f352d;
  border-color: #58b99d;
  color: #6cd0b4;
}
.hw-root[data-theme="basalt"] .actions .primary,
.hw-root[data-theme="basalt"] .dock button.active,
.hw-root[data-theme="basalt"] .dock button.active span,
.hw-root[data-theme="basalt"] .die-flow-modes button.active,
.hw-root[data-theme="basalt"] .viewtools button[aria-pressed="true"],
.hw-root[data-theme="basalt"] .seal,
.hw-root[data-theme="basalt"] .deploy-capsule-badge,
.hw-root[data-theme="basalt"] .deploy-action-btn {
  background: #58b99d;
  border-color: #58b99d;
  color: #0e1513;
}
.hw-root[data-theme="basalt"] .panel a.source-link { color: #58b99d; border-bottom-color: #3a6a5b; }
.hw-root[data-theme="basalt"] .deploy-capsule-sep { background: #34413d; }

/* #diagram 2D SVG dark palette */
.hw-root[data-theme="basalt"] #diagram { border-color: #2f3a36; }
.hw-root[data-theme="basalt"] #diagram svg text { fill: #eae7df; }
.hw-root[data-theme="basalt"] #diagram svg > path { stroke: #8c9a94; }
.hw-root[data-theme="basalt"] #diagram .diagram-node rect { fill-opacity: 0.22; stroke: #6e857c; }
.hw-root[data-theme="basalt"] #diagram .diagram-node rect[fill="#eeeadd"] { fill: #26302c; fill-opacity: 0.88; }
.hw-root[data-theme="basalt"] #diagram .diagram-node rect[stroke="#a9553e"] { fill-opacity: 0.34; stroke: #58b99d; stroke-width: 2; }
.hw-root[data-theme="basalt"] #diagram .diagram-node rect[fill="#eeeadd"][stroke="#a9553e"] { fill: #223830; fill-opacity: 0.92; stroke: #58b99d; stroke-width: 2; }
.hw-root[data-theme="basalt"] #diagram .diagram-node line { stroke: #6e857c; }
.hw-root[data-theme="basalt"] #diagram #diagram-arrow path { fill: #8c9a94; }
.hw-root[data-theme="basalt"] .diagram-key b { color: #6cd0b4; }
.hw-root[data-theme="basalt"] .panel .diagram-note { color: #9aa5a0; }
.hw-root[data-theme="basalt"] .diagram-heading button { background: #212926; border-color: #34413d; color: #d6deda; }
.hw-root[data-theme="basalt"] .panel #diagram.diagram-expanded { background: #1a201e; border-color: #34413d; color: #eae7df; }
`;

const HARDWARE_TEMPLATE_HTML = `
<div id="deploy-banner" role="region" aria-label="部署方案 3D 显存与并行透视" hidden></div>
<div id="stage" aria-label="可旋转的硬件三维场景">
  <div id="callouts" hidden><svg id="callout-lines" aria-hidden="true"></svg><div id="callout-tags"></div></div>
  <div id="deploy-labels" aria-hidden="true" hidden><svg id="deploy-label-lines" style="position:absolute;inset:0;width:100%;height:100%"></svg><div id="deploy-label-tags"></div></div>
  <div id="hover-pill" hidden></div>
</div>
<header>
  <div class="brand"><span class="seal">AI Infra</span><div><h1>硬件三维图鉴</h1><small>HARDWARE 3D EXPLORER</small></div></div>
  <div class="vendors" role="group" aria-label="硬件平台"><button type="button" data-vendor="nvidia" aria-pressed="false">NVIDIA</button><button type="button" data-vendor="ascend" class="active" aria-pressed="true">华为 ASCEND</button></div>
</header>
<div class="step-note" id="stepnote">从一座机柜，走进计算发生的地方。</div>
<div class="stage-label" id="stagecode">01 / CABINET</div>
<aside class="panel">
  <div class="model-picker" id="modelpicker" role="group" aria-label="硬件机型选择">
    <span class="model-picker-label" id="modelpickerlabel">昇腾硬件谱系 · 选择机型对照形态与架构</span>
    <div class="model-grid" id="modelgrid"></div>
  </div>
  <div class="eyebrow"><span id="eyebrow">当前观察</span><span class="badge" id="formfactor">4U 整机</span></div>
  <h2 id="title">华为 Atlas 800T A2</h2>
  <div id="diagram"></div>
  <p id="description"></p>
  <div class="facts" id="facts"></div>
  <div class="actions"><button type="button" class="primary" id="next">抽出服务器 →</button><button type="button" id="previous">返回</button></div>
  <div class="component-list" id="components" aria-label="部件选择"></div>
  <p class="boundary" id="boundary"></p>
  <div class="wiki-links" id="wikilinks" aria-label="关联知识库章节"></div>
  <a class="source-link" id="source" href="#" target="_blank" rel="noreferrer">查看官方结构与白皮书依据 ↗</a>
</aside>
<div class="hint">拖动环绕 · 滚轮缩放<br>内部展开后悬停或点击部件可独立拆解。</div>
<div class="viewtools"><button type="button" id="reset">复位视角</button><button type="button" id="top">俯视</button><button type="button" id="rearview">背面细节</button><button type="button" id="rotate" aria-pressed="false">自动环绕</button></div>
<div class="transport" id="transport" hidden><label for="spread" id="spreadlabel">展开距离</label><input id="spread" type="range" min="0" max="1" step=".01" value=".65"><output id="amount">65%</output><div class="spread-presets" id="presets"></div></div>
<div class="die-flow-bar" id="dieflowbar" role="region" aria-label="封装晶粒空间数据流示意" hidden>
  <div class="die-flow-row">
    <div class="die-flow-modes" id="dieflowmodes" role="group" aria-label="晶粒搬运路径"></div>
    <div class="die-flow-ctrl" id="dieflowctrl" hidden>
      <button type="button" id="dieflowplay">暂停</button>
      <input id="dieflowscrub" type="range" min="0" max="100" step="1" value="0" aria-label="数据流阶段进度">
      <output id="dieflowpct" for="dieflowscrub">0%</output>
    </div>
  </div>
  <div class="die-flow-meta" id="dieflowmeta" hidden>
    <span class="die-flow-stage" id="dieflowstage"></span>
    <span class="die-flow-legend" id="dieflowlegend"></span>
    <span class="die-flow-note">空间路径示意 · 非硬件实测 Trace</span>
  </div>
</div>
<nav class="dock" aria-label="观察层级"><button type="button" data-level="0" class="active"><span>▥</span><b>整座机柜</b></button><button type="button" data-level="1"><span>▱</span><b>抽出整机</b></button><button type="button" data-level="2"><span>▤</span><b>展开内部</b></button><button type="button" data-level="3"><span>◇</span><b id="modulelabel">GPU 模组</b></button><button type="button" data-level="4"><span>❖</span><b>封装晶粒</b></button></nav>
<footer class="footer"><span id="status">正在准备模型</span><div><a id="download" href="#" download>GLB 模型</a></div></footer>
<div class="loading" id="loading"><b>正在布置展场</b><span>载入高精度三维硬件模型…</span></div>
`;

export async function mountHardwareExperience(host, opts) {
  const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  shadowRoot.replaceChildren();

  const styleEl = document.createElement('style');
  styleEl.id = 'hw-core-style';
  styleEl.textContent = `${HARDWARE_BASE_CSS}\n${HARDWARE_SITE_AND_DEPLOY_CSS}\n${HARDWARE_BASALT_CSS}`;

  const rootEl = document.createElement('div');
  rootEl.className = 'hw-root';
  rootEl.dataset.site = 'true';
  rootEl.dataset.theme = opts?.theme === 'basalt' ? 'basalt' : 'porcelain';
  rootEl.innerHTML = HARDWARE_TEMPLATE_HTML;

  shadowRoot.append(styleEl, rootEl);

  return mountHardwareViewer(shadowRoot, rootEl, opts, styleEl);
}
