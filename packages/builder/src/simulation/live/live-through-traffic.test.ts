import assert from "node:assert/strict";
import { it } from "vitest";
import { openLiveSession } from "./live-runtime.ts";
import { shiftThrough, throughStreets } from "./live-through-traffic.ts";
import type { BrowserEngines, SessionInput, SimSample } from "./live-types.ts";

const input = (vehiclesByHour?: Record<string, number[]>) => ({ minutesPerTick: .25, settings: { version: 1, world: "Simfile", ticks: 5760, startMinute: 630, warnings: [], ...(vehiclesByHour && { vehiclesByHour }) } }) as Pick<SessionInput, "settings" | "minutesPerTick">;
const sample = (tick: number, car = 0): SimSample => ({ tick, sim_time: tick * 15, variables: {}, occupancy: {}, transit: [], flows: { byProfile: { car, walk: 90 }, byCorridor: {} } });
const day = { car: Array.from({ length: 24 }, (_, hour) => hour < 6 ? 10 : 100) };

it("fills the streets up to the day's number, beside the residents who drive", () => {
  const streets = throughStreets(input(day))!, first = sample(0, 30);
  streets.add(first);
  assert.equal(first.flows!.through!.counts["car"]![0], 70);
  assert.deepEqual(first.flows!.byProfile, { car: 30, walk: 90 }, "the trips of the residents stay as they are");
  const crowded = sample(60, 250);
  assert.ok(streets.due(60) && !streets.due(61));
  streets.add(crowded);
  assert.deepEqual(crowded.flows!.through!.counts["car"]!.slice(0, 3), [0, 70, 100], "a quarter of an hour later the earlier number is still known");
  assert.equal(crowded.flows!.through!.from, 60);
});

it("sends out the same vehicles whether every tick is seen or a jump passes some", () => {
  const played = throughStreets(input(day))!, jumped = throughStreets(input(day))!, a = sample(130, 20), b = sample(130, 20);
  for (let tick = 0; tick <= 129; tick++) played.add(sample(tick, 20));
  for (const tick of [0, 60, 120]) jumped.add(sample(tick, 20));
  played.add(a); jumped.add(b);
  assert.deepEqual(a.flows, b.flows);
});

it("a session without a day of traffic has no through traffic", () => { assert.equal(throughStreets(input()), undefined); });

it("counts on across the days of a session", () => {
  const through = { from: 60, every: 60, counts: { car: [1] } };
  assert.equal(shiftThrough({ through }, 5760).through.from, 5820);
  assert.deepEqual(shiftThrough({}, 5760), {});
});

it("openLiveSession injects through traffic into stepped frames and leaves legacy sessions without it", () => {
  const modes: { tick: number; mode: string }[] = [];
  const stubEngines = (): BrowserEngines => ({
    createBrowserWorld: () => {
      let tick = 0;
      return {
        get tick() { return tick; },
        get done() { return tick >= 120; },
        warnings: [],
        step: (_acts, mode) => {
          modes.push({ tick, mode: mode ?? "full" });
          const cur = sample(tick++, 15);
          return { sample: cur, events: [], actResults: [] };
        },
        finish: () => [],
        scheduleNavigation: () => [],
      };
    },
    createBrowserOrganization: () => ({ agentIds: [], step: () => ({ actions: [], messages: [] }) }),
  });
  const baseInput = (vehiclesByHour?: Record<string, number[]>): SessionInput => ({
    ...input(vehiclesByHour),
    world: "",
    manifests: {},
    seed: "s",
    organizationRoot: ".",
    publicVariables: [],
    places: {},
    privateVehicles: null,
    settings: { ...input(vehiclesByHour).settings, worldOnly: true },
  });
  const live = openLiveSession(baseInput(day), stubEngines());
  const first = live.step();
  assert.equal(first.frame.flows?.through?.counts["car"]?.[0], 85);
  assert.equal(first.frame.flows?.through?.from, 0);
  for (let i = 1; i <= 61; i++) (live.step as (loop?: number, summary?: boolean) => unknown)(0, true);
  assert.equal(modes.find((m) => m.tick === 60)?.mode, "full");
  assert.equal(modes.find((m) => m.tick === 59)?.mode, "summary");
  const legacy = openLiveSession(baseInput(), stubEngines());
  assert.equal(legacy.step().frame.flows?.through, undefined);
});
