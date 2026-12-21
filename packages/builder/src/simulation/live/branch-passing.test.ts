// Passers-by from an arm's walking record: near the door outdoors and not entering; entrants and staff never count, a
// person passing twice counts once, and a place nobody has entered yet is not measured at all.
import assert from "node:assert/strict";
import { test } from "vitest";
import { passersBy } from "./branch-passing.ts";
import { layoutDoor, LEVEL_GAP, PASS_RADIUS, traceArm } from "./branch-trace.ts";
import type { FrameAgent, LiveStep } from "./live-types.ts";

const DOOR = [10, 0, 10];
/** A step at `tick`: who stands where (outdoors at a pose, or inside the place), with any arrivals at the cafe. */
const at = (tick: number, agents: FrameAgent[], arrived: string[] = []): LiveStep => ({
  frame: { tick, loop: 0, agents }, sample: { tick, sim_time: tick, variables: { local_minute: 600 + tick }, occupancy: {}, transit: [] },
  events: arrived.map((actor) => ({ kind: "presence.arrived", actor, target: "cafe", payload: { tick } })), actions: [], messages: [], actResults: [], done: false });
const out = (id: string, x: number, extra: Partial<FrameAgent> = {}): FrameAgent => ({ id, at: [x, 0, 10, 0], ...extra });

