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
    const last = posted.at(-1) as { type: string; sought?: boolean; supportsCoarseSeek?: boolean; frame?: { fidelity?: string } };
    assert.equal(last.type, "frame");
    assert.equal(last.sought, true);
    assert.equal(last.supportsCoarseSeek, false);
    assert.equal(last.frame?.fidelity, "full");
  });

  test("streams engine seek samples with link loads and reports supportsCoarseSeek", async () => {
    const handoffFlags: boolean[] = [];
    const engines: BrowserEngines = {
      createBrowserWorld() {
        let tick = 0;
        const makeSample = (t: number, fidelity: "full" | "coarse"): SimSample => ({
          tick: t,
          sim_time: t * 5,
          fidelity,
          variables: { local_minute: 480 + t },
          occupancy: { home: ["a1"] },
          flows: {
            byProfile: { walker: 10 },
            byCorridor: { corr_a: 10 },
            byLink: { "0>1": { link: "0>1", corridor: "corr_a", from: 0, to: 1, load: 10, capacity: 20, byProfile: { walker: 10 } } },
          },
          transit: [],
        });
        return {
          get tick() { return tick; },
          get done() { return tick >= 80; },
          warnings: [],
          step() {
            const sample = makeSample(tick, "full");
            tick++;
            return { sample, events: [], actResults: [] };
          },
          seek(targetTick, opts) {
            handoffFlags.push(Boolean(opts?.handoff));
            const samples: SimSample[] = [];
            const every = opts?.sampleEvery ?? 1;
            const start = tick;
            for (let t = start; t < targetTick; t++) {
              tick = t + 1;
              if ((t - start + 1) % every === 0) {
                const s = makeSample(t, "coarse");
                samples.push(s);
                opts?.onSample?.(s);
              }
            }
            const endFidelity = opts?.handoff ? "full" : "coarse";
            return { tick, stepped: targetTick - start, fidelity: "coarse", currentFidelity: endFidelity, sample: makeSample(Math.max(0, tick - 1), endFidelity), samples, events: [] };
          },
          finish() { return []; },
          scheduleNavigation() { return []; },
        };
      },
      createBrowserOrganization() {
        return { agentIds: ["a1"], step: () => ({ actions: [], messages: [] }) };
      },
    };

    const posted: Array<{ type: string; tick?: number; supportsCoarseSeek?: boolean; sought?: boolean; frame?: { fidelity?: string; flows?: { byLink?: Record<string, unknown> } } }> = [];
    const port: WorkerPort = { onmessage: null, postMessage: (msg) => posted.push(msg as (typeof posted)[number]) };
    attachLiveWorker(port, engines);
    port.onmessage!({ data: { type: "open", input: { ...baseInput, settings: { ...baseInput.settings, ticks: 80 } } } });
    assert.equal(posted[0]?.supportsCoarseSeek, true);

    port.onmessage!({ data: { type: "seek", tick: 60, fidelity: "coarse", targetMinute: 540 } });
    await new Promise((resolve) => setTimeout(resolve, 60));

    const progressMsgs = posted.filter((m) => m.type === "seek-progress");
    assert.ok(progressMsgs.length >= 3, `expected streamed seek-progress samples, got ${progressMsgs.length}`);
    assert.ok(progressMsgs.every((m) => Boolean(m.frame?.flows?.byLink?.["0>1"])), "each seek-progress sample carries engine link loads");
    assert.equal(handoffFlags[0], false, "intermediate chunks stay coarse");
    assert.equal(handoffFlags.at(-1), true, "final chunk hands off to full");
    const finalMsg = posted.at(-1);
    assert.equal(finalMsg?.type, "frame");
    assert.equal(finalMsg?.sought, true);
    assert.equal(finalMsg?.supportsCoarseSeek, true);
    assert.equal(finalMsg?.frame?.fidelity, "full");
  });
});

