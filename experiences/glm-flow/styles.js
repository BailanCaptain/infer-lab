// ShadowRoot stylesheets for native GLM-5.3-Flash views (play / model / layer / arch).
// Inherits main-site @fontsource fonts and CSS custom properties while remaining fully self-contained.

export const SHARED_THEME_CSS = `
:host {
  display: block;
  width: 100%;
  height: 100%;
  contain: layout style;
}
*, *::before, *::after { box-sizing: border-box; }
.glm-root {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  font-family: var(--journey-font-sans, "Inter Variable", "Inter", "Noto Sans SC", system-ui, sans-serif);
  -webkit-font-smoothing: antialiased;
  --mono: var(--journey-font-mono, "JetBrains Mono", ui-monospace, monospace);
  --reader-paper: #faf8f3;
  --reader-sidebar: #f2efe7;
  --reader-accent: #286151;
  --reader-accent-hover: #1d4b3e;
  --reader-active: #e4eee9;
  --reader-line: #dcd9cf;
  --page: #f6f7f4;
  --card: #fcfcfa;
  --line: #dce1da;
  --line2: #b8c1b8;
  --ink: #1b2421;
  --ink2: #3d4a45;
  --muted: #626f69;
  --soft: #e8efe9;
  --arch-bg: #f4f3ee;
  --arch-surface: #fbfaf6;
  --arch-header-bg: #f6f5f0;
  --arch-sunken: #eceae2;
  --arch-line: #dad8cf;
  --arch-line-strong: #bbbdb5;
  --arch-ink: #1b2421;
  --arch-ink-2: #3d4a45;
  --arch-muted: #586560;
  --arch-arrow: #56635d;
  --arch-highlight: #286151;
  --arch-neutral: #46544f;
  --arch-neutral-mid: #aeb8b3;
  --arch-neutral-soft: #f2f4f2;
  --arch-neutral-wash: #f7f8f6;
  --arch-neutral-ink: #222c28;
  --arch-embed: #4d6778;
  --arch-embed-mid: #9cb0bd;
  --arch-embed-soft: #edf2f5;
  --arch-embed-wash: #f5f8fa;
  --arch-embed-ink: #253844;
  --arch-resid: #6f5e76;
  --arch-resid-rail: #8d7b94;
  --arch-resid-mid: #b6a8bc;
  --arch-resid-soft: #f2eef4;
  --arch-resid-wash: #f8f6f9;
  --arch-resid-ink: #3c3042;
  --arch-norm: #787262;
  --arch-norm-mid: #beb8a8;
  --arch-norm-soft: #f3f1ec;
  --arch-norm-wash: #f9f8f5;
  --arch-norm-ink: #3e3a30;
  --arch-kda: #356859;
  --arch-kda-mid: #8eb3a7;
  --arch-kda-soft: #e9f2ef;
  --arch-kda-wash: #f4f9f7;
  --arch-kda-ink: #1b3d33;
  --arch-attn: #495d7d;
  --arch-attn-mid: #9aaac2;
  --arch-attn-soft: #ecf0f6;
  --arch-attn-wash: #f5f7fa;
  --arch-attn-ink: #24334a;
  --arch-dense: #556e4e;
  --arch-dense-mid: #a1b69b;
  --arch-dense-soft: #edf2eb;
  --arch-dense-wash: #f6f9f5;
  --arch-dense-ink: #2b3c27;
  --arch-router: #8c5650;
  --arch-router-mid: #c49c97;
  --arch-router-soft: #f6eceb;
  --arch-router-wash: #fbf6f5;
  --arch-router-ink: #4d2925;
  --arch-expert: #7d6643;
  --arch-expert-mid: #bfa989;
  --arch-expert-soft: #f5f0e7;
  --arch-expert-wash: #faf8f3;
  --arch-expert-ink: #43341d;
  --arch-mtp: #6e6259;
  --arch-mtp-mid: #b5aaa1;
  --arch-mtp-soft: #f2efec;
  --arch-mtp-wash: #f8f6f5;
  --arch-mtp-ink: #3b332d;
  --arch-cache: #566370;
  --arch-cache-mid: #9aa5b1;
  --arch-cache-soft: #edf0f3;
  --arch-cache-wash: #f5f7f9;
  --arch-cache-ink: #29323b;
  background: var(--page);
  color: var(--ink);
}
.glm-root[data-site] {
  --page: var(--reader-paper);
  --card: #ffffff;
  --line: var(--reader-line);
  --line2: #bdc9bf;
  --ink: #242d27;
  --ink2: #435348;
  --muted: #69766d;
  --soft: var(--reader-active);
  background: var(--reader-paper);
  color: var(--ink);
}
.glm-root button, .glm-root input, .glm-root select, .glm-root textarea { font-family: inherit; }
.glm-root code, .glm-root kbd { font-family: var(--mono); }
.glm-root svg text { font-family: var(--journey-font-sans, "Inter Variable", "Inter", "Noto Sans SC", system-ui, sans-serif); }
.glm-root .dot-shape table { font-family: var(--mono) !important; }
`;

