// Native Vite-bundled Open ShadowRoot entry for Qwen3-8B / Qwen3-30B-A3B (play / model / layer / arch).
import { ACCENTS, PALETTES, mix } from '../glm-flow/flow-colors.js';
import { renderQwenArch } from './qwen-arch.js';
import {
  QWEN_MODELS,
  QWEN_PARTS,
  QWEN_SEGMENTS,
  TOTAL_DURATION,
  getQwenVariant,
  segComp,
  segDuration,
  segShortTitle,
} from './qwen-spec.js';

const QWEN_BASE_CSS = `
:host{display:block;width:100%;height:100%;overflow:hidden}
*{box-sizing:border-box}
.qwen-root{
  --reader-paper:#faf8f3;
  --reader-sidebar:#f2efe7;
  --reader-accent:#286151;
  --reader-accent-hover:#1d4b3e;
  --reader-active:#e4eee9;
  --reader-line:#dcd9cf;
  --page:var(--reader-paper);
  --card:#ffffff;
  --line:var(--reader-line);
  --line2:#bdc9bf;
  --ink:#242d27;
  --ink2:#435348;
  --muted:#69766d;
  --soft:var(--reader-active);
  --accent:#286151;
  --mono:var(--journey-font-mono,"JetBrains Mono","Cascadia Code","SF Mono","Menlo","Consolas","Noto Sans SC",ui-monospace,monospace);
  --sans:var(--journey-font-sans,"Inter Variable","Inter","Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif);
  --arch-bg:#f4f3ee;
  --arch-surface:var(--reader-paper);
  --arch-header-bg:#f6f5f0;
  --arch-sunken:var(--reader-sidebar);
  --arch-line:var(--reader-line);
  --arch-line-strong:var(--line2);
  --arch-ink:#1b2421;
  --arch-ink-2:#3d4a45;
  --arch-muted:#586560;
  --arch-arrow:#56635d;
  --arch-highlight:#286151;
  --arch-neutral:#46544f;--arch-neutral-mid:#aeb8b3;--arch-neutral-soft:#f2f4f2;--arch-neutral-wash:#f7f8f6;--arch-neutral-ink:#222c28;
  --arch-embed:#4d6778;--arch-embed-mid:#9cb0bd;--arch-embed-soft:#edf2f5;--arch-embed-wash:#f5f8fa;--arch-embed-ink:#253844;
  --arch-resid:#6f5e76;--arch-resid-rail:#8d7b94;--arch-resid-mid:#b6a8bc;--arch-resid-soft:#f2eef4;--arch-resid-wash:#f8f6f9;--arch-resid-ink:#3c3042;
  --arch-norm:#787262;--arch-norm-mid:#beb8a8;--arch-norm-soft:#f3f1ec;--arch-norm-wash:#f9f8f5;--arch-norm-ink:#3e3a30;
  --arch-attn:#495d7d;--arch-attn-mid:#9aaac2;--arch-attn-soft:#ecf0f6;--arch-attn-wash:#f5f7fa;--arch-attn-ink:#24334a;
  --arch-dense:#556e4e;--arch-dense-mid:#a1b69b;--arch-dense-soft:#edf2eb;--arch-dense-wash:#f6f9f5;--arch-dense-ink:#2b3c27;
  --arch-router:#8c5650;--arch-router-mid:#c49c97;--arch-router-soft:#f6eceb;--arch-router-wash:#fbf6f5;--arch-router-ink:#4d2925;
  --arch-expert:#7d6643;--arch-expert-mid:#bfa989;--arch-expert-soft:#f5f0e7;--arch-expert-wash:#faf8f3;--arch-expert-ink:#43341d;
  --arch-cache:#566370;--arch-cache-mid:#9aa5b1;--arch-cache-soft:#edf0f3;--arch-cache-wash:#f5f7f9;--arch-cache-ink:#29323b;
  position:relative;margin:0;width:100%;height:100%;background:var(--page);color:var(--ink);font-family:var(--sans);overflow:hidden;-webkit-font-smoothing:antialiased
}
.qwen-root button{font-family:var(--sans)}
.qwen-root code,.qwen-root kbd{font-family:var(--mono)}
#root{width:100%;height:100%;position:relative}
#app{display:grid;grid-template-columns:minmax(360px,min(37%,490px)) 1fr;width:100%;height:100%}
#app.solo{grid-template-columns:1fr;grid-template-rows:1fr}
#left{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--line);background:var(--reader-sidebar)}
#scroll{flex:1;overflow-y:auto;padding:24px 28px 40px;scroll-behavior:smooth}
#right,#solo-stage{position:relative;min-width:0;min-height:0;width:100%;height:100%;overflow:hidden}
#stage{position:relative;width:100%;height:100%;overflow:hidden;background:radial-gradient(circle at 52% 38%,#ffffff 0%,#fcfcfa 66%,#f2f4f0 100%)}
#stage canvas{position:absolute;inset:0;display:block}
.kicker{font:700 var(--journey-text-label,14px) var(--mono);color:var(--accent);letter-spacing:.05em;text-transform:uppercase}
h1.head{font-size:21px;font-weight:800;margin:4px 0 6px;line-height:1.3;letter-spacing:-.02em}
p.sub{color:var(--ink2);font-size:var(--journey-text-prose,18px);line-height:1.65;margin:0 0 10px}
.var-bar{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
#map{border:1px solid var(--line);border-top:3px solid var(--accent);border-radius:8px;background:var(--card);padding:10px 12px;margin-bottom:10px}
#map .mh{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;font-size:12.5px}
#map .mh b{font-size:var(--journey-text-body,16px)}
#map .mh span{font-size:var(--journey-text-label,14px)}
.mgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
.mbox{border:1px solid rgba(21,30,28,.18);border-radius:6px;padding:4px 5px;font-size:11.5px;font-weight:600;color:#17211f;text-align:center;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mbox.cur{border:2px solid #17211f;box-shadow:0 2px 6px rgba(21,30,28,.14)}
.part{margin:20px 0 8px;padding-bottom:4px;border-bottom:1px solid var(--line);font-size:var(--journey-text-lead,20px);font-weight:800;display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.part span{font:700 var(--journey-text-label,14px) var(--mono);color:var(--accent);background:#e6eee7;padding:1px 7px;border-radius:4px}
.seg{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:8px 0;scroll-margin-top:10px}
.seg.cur{border-color:var(--accent);border-left:4px solid var(--accent);box-shadow:0 6px 18px rgba(23,33,31,.07)}
.seg .hd{display:flex;align-items:baseline;gap:8px;cursor:pointer}
.seg .n{font:700 var(--journey-text-caption,13px) var(--mono);color:var(--accent);flex:none;width:22px}
.seg .t{font-weight:700;font-size:var(--journey-text-prose,18px);flex:1}
.flow{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;margin:8px 0 6px 28px;font-size:var(--journey-text-compact,15px)}
.flow span{background:#f1f4f0;border:1px solid #d7e0d6;border-radius:5px;padding:2px 7px;font-family:var(--mono);font-size:var(--journey-text-compact,15px);color:#24332d}
.flow em{font-style:normal;color:var(--muted)}
.seg p{font-size:var(--journey-text-prose,18px);line-height:1.68;margin:6px 0 6px 28px;color:var(--ink)}
.beats{list-style:none;margin:8px 0 6px 28px;padding:0;counter-reset:b}
.beats li{counter-increment:b;font-size:var(--journey-text-body,16px);line-height:1.48;padding:4px 8px 4px 28px;position:relative;border-radius:6px;color:var(--muted);cursor:pointer}
.beats li:hover{background:#eef3ee;color:var(--ink)}
.beats li::before{content:counter(b);position:absolute;left:5px;top:6px;width:17px;height:17px;border-radius:50%;border:1px solid var(--line2);font:600 10px/15px var(--mono);text-align:center}
.beats li.now{color:#15241e;background:#e6eee7;font-weight:700}
.beats li.now::before{background:var(--accent);border-color:var(--accent);color:#fff}
.go{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0 0 28px}
.btn,.vbtn{font:inherit;font-size:var(--journey-text-body,16px);font-weight:500;border:1px solid var(--line2);border-radius:999px;padding:4px 11px;background:var(--card);color:var(--ink2);cursor:pointer;transition:border-color .15s,background .15s,color .15s}
.vbtn{font-size:12.5px}
.btn:hover,.vbtn:hover{border-color:var(--accent);color:var(--accent);background:#f2f7f3}
.btn.on,.btn.primary,.vbtn.on{background:var(--accent);color:#fff;border-color:var(--accent)}
#bar{border-top:1px solid var(--line);background:var(--card);padding:10px 14px 11px}
#bar .r{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
#bar .now{flex:1;min-width:130px;font-size:var(--journey-text-body,16px);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bar .now i{font:700 var(--journey-text-caption,13px) var(--mono);font-style:normal;color:var(--accent);margin-right:6px}
#bar .say{font-size:var(--journey-text-body,16px);color:var(--ink2);min-height:19px;margin:5px 0 4px}
#prog{height:6px;background:#e4eae3;border-radius:999px;margin:6px 0 4px;position:relative;cursor:pointer;overflow:hidden}
#prog i{position:absolute;left:0;top:0;bottom:0;background:var(--accent);border-radius:999px}
#time{font:500 var(--journey-text-label,14px) var(--mono);color:var(--muted);font-variant-numeric:tabular-nums}
.l{position:absolute;white-space:nowrap;font-size:12px;line-height:1.32;color:#1e2824;pointer-events:none;text-shadow:0 0 4px var(--reader-paper),0 0 4px var(--reader-paper)}
.l.t{transform:translate(-50%,-100%)}.l.b{transform:translate(-50%,0)}.l.c{transform:translate(-50%,-50%)}.l.rr{transform:translate(-100%,-50%)}.l.r{transform:translate(0,-50%)}.l.tl{transform:translate(0,-100%)}.l.tr{transform:translate(-100%,-100%)}.l.off{display:none!important}
.l b{font-weight:700;color:#151e1c}.l i{font-style:normal;color:#52605a;font-size:11px;font-family:var(--mono)}
.l .dim-hint{display:block;font-style:normal;font-size:10.5px;color:#485852;font-weight:500}
.elide-pill{display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:999px;background:rgba(252,252,250,.93);border:1px dashed #9eab9f;font:700 11px/1.25 var(--mono);color:#3a4a44;text-shadow:none}
.elide-pill i{font:500 10px/1.2 var(--sans);color:#52605a}
.dotlayer{position:absolute;inset:0;pointer-events:none;z-index:5;overflow:hidden}
.dotlines{position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:2;shape-rendering:geometricPrecision}
.dotlines path.dl-halo{fill:none;stroke:rgba(252,252,250,.94);stroke-width:4.8;stroke-linecap:round;stroke-linejoin:round;display:none}
.dotlines path.dl-halo.o{stroke-width:5.4}
.dotlines path.dl{fill:none;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;display:none}
.dotlines path.dl.o{stroke:var(--dot-out,#24352f);stroke-width:2.6;marker-end:url(#dotarrow)}
.dotlines path.dl.dim{stroke:#5f6f67;stroke-width:1.3;stroke-dasharray:3.2 2.4}
.dot-dim{position:absolute;display:none;white-space:nowrap;font:600 11px/1.25 var(--mono);color:#22312b;background:rgba(252,252,250,.96);border:1px solid #ced8ce;padding:1.5px 6px;border-radius:4px;box-shadow:0 2px 6px rgba(21,30,28,.06);z-index:4}
.dot-anchor{position:absolute;display:none;width:7px;height:7px;transform:translate(-50%,-50%);border:1.5px solid #fcfcfa;border-radius:50%;box-shadow:0 1px 4px rgba(21,30,28,.25);z-index:5}
.dot-target{position:absolute;display:none;width:15px;height:15px;transform:translate(-50%,-50%);border-radius:3.5px;background:rgba(255,255,254,.94);box-shadow:0 0 0 2px rgba(252,252,250,.9),0 2px 6px rgba(21,30,28,.15);z-index:5}
.dot-target svg{display:block;width:100%;height:100%}
.dot-cell{position:absolute;display:none;transform:translate(-50%,-50%);width:13px;height:13px;border-radius:3px;border:1.3px solid;box-shadow:0 2px 5px rgba(21,30,28,.13);z-index:7}
.dot-cell.badge{width:auto;height:auto;min-width:16px;padding:1.5px 6px;border-radius:4px;font:600 10.8px/14px var(--mono);color:#141e1b;white-space:nowrap;font-variant-numeric:tabular-nums}
.dot-cell.drop{z-index:9}
.q-col-tok{position:absolute;transform:translate(-50%,-100%);padding:1px 5px;border-radius:4px;background:rgba(252,252,250,.93);border:1px solid #ced8ce;font:600 10.5px/1.15 var(--sans);color:#3b4b45;text-align:center;z-index:4}
.q-col-tok i{display:block;font:600 9px/1.1 var(--mono);color:#5c6c66;font-style:normal}
.q-col-tok.now{background:#e7f1ec;border-color:var(--accent);color:#132a22;font-weight:800;box-shadow:0 2px 7px rgba(40,97,81,.15)}
.q-bypass-pill{position:absolute;display:none;transform:translate(-50%,-50%);padding:1.5px 7px;border-radius:999px;background:#eef5f1;border:1px solid #8eb3a2;font:700 10.5px/1.25 var(--sans);color:#1d4e3f;box-shadow:0 2px 7px rgba(21,30,28,.08);white-space:nowrap;z-index:4}
#title{position:absolute;left:14px;top:10px;font-size:17px;font-weight:700;max-width:calc(100% - 340px);background:rgba(252,252,250,.94);border:1px solid #dce2d8;border-left:3.5px solid var(--accent);border-radius:8px;padding:7px 12px;z-index:3}
#title i{display:block;font-style:normal;font-size:var(--journey-text-label,14px);line-height:1.4;font-weight:400;color:#4a5852;margin-top:2px}
#views{position:absolute;right:14px;top:10px;text-align:right;z-index:3;display:flex;flex-direction:column;gap:5px;align-items:flex-end;font-size:var(--journey-text-label,14px)}
#views div{display:flex;flex-wrap:wrap;gap:5px;justify-content:flex-end}
#legend{position:absolute;left:0;right:0;bottom:0;font-size:var(--journey-text-label,14px);line-height:1.55;background:rgba(252,252,250,.94);padding:6px 72px 6px 16px;border-top:1px solid #dce2d8;color:#35433f;z-index:3;max-height:30vh;overflow-y:auto}
#legend h1{display:inline;font-size:12.5px;margin:0 8px 0 0}
#legend .k{display:inline-block;width:11px;height:11px;border-radius:3px;border:1px solid rgba(21,30,28,.22);margin:0 4px -1px 8px}
#legend .leg-rule{font-size:11.5px;color:#52605a;margin-right:8px}
.tok-strip{display:none!important}
.tok-badge{position:absolute;display:none;transform:translate(-50%,-100%);font:600 10.8px/1.2 var(--sans);color:#1a2b34;background:rgba(255,255,254,.97);border:1px solid #b8cbd8;border-radius:5px;padding:2px 6px;text-align:center;box-shadow:0 3px 8px rgba(21,30,28,.08);z-index:5;white-space:nowrap}
.tok-badge i{display:block;font:600 9.4px/1.15 var(--mono);color:#426072;font-style:normal}
.tok-badge.active{border-color:var(--accent);border-width:1.6px;background:#eef5f1;color:#132a22;box-shadow:0 4px 12px rgba(40,97,81,.16)}
#stage.inseg>#title,#stage.inseg>#legend,#stage.inseg .l:not(.seg){display:none!important}
#dotcard{position:absolute;display:none;background:rgba(255,255,254,.98);border:1px solid #c9d4c8;border-top:3px solid var(--dot-accent,var(--accent));border-radius:10px;padding:9px 13px 10px;z-index:6;box-shadow:0 10px 28px rgba(21,30,28,.10),0 2px 6px rgba(21,30,28,.04)}
.dot-tag{font:700 13px/1.32 var(--sans);color:#151e1c;letter-spacing:-.01em}
.dot-shape{font:11.8px/1.46 var(--sans);color:#46544e;margin-top:3.5px;padding-left:44px;text-indent:-44px}
.dot-shape>i{display:inline-block;min-width:40px;padding:0 4px;margin-right:4px;text-indent:0;font-style:normal;font-weight:700;font-size:10.3px;color:var(--accent);background:#eaf1ec;border-radius:3px;text-align:center;line-height:1.4}
.dot-shape b{font:600 11.4px var(--mono);color:#151e1c;font-variant-numeric:tabular-nums}
#dotpill{position:absolute;display:none;background:rgba(255,255,254,.98);border:1px solid #bfccc0;border-radius:8px;padding:5.5px 11px;z-index:8;box-shadow:0 6px 18px rgba(21,30,28,.09)}
.dot-formula{font:500 12.4px/1.38 var(--mono);color:#1e2824;white-space:nowrap;font-variant-numeric:tabular-nums}
.dot-formula b{font-weight:700;color:#151e1c}
.dot-formula .sw{display:inline-block;vertical-align:middle;border-radius:2px;border:1px solid rgba(21,30,28,.26);margin:0 3px}
.dot-formula .sw.row{width:22px;height:8px}
.dot-formula .sw.col{width:8px;height:16px}
.dot-formula .sw.sq{width:11px;height:11px}
#webgl-lost{position:absolute;inset:0;display:grid;place-items:center;background:rgba(246,247,244,.94);z-index:20}
#webgl-lost[hidden]{display:none}
.lost-box{max-width:340px;background:#fff;border:1px solid #ccd6cb;border-radius:12px;padding:18px 20px;text-align:center;box-shadow:0 10px 28px rgba(21,30,28,.1)}
`;