test("a seek into a later day of an open-ended session opens that day's world instead of playing the days before", () => {
  const samples: SimSample[] = Array.from({ length: 4 }, (_, tick) => ({ tick, sim_time: tick * 60, variables: { local_minute: 480 + tick }, occupancy: {}, transit: [] }));
  const engines = fakeEngines(samples), seeds: (string | undefined)[] = [];
  const counted: BrowserEngines = { ...engines, createBrowserWorld: (source, options) => { seeds.push(options.seed); return engines.createBrowserWorld(source, options); } };
  const posted: { type: string; sought?: boolean; frame?: { tick: number } }[] = [];
  const port: WorkerPort = { onmessage: null, postMessage: (message) => posted.push(message as (typeof posted)[number]) };
  attachLiveWorker(port, counted);
  port.onmessage!({ data: { type: "open", input: { ...baseInput, settings: { ...baseInput.settings, passTicks: 4 } } } });
  port.onmessage!({ data: { type: "seek", tick: 13, fidelity: "full" } });
  const settled = posted.at(-1);
  assert.equal(settled?.sought, true);
  assert.equal(settled?.frame?.tick, 13);
  assert.deepEqual(seeds, ["s1", "s1#3"], "only the first day and the day sought open a world");
});

test("the worker keeps messages across chunks and applies a scheduled decision at its own tick", async () => {
  const ticks = 76;
  const samples = Array.from({ length: ticks }, (_, tick) => ({
    tick, sim_time: tick, occupancy: {}, transit: [], variables: { minute: tick },
  }));
  const engines = fakeEngines(samples);
  const create = engines.createBrowserWorld;
  const applied: [number, unknown][] = [];
  engines.createBrowserWorld = (...args) => {
    const world = create(...args);
    const step = world.step;
    world.step = (actions, observation) => {
      for (const action of actions) applied.push([world.tick, action]);
      return step(actions, observation);
    };
    world.seek = () => { throw Error("a population jump must preserve full traffic"); };
    return world;
  };
  engines.createBrowserOrganization = () => ({
    agentIds: [],
    step: (tick, variables) => ({
      messages: tick === 4 || tick === 38 ? [tick] : [],
      actions: tick === 38 ? [variables.minute] : [],
    }),
  });
  const result = new Promise<unknown>((resolve, reject) => {
    const port: WorkerPort = { onmessage: null, postMessage: (message) => {
      if (!message || typeof message !== "object") return;
      if ("sought" in message) resolve(message);
      if ("type" in message && message.type === "error") reject(Error(JSON.stringify(message)));
    } };
    attachLiveWorker(port, engines);
    port.onmessage!({ data: { type: "open", input: { ...baseInput, publicVariables: ["minute"], cohortIds: ["crowd"],
      settings: { ...baseInput.settings, ticks } } } });
    port.onmessage!({ data: { type: "seek", tick: 70, fidelity: "coarse" } });
  });
  const landing = await result as { messages: unknown[]; frame: { tick: number } };
  assert.deepEqual(applied, [[38, 37]]);
  assert.deepEqual(landing.messages, [4, 38]);
  assert.equal(landing.frame.tick, 70);
});

test("jumping over a pass keeps earlier mind acts for the download until restart", () => {
  const samples = Array.from({ length: 4 }, (_, tick) => ({
    tick, sim_time: tick, variables: {}, occupancy: { home: ["a1"] }, transit: [],
  }));
  const posted: unknown[] = [];
  const port: WorkerPort = { onmessage: null, postMessage: (msg) => posted.push(msg) };
  attachLiveWorker(port, fakeEngines(samples));
  port.onmessage!({ data: { type: "open", input: { ...baseInput, settings: { ...baseInput.settings, passTicks: 4 } } } });
  port.onmessage!({ data: { type: "act", acts: [{ actor: "a1", act_id: "visit", to: "office" }] } });
  port.onmessage!({ data: { type: "step" } });
  port.onmessage!({ data: { type: "applied-acts" } });
  const first = posted.at(-1);
  assert.match(JSON.stringify(first), /visit/);
  port.onmessage!({ data: { type: "seek", tick: 9 } });
  port.onmessage!({ data: { type: "applied-acts" } });
  assert.deepEqual(posted.at(-1), first);
  port.onmessage!({ data: { type: "restart" } });
  port.onmessage!({ data: { type: "applied-acts" } });
  assert.deepEqual(posted.at(-1), { type: "applied-acts", acts: [] });
});