export const STAGE_CSS = `
#stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: radial-gradient(circle at 52% 38%, #ffffff 0%, #fcfcfa 66%, #f2f4f0 100%);
  background-image: radial-gradient(rgba(38,56,49,.028) 1px, transparent 1px), radial-gradient(circle at 52% 38%, #ffffff 0%, #fcfcfa 66%, #f2f4f0 100%);
  background-size: 24px 24px, 100% 100%;
}
#stage canvas { position: absolute; inset: 0; display: block; }
.l { position: absolute; white-space: nowrap; font-size: 12.5px; line-height: 1.35; color: #1e2824; pointer-events: none; text-shadow: 0 0 4px #fcfcfa, 0 0 6px #fcfcfa, 0 1px 2px #fcfcfa; }
.glm-root[data-site] .l { text-shadow: 0 0 4px var(--reader-paper), 0 0 4px var(--reader-paper); }
.l.c { transform: translate(-50%,-50%); } .l.b { transform: translate(-50%,0); } .l.t { transform: translate(-50%,-100%); }
.l.r { transform: translate(0,-50%); } .l.rr { transform: translate(-100%,-50%); }
.l.tl { transform: translate(0,-100%); } .l.bl { transform: translate(0,0); } .l.tr { transform: translate(-100%,-100%); } .l.br { transform: translate(-100%,0); }
.l b { font-weight: 700; color: #151e1c; }
.l i { font-style: normal; color: #52605a; font-size: 11.5px; font-family: var(--mono); font-variant-numeric: tabular-nums; }
.l.big { font-size: 16px; font-weight: 800; }
.l.off { display: none !important; }
.dotlayer { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
.dotlayer > div { position: absolute; display: none; white-space: nowrap; transform: translate(-50%,-50%); }
.dotlines { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; z-index: 2; shape-rendering: geometricPrecision; }
.dotlines path.dl-halo { fill: none; stroke: rgba(252,252,250,.92); stroke-width: 4.4; stroke-linecap: round; stroke-linejoin: round; display: none; }
.dotlines path.dl-halo.o { stroke-width: 5; }
.dotlines path.dl { fill: none; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; display: none; }
.dotlines path.dl.dim { stroke: #68776f; stroke-width: 1.15; stroke-dasharray: 3.2 2.6; }
.dot-dim { font: 600 11.5px var(--mono); color: #22312b; background: rgba(252,252,250,.96); border: 1px solid #ced8ce; padding: 1.5px 6px; border-radius: 4px; box-shadow: 0 2px 6px rgba(21,30,28,.06); z-index: 3; }
.dotlines path.dl.o { stroke: var(--dot-out, #24352f); stroke-width: 2.15; marker-end: url(#dotarrow); }
.dot-card { background: rgba(255,255,254,.97); border: 1px solid #ccd6cb; border-top: 3px solid var(--dot-accent, #286151); border-radius: 10px; box-shadow: 0 10px 28px rgba(21,30,28,.10), 0 2px 6px rgba(21,30,28,.04); padding: 11px 15px; z-index: 6; }
.dot-card > div { white-space: normal; }
.dot-shape { font: 12.5px/1.6 var(--journey-font-sans, sans-serif); color: #485650; margin-top: 5px; padding-left: 46px; text-indent: -46px; }
.dot-shape > i { display: inline-block; min-width: 42px; padding: 0 4px; margin-right: 4px; text-indent: 0; font-style: normal; font-weight: 700; font-size: 11px; color: #286151; background: #eaf1ec; border-radius: 3px; text-align: center; line-height: 1.45; white-space: nowrap; }
.dot-shape b { font: 600 12px var(--mono); color: #151e1c; white-space: nowrap; font-variant-numeric: tabular-nums; }
.dot-formula { font: 500 13.5px var(--mono); color: #1e2824; font-variant-numeric: tabular-nums; }
.dot-pill { background: rgba(255,255,254,.98); border: 1px solid #bfccc0; border-radius: 8px; box-shadow: 0 6px 18px rgba(21,30,28,.09); padding: 6px 12px; z-index: 8; }
.dot-pill > div { white-space: nowrap; }
.dot-formula b { font-weight: 700; color: #151e1c; }
.dot-formula .stk > div { text-align: right; line-height: 20px; }
.dot-formula .stk .role { font: 11.5px var(--journey-font-sans, sans-serif); color: #5a6862; margin-right: 3px; }
.dot-formula .stk .val { text-align: left; border-top: 1px solid #dfe5dc; margin-top: 3px; padding-top: 3px; }
.dot-formula .sw { display: inline-block; vertical-align: middle; border-radius: 2px; border: 1px solid rgba(21,30,28,.24); margin: 0 3px; }
.dot-formula .sw.row { width: 26px; height: 8px; } .dot-formula .sw.col { width: 8px; height: 18px; }
.dot-tag { font: 700 13.5px/1.35 var(--journey-font-sans, sans-serif); color: #151e1c; letter-spacing: -.01em; }
.dot-cell { width: 14px; height: 14px; border-radius: 3px; border: 1.3px solid; box-shadow: 0 2px 5px rgba(21,30,28,.14); z-index: 7; }
.dot-cell:not(:empty) { width: auto; height: auto; min-width: 16px; padding: 1.5px 6.5px; border-radius: 4px; font: 600 11px/15px var(--mono); color: #141e1b; font-variant-numeric: tabular-nums; }
.dot-cell.drop { z-index: 9; }
.dot-incoming { width: 156px; min-height: 40px; border: 1px solid #b6a6c0; border-radius: 7px; background: rgba(248,245,251,.97); color: #35293b; text-align: center; font: 11px/17px var(--journey-font-sans, sans-serif); padding: 3px 6px; box-shadow: 0 4px 12px rgba(60,48,66,.09); z-index: 4; }
.dot-incoming b { font-size: 10.5px; font-weight: 600; font-family: var(--mono); }
.dot-target { width: 14px; height: 14px; border-radius: 3.5px; background: rgba(255,255,254,.93); box-shadow: 0 0 0 2px rgba(252,252,250,.88), 0 2px 6px rgba(21,30,28,.14); z-index: 4; }
.dot-target svg { display: block; width: 100%; height: 100%; overflow: visible; }
.dot-target-label { font: 600 10.5px/16px var(--journey-font-sans, sans-serif); color: #1a332b; background: rgba(252,252,250,.96); border: 1px solid #b8cbc0; border-radius: 4px; padding: 1px 5px; box-shadow: 0 2px 5px rgba(21,30,28,.06); z-index: 4; }
.dot-expert-plane { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; }
.dot-expert-plane path { stroke-width: 1.5; fill-opacity: .14; }
.dot-source { min-width: 124px; padding: 1px 8px; font: 600 10.5px/18px var(--journey-font-sans, sans-serif); color: #1d2824; text-align: center; background: rgba(252,252,250,.96); border: 1px solid #d4ddd3; border-bottom: 2px solid; border-radius: 5px; box-shadow: 0 3px 8px rgba(21,30,28,.07); z-index: 4; }
.dot-anchor { width: 7px; height: 7px; border: 1.5px solid #fcfcfa; border-radius: 50%; box-shadow: 0 1px 4px rgba(21,30,28,.25); z-index: 5; }
.dot-x { font: 700 12px var(--mono); color: #52605a; z-index: 7; }
.dot-txt { font: 12.5px var(--mono); color: #2f3d37; font-variant-numeric: tabular-nums; z-index: 7; }
.dot-txt b { color: #151e1c; }
.dot-note { font-size: 12.5px; color: #52605a; z-index: 7; }
.dot-sumline { font-size: 13px; color: #151e1c; z-index: 7; } .dot-sumline b { font: 700 13.5px var(--mono); }
.tok-badge { font: 600 11px/1.25 var(--journey-font-sans, sans-serif); color: #1a2b34; background: rgba(255,255,254,.96); border: 1px solid #b8cbd8; border-radius: 5px; padding: 2px 5px; text-align: center; box-shadow: 0 3px 8px rgba(21,30,28,.08); z-index: 4; }
.tok-badge i { display: block; font: 600 9.8px/1.2 var(--mono); color: #426072; font-variant-numeric: tabular-nums; }
.tok-badge.active { border-color: #286151; border-width: 1.6px; background: #eef5f1; color: #132a22; box-shadow: 0 4px 12px rgba(40,97,81,.16); }
#stage.short .dot-card { padding: 6px 10px; border-radius: 8px; } #stage.short .dot-tag { font-size: 12px; line-height: 1.22; }
#stage.short .dot-shape { font-size: 10.8px; line-height: 1.34; margin-top: 3px; padding-left: 40px; text-indent: -40px; }
#stage.short .dot-shape > i { min-width: 36px; font-size: 10px; line-height: 1.3; } #stage.short .dot-shape b { font-size: 10.8px; }
#stage.short .dot-pill { padding: 4px 8px; border-radius: 6px; } #stage.short .dot-formula { font-size: 11px; }
#stage.short .dot-formula .stk > div { line-height: 15px; } #stage.short .dot-formula .stk .role { font-size: 10.5px; }
#stage.short .dot-cell { width: 11px; height: 11px; } #stage.short .dot-txt, #stage.short .dot-note, #stage.short .dot-sumline, #stage.short .dot-sumline b { font-size: 10.8px; line-height: 1.24; }
#stage.micro .dot-shape.all { display: none; } #stage.micro .dot-card { padding: 5px 8px; border-radius: 7px; } #stage.micro .dot-tag { font-size: 11px; line-height: 1.18; }
#stage.micro .dot-shape { font-size: 10px; line-height: 1.26; margin-top: 2px; padding-left: 32px; text-indent: -32px; }
#stage.micro .dot-shape > i { min-width: 28px; font-size: 9.2px; line-height: 1.25; } #stage.micro .dot-shape b { font-size: 10px; }
#stage.micro .dot-pill { padding: 3px 7px; border-radius: 5px; } #stage.micro .dot-formula { font-size: 10px; }
#stage.micro .dot-formula .stk > div { line-height: 13.5px; } #stage.micro .dot-formula .stk .role { font-size: 9.5px; }
#stage.micro .dot-source { min-width: 96px; font-size: 9.8px; padding: 1px 6px; }
#stage.inseg .l:not(.seg):not([data-elided-active="1"]) { display: none !important; }
#hint { position: absolute; left: 14px; bottom: 12px; font: 500 12px var(--journey-font-sans, sans-serif); color: #4a5852; background: rgba(252,252,250,.88); border: 1px solid #dce2d8; border-radius: 999px; padding: 3px 10px; pointer-events: none; z-index: 2; }
#stage.short #hint { display: none; }
.l.word { font-size: 12.5px; color: #5a6861; font-weight: 500; } .l.word.stag { font-size: 11px; margin-top: -17px; } .l.word.compact { font-size: 11px; }
.l.word.now { color: #132a22; font-weight: 800; background: #e8f1ec; border: 1px solid #286151; border-radius: 4px; padding: 0 4px; text-shadow: none; }
.l.word.narrow { display: none !important; }
.l.card { font-size: 13px; text-align: center; line-height: 1.28; background: rgba(255,255,254,.96); border: 1px solid #c9d2c7; border-radius: 6px; padding: 3px 7px; box-shadow: 0 3px 10px rgba(21,30,28,.06); text-shadow: none; }
.l.card i { display: block; font-size: 10.5px; } .l.card.q { border-style: dashed; color: #52605a; }
.l.strip { display: flex; gap: 4px; text-shadow: none; }
.l.strip span { font-size: 13px; text-align: center; line-height: 1.28; background: rgba(255,255,254,.96); border: 1px solid #c9d2c7; border-radius: 6px; padding: 2px 7px; box-shadow: 0 2px 6px rgba(21,30,28,.05); }
.l.strip i { display: block; font-size: 10.5px; }
#stage.far .l { font-size: 10.5px; color: #5a6861; }
#stage.far .l b { font-weight: 600; } #stage.far .l i { display: none; }
#stage.far .l.big { font-size: 11.5px; font-weight: 700; }
#stage.far .l.strip { gap: 2px; }
#stage.far .l.strip span { font-size: 10px; padding: 0 3px; line-height: 1.35; border-color: #dce2d8; background: rgba(252,252,250,.86); box-shadow: none; color: #5a6861; }
#stage.far .l.minor, #stage.compact-in .l.in-micro, #stage.far .l.layer-mid, #stage.ultrafar .l.layer-col-mid, #stage.far .l.inner { display: none !important; }
#stage.far .l.out-head { transform: translate(-100%, 3px); }
#stage.far .l.vocab-head br, #stage.far .l.mtp-head br { display: none; }
#stage.far .l.card { font-size: 10px; padding: 0 4px; border-color: #dce2d8; background: rgba(252,252,250,.86); box-shadow: none; }
#legend { position: absolute; left: 0; right: 0; bottom: 0; font-size: 12.5px; line-height: 1.65; background: rgba(252,252,250,.93); backdrop-filter: blur(6px); padding: 7px 20px 8px; border-top: 1px solid #dce2d8; color: #35433f; z-index: 2; }
.glm-root[data-site] #legend { max-height: 30vh; overflow-y: auto; }
#legend h1 { display: inline; font-size: 13px; margin: 0 8px 0 0; }
#legend .k { display: inline-block; width: 12px; height: 12px; border-radius: 3px; border: 1px solid rgba(21,30,28,.22); margin: 0 5px -1.5px 10px; }
.l.elided-gap { line-height: 1; }
#views { position: absolute; right: 16px; top: 12px; font-size: 13px; text-align: right; z-index: 2; }
#views div { margin-bottom: 6px; }
.glm-root[data-site] #views .cross-views { display: none; }
#title { position: absolute; left: 14px; top: 10px; font-size: 19px; font-weight: 700; letter-spacing: -.01em; max-width: calc(100% - 560px); background: rgba(252,252,250,.93); border: 1px solid #dce2d8; border-left: 3.5px solid #286151; box-shadow: 0 6px 20px rgba(23,33,31,.06); padding: 7px 12px 8px; border-radius: 8px; z-index: 2; }
.glm-root[data-view="layer"] #title { max-width: calc(100% - 650px); }
#title i { display: block; font-style: normal; font-size: 13px; line-height: 1.45; font-weight: 400; color: #4a5852; margin-top: 3px; white-space: normal; }
#views a { display: inline-block; margin-left: 5px; padding: 3px 10px; border: 1px solid #cbd4c9; border-radius: 999px; color: #2f3d37; font-weight: 500; text-decoration: none; background: rgba(252,252,250,.94); box-shadow: 0 2px 6px rgba(23,33,31,.04); transition: border-color .15s, background .15s, color .15s; cursor: pointer; }
#views a:hover { border-color: #286151; color: #286151; background: #eef4ef; }
#views a.on { background: #286151; color: #ffffff; border-color: #286151; }
.glm-root[data-site] :is(#legend, #hint, #title i, #views) { font-size: var(--journey-text-label, 14px); }
#tensor-tip { position: absolute; left: 16px; bottom: 58px; max-width: min(440px, calc(100% - 32px)); background: rgba(252,252,250,.97); border: 1px solid #c8d3c8; border-left: 3.5px solid #286151; border-radius: 9px; padding: 8px 12px; box-shadow: 0 8px 24px rgba(21,30,28,.10); font-size: 12.2px; line-height: 1.45; color: #1e2824; z-index: 3; pointer-events: none; }
#tensor-tip[hidden] { display: none; }
#tensor-tip .tt-hd { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 3px; }
#tensor-tip .tt-role { font: 700 10.5px/1.35 var(--journey-font-sans, sans-serif); padding: 1px 6px; border-radius: 4px; background: #eaf1ec; color: #1f5143; border: 1px solid #c3d6cb; }
#tensor-tip .tt-role.wt { background: #f3efe6; color: #665233; border-color: #dfd3bc; }
#tensor-tip .tt-role.cache { background: #eef1f8; color: #394f73; border-color: #c6d1e6; }
#tensor-tip .tt-name { font-weight: 700; font-size: 13px; color: #151e1c; }
#tensor-tip .tt-code { font: 500 11px var(--mono); color: #52605a; }
#tensor-tip .tt-dim { font: 600 11.4px var(--mono); color: #22312b; margin-bottom: 2px; }
#tensor-tip .tt-note { color: #46544e; font-size: 11.8px; }
@media (max-width: 920px) {
  #stage > #title { position: relative; left: auto; top: auto; max-width: none; margin: 8px 10px 0; padding: 5px 10px 6px; font-size: 15.5px; line-height: 1.3; }
  #stage > #title i { font-size: 12px; line-height: 1.35; margin-top: 2px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  #stage > #views { position: relative; right: auto; top: auto; margin: 6px 10px 0; text-align: left; font-size: 12px; }
  #stage > #views div { margin-bottom: 4px; }
  #stage > #views a { margin: 0 4px 3px 0; padding: 2px 8px; }
  #legend { padding: 5px 12px 7px; font-size: 11px; line-height: 1.45; }
  #tensor-tip { left: 10px; right: 10px; bottom: 52px; max-width: none; padding: 6px 10px; font-size: 11.5px; }
  .glm-root[data-view="layer"] #stage.far .l i, .glm-root[data-view="layer"] #stage.far .l br { display: none; }
}
@media (max-width: 760px) {
  .glm-root[data-site] #stage > #title { position: relative; left: auto; top: auto; z-index: 2; max-width: none; margin: 8px; padding: 5px 10px 6px; font-size: 15.5px; line-height: 1.3; }
  .glm-root[data-site] #stage > #title i { font-size: var(--journey-text-label, 14px); line-height: 1.32; margin-top: 2px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .glm-root[data-site] #stage > #views { position: relative; right: auto; top: auto; z-index: 1; margin: 6px 12px; text-align: left; font-size: var(--journey-text-label, 14px); }
  .glm-root[data-site] #stage > #views a { margin: 0 4px 4px 0; padding-inline: 8px; }
  .glm-root[data-site] #legend { padding: 5px 12px 54px; font-size: 11px; line-height: 1.45; max-height: none; }
}
@media (max-width: 560px) {
  #stage:not(.inseg) .l { font-size: 10.5px; } #stage:not(.inseg) .l i { font-size: 9.8px; }
  #stage:not(.inseg) .l.strip { gap: 2px; } #stage:not(.inseg) .l.strip span { font-size: 10px; padding: 1px 3px; } #stage:not(.inseg) .l.strip i { font-size: 8.8px; }
}
`;