const QWEN_ARCH_AND_TRAY_CSS = `
.qwen-root.arch-mode{background:var(--arch-bg);color:var(--arch-ink)}
.qwen-root.arch-mode #root{width:100%;height:100%;position:relative;overflow:hidden}
#arch-root{width:100%;height:100%;overflow-y:auto;overflow-x:hidden}
#shell{max-width:1580px;margin:0 auto;padding:16px 20px 84px}
.arch-header{background:var(--arch-surface);border:1px solid var(--arch-line);border-radius:12px;padding:16px 20px 14px;margin-bottom:14px}
.arch-top-row{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
.arch-title-group h1{margin:0;font-size:21px;font-weight:750;letter-spacing:-.02em;color:var(--arch-ink);line-height:1.3}
.arch-title-group p{margin:4px 0 0;font-size:13px;line-height:1.55;color:var(--arch-muted)}
.arch-controls{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.arch-variant-group{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}
.arch-ctrl-sep{width:1px;height:18px;background:var(--arch-line-strong);margin:0 3px;flex:none}
.var-btn,.zoom-btn,.jump-btn{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border:1px solid var(--arch-line-strong);border-radius:7px;background:var(--arch-surface);color:var(--arch-ink-2);font-family:var(--sans);font-size:12.2px;font-weight:600;text-decoration:none;cursor:pointer;transition:border-color .15s,background .15s,color .15s}
.var-btn:hover,.zoom-btn:hover,.jump-btn:hover{border-color:var(--arch-ink);background:var(--arch-header-bg);color:var(--arch-ink)}
.var-btn.active{background:var(--arch-highlight);border-color:var(--arch-highlight);color:var(--arch-surface)}
.zoom-btn.active,.jump-btn.active{background:var(--arch-ink);border-color:var(--arch-ink);color:var(--arch-surface)}
.arch-metrics{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-top:12px}
@media(max-width:1360px){.arch-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:720px){.arch-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
.metric-chip{background:var(--arch-header-bg);border:1px solid var(--arch-line);border-radius:8px;padding:7px 11px;display:flex;flex-direction:column;gap:2px}
.metric-chip .k{font-size:11.2px;color:var(--arch-muted);font-weight:600}
.metric-chip .v{font-family:var(--mono);font-size:12.4px;letter-spacing:-.02em;font-weight:700;color:var(--arch-ink);font-variant-numeric:tabular-nums}
.metric-chip .s{font-size:11.1px;color:var(--arch-ink-2);text-wrap:pretty}
.arch-bar-row{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:12px;padding-top:10px;border-top:1px solid var(--arch-line)}
.arch-legend{display:flex;align-items:center;gap:8px 13px;flex-wrap:wrap;font-size:12.1px;color:var(--arch-ink-2)}
.lg-item{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.lg-card{width:13px;height:11px;border-radius:2.5px;border:1.1px solid var(--lg-mid);background:var(--lg-soft);flex:none}
.lg-pill{width:14px;height:10px;border-radius:2.5px;background:var(--arch-surface);border:1.1px solid var(--arch-line-strong);flex:none}
.lg-cache{width:14px;height:11px;border-radius:2.5px;background:var(--arch-cache-soft);border:1.1px dashed var(--arch-cache);flex:none}
.arch-jumps{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#page{position:relative;overflow-x:auto;border-radius:12px}
#page svg{display:block;width:100%;max-width:1540px;height:auto;margin:0 auto}
#page.zoom-actual svg{width:1520px;max-width:none}
#page.zoom-large svg{width:1860px;max-width:none}
svg .box{min-height:0!important;height:auto!important;padding:0!important;font-size:initial!important;cursor:pointer}
svg .box:hover>rect.card-ring,svg .box:hover>circle.card-ring{stroke:var(--arch-highlight);stroke-width:1.9}
svg .box.selected>rect.card-ring,svg .box.selected>circle.card-ring{stroke:var(--arch-highlight);stroke-width:2.2}
svg .panel-frame{transition:stroke .2s,stroke-width .2s}
svg .panel-frame.flash{stroke:var(--arch-highlight);stroke-width:2.2}
svg text{font-family:var(--sans);user-select:text}
svg text.mono{font-family:var(--mono);font-variant-numeric:tabular-nums}
#inspector{position:absolute;left:20px;right:136px;bottom:12px;max-width:1540px;margin:0 auto;background:color-mix(in srgb,var(--arch-surface) 95%,transparent);backdrop-filter:blur(8px);border:1px solid var(--arch-line-strong);border-radius:10px;padding:8.5px 15px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;box-shadow:0 4px 16px color-mix(in srgb,var(--arch-ink) 7%,transparent);z-index:5;font-size:12.8px}
#inspector .ins-main{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;min-width:0}
#inspector .ins-badge{font-family:var(--mono);font-size:11.3px;font-weight:700;padding:1.5px 7px;border-radius:5px;background:var(--arch-sunken);color:var(--arch-ink);border:1px solid var(--arch-line)}
#inspector .ins-title{font-weight:750;color:var(--arch-ink)}
#inspector .ins-shape{font-family:var(--mono);font-size:11.8px;color:var(--arch-ink-2);font-weight:600}
#inspector .ins-detail{color:var(--arch-ink-2);font-size:12.4px}
#inspector .ins-src{font-family:var(--mono);font-size:11.2px;color:var(--arch-muted);white-space:nowrap}
@media(max-width:900px){#shell{padding:12px 10px 96px}#page svg{width:1360px;max-width:none}}
@media(max-width:720px){#shell{padding:10px 10px 116px}.arch-header{padding:11px 12px 9px;margin-bottom:10px}.arch-top-row{gap:8px}.arch-title-group h1{font-size:17.5px;line-height:1.25}.arch-title-group p{font-size:11.8px;line-height:1.4;margin-top:3px}.arch-metrics{gap:5px;margin-top:8px}.metric-chip{padding:5px 8px;gap:1px}.metric-chip .k,.metric-chip .s{font-size:10.5px;line-height:1.25}.metric-chip .v{font-size:11.6px}.arch-bar-row{margin-top:8px;padding-top:7px;gap:6px}.arch-ctrl-sep{display:none}#inspector:not(.has-selection){display:none}#inspector{left:10px;right:10px;bottom:64px;padding:8px 12px;gap:6px;font-size:12px}}
.dot-tray{margin-top:6px;padding-top:6px;border-top:1px dashed #d4ddd3;display:flex;flex-direction:column;gap:3.5px}
.dc-row{display:flex;align-items:center;gap:5px;font:500 11.4px/1.36 var(--mono);color:#26342f;font-variant-numeric:tabular-nums}
.dc-sq{display:inline-block;width:11px;height:11px;border-radius:2.5px;border:1.2px solid;flex:none;box-shadow:0 1px 3px rgba(21,30,28,.1)}
.dc-op{color:#5a6963;font-weight:700;font-size:11px}
.dc-expr{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dc-res{font-weight:700;color:#14221d;margin-left:auto;white-space:nowrap}
.dc-ellipsis{font:500 10.8px/1.28 var(--sans);color:#586760;padding-left:16px}
.dc-sum{margin-top:2px;padding:4px 7px;border-radius:6px;background:#eef4f0;border:1px solid #cde0d4;font:600 11.3px/1.38 var(--sans);color:#162821}
.dc-sum b{font:700 11.8px var(--mono);color:#11241d}
.dc-bar-row{display:flex;align-items:center;gap:7px;font:600 10.8px/1.3 var(--mono);font-variant-numeric:tabular-nums}
.dc-bar-lbl{flex:0 0 auto;color:#2a3933;white-space:nowrap;font-family:var(--sans)}
.dc-bar-trk{flex:1 1 52px;min-width:44px;height:8px;border-radius:999px;background:#e8ede8;overflow:hidden;border:1px solid #d5ded5}
.dc-bar-fill{height:100%;border-radius:999px;background:var(--dot-accent,var(--accent))}
.dc-bar-val{flex:0 0 auto;color:#15231e;text-align:right;white-space:nowrap}
.dc-grid6{display:grid;grid-template-columns:34px repeat(6,minmax(0,1fr));gap:2px;font:600 9.8px/1.32 var(--mono);text-align:center;font-variant-numeric:tabular-nums}
.dc-grid6 span{padding:1.5px 2px;border-radius:3px;border:1px solid #dce3db;background:#f7f9f7;color:#2c3b35}
.dc-grid6 span.hd{background:#edf2ee;font-family:var(--sans);font-weight:700;color:#394943}
.dc-grid6 span.mask{background:#f3f4f2;color:#88948e;border-style:dashed}
.dc-grid6 span.hi{background:#dfeee6;border-color:#74a892;color:#112920;font-weight:700}
.dc-rope{display:flex;align-items:center;gap:9px}
.dc-rope svg{width:46px;height:46px;flex:none;background:#f5f8f6;border:1px solid #cfdad0;border-radius:50%}
.dc-chips{display:flex;flex-wrap:wrap;gap:3.5px}
.dc-chip{padding:1.5px 5.5px;border-radius:4px;border:1px solid #cbd6cc;background:#f5f8f5;font:600 10.3px/1.28 var(--mono);color:#2a3933}
.dc-chip.on{background:#e3f0e9;border-color:var(--accent);color:#122a21;font-weight:700}
.dc-chip.dim{opacity:.58;border-style:dashed;font-family:var(--sans)}
#stage.short #dotcard{padding:6px 10px 7px;border-radius:8px}
#stage.short .dot-tag{font-size:12px;line-height:1.22}
#stage.short .dot-shape{font-size:10.8px;line-height:1.32;margin-top:2px;padding-left:38px;text-indent:-38px}
#stage.short .dot-shape>i{min-width:34px;font-size:9.6px}
#stage.short .dot-shape b{font-size:10.6px}
#stage.short .dot-tray{margin-top:4px;padding-top:4px;gap:2px}
#stage.short .dc-row{font-size:10.4px;line-height:1.24}
#stage.short .dc-sum{padding:2.5px 6px;font-size:10.4px}
#stage.short #dotpill{padding:3.5px 8px;border-radius:6px}
#stage.short .dot-formula{font-size:11px}
#stage.micro .dot-shape.all,#stage.micro .dc-ellipsis,#stage.micro .dc-sum{display:none}
#stage.micro #dotcard{padding:4px 8px 5px;border-radius:7px}
#stage.micro .dot-tag{font-size:11px;line-height:1.16}
#stage.micro .dot-shape{font-size:9.8px;line-height:1.22;margin-top:1.5px;padding-left:34px;text-indent:-34px}
#stage.micro .dot-tray{margin-top:3px;padding-top:3px;gap:1.5px}
#stage.micro .dc-row{font-size:9.8px;line-height:1.2}
#stage.micro #dotpill{padding:2.5px 7px;border-radius:5px}
#stage.micro .dot-formula{font-size:10.2px}
@media(max-width:920px){
  #stage.inseg>#views{display:none!important}
  #app:not(.solo){grid-template-columns:1fr;grid-template-rows:minmax(260px,46%) minmax(0,1fr)}
  #right{grid-row:1}#left{grid-row:2;border-right:0;border-top:1px solid var(--line)}
  #stage>#title{position:relative;left:auto;top:auto;max-width:none;width:calc(100% - 16px);margin:8px 8px 0;padding:6px 10px;font-size:15px}
  #stage>#title i{font-size:11.5px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  #stage>#views{position:relative;right:auto;top:auto;margin:6px 8px 0;align-items:flex-start}
  #stage>#views div{justify-content:flex-start}
  #app:not(.solo) #stage>#title{margin:6px 8px 0;padding:4px 9px;font-size:13.5px}
  #app:not(.solo) #stage>#title i{display:none}
  #app:not(.solo) #stage>#views{margin:4px 8px 0;gap:3px}
  #app:not(.solo) #stage>#views .vbtn{padding:2px 7px;font-size:11px}
  #app:not(.solo) #stage>#legend{padding:4px 10px;font-size:10.5px;line-height:1.35;max-height:none}
}
@media(max-width:760px){
  #scroll{padding:16px}
  #app #bar{padding:5px 10px 44px}
  #app #bar .r{gap:4px 5px}
  #app #bar .btn{font-size:11.5px;padding:2px 8px}
  #app #bar .now{font-size:12.5px;min-width:90px}
  #app #bar .say{font-size:12px;line-height:1.35;min-height:16px;margin:3px 0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #app #prog{height:5px;margin:4px 0 2px}
  #app #time{font-size:11px}
}
`;

