// The drawn café service: one guest's drink goes order, till, maker, pass, carried, drunk and cleared, one runner and
// one maker never do two things at once, and a guest who leaves before the cup comes gets none.
import assert from "node:assert/strict";
import { test } from "vitest";
import { MAKING, SERVICE, serviceAt, type ServiceGuest, type ServiceSetup, type ServiceSpot } from "./cafe-service.ts";
import type { Point3 } from "./interior-types.ts";

// A straight-line café: the runner's post at the origin, the pass and till along the counter, tables out front.
const spots: Record<string, Point3> = { post: [0, 0, 0], pass: [-2, 0, 0], till: [-1, 0, 0], a: [0, 0, 4], b: [2, 0, 4] };
const point = (spot: ServiceSpot): Point3 => spots[typeof spot === "string" ? spot : spot.guest]!;
const setup: ServiceSetup = {
  speed: 1,
  route(from, to) {
    const a = point(from), b = point(to), length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    return { length, at: (d) => ({ at: [a[0] + (b[0] - a[0]) * d / (length || 1), 0, a[2] + (b[2] - a[2]) * d / (length || 1)], heading: Math.atan2(b[2] - a[2], b[0] - a[0]) }) };
  },
};
const making = MAKING.reduce((sum, [, seconds]) => sum + seconds, 0);

test("a drink's life: order at the table, sale at the till, made at the counter, set on the pass, carried, drunk, cleared", () => {
  const guests: ServiceGuest[] = [{ id: "a", since: 100 }];
  const at = (t: number) => serviceAt(setup, guests, t);
  const start = 100 + SERVICE.settle;
  assert.equal(at(start - 1).stages["a"], undefined, "nobody is asked before the guest settles");
  assert.deepEqual([at(start + 2).runner?.moving, at(start + 2).runner?.doing, at(start + 2).stages["a"]], [true, "takes the order", "ordering"]);
  const rung = start + 4 + SERVICE.order + Math.hypot(1, 4) + SERVICE.ring;
  assert.ok(at(rung + 1).sale !== undefined, "the sale lands at the till");
  assert.equal(at(rung - 1).sale, undefined);
  assert.deepEqual([at(rung + 1).task, at(rung + 1).stages["a"]], ["grind", "making"]);
  assert.equal(at(rung + 8 + 5 + 1).task, "pull");
  assert.equal(at(rung + 8 + 5 + 12 + 1).task, "steam");
  const ready = rung + making;
  assert.deepEqual(at(ready + .1).cups, [{ guest: "a", where: "pass", full: true }], "the cup waits on the pass");
  assert.equal(at(ready + .1).task, "idle");
  const fetched = Math.max(ready, rung + 1) + 2 + SERVICE.pick;
  assert.equal(at(fetched + 1).runner?.carrying, "full", "the runner carries the cup out");
  const served = fetched + Math.hypot(2, 4) + SERVICE.set;
  assert.deepEqual([at(served + 1).cups, at(served + 1).stages["a"]], [[{ guest: "a", where: "table", full: true }], "drinking"]);
  assert.deepEqual(at(served + SERVICE.drink + 1).cups, [{ guest: "a", where: "table", full: false }], "an empty cup once drunk");
  const clear = served + SERVICE.clearAfter;
  assert.equal(at(clear + 4 + SERVICE.pick + 1).runner?.carrying, "empty", "the runner clears it");
  assert.equal(at(clear + 40).stages["a"], "cleared");
  assert.deepEqual(at(clear + 40).cups, []);
});

test("one runner and one maker do one thing at a time, and a guest who leaves early gets no cup", () => {
  const guests: ServiceGuest[] = [{ id: "a", since: 0 }, { id: "b", since: 0, until: 60 }];
  let busy = 0, both = 0;
  for (let t = 0; t < 400; t += .5) {
    const now = serviceAt(setup, guests, t);
    if (now.runner) busy += 1;
    if (now.cups.filter((cup) => cup.where === "pass").length > 1) both += 1;
    assert.ok(!now.cups.some((cup) => cup.guest === "b" && cup.where === "table"), "b left before the cup came");
  }
  assert.ok(busy > 0);
  assert.equal(both, 0, "drinks are made one after another");
  assert.deepEqual(serviceAt(setup, guests, 222), serviceAt(setup, guests, 222), "the same moment draws the same");
});