function run(steps: LiveStep[], door?: [number, number, number], json = false) {
  const trace = traceArm({ place: "cafe", staff: new Set(["barista"]), from: 2, tickMinutes: 1, ...(door && { door }) });
  for (const step of steps) trace.add(json ? JSON.parse(JSON.stringify(step)) as LiveStep : step);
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

test("a layout door is the walk node at its own height, known from the first tick, and only people on foot pass it", () => {
  const nodes = { walkNodes: [0, 0, 10, 10], walkHeights: [0.3, 86] };
  assert.deepEqual(layoutDoor({ places: { cafe: { at: 1 } }, ...nodes }, "cafe"), [10, 86, 10], "x, height, z");
  assert.equal(layoutDoor({ places: { cafe: { label: "Cafe" } }, ...nodes }, "cafe"), undefined, "a place with no walk node has no layout door");
  assert.equal(layoutDoor({ places: { cafe: { at: 1 } }, walkNodes: [0, 0, 10, 10] }, "cafe"), undefined, "a layout without heights gives no door");
  assert.equal(layoutDoor({ places: { cafe: { at: 1 } }, walkNodes: [0, 0, 10, 10], walkHeights: [0, NaN] }, "cafe"), undefined, "nor a node without one");
  const t = run([
    at(0, [out("early", 10)]),
    at(1, [out("early", 10)]),
    at(2, [out("walker", 10), { ...out("driver", 10), mode: "car" }, { ...out("rider", 10), vehicleId: "bus-1" }]),
  ], [10, 0, 10]);
  assert.deepEqual(t.door, { tick: 0, points: [[10, 0, 10]], source: "layout" });
  assert.deepEqual(passersBy(t, t.arrivals, 2, 3), { measured: true, passers: ["walker"], entrants: [], doors: 1, door: "layout" }, "nobody entered, yet the door is known; cars and riders do not pass on foot");
});

test("a raised door counts walkers on its own level and never those a floor above or below it", () => {
  const up = (id: string, x: number, y: number): FrameAgent => ({ id, at: [x, y, 10, 0] });
  const t = run([at(0, []), at(1, []), at(2, [up("terrace", 12, 86), up("street", 10, 0.3), up("lift-top", 10, 86 + 84.243), up("stairs", 10, 86 - LEVEL_GAP - 1)])], [10, 86, 10]);
  assert.deepEqual(passersBy(t, t.arrivals, 2, 3), { measured: true, passers: ["terrace"], entrants: [], doors: 1, door: "layout" }, "same level only");
});

test("the door's reach ends at PASS_RADIUS along the ground and LEVEL_GAP in height, both inclusive", () => {
  const pose = (id: string, dx: number, dy: number): FrameAgent => ({ id, at: [10 + dx, 5 + dy, 10, 0] });
  const t = run([at(0, []), at(1, []), at(2, [pose("edge", PASS_RADIUS, 0), pose("beyond", PASS_RADIUS + 0.01, 0), pose("top", 0, LEVEL_GAP), pose("over", 0, LEVEL_GAP + 0.01),
    pose("under", 0, -LEVEL_GAP), pose("below", 0, -LEVEL_GAP - 0.01), pose("corner", PASS_RADIUS, LEVEL_GAP)])], [10, 5, 10]);
  assert.deepEqual(passersBy(t, t.arrivals, 2, 3), { measured: true, passers: ["corner", "edge", "top", "under"], entrants: [], doors: 1, door: "layout" });
});

test("a pose without a height never counts, and a door learned from entrants keeps their level too", () => {
  const blind = run([at(0, []), at(1, []), at(2, [{ id: "flat", at: [10, NaN, 10, 0] }])], [10, 0, 10]);
  assert.deepEqual(passersBy(blind, blind.arrivals, 2, 3), { measured: true, passers: [], entrants: [], doors: 1, door: "layout" });
  const learned = run([at(0, [out("first", 10, { to: "cafe" })]), at(1, [{ id: "first", place: "cafe" }], ["first"]), at(2, [{ id: "above", at: [10, 86, 10, 0] }, out("beside", 12)])]);
  assert.deepEqual(learned.door, { tick: 1, points: [DOOR], source: "entrants" });
  assert.deepEqual(passersBy(learned, learned.arrivals, 2, 3), { measured: true, passers: ["beside"], entrants: [], doors: 1, door: "entrants" });
});

test("an unknown height, NaN or null after JSON, never sets a door, never stands at one and never reads as a measured zero", () => {
  const raw = [10, NaN, 10, 0], restored = JSON.parse(JSON.stringify(raw)) as number[];
  assert.equal(restored[1], null, "JSON turns the lost height into null");
  for (const pose of [raw, restored]) {
    const t = run([at(0, [{ id: "first", at: pose }]), at(1, [{ id: "first", place: "cafe" }], ["first"]), at(2, [out("walker", 10)])]);
    assert.equal(t.door, undefined, "an entrant at an unknown height shows no door");
    assert.deepEqual(passersBy(t, t.arrivals, 2, 3), { measured: false, reason: "the layout gives this place no door and nobody has entered it yet, so where its door stands is not known" });
    const walker = run([at(0, []), at(1, []), at(2, [{ id: "walker", at: pose }])], [10, 0, 10]);
    assert.deepEqual(passersBy(walker, walker.arrivals, 2, 3), { measured: true, passers: [], entrants: [], doors: 1, door: "layout" }, "a walker at an unknown height is not at a ground door");
  }
  const later = run([at(0, [out("first", 10, { to: "cafe" })]), at(1, [{ id: "first", at: raw, to: "cafe" }]), at(2, [{ id: "first", place: "cafe" }], ["first"])]);
  assert.equal(later.door, undefined, "an unknown last pose forgets the earlier known one, since the door is where they last stood");
  const kept = run([at(0, [out("first", 10, { to: "cafe" })]), at(1, [{ id: "first", place: "cafe" }], ["first"]), at(2, [out("walker", 11)])]);
  const sent = JSON.parse(JSON.stringify({ ...kept, door: { ...kept.door!, points: [[10, NaN, 10]] } })) as typeof kept;
  assert.deepEqual(passersBy(sent, sent.arrivals, 2, 3), { measured: false, reason: "where its door stands was recorded without a known position" }, "a stored door with a null height is not measured");
  assert.equal(layoutDoor({ places: { cafe: { at: 1 } }, walkNodes: [0, 0, 10, 10], walkHeights: JSON.parse(JSON.stringify([0, NaN])) as number[] }, "cafe"), undefined, "nor does a restored layout height");
  assert.equal(layoutDoor({ places: { cafe: { at: 0 } }, walkNodes: [0, 0], walkHeights: [0] }, "cafe")?.join(), "0,0,0", "a real zero height is ground level");
});

test("a door is inferred only from the entrant's own known outdoor sample on the tick just before they enter", () => {
  const unknown = { measured: false, reason: "the layout gives this place no door and nobody has entered it yet, so where its door stands is not known" };
  const enters = (before: LiveStep[], tick: number): LiveStep[] => [...before, at(tick, [{ id: "first", place: "cafe" }], ["first"]), at(tick + 1, [out("walker", 10)])];
  const cases: [string, LiveStep[], number][] = [
    ["a sample with no position at all", enters([at(0, [out("first", 10)]), at(1, [{ id: "first", to: "cafe" }])], 2), 2],
    ["the entrant absent from the last frame", enters([at(0, [out("first", 10)]), at(1, [out("other", 40)])], 2), 2],
    ["a skipped tick", enters([at(0, [out("first", 10)])], 2), 2],
    ["an indoor sample last", enters([at(0, [out("first", 10)]), at(1, [{ id: "first", place: "home" }])], 2), 2],
  ];
  for (const json of [false, true]) for (const [name, steps, fork] of cases) {
    const t = run(steps, undefined, json);
    assert.equal(t.door, undefined, name + (json ? " after JSON" : ""));
    assert.deepEqual(passersBy(t, t.arrivals, fork, fork + 2), unknown, name);
  }
  for (const json of [false, true]) {
    // A later entry from a known sample sets the door; the failed one before it leaves no trace.
    const later = run([at(0, [out("first", 10)]), at(1, [{ id: "first", to: "cafe" }]), at(2, [{ id: "first", place: "cafe" }, out("second", 30, { to: "cafe" })], ["first"]),
      at(3, [{ id: "second", place: "cafe" }], ["second"]), at(4, [out("walker", 31)])], undefined, json);
    assert.deepEqual(later.door, { tick: 3, points: [[30, 0, 10]], source: "entrants" });
    assert.deepEqual(passersBy(later, later.arrivals, 3, 5), { measured: true, passers: ["walker"], entrants: ["second"], doors: 1, door: "entrants" });
    // A mapped door stays the door whatever an entrant's samples hold.
    const mapped = run([at(0, [out("first", 10)]), at(1, [{ id: "first", to: "cafe" }]), at(2, [{ id: "first", place: "cafe" }, out("walker", 11)], ["first"])], [10, 0, 10], json);
    assert.deepEqual(passersBy(mapped, mapped.arrivals, 2, 3), { measured: true, passers: ["walker"], entrants: ["first"], doors: 1, door: "layout" });
  }
});