export const CHAPTER_CSS = `
#app { display: grid; grid-template-columns: minmax(440px, 40%) 1fr; height: 100%; width: 100%; }
#left { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); background: var(--page); }
.glm-root[data-site] #left { background: var(--reader-sidebar); }
#scroll { flex: 1; overflow-y: auto; padding: 22px 28px 48px; scroll-behavior: smooth; }
.glm-root[data-site] #scroll { padding: 24px 28px 40px; }
#right { position: relative; min-width: 0; min-height: 0; overflow: hidden; }
#right #stage { position: absolute; inset: 0; width: 100%; height: 100%; }
.kicker { font: 700 12px var(--mono); color: #286151; letter-spacing: .06em; text-transform: uppercase; }
#left h1 { font-size: 23px; font-weight: 800; margin: 4px 0 6px; line-height: 1.35; letter-spacing: -.02em; }
p.sub { color: var(--ink2); font-size: 14px; line-height: 1.7; margin: 0 0 6px; }
.note { color: var(--muted); font-size: 12.5px; line-height: 1.6; margin: 0 0 16px; }
#map { border: 1px solid var(--line); border-top: 3px solid #286151; border-radius: 10px; background: var(--card); padding: 12px 14px 11px; margin-bottom: 8px; box-shadow: 0 4px 14px rgba(21,30,28,.04); }
.glm-root[data-site] #map { border-radius: 8px; }
#map .mh { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 9px; }
#map .mh b { font-size: 13.5px; color: var(--ink); }
#map .mh span { font-size: 12px; color: var(--muted); }
.mrow { display: flex; align-items: center; gap: 0; margin: 6px 0; }
.mlab { width: 50px; flex: none; font-size: 12px; font-weight: 600; color: var(--muted); }
.glm-root[data-site] .mlab { width: 52px; }
.mlayer { border: 1px dashed var(--line2); border-radius: 8px; padding: 5px 8px 7px; margin: 8px 0; background: rgba(244,245,241,.55); }
.mlayer .top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; color: var(--muted); margin: 2px 0 4px; }
.mlayer .top b { color: var(--ink); font-size: 12.5px; margin-right: 4px; }
.kind { border: 1px solid var(--line2); border-radius: 999px; padding: 1px 9px; background: var(--card); cursor: pointer; color: var(--ink2); font-weight: 500; transition: border-color .15s, background .15s; }
.kind:hover { border-color: #286151; color: #286151; }
.kind.todo { opacity: .55; }
.kind.cur { border-color: #286151; background: #e6eee7; color: #1b463a; font-weight: 700; }
#map .box { flex: 1; min-width: 0; height: 32px; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-size: 12.5px; font-weight: 650; color: #17211f; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 6px; border: 1px solid rgba(21,30,28,.18); box-shadow: inset 0 1px 0 rgba(255,255,255,.42); transition: transform .12s, box-shadow .15s, border-color .15s, filter .15s; }
.glm-root[data-site] #map .box { min-height: 34px; height: auto; white-space: nowrap; overflow-wrap: normal; padding: 4px 6px; font-size: 12.5px; }
#map .box.todo { opacity: .42; }
#map .box:hover { filter: brightness(.97); border-color: rgba(21,30,28,.4); }
#map .box.cur { border: 2px solid #17211f; box-shadow: 0 2px 8px rgba(21,30,28,.16); }
.pair { flex: 1.48; min-width: 0; display: flex; align-items: center; gap: 3px; }
.pair .or { font-size: 11px; color: var(--muted); flex: none; }
.arr { flex: none; width: 13px; text-align: center; color: var(--line2); font-size: 12px; }
.part { margin: 26px 0 8px; padding-bottom: 5px; border-bottom: 1px solid var(--line); font-size: 16px; font-weight: 800; display: flex; gap: 8px; align-items: baseline; }
.part span { font: 700 12px var(--mono); color: #286151; background: #e6eee7; padding: 1px 7px; border-radius: 4px; }
#scroll .row { display: flex; gap: 10px; align-items: baseline; padding: 5px 8px; border-radius: 8px; font-size: 13.5px; color: var(--muted); }
.glm-root[data-site] #scroll .row { flex-wrap: wrap; }
#scroll .row .n { font: 12px var(--mono); color: var(--line2); flex: none; width: 20px; }
#scroll .row .t { color: var(--ink2); flex: none; }
#scroll .row .io { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 12.5px; }
.glm-root[data-site] #scroll .row .io { flex-basis: 100%; white-space: normal; }
#scroll .row .todo-tag { font-size: 11.5px; color: var(--line2); flex: none; }
#scroll .seg { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 14px 16px; margin: 9px 0; scroll-margin-top: 12px; transition: border-color .2s, box-shadow .2s; }
#scroll .seg:hover { border-color: var(--line2); }
#scroll .seg.cur { border-color: #286151; border-left: 4px solid #286151; box-shadow: 0 8px 24px rgba(23,33,31,.08); }
#scroll .seg .hd { display: flex; align-items: baseline; gap: 10px; cursor: pointer; }
#scroll .seg .n { font: 700 12px var(--mono); color: #286151; flex: none; width: 22px; }
#scroll .seg .t { font-weight: 700; font-size: 16.5px; flex: 1; letter-spacing: -.01em; }
#scroll .flow { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 10px 0 6px 32px; font-size: 12.5px; }
#scroll .flow span { background: #f1f4f0; border: 1px solid #d7e0d6; border-radius: 5px; padding: 2px 8px; font-family: var(--mono); font-size: 12px; color: #24332d; font-variant-numeric: tabular-nums; }
#scroll .flow em { font-style: normal; color: var(--muted); }
#scroll .seg p { font-size: 14.5px; line-height: 1.78; margin: 8px 0 8px 32px; color: var(--ink); }
#scroll .seg p b { font-weight: 700; }
#scroll .beats-meta { margin: 10px 0 4px 32px; font: 600 11.5px var(--journey-font-sans, sans-serif); color: var(--muted); display: flex; justify-content: space-between; }
#scroll .beats { list-style: none; margin: 10px 0 6px 32px; padding: 0; counter-reset: b; }
#scroll .beats.many { margin-top: 2px; max-height: 226px; overflow-y: auto; border: 1px solid var(--line); border-radius: 8px; padding: 5px 6px; background: var(--page); }
#scroll .beats li { counter-increment: b; font-size: 13.5px; line-height: 1.5; padding: 4px 8px 4px 32px; position: relative; border-radius: 6px; color: var(--muted); cursor: pointer; transition: background .12s; }
#scroll .beats li:hover { background: #eef3ee; color: var(--ink); }
#scroll .beats li::before { content: counter(b); position: absolute; left: 7px; top: 5px; width: 18px; height: 18px; border-radius: 50%; border: 1px solid var(--line2); font: 600 10.5px/16px var(--mono); text-align: center; }
#scroll .beats li.done { color: var(--ink); } #scroll .beats li.done::before { background: #52665c; border-color: #52665c; color: #ffffff; }
#scroll .beats li.now { color: #15241e; background: #e6eee7; font-weight: 700; } #scroll .beats li.now::before { background: #286151; border-color: #286151; color: #ffffff; }
#scroll .seg details { margin: 8px 0 0 32px; font-size: 12.5px; color: var(--muted); line-height: 1.65; }
#scroll .seg details summary { cursor: pointer; width: max-content; max-width: 100%; font-weight: 500; }
#scroll .seg code { font-family: var(--mono); font-size: 11.5px; background: #eef2ed; padding: 1px 5px; border-radius: 4px; }
#scroll .go { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 0 32px; }
#scroll .panel2d { margin: 10px 0 6px 32px; border-radius: 8px; background: #fcfcfa; border: 1px solid var(--line); padding: 8px 8px 4px; overflow-x: auto; scrollbar-width: thin; display: none; }
#scroll .seg.cur .panel2d { display: block; }
.panel2d svg { display: block; height: auto; max-width: none; }
.panel2d svg text { font-family: var(--journey-font-sans, sans-serif); }
.panel2d svg text.mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
.panel2d .box2 { opacity: .36; transition: opacity .2s; }
.panel2d .box2.seg2, .panel2d .box2.io { opacity: 1; }
.panel2d .box2.now rect { stroke: #286151 !important; stroke-width: 2.3 !important; }
.btn { font: inherit; font-size: 13px; font-weight: 500; border: 1px solid var(--line2); border-radius: 999px; padding: 4px 12px; background: var(--card); color: var(--ink2); cursor: pointer; transition: border-color .15s, background .15s, color .15s; }
.btn:hover { border-color: #286151; color: #286151; background: #f2f7f3; }
.btn.on, .btn.primary { background: #286151; color: #ffffff; border-color: #286151; }
.btn.primary:hover { background: #1f4d40; border-color: #1f4d40; color: #ffffff; }
.btn.primary { font-weight: 600; padding: 5px 16px; }
#bar { border-top: 1px solid var(--line); background: var(--card); padding: 10px 18px 12px; box-shadow: 0 -4px 16px rgba(21,30,28,.04); }
#bar .r { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
#bar .now { flex: 1; min-width: 160px; font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--ink); }
#bar .now i { font: 700 12px var(--mono); font-style: normal; color: #286151; margin-right: 6px; }
#bar .say { font-size: 13.5px; color: var(--ink2); min-height: 20px; margin: 6px 0 4px; }
#prog { height: 6px; background: #e4eae3; border-radius: 999px; margin: 8px 0 3px; position: relative; cursor: pointer; overflow: hidden; }
#prog i { position: absolute; left: 0; top: 0; bottom: 0; background: #286151; border-radius: 999px; }
#prog u { position: absolute; top: 0; bottom: 0; width: 1.5px; background: rgba(255,255,255,.85); }
#time { font: 500 12px var(--mono); color: var(--muted); font-variant-numeric: tabular-nums; }
#bar .k { font-size: 12px; color: var(--muted); }
#play { min-width: 86px; }
.glm-root[data-site] :is(p.sub, #scroll .seg p) { font-size: var(--journey-text-prose, 18px); }
.glm-root[data-site] :is(.note, #scroll .seg details, #scroll .beats li, #bar .say) { font-size: var(--journey-text-body, 16px); }
.glm-root[data-site] :is(.kicker, .part span, #map .mh span, .mlab, .mlayer .top, #time, #bar .k) { font-size: var(--journey-text-label, 14px); }
.glm-root[data-site] :is(#map .mh b, #scroll .row, .btn, #bar .now) { font-size: var(--journey-text-body, 16px); }
.glm-root[data-site] :is(.mlayer .top b, #scroll .row .io, #scroll .flow, #scroll .flow span, #scroll .seg code) { font-size: var(--journey-text-compact, 15px); }
.glm-root[data-site] :is(#scroll .row .n, #scroll .seg .n, #scroll .row .todo-tag, #bar .now i) { font-size: var(--journey-text-caption, 13px); }
.glm-root[data-site] .part { font-size: var(--journey-text-lead, 20px); flex-wrap: wrap; }
.glm-root[data-site] #scroll .seg .t { font-size: var(--journey-text-prose, 18px); }
.glm-root[data-inline] #app { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) auto; }
.glm-root[data-inline] #right { grid-row: 1; min-height: 0; }
.glm-root[data-inline] #left { grid-row: 2; border-right: 0; }
.glm-root[data-inline] #scroll { display: none; }
@media (max-width: 1100px) {
  #app { grid-template-columns: minmax(290px, 36%) 1fr; }
  #scroll { padding: 14px 12px 32px; }
  #bar { padding: 8px 10px; }
  #scroll .seg { padding: 12px 10px; }
  #scroll .seg p, #scroll .beats, #scroll .beats-meta, #scroll .flow, #scroll .panel2d, #scroll .go, #scroll .seg details { margin-left: 0; }
  #bar .now { min-width: 120px; }
}
@media (max-width: 760px) {
  .glm-root[data-site] #app { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(220px, 44%) minmax(0, 1fr); }
  .glm-root[data-site] #right { grid-row: 1; min-height: 0; }
  .glm-root[data-site] #left { grid-row: 2; border-right: 0; border-top: 1px solid var(--reader-line); }
  .glm-root[data-site] #scroll { padding: 16px; }
  .glm-root:not([data-inline]) #bar { padding: 5px 10px 54px; }
  #app #bar .r { gap: 4px 5px; }
  #app #bar .btn { font-size: 11.5px; padding: 2px 8px; }
  #app #bar #play { min-width: 66px; }
  #app #bar .now { font-size: 12.5px; min-width: 90px; }
  #app #bar .say { font-size: 12px; line-height: 1.35; min-height: 16px; margin: 3px 0 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #app #prog { height: 5px; margin: 4px 0 2px; }
  #app #bar .k, #app #time { font-size: 11px; }
  #app #whole { display: none; }
}
`;

