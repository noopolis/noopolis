import assert from "node:assert/strict";
import { test } from "vitest";
import { openingRiders } from "./opening-riders.ts";
import type { SimBody, SimEvent, SimSample } from "./live-types.ts";

const stops = ["a", "b", "c"].map((id) => ({ id, travel_ticks: 9, dwell_ticks: 1 }));
const body = (id: string, where: Partial<SimBody>): SimBody => ({ id, service: "line", passengers: [], ...where }) as SimBody;
const sample = (tick: number, bodies: SimBody[], at: Record<string, number> = { work: 100 }): SimSample =>
  ({ tick, sim_time: tick, variables: {}, occupancy: {}, transit: [], bodies, crowd: { at, travelling: 5, byCohort: {} } });
const under = (capacity = 40) => openingRiders({
  walks: { work: [[0, 6, 20], [0, 30, 40], [10, 20, 8]] },
  rides: [{ cohort: "crowd", line: "line", board: "a", alight: "b", people: 10 }, { cohort: "crowd", line: "line", board: "b", alight: "c", people: 7, at: 8 }],
  lines: { line: { stops, capacity } }, counts: { crowd: 500 },
});
const between = body("car", { nextStop: "b", progress: .5 });

test("the first frame has the riders in the vehicle on their stretch and in no other", () => {
  const { bodies } = under()(sample(0, [between, body("far", { nextStop: "a", progress: .5 })]));
  assert.ok(bodies![0]!.passengers!.length >= 10);
  assert.equal(new Set(bodies![0]!.passengers).size, bodies![0]!.passengers!.length);
  assert.equal(bodies![1]!.passengers!.length, 0);
});

test("a vehicle never holds more than its places", () => {
  assert.equal(under(6)(sample(0, [between])).bodies![0]!.passengers!.length, 6);
});

test("riders leave at their stop and the people who came to it by then get on", () => {
  const carry = under(), events: SimEvent[] = [];
  const first = carry(sample(0, [between])).bodies![0]!.passengers!.length;
  const at = carry(sample(9, [body("car", { stop: "b" })]), events).bodies![0]!;
  assert.equal(events.filter(({ kind }) => kind === "service.alighted").length, first);
  assert.equal(events.filter(({ kind }) => kind === "service.boarded").length, 7);
  assert.equal(at.passengers!.length, 7);
  carry(sample(19, [body("car", { stop: "c" })]), events);
  assert.equal(events.filter(({ kind }) => kind === "service.alighted").length, first + 7);
});

test("people under way are counted as travelling until they are there, and nobody is counted twice", () => {
  const carry = under(), crowd = (tick: number) => carry(sample(tick, [between])).crowd!;
  assert.deepEqual([0, 6, 12, 25, 30].map((tick) => crowd(tick).travelling), [65, 45, 53, 45, 5]);
  for (const tick of [0, 6, 12, 25, 30]) assert.equal(crowd(tick).at["work"]! + crowd(tick).travelling, 105);
});

test("riders whose stretch no vehicle is on sit in the next one to come, and ride to their own stop", () => {
  const first = under()(sample(0, [body("far", { nextStop: "a", progress: .1 }), body("near", { nextStop: "a", progress: .9 })])).bodies!;
  assert.deepEqual(first.map(({ passengers }) => passengers!.length), [0, 10]);
});

test("people left at a full stop are still on their way after they were due", () => {
  const carry = openingRiders({ walks: { work: [[0, 6, 20]] }, lines: { line: { stops, capacity: 5 } }, counts: { crowd: 500 },
    rides: [{ cohort: "crowd", line: "line", board: "b", alight: "c", people: 20, at: 0, due: { place: "work", until: 6 } }] });
  const at = (tick: number, where: Partial<SimBody>) => carry(sample(tick, [body("car", where)]), []).crowd!.travelling;
  assert.equal(at(0, { nextStop: "b", progress: .5 }), 25);
  assert.equal(at(7, { stop: "b" }), 5 + 15, "five got on, fifteen wait on");
});
