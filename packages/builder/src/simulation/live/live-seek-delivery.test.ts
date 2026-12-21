import assert from "node:assert/strict";
import { test } from "vitest";
import { attachLiveWorker, type WorkerPort } from "./live-runtime.ts";
import type { BrowserEngines, SessionInput, SimEvent, SimSample } from "./live-types.ts";

// A world that delivers a bulletin to one home every 10 ticks, stepped or jumped in coarse chunks.
const sample = (tick: number): SimSample => ({ tick, sim_time: tick * 15, variables: { local_minute: 480 + tick }, occupancy: {}, transit: [] });
const delivered = (tick: number): SimEvent[] => tick % 10 === 5
  ? [{ kind: "transmission.delivered", actor: `home-${tick}`, event_id: `transmission:tv:delivered:home-${tick}`, payload: { tick } }] : [];
const engines: BrowserEngines = {
  createBrowserWorld() {
    let tick = 0;
    return {
      get tick() { return tick; },
      get done() { return tick >= 200; },
      warnings: [],
      step() { const at = tick++; return { sample: sample(at), events: delivered(at), actResults: [] }; },
      seek(target) {
        const from = tick, events = Array.from({ length: target - from }, (_, index) => delivered(from + index)).flat();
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
  world: "simfile_version: '0.2'\nname: test\n", manifests: {}, seed: "s1", organizationRoot: ".", publicVariables: [], places: {}, cohortIds: ["crowd"],
};

type Reply = { type: string; sought?: boolean; frame: { tick: number }; events: SimEvent[] };
function jump(fidelity: "full" | "coarse"): Promise<Reply[]> {
  const replies: Reply[] = [];
  return new Promise((resolve) => {
    const port: WorkerPort = { onmessage: null, postMessage: (message) => {
      const reply = message as Reply;
      if (reply.type === "seek-progress" || reply.sought) replies.push(reply);
      if (reply.sought) resolve(replies);
    } };
    attachLiveWorker(port, engines);
    port.onmessage!({ data: { type: "open", input } });
    port.onmessage!({ data: { type: "seek", tick: 120, fidelity } });
  });
}
const ids = (replies: readonly Reply[]): string[] => replies.flatMap((reply) => reply.events.flatMap((event) => event.kind.startsWith("transmission.") ? [event.event_id ?? ""] : []));

test("a jump delivers each bulletin event once, all of them on its landing frame, which the log and recording read", async () => {
  for (const fidelity of ["coarse", "full"] as const) {
    const replies = await jump(fidelity);
    const landing = replies.at(-1)!;
    assert.ok(replies.length >= 3, "the jump went in chunks");
    const all = ids(replies);
    assert.deepEqual(all.filter((id, index) => all.indexOf(id) !== index), [], fidelity + ": no event arrives twice");
    assert.equal(ids([landing]).length, 12, fidelity + ": the landing frame holds every bulletin event the jump passed (ticks 5 to 115)");
  }
});
