import assert from "node:assert/strict";
import { test } from "vitest";
import { footprintFloor } from "./footprint-floor.ts";
import { planFootprint } from "./footprint-plan.ts";
import { indoorWalk } from "./indoor-walk.ts";
import type { PlanRoom } from "./interior-types.ts";
import { toPlan, toWorld } from "./place-frame.ts";
import { flightsFor, stepped, treadTops } from "./stairwell.ts";

const flat = (name: string): PlanRoom => ({ type: "apartment", name, people: [] });

// An apartment block of four storeys, a flat on each, its ground floor a quarter taller than the rest.
function block() {
  const { frame, floors } = planFootprint<PlanRoom>({
    rings: [[[0, 0], [16, 0], [16, 9], [0, 9]]], door: [0, 3], base: 0, eave: 6.2, kind: "house", scale: .42, storeys: 4,
    floors: [[flat("A")], [flat("B")], [flat("C")], [flat("D")]], spare: (floor, slot) => flat(`spare ${floor}/${slot}`),
  });
  const place = { id: "block", kind: "house", use: "house", unitSites: [], plan: { floors }, frame, x: 8, z: 4.5,
    shell: { width: 16, depth: 9, base: 0, height: 6.2, first: 0, end: 0 } };
  return { frame, place, floor: (index: number) => footprintFloor(place, index) };
}

test("each storey's flights rise exactly one storey in equal risers a person can climb", () => {
  for (const k of [.3, .42, .6]) for (const storeys of [1.2, 1.45, 1.81]) {
    const f = flightsFor(storeys, 1.5 * k, 2.85 * k, k);
    assert.ok(Math.abs(2 * f.risers * f.riser * k - storeys) < 1e-9, `${k} ${storeys}: risers sum to the storey`);
    assert.ok(f.riser <= .19 + 1e-9 && f.riser >= .12, `${k} ${storeys}: riser ${f.riser.toFixed(3)}`);
    // A building furnished small (k .3) under a tall ground floor gets a steep stair, never a ladder.
    assert.ok(f.going >= .13 && f.going <= .27, `${k} ${storeys}: going ${f.going.toFixed(3)}`);
    if (k >= .42 && storeys <= 1.45) assert.ok(f.going >= .2, `${k} ${storeys}: a storey at the street's scale climbs gently`);
  }
  const { frame, floor } = block();
  for (let i = 0; i + 1 < frame.levels.length - 1; i++) {
    const path = floor(i).stairs?.path ?? [], storey = (frame.levels[i + 1] ?? 0) - (frame.levels[i] ?? 0);
    assert.ok(path.length, `floor ${i} has flights up`);
    assert.ok(Math.abs((path.at(-1)?.at[1] ?? 0) - (floor(i).base + storey)) < 1e-9, `floor ${i}: the flights end on the floor above`);
  }
});

test("a climber's feet land on the treads, from the street to the top floor", () => {
  const { frame, place, floor } = block(), top = frame.levels.length - 2;
  const router = indoorWalk({ id: place.id, entrance: toWorld(frame, [frame.layout.hallRun[0], 0, (frame.layout.hall[0] + frame.layout.hall[1]) / 2]) }, floor);
  const home = floor(top).passages[0]!;
  const route = router(undefined, { at: toWorld(frame, home.door), inside: { id: place.id, floor: top } });
  // The walk in the plan, about the frame's origin as the stairwell is laid out.
  const walk = [...Array(4000).keys()].map((n) => toPlan(frame, route(n / 3999).at)).map(([x, y, z]) => [x - frame.x, y, z - frame.z] as const);
  assert.equal(route(1).inside.floor, top, "the walk arrives on the top floor");
  let checked = 0;
  for (let i = 0; i < top; i++) {
    const here = floor(i), k = frame.layout.scale, run = frame.layout.hallRun[1] - frame.layout.stairX;
    const f = flightsFor((frame.levels[i + 1] ?? 0) - (frame.levels[i] ?? 0), frame.layout.hall[1] - frame.layout.hall[0], run, k);
    const site = { x: frame.layout.stairX, hall: frame.layout.hall, k, top: .145 * k };
    for (const tread of treadTops(site, f)) {
      // Where the walk crosses the tread's middle, in the plan: the climber stands on it.
      const mid = (tread.x[0] + tread.x[1]) / 2;
      const pose = walk.find(([x, y, z]) => Math.abs(x - mid) < f.going * k * .15 && Math.abs(z - tread.z) < f.width * k / 2
        && y > here.base - 1e-6 && y < here.base + f.rise * k + 1e-6);
      assert.ok(pose, `floor ${i}: the walk crosses the tread at ${mid.toFixed(2)}`);
      assert.ok(Math.abs(pose[1] - (here.base + tread.y)) < 1e-6, `floor ${i}: feet on the tread at ${tread.y.toFixed(3)}, not ${(pose[1] - here.base).toFixed(3)}`);
      checked++;
    }
  }
  assert.ok(checked > 20, `checked ${checked} treads`);
});

test("stepping keeps whole treads level and climbs each riser once", () => {
  for (let j = 0; j <= 9; j++) assert.equal(stepped(j), j);
  for (let q = 0; q < 9; q += .01) assert.ok(stepped(q + .01) >= stepped(q) - 1e-12 && stepped(q + .01) - stepped(q) <= .01 / .3 + 1e-9);
});
