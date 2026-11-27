import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import {
  mechanismChapters,
  mechanismFrame,
  mechanismSeconds,
  PP_SETUP,
  pcpMotion,
  ringMotion,
} from "../src/app/wiki/scene-parallel-mechanisms";
import { expertTransferProgress } from "../src/app/wiki/scene-playback";

describe("parallel opening precedes partition and calculation", () => {
  it("EP traces one long route at a time, with all deliveries complete before computing", () => {
    for (let n = 0; n <= 1000; n++) {
      const positions = Array.from({ length: 8 }, (_, i) => expertTransferProgress(n / 1000, i));
      expect(positions.filter((p) => p > 0 && p < 1).length).toBeLessThanOrEqual(1);
      if (n === 0) expect(positions).toEqual(Array(8).fill(0));
      if (n === 1000) expect(positions).toEqual(Array(8).fill(1));
    }
  });
  it("leaves time to recognize the complete object before it splits", () => {
    for (const kind of [0, 1, 2, 3, 4]) {
      const first = mechanismFrame(kind, 2.4 / mechanismSeconds(kind));
      expect(first.reveal).toBe(1);
      expect(first.split).toBe(0);
      if (kind !== 3) {
        expect(mechanismChapters(kind)[1]!.start).toBeGreaterThanOrEqual(8);
      }
      for (let i = 0; i <= 1000; i += 1) {
        const sample = mechanismFrame(kind, i / 1000);
        if (sample.split > 0) {
          expect(sample.reveal).toBe(1);
        }
      }
    }
    const pcpAfter24s = mechanismFrame(2, 2.448 / mechanismSeconds(2));
    expect(pcpAfter24s.reveal).toBe(1);
  });
  it("PP finishes placing layers before the request enters and computing starts", () => {
    const end = mechanismFrame(0, PP_SETUP * 0.84);
    expect(end.split).toBe(1);
    expect(end.setup).toBe(true);
    expect(end.first).toBe(0);
    expect(mechanismFrame(0, PP_SETUP).receive).toBe(0);
  });
  it("CP derives local Q/K/V only after whole input rows land, before attention", () => {
    for (let i = 0; i <= 1000; i++) {
      const p = i / 1000;
      const pcp = pcpMotion(p),
        ring = ringMotion(p);
      if (pcp.localKV > 0) expect(pcp.assign).toBe(1);
      if (ring.project > 0) expect(ring.assign).toBe(1);
      if (ring.phase > 0) expect(ring.project).toBe(1);
    }
    expect(ringMotion(1).project).toBe(1);
    expect(ringMotion(0).project).toBe(0);
  });

  it("P3-6: Qwen player initializes camera from current playhead when seeking before stage readiness", async () => {
    const loadPublicMod = (rel: string) =>
      import(pathToFileURL(join(process.cwd(), rel)).href) as Promise<Record<string, unknown>>;
    const flowColors = await loadPublicMod("public/experiences/glm-flow/master/flow-colors.js");
    const qwenSpec = (await loadPublicMod("public/experiences/qwen-flow/master/qwen-spec.js")) as {
      QWEN_SEGMENTS: ReadonlyArray<{ n: number; beats: ReadonlyArray<{ dur: number }> }>;
      TOTAL_DURATION: number;
    };
    const rawHtml = readFileSync(
      join(process.cwd(), "public/experiences/qwen-flow/master/index.html"),
      "utf8",
    );
    const modScript = rawHtml.split('<script type="module">')[1]!.split("</script>")[0]!;

    for (const variant of ["8b", "30b-a3b"] as const) {
      let resolveStage!: (v: { mountQwenStage: (opts: unknown) => unknown }) => void;
      const focusCalls: Array<{ segN: number; beat: number; beatFrac: number }> = [];
      let wholeCalls = 0;
      const elements = new Map<string, Record<string, unknown>>();
      const getEl = (id: string) => {
        if (!elements.has(id)) {
          const listeners = new Map<string, (ev: unknown) => void>();
          elements.set(id, {
            id,
            style: {},
            innerHTML: "",
            textContent: "",
            dataset: {},
            addEventListener: (k: string, fn: (ev: unknown) => void) => listeners.set(k, fn),
            trigger: (k: string, ev: unknown) => listeners.get(k)?.(ev),
            getBoundingClientRect: () => ({ left: 0, width: 1000 }),
          });
        }
        return elements.get(id)!;
      };

      const rewritten = modScript
        .replace(/import\s+\{[^}]+\}\s+from\s+'[^']+';/g, "")
        .replace(
          "function loadQwenStage() {",
          "function loadQwenStage() { return globalThis.__testStagePromise;",
        );

      const sandbox: Record<string, unknown> = {
        ...flowColors,
        ...qwenSpec,
        renderQwenArch: () => {},
        __testStagePromise: new Promise((res) => {
          resolveStage = res;
        }),
        URL,
        URLSearchParams,
        location: {
          href: `http://localhost/index.html?variant=${variant}`,
          search: `?variant=${variant}`,
          origin: "http://localhost",
        },
        history: { replaceState: () => {} },
        addEventListener: () => {},
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        document: {
          getElementById: (id: string) => getEl(id),
          querySelectorAll: () => [],
        },
      };
      sandbox.window = sandbox;
      sandbox.globalThis = sandbox;
      vm.runInNewContext(rewritten, sandbox);

      // Seek to 20% of the first beat BEFORE stage finishes loading
      const firstBeatDur = qwenSpec.QWEN_SEGMENTS[0]!.beats[0]!.dur;
      const targetTime = 0.2 * firstBeatDur;
      const progFrac = targetTime / qwenSpec.TOTAL_DURATION;
      const progEl = getEl("prog") as { trigger: (k: string, ev: unknown) => void };
      progEl.trigger("click", {
        clientX: progFrac * 1000,
        currentTarget: { getBoundingClientRect: () => ({ left: 0, width: 1000 }) },
      });

      resolveStage({
        mountQwenStage: () => ({
          focusSegment: (seg: { n: number }, beat: number, beatFrac: number) => {
            focusCalls.push({ segN: seg.n, beat, beatFrac });
          },
          showWhole: () => {
            wholeCalls += 1;
          },
          dispose: () => {},
        }),
      });
      await new Promise((r) => setTimeout(r, 0));

      expect(wholeCalls).toBe(0);
      expect(focusCalls).toHaveLength(1);
      expect(focusCalls[0]!.segN).toBe(1);
      expect(focusCalls[0]!.beat).toBe(0);
      expect(focusCalls[0]!.beatFrac).toBeCloseTo(0.2, 6);
    }
  });

  it("P3-7 & P3-8: GLM chapter resets playback state on whole-model overview and replays pre-ready speed on ready", async () => {
    const loadPublicMod = (rel: string) =>
      import(pathToFileURL(join(process.cwd(), rel)).href) as Promise<Record<string, unknown>>;
    const segmentsMod = (await loadPublicMod("public/experiences/glm-flow/master/segments.js")) as {
      SEGMENTS: ReadonlyArray<{ n: number }>;
    };
    const flowColors = await loadPublicMod("public/experiences/glm-flow/master/flow-colors.js");
    const archDraw = await loadPublicMod("public/experiences/glm-flow/master/arch-draw.js");
    const truthSpec = await loadPublicMod("public/experiences/glm-flow/master/truth-spec.js");
    const officialCfg = JSON.parse(
      readFileSync(join(process.cwd(), "public/experiences/glm-flow/reference/official-config.json"), "utf8"),
    );
    const rawHtml = readFileSync(
      join(process.cwd(), "public/experiences/glm-flow/master/chapter.html"),
      "utf8",
    );
    const modScript = rawHtml.split('<script type="module">')[1]!.split("</script>")[0]!;

    const sentToChild: Array<Record<string, unknown>> = [];
    const childWin = {
      postMessage: (m: Record<string, unknown>) => {
        sentToChild.push(m);
      },
    };
    const mkClassList = (initialOn = false) => {
      const set = new Set<string>(initialOn ? ["on"] : []);
      return {
        toggle: (cls: string, force?: boolean) => {
          const next = force === undefined ? !set.has(cls) : Boolean(force);
          if (next) set.add(cls);
          else set.delete(cls);
          return next;
        },
        contains: (cls: string) => set.has(cls),
        remove: (...cls: string[]) => {
          for (const c of cls) set.delete(c);
        },
      };
    };
    const speedBtns = [0.5, 1, 2].map((v) => ({
      dataset: { v: String(v) },
      classList: mkClassList(v === 1),
      onclick: null as (() => void) | null,
    }));
    const bySel = new Map<string, Record<string, unknown>>();
    const getSel = (sel: string) => {
      if (!bySel.has(sel)) {
        bySel.set(sel, {
          sel,
          style: {},
          innerHTML: "",
          textContent: "",
          src: "",
          dataset: {},
          onclick: null,
          contentWindow: sel === "#stage" ? childWin : undefined,
          classList: mkClassList(sel === "#follow"),
          addEventListener: () => {},
          querySelectorAll: (q: string) => (sel === "#bar" && q === ".speed" ? speedBtns : []),
          append: () => {},
          scrollTo: () => {},
          getBoundingClientRect: () => ({ left: 0, width: 800, height: 600 }),
        });
      }
      return bySel.get(sel)!;
    };

    const winListeners = new Map<string, (ev: unknown) => void>();
    const rewritten = modScript
      .replace(/import\s+\{[^}]+\}\s+from\s+'[^']+';/g, "")
      .replace(
        "const cfg=(await (await fetch('../reference/official-config.json')).json()).text_config;",
        "const cfg=globalThis.__officialTextCfg;",
      );

    const sandbox: Record<string, unknown> = {
      ...segmentsMod,
      ...flowColors,
      ...archDraw,
      ...truthSpec,
      __officialTextCfg: officialCfg.text_config,
      URLSearchParams,
      location: { origin: "http://localhost", search: "" },
      setTimeout: () => 1,
      clearTimeout: () => {},
      addEventListener: (k: string, fn: (ev: unknown) => void) => winListeners.set(k, fn),
      removeEventListener: () => {},
      document: {
        body: { dataset: {} },
        createElement: () => ({ style: {}, remove: () => {} }),
        getElementById: () => null,
        querySelector: (sel: string) => (/^#s\d/.test(sel) ? null : getSel(sel)),
        querySelectorAll: () => [],
      },
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(rewritten, sandbox);

    // P3-8: Click 2x BEFORE child emits `ready`
    speedBtns[2]!.onclick!();
    expect(sentToChild.some((m) => m.cmd === "speed")).toBe(false);

    // Child becomes ready -> parent replays speed=2
    winListeners.get("message")!({
      origin: "http://localhost",
      source: childWin,
      data: { ev: "ready" },
    });
    expect(sentToChild).toContainEqual({ cmd: "speed", v: 2 });

    // P3-7: Start playing a segment, then click `看整个模型` (#whole)
    const chapterApi = sandbox.__chapter as {
      select: (n: number, opts?: { play?: boolean }) => void;
      state: { cur: number | null; playing: boolean };
    };
    const firstBuiltSeg = segmentsMod.SEGMENTS[0]!.n;
    chapterApi.select(firstBuiltSeg, { play: true });
    expect(chapterApi.state.playing).toBe(true);
    expect(getSel("#play").textContent).toBe("⏸ 暂停");

    (getSel("#whole").onclick as () => void)();
    expect(chapterApi.state.cur).toBeNull();
    expect(chapterApi.state.playing).toBe(false);
    expect(getSel("#play").textContent).toBe("▶ 播放");
    expect(sentToChild.at(-1)).toEqual({ cmd: "whole" });
  });
});