export const ARCH_CSS = `
.glm-root[data-view="arch"] { background: var(--arch-bg); color: var(--arch-ink); }
.glm-root[data-view="arch"][data-site] {
  --arch-surface: var(--reader-paper);
  --arch-sunken: var(--reader-sidebar);
  --arch-line: var(--reader-line);
  --arch-line-strong: var(--line2);
}
.glm-arch-scroll { width: 100%; height: 100%; overflow-y: auto; overflow-x: hidden; }
#shell { max-width: 1580px; margin: 0 auto; padding: 16px 20px 84px; }
.arch-header { background: var(--arch-surface); border: 1px solid var(--arch-line); border-radius: 12px; padding: 16px 20px 14px; margin-bottom: 14px; }
.arch-top-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
.arch-title-group h1 { margin: 0; font-size: 21px; font-weight: 750; letter-spacing: -0.02em; color: var(--arch-ink); line-height: 1.3; }
.arch-title-group p { margin: 4px 0 0; font-size: 13px; line-height: 1.55; color: var(--arch-muted); }
.arch-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.glm-root[data-view="arch"] #views { position: static; display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--arch-muted); }
.glm-root[data-view="arch"][data-site] #views { display: none; }
.glm-root[data-view="arch"] #views a, .zoom-btn, .jump-btn {
  display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px;
  border: 1px solid var(--arch-line-strong); border-radius: 7px; background: var(--arch-surface);
  color: var(--arch-ink-2); font-size: 12.2px; font-weight: 600; text-decoration: none; cursor: pointer;
}
.glm-root[data-view="arch"] #views a:hover, .zoom-btn:hover, .jump-btn:hover { border-color: var(--arch-ink); background: var(--arch-header-bg); color: var(--arch-ink); }
.zoom-btn.active, .jump-btn.active { background: var(--arch-ink); border-color: var(--arch-ink); color: var(--arch-surface); }
.arch-metrics { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
@media (max-width: 1360px) { .arch-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 720px) { .arch-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.metric-chip { background: var(--arch-header-bg); border: 1px solid var(--arch-line); border-radius: 8px; padding: 7px 11px; display: flex; flex-direction: column; gap: 2px; }
.metric-chip .k { font-size: 11.2px; color: var(--arch-muted); font-weight: 600; }
.metric-chip .v { font-family: var(--mono); font-size: 12.4px; letter-spacing: -0.02em; font-weight: 700; color: var(--arch-ink); font-variant-numeric: tabular-nums; }
.metric-chip .s { font-size: 11.1px; color: var(--arch-ink-2); text-wrap: pretty; }
.arch-bar-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--arch-line); }
.arch-legend { display: flex; align-items: center; gap: 8px 13px; flex-wrap: wrap; font-size: 12.1px; color: var(--arch-ink-2); }
.lg-item { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.lg-card { width: 13px; height: 11px; border-radius: 2.5px; border: 1.1px solid var(--lg-mid); background: var(--lg-soft); flex: none; }
.lg-pill { width: 14px; height: 10px; border-radius: 2.5px; background: var(--arch-surface); border: 1.1px solid var(--arch-line-strong); flex: none; }
.lg-cache { width: 14px; height: 11px; border-radius: 2.5px; background: var(--arch-cache-soft); border: 1.1px dashed var(--arch-cache); flex: none; }
.arch-jumps { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
#page { position: relative; overflow-x: auto; border-radius: 12px; }
#page svg { display: block; width: 100%; max-width: 1540px; height: auto; margin: 0 auto; }
#page.zoom-actual svg { width: 1520px; max-width: none; }
#page.zoom-large svg { width: 1860px; max-width: none; }
svg .box { min-height: 0 !important; height: auto !important; padding: 0 !important; font-size: initial !important; cursor: pointer; }
svg .box:hover > rect.card-ring, svg .box:hover > circle.card-ring { stroke: var(--arch-highlight); stroke-width: 1.9; }
svg .box.selected > rect.card-ring, svg .box.selected > circle.card-ring { stroke: var(--arch-highlight); stroke-width: 2.2; }
svg .panel-frame { transition: stroke 0.2s, stroke-width 0.2s; }
svg .panel-frame.flash { stroke: var(--arch-highlight); stroke-width: 2.2; }
svg text { user-select: text; }
svg text.mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
#inspector {
  position: absolute; left: 20px; right: 20px; bottom: 12px; max-width: 1540px; margin: 0 auto;
  background: color-mix(in srgb, var(--arch-surface) 95%, transparent); backdrop-filter: blur(8px);
  border: 1px solid var(--arch-line-strong); border-radius: 10px; padding: 8.5px 15px;
  display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
  box-shadow: 0 4px 16px color-mix(in srgb, var(--arch-ink) 7%, transparent); z-index: 5; font-size: 12.8px;
}
.glm-root[data-site] #inspector { right: 76px; }
#inspector .ins-main { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; min-width: 0; }
#inspector .ins-badge { font-family: var(--mono); font-size: 11.3px; font-weight: 700; padding: 1.5px 7px; border-radius: 5px; background: var(--arch-sunken); color: var(--arch-ink); border: 1px solid var(--arch-line); }
#inspector .ins-title { font-weight: 750; color: var(--arch-ink); }
#inspector .ins-shape { font-family: var(--mono); font-size: 11.8px; color: var(--arch-ink-2); font-weight: 600; }
#inspector .ins-detail { color: var(--arch-ink-2); font-size: 12.4px; }
#inspector .ins-src { font-family: var(--mono); font-size: 11.2px; color: var(--arch-muted); white-space: nowrap; }
@media (max-width: 960px) {
  #shell { padding: 12px 12px 96px; }
  #page svg { width: 1360px; max-width: none; }
  #inspector:not(.has-selection) { display: none; }
  #inspector { left: 12px; right: 12px; bottom: 12px; padding: 8px 12px; gap: 6px; font-size: 12.2px; }
  .glm-root[data-site] #inspector { right: 72px; }
}
@media (max-width: 720px) {
  #shell { padding: 10px 10px 116px; }
  .arch-header { padding: 11px 12px 9px; margin-bottom: 10px; }
  .arch-top-row { gap: 8px; }
  .arch-title-group h1 { font-size: 17.5px; line-height: 1.25; }
  .arch-title-group p { font-size: 11.8px; line-height: 1.4; margin-top: 3px; }
  .arch-metrics { gap: 5px; margin-top: 8px; }
  .metric-chip { padding: 5px 8px; gap: 1px; }
  .metric-chip .k, .metric-chip .s { font-size: 10.5px; line-height: 1.25; }
  .metric-chip .v { font-size: 11.6px; }
  .arch-bar-row { margin-top: 8px; padding-top: 7px; gap: 6px; }
  #inspector { left: 10px; right: 10px; bottom: 12px; font-size: 12px; }
}
`;