const QWEN_BASALT_CSS = `
.qwen-root[data-theme="basalt"]{
  color-scheme:dark;
  --page:#131716;--card:#1a201e;--paper:#1a201e;--line:#2d3734;--line2:#41504b;
  --ink:#eae7df;--ink2:#c5ccc7;--muted:#98a49f;--soft:#1f2c28;--accent:#58b99d;
  --reader-paper:#161b19;--reader-sidebar:#101413;--reader-accent:#58b99d;--reader-accent-hover:#74cfb4;--reader-active:#1e312b;--reader-line:#2a3431;
  --arch-bg:#131716;--arch-surface:#1b2220;--arch-header-bg:#171d1b;--arch-sunken:#0f1312;
  --arch-line:#2c3633;--arch-line-strong:#44534e;--arch-ink:#eae7df;--arch-ink-2:#c5c9c3;--arch-muted:#98a49f;--arch-arrow:#8c9a94;--arch-highlight:#58b99d;
  --arch-neutral:#93a39d;--arch-neutral-mid:#4e5d58;--arch-neutral-soft:#212a27;--arch-neutral-wash:#1b2220;--arch-neutral-ink:#dfe5e2;
  --arch-embed:#7da5be;--arch-embed-mid:#445f70;--arch-embed-soft:#1c2932;--arch-embed-wash:#162027;--arch-embed-ink:#cfe2ee;
  --arch-resid:#a893b2;--arch-resid-rail:#8e7899;--arch-resid-mid:#5a4b63;--arch-resid-soft:#27202c;--arch-resid-wash:#1f1a23;--arch-resid-ink:#e2d5e8;
  --arch-norm:#b2ab99;--arch-norm-mid:#5e594c;--arch-norm-soft:#282620;--arch-norm-wash:#201e1a;--arch-norm-ink:#e4e0d5;
  --arch-attn:#849ec9;--arch-attn-mid:#445778;--arch-attn-soft:#1d2534;--arch-attn-wash:#171d29;--arch-attn-ink:#d4e1f5;
  --arch-dense:#8ab080;--arch-dense-mid:#476042;--arch-dense-soft:#1e291c;--arch-dense-wash:#172116;--arch-dense-ink:#d6e8d1;
  --arch-router:#c78b84;--arch-router-mid:#6e4540;--arch-router-soft:#2d1f1d;--arch-router-wash:#241918;--arch-router-ink:#f0d5d2;
  --arch-expert:#bfa477;--arch-expert-mid:#665539;--arch-expert-soft:#2a241a;--arch-expert-wash:#221d15;--arch-expert-ink:#ede0c8;
  --arch-cache:#8d9fae;--arch-cache-mid:#4b5966;--arch-cache-soft:#1e252c;--arch-cache-wash:#181e24;--arch-cache-ink:#d7e1ea;
  background:#131716;color:#eae7df
}
.qwen-root[data-theme="basalt"] #stage{background:radial-gradient(circle at 52% 38%,#1d2522 0%,#161c1a 66%,#111615 100%)}
.qwen-root[data-theme="basalt"] #left,.qwen-root[data-theme="basalt"] #bar,.qwen-root[data-theme="basalt"] #map,.qwen-root[data-theme="basalt"] .seg{background:#1a201e;border-color:#2d3734;color:#eae7df}
.qwen-root[data-theme="basalt"] #left{background:#101413}
.qwen-root[data-theme="basalt"] .kicker,.qwen-root[data-theme="basalt"] .seg .n,.qwen-root[data-theme="basalt"] #bar .now i{color:#58b99d}
.qwen-root[data-theme="basalt"] .part span,.qwen-root[data-theme="basalt"] .dot-shape>i{background:#1f332c;color:#6cd0b4}
.qwen-root[data-theme="basalt"] .flow span,.qwen-root[data-theme="basalt"] .seg code{background:#222b28;border-color:#34413d;color:#d6deda}
.qwen-root[data-theme="basalt"] .beats li:hover{background:#222c29;color:#eae7df}
.qwen-root[data-theme="basalt"] .beats li.now{background:#1e332c;color:#eae7df}
.qwen-root[data-theme="basalt"] .beats li.now::before{background:#58b99d;border-color:#58b99d;color:#0e1513}
.qwen-root[data-theme="basalt"] .seg.cur{border-color:#58b99d}
.qwen-root[data-theme="basalt"] #prog{background:#26302d}
.qwen-root[data-theme="basalt"] #prog i{background:#58b99d}
.qwen-root[data-theme="basalt"] .btn,.qwen-root[data-theme="basalt"] .vbtn{background:#202825;border-color:#3a4743;color:#d7deda}
.qwen-root[data-theme="basalt"] .btn:hover,.qwen-root[data-theme="basalt"] .vbtn:hover{background:#243831;border-color:#58b99d;color:#6cd0b4}
.qwen-root[data-theme="basalt"] .btn.on,.qwen-root[data-theme="basalt"] .btn.primary,.qwen-root[data-theme="basalt"] .vbtn.on{background:#58b99d;border-color:#58b99d;color:#0e1513}
.qwen-root[data-theme="basalt"] .mbox,.qwen-root[data-theme="basalt"] .dot-cell.badge,.qwen-root[data-theme="basalt"] .dot-cell:not(:empty){color:#17211f}
.qwen-root[data-theme="basalt"] .mbox.cur{border-color:#eae7df}
.qwen-root[data-theme="basalt"] #title,.qwen-root[data-theme="basalt"] #legend,.qwen-root[data-theme="basalt"] #dotcard,.qwen-root[data-theme="basalt"] #dotpill,.qwen-root[data-theme="basalt"] .dot-dim,.qwen-root[data-theme="basalt"] .tok-badge,.qwen-root[data-theme="basalt"] .q-col-tok,.qwen-root[data-theme="basalt"] .elide-pill,.qwen-root[data-theme="basalt"] .lost-box{background:rgba(26,32,30,.94);border-color:#34413d;color:#eae7df}
.qwen-root[data-theme="basalt"] #title i,.qwen-root[data-theme="basalt"] #legend .leg-rule,.qwen-root[data-theme="basalt"] .dot-shape,.qwen-root[data-theme="basalt"] .tok-badge i,.qwen-root[data-theme="basalt"] .q-col-tok i,.qwen-root[data-theme="basalt"] .elide-pill i{color:#98a49f}
.qwen-root[data-theme="basalt"] .dot-tag,.qwen-root[data-theme="basalt"] .dot-shape b,.qwen-root[data-theme="basalt"] .dot-formula,.qwen-root[data-theme="basalt"] .dot-formula b{color:#eae7df}
.qwen-root[data-theme="basalt"] .tok-badge.active,.qwen-root[data-theme="basalt"] .q-col-tok.now,.qwen-root[data-theme="basalt"] .q-bypass-pill{background:#1f362e;border-color:#58b99d;color:#d6f2e8}
.qwen-root[data-theme="basalt"] .l{color:#dce3df;text-shadow:0 0 4px #131716,0 1px 2px #131716}
.qwen-root[data-theme="basalt"] .l b{color:#eae7df}
.qwen-root[data-theme="basalt"] .l i,.qwen-root[data-theme="basalt"] .l .dim-hint{color:#98a49f}
.qwen-root[data-theme="basalt"] .dotlines path.dl-halo{stroke:rgba(19,23,22,.9)}
.qwen-root[data-theme="basalt"] .dotlines path.dl.o{stroke:var(--dot-out,#9cd4c3)}
.qwen-root[data-theme="basalt"] .dotlines path.dl.dim{stroke:#7c8c85}
.qwen-root[data-theme="basalt"] #dotarrow-path,.qwen-root[data-theme="basalt"] #dotarrow path{fill:#9cd4c3;stroke:#9cd4c3}
.qwen-root[data-theme="basalt"] .dot-target{background:rgba(26,32,30,.94);box-shadow:0 0 0 2px rgba(19,23,22,.9),0 2px 6px rgba(0,0,0,.35)}
.qwen-root[data-theme="basalt"] .dot-tray{border-top-color:#34413d}
.qwen-root[data-theme="basalt"] .dc-row,.qwen-root[data-theme="basalt"] .dc-res,.qwen-root[data-theme="basalt"] .dc-bar-lbl,.qwen-root[data-theme="basalt"] .dc-bar-val{color:#eae7df}
.qwen-root[data-theme="basalt"] .dc-op,.qwen-root[data-theme="basalt"] .dc-ellipsis{color:#98a49f}
.qwen-root[data-theme="basalt"] .dc-sum{background:#1f332c;border-color:#396356;color:#d6f2e8}
.qwen-root[data-theme="basalt"] .dc-sum b{color:#eae7df}
.qwen-root[data-theme="basalt"] .dc-bar-trk{background:#232d2a;border-color:#34413d}
.qwen-root[data-theme="basalt"] .dc-grid6 span{background:#212926;border-color:#34413d;color:#d6deda}
.qwen-root[data-theme="basalt"] .dc-grid6 span.hd{background:#1b2421;color:#98a49f}
.qwen-root[data-theme="basalt"] .dc-grid6 span.mask{background:#181f1d;color:#6f7c77}
.qwen-root[data-theme="basalt"] .dc-grid6 span.hi{background:#1f362e;border-color:#58b99d;color:#d6f2e8}
.qwen-root[data-theme="basalt"] .dc-rope svg{background:#1e2623;border-color:#34413d}
.qwen-root[data-theme="basalt"] .dc-chip{background:#212926;border-color:#34413d;color:#d6deda}
.qwen-root[data-theme="basalt"] .dc-chip.on{background:#1f362e;border-color:#58b99d;color:#d6f2e8}
.qwen-root[data-theme="basalt"] #legend span[style]{color:#98a49f!important}
.qwen-root[data-theme="basalt"] #webgl-lost{background:rgba(19,23,22,.94)}
`;

