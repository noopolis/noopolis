import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { normalizeLiveFrame } from "../../worlds/contract/index.ts";
import { attachLiveWorker, openLiveSession, type WorkerPort } from "./live-runtime.ts";
import type { BrowserEngines, SessionInput, SimSample } from "./live-types.ts";

function fakeEngines(samples: SimSample[]): BrowserEngines {
  return {
    createBrowserWorld() {
      let tick = 0;
      return {
        get tick() { return tick; },
        get done() { return tick >= samples.length; },
        warnings: [],
        step() {
          const sample = samples[Math.min(tick, samples.length - 1)]!;
          tick++;
          return { sample, events: [], actResults: [] };
        },
        finish() { return []; },
        scheduleNavigation() { return []; },
      };
    },
    createBrowserOrganization() {
      return { agentIds: ["a1"], step: () => ({ actions: [], messages: [] }) };
    },
  };
}

const baseInput: SessionInput = {
  settings: { version: 1, world: "Simfile", ticks: 4, startMinute: 480, warnings: [] },
  world: "simfile_version: '0.2'\nname: test\n",
  manifests: {},
  seed: "s1",
  organizationRoot: ".",
  publicVariables: [],
  places: {},
  privateVehicles: null,
};

describe("live-runtime flow and fidelity forwarding", () => {
  test("forwards crowd.byProfile, crowd.byCorridor, flows.byLink, and fidelity into LiveFrame and normalizeLiveFrame", () => {
    const sample: SimSample = {
      tick: 0,
      sim_time: 0,
      fidelity: "coarse",
      variables: { local_minute: 480 },
      occupancy: { home: ["a1"] },
      crowd: {
        at: { home: 40 },
        travelling: 12,
        byCohort: { commuters: 12 },
        byProfile: { walker: 7, bike: 5 },
        byCorridor: { damrak: 12 },
      },
      flows: {
        byProfile: { walker: 7, bike: 5, tram: 1 },
        byCorridor: { damrak: 13 },
        byLink: {
          "1>2": { link: "1>2", corridor: "damrak", from: 1, to: 2, load: 13, capacity: 16, byProfile: { walker: 7, bike: 5, tram: 1 } },
        },
      },
      transit: [],
    };
    const session = openLiveSession(baseInput, fakeEngines([sample]));
    const { frame } = session.step();
    assert.deepEqual(frame.crowd?.byProfile, { walker: 7, bike: 5 });
    assert.deepEqual(frame.crowd?.byCorridor, { damrak: 12 });
    assert.deepEqual(frame.flows?.byProfile, { walker: 7, bike: 5, tram: 1 });
    assert.equal(frame.flows?.byLink?.["1>2"]?.load, 13);
    assert.equal(frame.flows?.byLink?.["1>2"]?.capacity, 16);
    assert.equal(frame.fidelity, "coarse");

    const normalized = normalizeLiveFrame(frame);
    assert.ok(normalized);
    assert.deepEqual(normalized.crowd?.byProfile, { walker: 7, bike: 5 });
    assert.deepEqual(normalized.flows?.byLink?.["1>2"]?.byProfile, { walker: 7, bike: 5, tram: 1 });
    assert.equal(normalized.fidelity, "coarse");
  });

  test("cancel-seek settles on a full-fidelity frame cleanly", () => {
    const samples: SimSample[] = Array.from({ length: 4 }, (_, tick) => ({
      tick,
      sim_time: tick * 5,
      variables: { local_minute: 480 + tick },
      occupancy: { home: ["a1"] },
      transit: [],
    }));
    const posted: unknown[] = [];
    const port: WorkerPort = { onmessage: null, postMessage: (msg) => posted.push(msg) };
    attachLiveWorker(port, fakeEngines(samples));
    port.onmessage!({ data: { type: "open", input: baseInput } });
    port.onmessage!({ data: { type: "cancel-seek" } });
    const last = posted.at(-1) as { type: string; sought?: boolean; frame?: { fidelity?: string } };
    assert.equal(last.type, "frame");
    assert.equal(last.sought, true);
    assert.equal(last.frame?.fidelity, "full");
  });
});
