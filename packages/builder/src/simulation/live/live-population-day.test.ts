import { expect, test } from "vitest";
import { dailyMemory, memberTask, type PopulationDay } from "@noopolis/model";
import { populationDay, recordedMemberDecisions, workBatches } from "./live-population-day.ts";
import { observesPopulation } from "./live-population.ts";
import { recordedTick } from "./live-runtime.ts";
import type { LiveStep, SessionInput, SimSample } from "./live-types.ts";

const input: SessionInput = {
  world: "", manifests: {}, seed: "seed", organizationRoot: "", publicVariables: [], places: {},
  settings: { version: 1, ticks: 120, warnings: [], world: "Simfile", startMinute: 539.75, populationDay: {
  roles: { staff: "cashiers", clerk: "bank-clerks" }, seed: "seed", uses: { store: "market", bank: "bank" }, offset: 0,
} }, minutesPerTick: 0.25 };
const day = (): PopulationDay => ({
  version: 1, walks: [], places: ["home", "store", "bank"], stays: { staff: "\x02".repeat(30), clerk: "\x03" },
  bindings: { staff: { home: "\x01".repeat(30), work: "\x02".repeat(30) }, clerk: { home: "\x01", work: "\x03" } },
});
function take(tick: number): LiveStep {
  const sample: SimSample = { variables: {}, occupancy: {}, transit: [], tick, sim_time: tick * 15,
    crowd: { at: { store: 30, bank: 1 }, travelling: 0, detail: day() } };
  const events: LiveStep["events"] = [];
  populationDay(input, sample, events);
  return { frame: { agents: [], loop: 0, tick }, sample, events, messages: [], actions: [], actResults: [], done: false };
}

test("sparse work totals equal every resolved outcome and decisions replay tick for tick", () => {
  for (let tick = 1; tick <= 120; tick++) {
    const step = take(tick), line = recordedTick(step);
    const replay = (JSON.parse(line) as { sample: SimSample }).sample;
    const actors = ["staff.0", "clerk.0"];
    for (const id of actors) {
      const actual = [...recordedMemberDecisions(step.sample, id, 15)];
      expect(actual).toHaveLength(3);
      expect([...recordedMemberDecisions(replay, id, 15)]).toEqual(actual);
    }
    expect(recordedTick(take(tick))).toBe(line);
    expect(step.events.filter(e => e.kind === "population.work")).toHaveLength(tick % 60 === 1 ? 2 : 0);
  }
  const detail = take(1).sample.crowd!.detail!;
  const batch = workBatches(detail, 36).get("store")!;
  const results = Array.from({ length: 30 }, (_, i) => memberTask(detail, "staff." + i, 540).outcome);
  expect(batch.sales).toBe(results.filter(r => r === "sale").length);
  expect(batch.failure).toBe(results.filter(r => r === "failure").length);
  expect(batch.success + batch.failure).toBe(30);
  expect([0, 1, 2, 3].map(i => memberTask(detail, "clerk.0", 540 + i / 12).activity)).toContain("serving");
});

test("midnight remembers yesterday and an incidental memory changes only when due", () => {
  const detail = take(1).sample.crowd!.detail!;
  const memory = dailyMemory("seed", "staff.0", 1440);
  expect(memory.yesterday).toBe(memberTask(detail, "staff.0", 1439).outcome);
  const atEnd = dailyMemory("seed", "staff.0", 2879);
  expect(atEnd.since).toBeGreaterThanOrEqual(1440);
  expect(dailyMemory("seed", "staff.0", atEnd.since)).toEqual(atEnd);
  expect(dailyMemory("seed", "staff.0", atEnd.since - 1).since).toBeLessThan(1440);
});

test("other cities keep the original events and frame without an Amsterdam population day", () => {
  expect(observesPopulation("population/amsterdam-centre", "amsterdam")).toBe(true);
  expect(observesPopulation("population/amsterdam-centre", "berlin")).toBe(false);
  expect(observesPopulation("population/berlin", "berlin")).toBe(false);
  expect(observesPopulation("population/amsterdam-ndsm", "amsterdam")).toBe(false);
  const { populationDay: settings, ...legacy } = input.settings;
  expect(settings).toBeDefined();
  const sample = take(1).sample;
  const before = structuredClone(sample);
  const events: LiveStep["events"] = [];
  populationDay({ ...input, settings: legacy }, sample, events);
  expect(sample).toEqual(before);
  expect(events).toHaveLength(0);
});