const fmtTime = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const parseStepParam = (raw) => {
  const txt = typeof raw === 'number' ? String(raw) : String(raw ?? '').trim();
  if (!txt || !/^\d+$/.test(txt)) return 0;
  const n = Number(txt);
  return Number.isInteger(n) && n >= 1 && n <= QWEN_SEGMENTS.length ? n : 0;
};

let stageModPromise = null;
function loadQwenStage() {
  if (!stageModPromise) {
    stageModPromise = import('./qwen-stage.js').catch((err) => {
      stageModPromise = null;
      throw err;
    });
  }
  return stageModPromise;
}

export async function mountQwenExperience(host, opts = {}) {
  const params = opts.params instanceof URLSearchParams ? opts.params : new URLSearchParams();
  const rawView = opts.viewId;
  const viewId = ['play', 'model', 'layer', 'arch'].includes(rawView) ? rawView : 'play';
  let variant = getQwenVariant(params.get('variant'));
  let currentTheme = opts.theme === 'basalt' ? 'basalt' : 'porcelain';
  let preservedStep = parseStepParam(params.get('step'));

  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '';

  const styleEl = document.createElement('style');
  styleEl.textContent = QWEN_BASE_CSS + QWEN_ARCH_AND_TRAY_CSS + QWEN_BASALT_CSS;
  const qwenRoot = document.createElement('div');
  qwenRoot.className = 'qwen-root';
  qwenRoot.dataset.site = 'true';
  qwenRoot.dataset.theme = currentTheme;
  qwenRoot.style.colorScheme = currentTheme === 'basalt' ? 'dark' : 'light';
  const root = document.createElement('div');
  root.id = 'root';
  qwenRoot.append(root);
  shadow.append(styleEl, qwenRoot);

  const $id = (id) => shadow.getElementById(id);
  const $$ = (sel) => shadow.querySelectorAll(sel);

  let disposed = false;
  let readyFired = false;
  let bootSeq = 0;
  let activeStage = null;
  let activeArch = null;
  let activeCleanup = null;
  let bootAc = null;
  let livePlaySeg = preservedStep;

  const notifyReady = () => {
    if (disposed || readyFired) return;
    readyFired = true;
    opts.onReady?.();
  };

  function unmountActive() {
    bootSeq += 1;
    if (bootAc) {
      bootAc.abort();
      bootAc = null;
    }
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    if (activeArch) {
      activeArch.dispose();
      activeArch = null;
    }
    if (activeStage) {
      activeStage.dispose();
      activeStage = null;
    }
  }

  function applyVariantSwitch(next, { notify = false } = {}) {
    if (disposed) return false;
    const nv = getQwenVariant(next);
    if (nv === variant) return true;
    if (viewId === 'play') preservedStep = livePlaySeg;
    variant = nv;
    if (notify) {
      opts.onVariantChange?.(variant);
      host.dispatchEvent(new CustomEvent('experience:variant-change', { detail: { variant, viewId } }));
    }
    boot();
    return true;
  }

  function bootArch() {
    unmountActive();
    qwenRoot.classList.add('arch-mode');
    root.innerHTML = '<div id="arch-root"></div>';
    const archHost = $id('arch-root');
    activeArch = renderQwenArch(archHost, {
      variant,
      theme: currentTheme,
      onVariantChange: (v) => applyVariantSwitch(v, { notify: true }),
    });
    queueMicrotask(notifyReady);
  }

  function bootSolo(mode) {
    unmountActive();
    qwenRoot.classList.remove('arch-mode');
    const seq = bootSeq;
    root.innerHTML = '<div id="app" class="solo"><div id="solo-stage"><div id="stage"></div></div></div>';
    loadQwenStage()
      .then(({ mountQwenStage }) => {
        if (disposed || seq !== bootSeq) return;
        const stageHost = $id('stage');
        if (!stageHost) return;
        activeStage = mountQwenStage({
          host: stageHost,
          mode,
          variant,
          theme: currentTheme,
          siteMode: true,
          initialStep: 0,
          onVariantChange: (v) => applyVariantSwitch(v, { notify: true }),
          onReload: () => boot(),
          onFirstFrame: notifyReady,
        });
      })
      .catch(() => {
        // Ignore aborted dynamic-import errors during rapid navigation or teardown.
      });
  }

  function bootPlay() {
    unmountActive();
    qwenRoot.classList.remove('arch-mode');
    bootAc = new AbortController();
    const { signal } = bootAc;
    const spec = QWEN_MODELS[variant];
    const P = PALETTES.user;

    root.innerHTML =
      '<div id="app"><div id="left"><div id="scroll"></div><div id="bar"></div></div><div id="right"><div id="stage"></div></div></div>';
    const scroll = $id('scroll');
    const bar = $id('bar');

    const mapBoxes = QWEN_SEGMENTS.map((s) => {
      const cKey = segComp(s, variant);
      const sLabel = segShortTitle(s, variant);
      return `<div class="mbox" data-n="${s.n}" title="${s.title}" style="background:${mix(P[cKey][0], '#fcfcfa', 0.34)};border-color:${mix(P[cKey][0], ACCENTS[cKey] || '#4a5852', 0.44)}">${String(s.n).padStart(2, '0')} ${sLabel}</div>`;
    }).join('');

    const partsHtml = QWEN_PARTS.map((p) => {
      const segs = QWEN_SEGMENTS.filter((s) => s.part === p.id)
        .map((s) => {
          const flow = variant === '30b-a3b' ? s.flow30b : s.flow8b;
          const beatsHtml = s.beats.map((b, bi) => `<li data-seg="${s.n}" data-beat="${bi}">${b.text}</li>`).join('');
          return `<article class="seg" id="s${s.n}" data-n="${s.n}">
            <div class="hd" data-jump="${s.n}"><span class="n">${String(s.n).padStart(2, '0')}</span><span class="t">${s.title}</span></div>
            <div class="flow">${flow.map((f) => `<span>${f}</span>`).join('<em>→</em>')}</div>
            <p>${s.summary}</p>
            <ol class="beats">${beatsHtml}</ol>
            <div class="go"><button type="button" class="btn primary" data-play="${s.n}">▶ 播放本段</button><button type="button" class="btn" data-show="${s.n}">看算完状态</button></div>
          </article>`;
        })
        .join('');
      return `<h2 class="part"><span>${p.tag}</span>${p.title}</h2>${segs}`;
    }).join('');

    scroll.innerHTML = `
      <div class="kicker">${spec.badge} · ${spec.name}</div>
      <h1 class="head">${spec.name} 完整前向推理演示</h1>
      <p class="sub">${spec.tagline}；KV Cache ${spec.kvKiBPerTokenTotal} KiB/token。</p>
      <div class="var-bar">
        <button type="button" class="btn ${variant === '8b' ? 'on' : ''}" data-variant="8b">Qwen3-8B (Dense)</button>
        <button type="button" class="btn ${variant === '30b-a3b' ? 'on' : ''}" data-variant="30b-a3b">Qwen3-30B-A3B (MoE 对照)</button>
      </div>
      <section id="map"><div class="mh"><b>16 步计算导航</b><span>点击任意步骤聚焦三维张量</span></div><div class="mgrid">${mapBoxes}</div></section>
      ${partsHtml}
    `;

    bar.innerHTML = `
      <div class="r">
        <button type="button" class="btn primary" id="play">播放</button>
        <button type="button" class="btn" id="prev">上一段</button>
        <button type="button" class="btn" id="next">下一段</button>
        <button type="button" class="btn" id="whole">整模型</button>
        <div class="now" id="bar-now"><i>00</i>整模型总览</div>
        <span id="time">00:00 / ${fmtTime(TOTAL_DURATION)}</span>
      </div>
      <div class="say" id="bar-say">点击任意段落或「播放」，观察单路残差、GQA、QK-Norm、RoPE 与前馈计算。</div>
      <div id="prog"><i id="prog-fill" style="width:0%"></i></div>
    `;

    let curSeg = 0;
    let curBeat = 0;
    let curBeatFrac = 0;
    let elapsed = 0;
    let playing = false;
    let lastTs = 0;
    let clockRaf = 0;
    livePlaySeg = 0;

    const segStarts = [];
    let acc = 0;
    for (const s of QWEN_SEGMENTS) {
      segStarts.push(acc);
      acc += segDuration(s);
    }

    const pause = () => {
      playing = false;
      if (clockRaf) {
        cancelAnimationFrame(clockRaf);
        clockRaf = 0;
      }
      const playBtn = $id('play');
      if (playBtn) playBtn.textContent = '播放';
    };
    activeCleanup = pause;

    let lastSyncedSeg = 0;
    function syncUI(beatFrac = curBeatFrac) {
      curBeatFrac = beatFrac;
      $$('.seg').forEach((el) => el.classList.toggle('cur', Number(el.dataset.n) === curSeg));
      $$('.mbox').forEach((el) => el.classList.toggle('cur', Number(el.dataset.n) === curSeg));
      $$('.beats li').forEach((el) => {
        const sNum = Number(el.dataset.seg);
        const bNum = Number(el.dataset.beat);
        el.classList.toggle('now', sNum === curSeg && bNum === curBeat);
      });
      if (curSeg !== lastSyncedSeg) {
        lastSyncedSeg = curSeg;
        if (curSeg > 0) {
          const cardEl = $id(`s${curSeg}`);
          if (scroll && cardEl && typeof cardEl.offsetTop === 'number') {
            scroll.scrollTop = Math.max(0, cardEl.offsetTop - 12);
          } else {
            cardEl?.scrollIntoView?.({ behavior: 'auto', block: 'nearest' });
          }
        }
      }
      const seg = QWEN_SEGMENTS[curSeg - 1] || null;
      const barNow = $id('bar-now');
      const barSay = $id('bar-say');
      const timeEl = $id('time');
      const progFill = $id('prog-fill');
      if (barNow) barNow.innerHTML = seg ? `<i>${String(seg.n).padStart(2, '0')}</i>${seg.title}` : '<i>00</i>整模型总览';
      if (barSay) barSay.textContent = seg ? seg.beats[curBeat]?.text || seg.summary : '整模型总览：可拖拽旋转，或点击段落聚焦计算。';
      if (timeEl) timeEl.textContent = `${fmtTime(elapsed)} / ${fmtTime(TOTAL_DURATION)}`;
      if (progFill) progFill.style.width = `${Math.min(100, (elapsed / TOTAL_DURATION) * 100)}%`;
      livePlaySeg = curSeg;
      if (activeStage) {
        if (seg) activeStage.focusSegment(seg, curBeat, beatFrac);
        else activeStage.showWhole();
      }
    }

    const BEAT_EPS = 1e-9;
    function locateTime(t) {
      elapsed = Math.max(0, Math.min(TOTAL_DURATION, t));
      for (let i = 0; i < QWEN_SEGMENTS.length; i++) {
        const s = QWEN_SEGMENTS[i];
        const d = segDuration(s);
        if (elapsed < segStarts[i] + d - BEAT_EPS || i === QWEN_SEGMENTS.length - 1) {
          curSeg = s.n;
          let rem = Math.max(0, elapsed - segStarts[i]);
          curBeat = 0;
          let bf = 0;
          for (let b = 0; b < s.beats.length; b++) {
            if (rem < s.beats[b].dur - BEAT_EPS || b === s.beats.length - 1) {
              curBeat = b;
              bf = Math.min(1, Math.max(0, rem / s.beats[b].dur));
              break;
            }
            rem = Math.max(0, rem - s.beats[b].dur);
          }
          syncUI(bf);
          return;
        }
      }
    }

    function tick(ts) {
      if (!playing || disposed) return;
      const dt = lastTs ? Math.min(0.12, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      if (elapsed + dt >= TOTAL_DURATION) {
        locateTime(TOTAL_DURATION);
        pause();
        return;
      }
      locateTime(elapsed + dt);
      clockRaf = requestAnimationFrame(tick);
    }

    function startPlay(fromSeg = null) {
      if (clockRaf) {
        cancelAnimationFrame(clockRaf);
        clockRaf = 0;
      }
      if (fromSeg !== null) {
        elapsed = segStarts[fromSeg - 1] ?? 0;
        locateTime(elapsed);
      } else if (curSeg === 0 || elapsed >= TOTAL_DURATION - 0.05) {
        elapsed = 0;
        locateTime(0);
      }
      playing = true;
      lastTs = 0;
      const playBtn = $id('play');
      if (playBtn) playBtn.textContent = '暂停';
      clockRaf = requestAnimationFrame(tick);
    }

    scroll.addEventListener(
      'click',
      (ev) => {
        const vbtn = ev.target.closest('button[data-variant]');
        if (vbtn) {
          pause();
          applyVariantSwitch(vbtn.dataset.variant, { notify: true });
          return;
        }
        const playEl = ev.target.closest('[data-play], [data-jump], .mbox');
        if (playEl) {
          const n = Number(playEl.dataset.play || playEl.dataset.jump || playEl.dataset.n);
          startPlay(n);
          return;
        }
        const showEl = ev.target.closest('[data-show]');
        if (showEl) {
          pause();
          const n = Number(showEl.dataset.show);
          const seg = QWEN_SEGMENTS[n - 1];
          locateTime((segStarts[n - 1] ?? 0) + (seg ? segDuration(seg) - 0.01 : 0));
          return;
        }
        const beatEl = ev.target.closest('.beats li');
        if (beatEl) {
          pause();
          const n = Number(beatEl.dataset.seg);
          const bi = Number(beatEl.dataset.beat);
          const seg = QWEN_SEGMENTS[n - 1];
          let t = segStarts[n - 1] ?? 0;
          for (let i = 0; i < bi; i++) t += seg.beats[i].dur;
          locateTime(t + 0.05);
        }
      },
      { signal },
    );

    $id('play')?.addEventListener('click', () => (playing ? pause() : startPlay()), { signal });
    $id('whole')?.addEventListener(
      'click',
      () => {
        pause();
        curSeg = 0;
        curBeat = 0;
        curBeatFrac = 0;
        elapsed = 0;
        syncUI(0);
      },
      { signal },
    );
    $id('prev')?.addEventListener(
      'click',
      () => {
        const n = Math.max(1, (curSeg || 1) - 1);
        pause();
        locateTime(segStarts[n - 1]);
      },
      { signal },
    );
    $id('next')?.addEventListener(
      'click',
      () => {
        const n = Math.min(QWEN_SEGMENTS.length, curSeg + 1);
        startPlay(n);
      },
      { signal },
    );
    $id('prog')?.addEventListener(
      'click',
      (ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        const frac = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
        locateTime(frac * TOTAL_DURATION);
      },
      { signal },
    );

    const initStep = parseStepParam(preservedStep);
    const initSeg = initStep > 0 ? QWEN_SEGMENTS[initStep - 1] : null;
    if (initSeg) {
      curSeg = initStep;
      curBeat = Math.max(0, initSeg.beats.length - 1);
      curBeatFrac = 1;
      elapsed = (segStarts[initStep - 1] ?? 0) + Math.max(0, segDuration(initSeg) - 0.01);
      syncUI(1);
    }

    const seq = bootSeq;
    loadQwenStage()
      .then(({ mountQwenStage }) => {
        if (disposed || seq !== bootSeq) return;
        const stageHost = $id('stage');
        if (!stageHost) return;
        activeStage = mountQwenStage({
          host: stageHost,
          mode: 'play',
          variant,
          theme: currentTheme,
          siteMode: true,
          initialStep: curSeg,
          onVariantChange: (v) => {
            pause();
            applyVariantSwitch(v, { notify: true });
          },
          onReload: () => boot(),
          onFirstFrame: notifyReady,
        });
        if (curSeg > 0 || elapsed > 0) locateTime(elapsed);
        else syncUI(0);
      })
      .catch(() => {
        // Ignore aborted dynamic-import errors during rapid navigation or teardown.
      });
  }

  function boot() {
    if (disposed) return;
    if (viewId === 'arch') bootArch();
    else if (viewId === 'model') bootSolo('model');
    else if (viewId === 'layer') bootSolo('layer');
    else bootPlay();
  }
  boot();

  return {
    setTheme(nextTheme) {
      if (disposed) return;
      const normalized = nextTheme === 'basalt' ? 'basalt' : 'porcelain';
      if (normalized === currentTheme) return;
      currentTheme = normalized;
      qwenRoot.dataset.theme = currentTheme;
      qwenRoot.style.colorScheme = currentTheme === 'basalt' ? 'dark' : 'light';
      activeStage?.setTheme?.(currentTheme);
      activeArch?.setTheme?.(currentTheme);
    },
    setVariant(nextVariant) {
      return applyVariantSwitch(nextVariant, { notify: false });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unmountActive();
      styleEl.remove();
      qwenRoot.remove();
    },
  };
}
