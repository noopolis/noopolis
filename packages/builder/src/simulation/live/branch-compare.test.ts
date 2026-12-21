import assert from "node:assert/strict";
import { test } from "vitest";
import { compareArms } from "./branch-compare.ts";
import { digestText, traceArm } from "./branch-trace.ts";
import type { LiveStep, SimEvent } from "./live-types.ts";

const step = (tick: number, agents: { id: string; place?: string }[], events: SimEvent[] = []): LiveStep =>
  ({ frame: { tick, agents } as LiveStep["frame"], sample: { tick, sim_time: tick, variables: { local_minute: 600 + tick }, occupancy: {}, transit: [] }, events, actions: [], messages: [], actResults: [], done: false });
const arrive = (actor: string, place: string): SimEvent => ({ kind: "presence.arrived", actor, target: place, payload: { place } });

function arm(changeAt: number | null, ticks = 8): ReturnType<ReturnType<typeof traceArm>["trace"]> {
  const trace = traceArm({ place: "cafe", staff: new Set(["max", "dev"]), from: 3 });
  for (let tick = 0; tick < ticks; tick++) {
    const devIn = changeAt !== null && tick >= changeAt;
    trace.add(step(tick, [{ id: "max", place: "cafe" }, { id: "dev", place: devIn ? "cafe" : "home" }],
      [...(tick === 5 ? [arrive("gus", "cafe")] : []), ...(changeAt === tick ? [arrive("dev", "cafe")] : [])]));
  }
  return trace.trace();
}

test("two arms that never differ are identical and count the same", () => {
  const c = compareArms(arm(null), arm(null), 3, 5);
  assert.equal(c.identical, true);
  assert.equal(c.sameHistory, true);
  assert.equal(c.first, undefined);
  assert.equal(c.a.entries, 1);
  assert.deepEqual(c.a.visitors, ["gus"]);
});

test("a change at the moment shows as the first difference, with the person who moved and the extra staff", () => {
  const c = compareArms(arm(null), arm(4), 3, 5);
  assert.equal(c.sameHistory, true);
  assert.equal(c.first?.tick, 4);
  assert.deepEqual(c.first?.moved, [{ person: "dev", a: "home", b: "cafe" }]);
  assert.deepEqual(c.first?.onlyB, ["presence.arrived dev cafe"]);
  assert.deepEqual([c.a.staffMinutes, c.b.staffMinutes], [5, 9], "Dev's four minutes on shift count in B only");
  assert.equal(c.b.entries, 2, "staff arrivals count as entries");
  assert.deepEqual(c.changed, [], "no visitor's visit changed");
});

test("a change that reaches back before the moment is reported, not hidden", () => {
  const c = compareArms(arm(null), arm(1), 3, 5);
  assert.equal(c.sameHistory, false);
  assert.equal(c.divergedBefore, 1);
  assert.equal(c.identical, false);
});

test("arms two millimetres apart before the moment do not share history: exact positions count", () => {
  const shifted = (dx: number) => {
    const trace = traceArm({ place: "cafe", staff: new Set(["max"]), from: 2 });
    for (let tick = 0; tick < 4; tick++) { const base = step(tick, [{ id: "max", place: "cafe" }]); trace.add({ ...base, frame: { ...base.frame, agents: [{ id: "max", place: "cafe", at: [dx, 0, 0, 0] }] } }); }
    return trace.trace();
  };
  const c = compareArms(shifted(0), shifted(0.002), 2, 2);
  assert.equal(c.sameHistory, false);
  assert.equal(c.divergedBefore, 0);
  assert.notEqual(shifted(0).moment, shifted(0.002).moment, "the frame at the moment holds exact coordinates");
});

test("an arm that stops short is incomplete, never identical, and only the ticks both reached count", () => {
  const short = compareArms(arm(null, 4), arm(null, 4), 3, 5);
  assert.deepEqual(short.coverage, { requested: 8, a: 4, b: 4, shared: 1, complete: false });
  assert.equal(short.identical, false, "no difference over 1 of 5 ticks is not no difference");
  // B stops at tick 5, before Gus arrives at tick 5 in both arms: A's later arrival is the unmatched tail, left out.
  const uneven = compareArms(arm(null), arm(null, 5), 3, 5);
  assert.deepEqual(uneven.coverage, { requested: 8, a: 8, b: 5, shared: 2, complete: false });
  assert.equal(uneven.identical, false);
  assert.deepEqual([uneven.a.entries, uneven.b.entries], [0, 0], "Gus's arrival at tick 5 is past what B reached");
  assert.deepEqual([uneven.a.series.length, uneven.b.series.length], [2, 2]);
  assert.equal(compareArms(arm(null), arm(null), 3, 5).coverage.complete, true);
});

test("digests are stable FNV-1a values", () => {
  assert.equal(digestText(""), "cbf29ce484222325");
  assert.notEqual(digestText("a"), digestText("b"));
});