export const BASALT_CSS = `
.glm-root[data-theme="basalt"] {
  color-scheme: dark;
  --page: #131716; --card: #1a201e; --paper: #1a201e;
  --line: #2d3734; --line2: #41504b; --ink: #eae7df; --ink2: #c5ccc7; --muted: #98a49f; --soft: #1f2c28;
  --reader-paper: #161b19; --reader-sidebar: #101413; --reader-accent: #58b99d; --reader-accent-hover: #74cfb4; --reader-active: #1e312b; --reader-line: #2a3431;
  --arch-bg: #131716; --arch-surface: #1b2220; --arch-header-bg: #171d1b; --arch-sunken: #0f1312;
  --arch-line: #2c3633; --arch-line-strong: #44534e; --arch-ink: #eae7df; --arch-ink-2: #c5c9c3;
  --arch-muted: #98a49f; --arch-arrow: #8c9a94; --arch-highlight: #58b99d;
  --arch-neutral: #93a39d; --arch-neutral-mid: #4e5d58; --arch-neutral-soft: #212a27; --arch-neutral-wash: #1b2220; --arch-neutral-ink: #dfe5e2;
  --arch-embed: #7da5be; --arch-embed-mid: #445f70; --arch-embed-soft: #1c2932; --arch-embed-wash: #162027; --arch-embed-ink: #cfe2ee;
  --arch-resid: #a893b2; --arch-resid-rail: #8e7899; --arch-resid-mid: #5a4b63; --arch-resid-soft: #27202c; --arch-resid-wash: #1f1a23; --arch-resid-ink: #e2d5e8;
  --arch-norm: #b2ab99; --arch-norm-mid: #5e594c; --arch-norm-soft: #282620; --arch-norm-wash: #201e1a; --arch-norm-ink: #e4e0d5;
  --arch-kda: #66b59d; --arch-kda-mid: #386b5c; --arch-kda-soft: #192d27; --arch-kda-wash: #14231f; --arch-kda-ink: #c6ebe0;
  --arch-attn: #849ec9; --arch-attn-mid: #445778; --arch-attn-soft: #1d2534; --arch-attn-wash: #171d29; --arch-attn-ink: #d4e1f5;
  --arch-dense: #8ab080; --arch-dense-mid: #476042; --arch-dense-soft: #1e291c; --arch-dense-wash: #172116; --arch-dense-ink: #d6e8d1;
  --arch-router: #c78b84; --arch-router-mid: #6e4540; --arch-router-soft: #2d1f1d; --arch-router-wash: #241918; --arch-router-ink: #f0d5d2;
  --arch-expert: #bfa477; --arch-expert-mid: #665539; --arch-expert-soft: #2a241a; --arch-expert-wash: #221d15; --arch-expert-ink: #ede0c8;
  --arch-mtp: #ab9e94; --arch-mtp-mid: #5c534c; --arch-mtp-soft: #272320; --arch-mtp-wash: #1f1c1a; --arch-mtp-ink: #e4dcd6;
  --arch-cache: #8d9fae; --arch-cache-mid: #4b5966; --arch-cache-soft: #1e252c; --arch-cache-wash: #181e24; --arch-cache-ink: #d7e1ea;
  background: #131716; color: #eae7df;
}
.glm-root[data-theme="basalt"] #stage {
  background: radial-gradient(circle at 52% 38%, #1d2522 0%, #161c1a 66%, #111615 100%);
  background-image: radial-gradient(rgba(152,164,159,.07) 1px, transparent 1px), radial-gradient(circle at 52% 38%, #1d2522 0%, #161c1a 66%, #111615 100%);
}
.glm-root[data-theme="basalt"] #left,
.glm-root[data-theme="basalt"] #bar,
.glm-root[data-theme="basalt"] #map,
.glm-root[data-theme="basalt"] #scroll .seg,
.glm-root[data-theme="basalt"] #scroll .panel2d { background: #1a201e; border-color: #2d3734; color: #eae7df; }
.glm-root[data-theme="basalt"] .mlayer { background: rgba(19,23,22,.72); border-color: #3a4743; }
.glm-root[data-theme="basalt"] .kicker,
.glm-root[data-theme="basalt"] #scroll .seg .n,
.glm-root[data-theme="basalt"] #bar .now i { color: #58b99d; }
.glm-root[data-theme="basalt"] .part span,
.glm-root[data-theme="basalt"] .dot-shape > i { background: #1f332c; color: #6cd0b4; }
.glm-root[data-theme="basalt"] #scroll .flow span,
.glm-root[data-theme="basalt"] #scroll .seg code { background: #222b28; border-color: #34413d; color: #d6deda; }
.glm-root[data-theme="basalt"] #scroll .beats li:hover { background: #222c29; color: #eae7df; }
.glm-root[data-theme="basalt"] #scroll .beats li.now { background: #1e332c; color: #eae7df; }
.glm-root[data-theme="basalt"] #scroll .beats li.now::before { background: #58b99d; border-color: #58b99d; color: #0e1513; }
.glm-root[data-theme="basalt"] #scroll .seg.cur { border-color: #58b99d; }
.glm-root[data-theme="basalt"] #prog { background: #26302d; }
.glm-root[data-theme="basalt"] #prog i { background: #58b99d; }
.glm-root[data-theme="basalt"] .btn,
.glm-root[data-theme="basalt"] .kind,
.glm-root[data-theme="basalt"] #views a { background: #202825; border-color: #3a4743; color: #d7deda; }
.glm-root[data-theme="basalt"] .btn:hover,
.glm-root[data-theme="basalt"] .kind:hover,
.glm-root[data-theme="basalt"] #views a:hover { background: #243831; border-color: #58b99d; color: #6cd0b4; }
.glm-root[data-theme="basalt"] .btn.on,
.glm-root[data-theme="basalt"] .btn.primary,
.glm-root[data-theme="basalt"] #views a.on { background: #58b99d; border-color: #58b99d; color: #0e1513; }
.glm-root[data-theme="basalt"] .kind.cur { background: #1f342d; border-color: #58b99d; color: #6cd0b4; }
.glm-root[data-theme="basalt"] #map .box,
.glm-root[data-theme="basalt"] .dot-cell:not(:empty) { color: #17211f; }
.glm-root[data-theme="basalt"] #map .box.cur { border-color: #eae7df; }
.glm-root[data-theme="basalt"] #title,
.glm-root[data-theme="basalt"] #legend,
.glm-root[data-theme="basalt"] #hint,
.glm-root[data-theme="basalt"] #tensor-tip,
.glm-root[data-theme="basalt"] #dotcard,
.glm-root[data-theme="basalt"] #dotpill,
.glm-root[data-theme="basalt"] .dot-card,
.glm-root[data-theme="basalt"] .dot-pill,
.glm-root[data-theme="basalt"] .dot-dim,
.glm-root[data-theme="basalt"] .dot-source,
.glm-root[data-theme="basalt"] .dot-target-label,
.glm-root[data-theme="basalt"] .tok-badge,
.glm-root[data-theme="basalt"] .l.card,
.glm-root[data-theme="basalt"] .l.strip span { background: rgba(26,32,30,.94); border-color: #34413d; color: #eae7df; }
.glm-root[data-theme="basalt"] #title i,
.glm-root[data-theme="basalt"] .dot-shape,
.glm-root[data-theme="basalt"] .dot-note,
.glm-root[data-theme="basalt"] .tok-badge i,
.glm-root[data-theme="basalt"] #tensor-tip .tt-note,
.glm-root[data-theme="basalt"] #tensor-tip .tt-code { color: #98a49f; }
.glm-root[data-theme="basalt"] .dot-tag,
.glm-root[data-theme="basalt"] .dot-shape b,
.glm-root[data-theme="basalt"] .dot-formula,
.glm-root[data-theme="basalt"] .dot-formula b,
.glm-root[data-theme="basalt"] .dot-txt,
.glm-root[data-theme="basalt"] .dot-txt b,
.glm-root[data-theme="basalt"] .dot-sumline,
.glm-root[data-theme="basalt"] .dot-sumline b,
.glm-root[data-theme="basalt"] #tensor-tip .tt-name,
.glm-root[data-theme="basalt"] #tensor-tip .tt-dim { color: #eae7df; }
.glm-root[data-theme="basalt"] .tok-badge.active,
.glm-root[data-theme="basalt"] .l.word.now { background: #1f362e; border-color: #58b99d; color: #d6f2e8; }
.glm-root[data-theme="basalt"] .l { color: #dce3df; text-shadow: 0 0 4px #131716, 0 1px 2px #131716; }
.glm-root[data-theme="basalt"] .l b { color: #eae7df; }
.glm-root[data-theme="basalt"] .l i { color: #98a49f; }
.glm-root[data-theme="basalt"] .dotlines path.dl-halo { stroke: rgba(19,23,22,.9); }
.glm-root[data-theme="basalt"] .dot-formula .stk .role,
.glm-root[data-theme="basalt"] .dot-x { color: #98a49f; }
.glm-root[data-theme="basalt"] .dot-formula .stk .val { border-top-color: #34413d; color: #eae7df; }
.glm-root[data-theme="basalt"] .dot-target { background: rgba(26,32,30,.94); box-shadow: 0 0 0 2px rgba(19,23,22,.9), 0 2px 6px rgba(0,0,0,.35); }
.glm-root[data-theme="basalt"] .dotlines path.dl.o { stroke: var(--dot-out, #9cd4c3); }
.glm-root[data-theme="basalt"] .dotlines path.dl.dim { stroke: #7c8c85; }
.glm-root[data-theme="basalt"] #dotarrow-path,
.glm-root[data-theme="basalt"] #dotarrow path { fill: #9cd4c3; stroke: #9cd4c3; }
.glm-root[data-theme="basalt"] .dot-incoming { background: rgba(36,30,42,.95); border-color: #68577a; color: #e2d5e8; }
.glm-root[data-theme="basalt"] #stage.far .l { color: #98a49f; }
.glm-root[data-theme="basalt"] #stage.far .l.strip span,
.glm-root[data-theme="basalt"] #stage.far .l.card { background: rgba(26,32,30,.9); border-color: #34413d; color: #dce3df; }
.glm-root[data-theme="basalt"] .panel2d svg rect[fill="#fcfcfa"] { fill: #1a201e; stroke: #2d3734; }
.glm-root[data-theme="basalt"] .panel2d svg rect[fill="#eef1ed"] { fill: #242e2a; stroke: #4b5c55; }
.glm-root[data-theme="basalt"] .panel2d svg rect[fill="#edf2ef"] { fill: #192823; stroke: #58b99d; }
.glm-root[data-theme="basalt"] .panel2d svg rect[fill="#f1efea"] { fill: #24211d; stroke: #6e675e; }
.glm-root[data-theme="basalt"] .panel2d svg path[stroke="#56635d"] { stroke: #8c9a94; }
.glm-root[data-theme="basalt"] .panel2d svg path[fill="#56635d"] { fill: #8c9a94; }
.glm-root[data-theme="basalt"] .panel2d svg text[fill="#1b2421"] { fill: #eae7df; }
.glm-root[data-theme="basalt"] .panel2d svg text[fill="#5c6963"] { fill: #98a49f; }
.glm-root[data-theme="basalt"] .panel2d svg tspan[fill="#286151"] { fill: #58b99d; }
.glm-root[data-theme="basalt"] .panel2d svg .box2 text { fill: #17211f; }
.glm-root[data-theme="basalt"] .panel2d svg .box2 text.sub { fill: #283630; }
`;
