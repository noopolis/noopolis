import assert from "node:assert/strict";
import { test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { recordRun, RUN_PLAYBACK } from "./live-record.ts";
import type { LiveSession, LiveStep } from "./live-types.ts";
import type { RoadChange } from "@noopolis/model";
import { liveAccidents } from "./live-accidents.ts";
import { throughStreets } from "./live-through-traffic.ts";
import type { SessionInput, SessionTrafficMeta, SimEvent, SimSample, ThroughFlow } from "./live-types.ts";

const points = Array.from({ length: 60 }, (_, i) => [i * 50, i % 2]);
const links = points.slice(1).flatMap((_, i) => [i, i + 1]);
const meta: SessionTrafficMeta = { driveSide: "right", signals: [], places: {}, road: { nodes: points.flat().join(","), links: links.join(",") } };
const input: SessionInput = {
  world: "", manifests: {}, seed: "town", organizationRoot: "", publicVariables: [], places: {}, minutesPerTick: .25,
  roadSections: ["road/river"], settings: { version: 1, warnings: [], ticks: 5760, startMinute: 0, world: "Simfile",
    vehiclesByHour: { car: Array(24).fill(320), taxi: Array(24).fill(80) },
    accidents: { city: "paris", sections: points.map(() => "river"), names: { river: "River Street" } },
  },
};

function drive(vehicles = true, closed = false) {
  const changes: RoadChange[] = [], events: SimEvent[] = [], frames = new Map<number, ThroughFlow>();
  const traffic = throughStreets(input)!;
  const observe = liveAccidents(input, meta, batch => changes.push(...batch))!;
  for (let tick = 0; tick < input.settings.ticks; tick++) {
    const sample: SimSample = { tick, sim_time: tick * 15, occupancy: {}, transit: [], variables: {},
      ...(closed && { closedSections: ["road/river"] }), flows: { byProfile: {}, byCorridor: {} } };
    traffic.add(sample);
    if (!vehicles) sample.flows!.through!.counts = {};
    observe(sample, events);
    const flow = sample.flows!.through!;
    if (flow.road?.accidents.length) frames.set(tick, flow);
  }
  return { changes, events, frames };
}

test("a real pair closes its section once, appears in the visit and clears the road", () => {
  const { changes, events, frames } = drive();
  assert.ok(events.length > 0);
  assert.equal(changes.length, events.length * 2);
  for (const event of events) {
    const tick = event.payload.tick!, at = frames.get(tick)?.road?.accidents.find(a => Math.ceil(a.contact) === tick);
    assert.ok(at && at.cars.length === 2);
    assert.equal(event.kind, "road.accident");
    assert.equal(event.payload.content, "Traffic accident on River Street");
    assert.ok(changes.some(c => c.section === at.section && c.tick === tick && c.closed));
    assert.ok(changes.some(c => c.section === at.section && c.tick === at.clear && !c.closed));
    assert.ok(at.cars.every(car => car.id.startsWith("flow/")));
    assert.equal(frames.get(at.clear + 1)?.road?.accidents.find(a => a.seed === at.seed), undefined);
  }
  assert.deepEqual(drive(), { changes, events, frames });
});

test("no drivers, a closed road and disabled accidents never change navigation", () => {
  assert.deepEqual(drive(false).changes, []);
  assert.deepEqual(drive(true, true).changes, []);
  const settings = { ...input.settings };
  delete settings.accidents;
  assert.equal(liveAccidents({ ...input, settings }, meta, () => assert.fail()), undefined);
});

test("a downloaded accident keeps its motion and events without recording a world that refuses road edits", async () => {
  const { frames, events } = drive();
  const event = events[0]!, through = frames.get(event.payload.tick!)!;
  const sample: SimSample = { tick: 0, sim_time: 0, variables: {}, occupancy: {}, transit: [], flows: { byProfile: {}, byCorridor: {}, through } };
  const turn: LiveStep = { frame: { tick: 0, loop: 0, agents: [] }, sample, events: [event], actions: [], messages: [], actResults: [], done: true };
  const bytes: Uint8Array[] = [];
  await recordRun({ input: { ...input, settings: { ...input.settings, ticks: 1 } } }, (_, record) => {
    assert.equal(record, false);
    return { step: () => turn } as LiveSession;
  }, message => {
    if ("bytes" in message && message.bytes instanceof Uint8Array) bytes.push(message.bytes);
  });
  const files = unzipSync(Buffer.concat(bytes));
  const result = JSON.parse(strFromU8(files[RUN_PLAYBACK]!));
  assert.deepEqual(result.sample.flows.through, through);
  assert.deepEqual(result.events, [event]);
});

test("an accident cannot reopen a road shut by its owner or schedule past the end of a download", () => {
  const { frames, events } = drive();
  const event = events[0]!, tick = event.payload.tick!, hit = frames.get(tick)!.road!.accidents[0]!;
  const from = Math.floor(tick / 60) * 60, changes: RoadChange[] = [];
  const short = liveAccidents({ ...input, settings: { ...input.settings, ticks: tick } }, meta, () => assert.fail())!;
  const visit = liveAccidents(input, meta, batch => changes.push(...batch))!;
  const sample: SimSample = { tick: from, sim_time: from * 15, occupancy: {}, transit: [], variables: {},
    flows: { byProfile: {}, byCorridor: {} } };
  throughStreets(input)!.add(sample);
  short(sample, []);
  visit(sample, []);
  assert.ok(changes.some(e => !e.closed && e.tick === hit.clear));
  const owner = visit.roads([{ section: hit.section, tick: tick + 1, closed: true }]);
  assert.ok(owner.some(e => e.tick === hit.clear && e.closed));
  const opened = visit.roads([{ section: hit.section, tick: tick + 2, closed: false }]);
  assert.ok(opened.some(e => e.tick === tick + 2 && e.closed));
  assert.ok(opened.some(e => e.tick === hit.clear && !e.closed));
});
