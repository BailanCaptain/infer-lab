import { describe, expect, it } from "vitest";
import {
  BASELINE_KNOB_CONTEXT,
  buildSharedTabParams,
  classifyUniversalWorkbenchInput,
  createSharedWorkbenchEnvStore,
  deriveKnobContextFromCommand,
} from "./workbenchContext";

describe("workbenchContext: universal paste classifier, command derivation & shared env", () => {
  it("classifies HF config.json, vllm serve command, Ascend error logs, and knob queries accurately", () => {
    const cfg = classifyUniversalWorkbenchInput(
      JSON.stringify({ model_type: "qwen3", hidden_size: 4096, num_hidden_layers: 36 }),
    );
    expect(cfg?.kind).toBe("config-json");
    expect(cfg?.targetTab).toBe("calculator");

    const cmd = classifyUniversalWorkbenchInput(
      "export HCCL_BUFFSIZE=1024\nvllm serve /models/Qwen3-30B-A3B -tp 4 --enable-expert-parallel",
    );
    expect(cmd?.kind).toBe("serve-command");
    expect(cmd?.targetTab).toBe("doctor");

    const log = classifyUniversalWorkbenchInput(
      "2026-04-12 10:12:35.402 ERROR [Worker_TP0] [Rank 0] EI0006 Getting socket times out!",
    );
    expect(log?.kind).toBe("logs-or-metrics");
    expect(log?.targetTab).toBe("troubleshoot");

    const knob = classifyUniversalWorkbenchInput("enable_fused_mc2");
    expect(knob?.kind).toBe("knob-query");
    expect(knob?.targetTab).toBe("knobs");

    // Timestamped INFO line containing vllm serve should route to doctor, not generic INFO log
    const infoServe = classifyUniversalWorkbenchInput(
      "2026-04-12 10:00:01 INFO vllm serve /models/Qwen3-8B -tp 2 --gpu-memory-utilization 0.90",
    );
    expect(infoServe?.kind).toBe("serve-command");
    expect(infoServe?.targetTab).toBe("doctor");
  });

  it("derives KnobSandboxContext from vllm serve command, resets stale booleans, and reports unmapped values honestly", () => {
    const res = deriveKnobContextFromCommand(
      `vllm serve /models/Qwen3-30B-A3B-W8A8 -tp 4 -dp 2 --enable-expert-parallel --enable-sleep-mode --load-format rfork --compilation-config '{"cudagraph_mode":"PIECEWISE"}'`,
      BASELINE_KNOB_CONTEXT,
    );
    expect(res.context.tpSize).toBe(4);
    expect(res.context.dpSize).toBe(2);
    expect(res.context.epEnabled).toBe(true);
    expect(res.context.sleepMode).toBe(true);
    expect(res.context.rforkEnabled).toBe(true);
    expect(res.context.graphMode).toBe("PIECEWISE");
    expect(res.context.modelKind).toBe("moe");
    expect(res.unmappedNotes).toEqual([]);

    // Switching to a plain command without those flags must NOT leave sticky booleans true
    const plain = deriveKnobContextFromCommand("vllm serve /models/Qwen3-8B -tp 1", res.context);
    expect(plain.context.epEnabled).toBe(false);
    expect(plain.context.sleepMode).toBe(false);
    expect(plain.context.rforkEnabled).toBe(false);
    expect(plain.context.loraEnabled).toBe(false);

    // Log-prefixed vllm serve line should still derive -tp 4, EP=true, MoE cleanly
    const logPrefixed = deriveKnobContextFromCommand(
      "2026-04-12 10:00:01 INFO vllm serve /models/Qwen3-30B-A3B-W8A8 -tp 4 --enable-expert-parallel --quantization ascend",
      BASELINE_KNOB_CONTEXT,
    );
    expect(logPrefixed.context.tpSize).toBe(4);
    expect(logPrefixed.context.epEnabled).toBe(true);
    expect(logPrefixed.context.modelKind).toBe("moe");

    const unmapped = deriveKnobContextFromCommand(
      "vllm serve /models/Qwen3-8B -tp 6 -pp 8",
      BASELINE_KNOB_CONTEXT,
    );
    expect(unmapped.context.tpSize).toBe(1);
    expect(unmapped.unmappedNotes.length).toBe(2);
    expect(unmapped.unmappedNotes.join(" ")).toContain("TP=6");
    expect(unmapped.unmappedNotes.join(" ")).toContain("PP=8");
  });

  it("maps shared workbench env across tabs and flags unmapped TP when jumping to knobs", () => {
    const store = createSharedWorkbenchEnvStore();
    store.update({ cardId: "a3-die64g", version: "main", modelPresetId: "qwen3-30b-a3b", tpSize: 4 });
    expect(store.getState().hardwareFamily).toBe("A3");

    const toKnobs = buildSharedTabParams("knobs", store.getState());
    expect(toKnobs.params).toEqual({ ver: "main", soc: "A3", model: "moe", tp: "4" });
    expect(toKnobs.unmappedNote).toBeNull();

    store.update({ tpSize: 6 });
    const unmappedKnobs = buildSharedTabParams("knobs", store.getState());
    expect(unmappedKnobs.params.tp).toBeUndefined();
    expect(unmappedKnobs.unmappedNote).toContain("TP=6");

    // Mirror updates do not bump userEditSeq; explicit applyUserEnvChange tracks seq and touchedKeys
    expect(store.getLastUserPatch().seq).toBe(0);
    store.applyUserEnvChange({ cardId: "950dt-128g" });
    expect(store.getLastUserPatch().seq).toBe(1);
    expect(store.getState().hardwareFamily).toBe("A5");
    expect(store.getLastUserPatch().touchedKeys.has("cardId")).toBe(true);
    expect(store.getLastUserPatch().touchedKeys.has("hardwareFamily")).toBe(true);
    store.applyUserEnvChange({ version: "v0.30.0" });
    expect(store.getLastUserPatch().seq).toBe(2);
    expect(store.getLastUserPatch().touchedKeys.has("version")).toBe(true);
    expect(store.getLastUserPatch().touchedKeys.has("cardId")).toBe(true);
  });
});
