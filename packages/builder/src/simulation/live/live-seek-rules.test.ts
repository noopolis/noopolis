import assert from "node:assert/strict";
import { test } from "vitest";
import { attachLiveWorker, type WorkerPort } from "./live-runtime.ts";
import type { BrowserEngines, SessionInput, SimEvent, SimSample } from "./live-types.ts";

// A world that fires rule `r<tick>` on every tick, stepped one tick at a time or in coarse chunks.
const sample = (tick: number): SimSample => ({ tick, sim_time: tick * 15, variables: { local_minute: 480 + tick }, occupancy: {}, transit: [] });
const fired = (tick: number): SimEvent => ({ kind: "rule.fired", actor: `r${tick}`, payload: { rule: `r${tick}`, tick } });
const engines: BrowserEngines = {
  createBrowserWorld() {
    let tick = 0;
    return {
      get tick() { return tick; },
      get done() { return tick >= 200; },
      warnings: [],
      step() { const at = tick++; return { sample: sample(at), events: [fired(at)], actResults: [] }; },
      seek(target) {
        const from = tick, events = Array.from({ length: target - from }, (_, index) => fired(from + index));
        tick = target;
        return { tick, stepped: target - from, fidelity: "coarse", currentFidelity: "full", sample: sample(target - 1), samples: [], events };
      },
      finish() { return []; },
      scheduleNavigation() { return []; },
    };
  },
  createBrowserOrganization() { return { agentIds: [], step: () => ({ actions: [], messages: [] }) }; },
};
const input: SessionInput = {
  settings: { version: 1, world: "Simfile", ticks: 200, startMinute: 480, warnings: [] },
  world: "simfile_version: '0.2'\nname: test\n", manifests: {}, seed: "s1", organizationRoot: ".", publicVariables: [], places: {},
};

type Reply = { type: string; sought?: boolean; frame: { tick: number }; events: SimEvent[] };
const progress: Reply[] = [];
const landing = (open: SessionInput, fidelity: "full" | "coarse"): Promise<Reply> =>
  new Promise((resolve) => {
    const port: WorkerPort = { onmessage: null, postMessage: (message) => {
      const reply = message as Reply | undefined;
      if (reply?.type === "seek-progress") progress.push(reply);
      if (reply?.sought) resolve(reply);
    } };
    attachLiveWorker(port, engines);
    port.onmessage!({ data: { type: "open", input: open } });
    port.onmessage!({ data: { type: "seek", tick: 120, fidelity } });
  });
const rules = (events: readonly SimEvent[]): string[] => events.filter((event) => event.kind === "rule.fired").map((event) => event.actor ?? "");

test("a seek lands on a frame holding only the rules its own tick fired, stepped or in coarse chunks", async () => {
  const stepped = await landing(input, "full");
  assert.equal(stepped.frame.tick, 120);
  assert.deepEqual(rules(stepped.events), ["r120"]);
  // A coarse chunk reports every rule it fired on the ticks before its last; neither the frames on the way nor the
  // landing frame show those as their own.
  progress.length = 0;
  const coarse = await landing({ ...input, cohortIds: ["crowd"] }, "coarse");
  assert.equal(coarse.frame.tick, 120);
  assert.deepEqual(rules(coarse.events), ["r120"]);
  assert.ok(progress.length >= 2, "the jump went in chunks");
  for (const frame of progress) assert.deepEqual(rules(frame.events), [`r${frame.frame.tick}`], `seek frame ${frame.frame.tick}`);
});
