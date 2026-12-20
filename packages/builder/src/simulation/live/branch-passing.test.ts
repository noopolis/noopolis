// Passers-by from an arm's walking record: near the door outdoors and not entering; entrants and staff never count, a
// person passing twice counts once, and a place nobody has entered yet is not measured at all.
import assert from "node:assert/strict";
import { test } from "vitest";
import { passersBy } from "./branch-passing.ts";
import { layoutDoor, PASS_RADIUS, traceArm } from "./branch-trace.ts";
import type { FrameAgent, LiveStep } from "./live-types.ts";

const DOOR = [10, 0, 10];
/** A step at `tick`: who stands where (outdoors at a pose, or inside the place), with any arrivals at the cafe. */
const at = (tick: number, agents: FrameAgent[], arrived: string[] = []): LiveStep => ({
  frame: { tick, loop: 0, agents }, sample: { tick, sim_time: tick, variables: { local_minute: 600 + tick }, occupancy: {}, transit: [] },
  events: arrived.map((actor) => ({ kind: "presence.arrived", actor, target: "cafe", payload: { tick } })), actions: [], messages: [], actResults: [], done: false });
const out = (id: string, x: number, extra: Partial<FrameAgent> = {}): FrameAgent => ({ id, at: [x, 0, 10, 0], ...extra });

function run(steps: LiveStep[], door?: [number, number]) {
  const trace = traceArm({ place: "cafe", staff: new Set(["barista"]), from: 2, tickMinutes: 1, ...(door && { door }) });
  for (const step of steps) trace.add(step);
  return trace.trace();
}

test("people near the door who do not enter are passers-by; entrants, leavers, staff and the far away are not", () => {
  const t = run([
    at(0, [out("first", DOOR[0]!, { to: "cafe" })]),
    at(1, [{ id: "first", place: "cafe" }], ["first"]),
    at(2, [out("walker", 10 + PASS_RADIUS - 1), out("comer", 10, { to: "cafe" }), out("barista", 10), out("far", 10 + PASS_RADIUS + 5), out("first", 11, { from: "cafe" })]),
    at(3, [out("walker", 30), { id: "comer", place: "cafe" }, out("lingerer", 9)], ["comer"]),
    at(4, [out("walker", 9), out("lingerer", 40)]),
  ]);
  assert.deepEqual(t.door, { tick: 1, points: [DOOR], source: "entrants" }, "without a layout door, it is where the first entrant last stood outdoors");
  const arrivals = t.arrivals.filter((x) => !x.staff);
  assert.deepEqual(passersBy(t, arrivals, 2, 5), { measured: true, passers: ["lingerer", "walker"], entrants: ["comer"], doors: 1, door: "entrants" }, "walker passes twice and counts once");
  assert.deepEqual(passersBy(t, arrivals, 2, 3), { measured: true, passers: ["walker"], entrants: [], doors: 1, door: "entrants" }, "a span counts only its own ticks");
});

test("a person near the door who then enters in the span is an entry, never also a passer-by", () => {
  const t = run([
    at(0, [out("first", DOOR[0]!, { to: "cafe" })]),
    at(1, [{ id: "first", place: "cafe" }], ["first"]),
    at(2, [out("browser", 11)]),
    at(3, [out("browser", 10, { to: "cafe" })]),
    at(4, [{ id: "browser", place: "cafe" }], ["browser"]),
  ]);
  assert.deepEqual(passersBy(t, t.arrivals, 2, 5), { measured: true, passers: [], entrants: ["browser"], doors: 1, door: "entrants" });
  assert.deepEqual(passersBy(t, t.arrivals, 2, 4), { measured: true, passers: ["browser"], entrants: [], doors: 1, door: "entrants" }, "before they enter, inside a shorter span, they passed");
});

test("before anyone has entered, passing is not measured rather than read as none", () => {
  const t = run([at(0, [out("walker", 10)]), at(1, [out("walker", 10)]), at(2, [out("walker", 10)])]);
  assert.equal(t.door, undefined);
  assert.deepEqual(passersBy(t, t.arrivals, 2, 3), { measured: false, reason: "the layout gives this place no door and nobody has entered it yet, so where its door stands is not known" });
  const late = run([at(0, [out("x", 0)]), at(1, [out("x", 0)]), at(2, [out("first", 10, { to: "cafe" })]), at(3, [{ id: "first", place: "cafe" }], ["first"])]);
  assert.deepEqual(passersBy(late, late.arrivals, 2, 4), { measured: false, reason: "its door was first seen at tick 3, after the span starts" });
});

test("a layout door is known from the first tick, compared on the ground plan, and only people on foot pass it", () => {
  assert.deepEqual(layoutDoor({ places: { cafe: { at: 1 } }, walkNodes: [0, 0, 10, 10] }, "cafe"), [10, 10]);
  assert.equal(layoutDoor({ places: { cafe: { label: "Cafe" } }, walkNodes: [0, 0] }, "cafe"), undefined, "a place with no walk node has no layout door");
  const t = run([
    at(0, [out("early", 10)]),
    at(1, [out("early", 10)]),
    at(2, [out("walker", 10), { ...out("driver", 10), mode: "car" }, { ...out("rider", 10), vehicleId: "bus-1" }, { id: "upstairs", at: [10, 86, 10, 0] }]),
  ], [10, 10]);
  assert.deepEqual(t.door, { tick: 0, points: [[10, 10]], source: "layout" });
  assert.deepEqual(passersBy(t, t.arrivals, 2, 3), { measured: true, passers: ["upstairs", "walker"], entrants: [], doors: 1, door: "layout" },
    "nobody entered, yet the door is known; cars and riders do not pass on foot; height is not compared on the ground plan");
});