test("the bundled engine records and replays departure, arrival and work tick for tick", async () => {
  const { engineModule } = await import("./live-engine.ts");
  const engine: { createSession(source: SessionInput, wasm: boolean, record: boolean): import("./live-types.ts").LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const source: SessionInput = {
    ...input, settings: { ...input.settings, worldOnly: true, flowDetail: "v1" },
    places: { flat: { at: 0 }, store: { at: 1 } }, world: `simfile_version: "0.2"
name: morning
clock: { seed: morning, tick: 1s, sim_per_tick: 15s }
places:
  flat: { at: flat }
  store: { at: shop }
map:
  points: { flat: [0, 0], shop: [180, 0] }
  ways: [flat - shop]
navigation: { foot_spacing: 0.65, flow_groups: true }
movement: { walk_speed: 1.4 }
policies:
  walker: { kind: goal_seeker, margin: 0s, modes: { walk: 1 } }
access:
  pedestrian: { senses: [sense:agenda, sense:here], affordances: [affordance:go] }
cohorts:
  staff:
    count: 8
    access: pedestrian
    policy: walker
    start: home
    anchors: { home: [flat], work: [store] }
    goals: [{ at: work, by: "00:05", stay: 8h }]
`,
  };
  const recording = engine.createSession(source, true, true);
  const replay = engine.createSession(source, true, false);
  const jump = engine.createSession(source, true, false);
  expect(jump.seekCoarse!(0).sample.tick).toBe(0);
  expect(jump.tick).toBe(0);
  for (let i = 0; i < 7; i++) jump.step();
  const played: LiveStep["events"] = [], skipped: LiveStep["events"] = [];
  let moved = 0, worked = 0;
  while (!recording.done) {
    const next = recording.step();
    expect(recordedTick(replay.step())).toEqual(recordedTick(next));
    if (next.sample.tick >= 7 && next.sample.tick <= 118) played.push(...next.events);
    if ([15, 30, 118].includes(next.sample.tick)) {
      const landing = jump.seekCoarse!(recording.tick, 0, undefined, 7, true, events => skipped.push(...events));
      expect(recordedTick(landing)).toEqual(recordedTick(next));
    }
    if (next.sample.tick === 119) expect(recordedTick(jump.step())).toEqual(recordedTick(next));
    if (next.sample.crowd?.detail?.walks.length) moved++;
    if (next.events.some(event => event.kind === "population.work")) worked++;
  }
  expect(skipped).toEqual(played);
  expect(recording.tick).toBe(120);
  expect(moved).toBeGreaterThan(0);
  expect(worked).toBeGreaterThan(0);
  expect(recording.runRecord().length).toBeGreaterThan(0);
});

test("a repeat shopper visits a fixed shop without joining the staff or making sales", () => {
  const detail = take(1).sample.crowd!.detail!;
  detail.clock!.roles.staff = "regulars";
  detail.clock!.purposes = { regulars: "shopping" };
  detail.bindings["staff-riders"] = { home: "\x01", work: "\x02" };
  detail.stays["staff-riders"] = "\x02";
  const phases = [0, 1, 2, 3].map(step => memberTask(detail, "staff.0", 540 + step / 12).activity);
  expect(phases).toContain("shopping");
  expect(workBatches(detail, 36).has("store")).toBe(false);
  expect(workBatches(detail, 36).has("bank")).toBe(true);
});

test("later days stamp decisions and work with the same absolute tick as replay", () => {
  const later = { ...input, settings: { ...input.settings, populationDay: { ...input.settings.populationDay!, offset: 1440 } } };
  const sample = take(1).sample, events: LiveStep["events"] = [];
  populationDay(later, sample, events);
  expect(events.map(e => e.payload.tick)).toEqual([5761, 5761, 5761]);
  expect(sample.crowd!.detail!.clock!.minute).toBe(1980);
});
