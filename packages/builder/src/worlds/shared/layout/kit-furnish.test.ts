import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, type CitySolids } from "./city-solids.ts";
import { kitchen } from "./city-interiors.ts";
import { APRON, FRONT } from "./footprint-cells.ts";
import { fixtureFootprint, fixtureSheet, withStandIns, type FixtureName } from "./interior-kit.ts";
import { kitchenRun, fridge } from "./kitchen-detail.ts";
import { FLOOR } from "./furniture.ts";
import type { InteriorPlace, PlanRoom } from "./interior-types.ts";
import { kitchenWork, runModules } from "./kit-furnish.ts";
import { MODEL_PER_METRE } from "./vehicle-sizes.ts";
import type { HomePlace } from "./home-place.ts";
import { furnishPlanRoom } from "./plan-furnish.ts";

const place: InteriorPlace = { id: "home", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
// A city that keeps a bidet, a gas water heater and a tiled stove.
const finished: InteriorPlace = { ...place, finish: { bidet: true, calefon: true, stove: "#e9e1cc" } };
const WIDTHS = [2.2, 2.6, 3, 3.6, 4.5, 5.5, 7], DEPTHS = [3.4, 4.2, 5.5];
const KITCHENS: PlanRoom[] = [
  { type: "kitchen", name: "Kitchen", people: [] },
  ...["diner", "souterrain", "galley"].map((set): PlanRoom => ({ type: "kitchen", name: "Kitchen", set, people: [] })),
];
const ROOMS: PlanRoom[] = [...KITCHENS, ...["bath", "bedroom", "living", "wc"].map((type): PlanRoom => ({ type, name: type, people: [] })),
  { type: "bath", name: "Shower room", closet: true, people: [] }];

// Every room of each kind at every size, with its door at either end of the door side or in its middle.
function* furnished(rooms: readonly PlanRoom[]): Generator<{ m: CitySolids; w: number; d: number; doorX: number; label: string; stands: number[][]; places: HomePlace[] }> {
  for (const home of [place, finished]) for (const room of rooms) for (const w of WIDTHS) for (const d of DEPTHS) for (const doorX of [-w / 2 + .6, 0, w / 2 - .6]) {
    const m = citySolids(), walk = { door: [doorX, d / 2] as [number, number], apron: APRON };
    const result = furnishPlanRoom(m, home, room, { index: 0, i: 0, width: w, depth: d, front: FRONT, walk });
    const places = result.homePlaces ?? [], stands = places.filter((p) => p.posture !== "seated").map((p) => [p.at[0], p.at[2]]);
    yield { m, w, d, doorX, label: `${home.finish ? "city " : ""}${room.set ?? room.type} ${w}x${d} door ${doorX.toFixed(1)}`, stands, places };
  }
}

test("every kitchen has a fridge, a sink and a stove, at every size and door", () => {
  const needs: FixtureName[] = ["fridge", "sink-60", "cooker-60"];
  for (const { m, label } of furnished(KITCHENS))
    for (const need of needs) assert.ok(m.fixtures.some((f) => f.name === need), `${label} has a ${need}`);
  const grid = citySolids();
  kitchen(grid, 0, 0);
  for (const need of needs) assert.ok(grid.fixtures.some((f) => f.name === need), `the grid kitchen has a ${need}`);
});

test("every kitchen has one stove spot, posed for the cook and worked at, and at most one at the fridge", () => {
  const check = (places: readonly HomePlace[], label: string): void => {
    const stoves = places.filter((p) => p.use === "stove" || p.rest?.kind === "stove"), [stove] = stoves;
    assert.equal(stoves.length, 1, `${label} has one stove spot`);
    assert.equal(stove?.use, "stove", `${label}: the stove spot is worked at`);
    assert.equal(stove?.rest?.kind, "stove", `${label}: the stove spot poses the cook`);
    const topM = (stove?.rest?.top ?? 0) / MODEL_PER_METRE;
    assert.ok(topM > .7 && topM < 1 && (stove?.rest?.front ?? -1) >= 0, `${label}: the hob is before the cook (${topM.toFixed(2)} m)`);
    assert.ok(places.filter((p) => p.use === "fridge").length <= 1, `${label} has at most one fridge spot`);
  };
  for (const { places, label } of furnished(KITCHENS)) check(places, label);
  check(kitchenWork(citySolids(), (sink) => kitchen(sink, 0, 0)), "the grid kitchen");
});

test("a run with a sink and a hob always gives each its own module", () => {
  for (const length of [.9, 1.2, 1.8, 3]) for (const side of [-1, 1]) {
    const names = runModules({ length, sink: true, hob: true, side });
    assert.equal(names.filter((n) => n === "cooker-60").length, 1, `${length} ${side}`);
    assert.equal(names.filter((n) => n === "sink-60").length, 1, `${length} ${side}`);
  }
});

test("fixtures stand inside the room, clear of its door and of where people stand", () => {
  for (const { m, w, d, doorX, label, stands } of furnished(ROOMS)) {
    assert.ok(m.fixtures.length, `${label} has fixtures`);
    for (const f of m.fixtures) {
      // Moving parts swing; what stands is the fixture's body. Things on a worktop or a table are not in the way.
      // A screen on the wall (home-screen.ts) stands on nothing.
      if (["kettle", "plates", "table-lamp", "monitor", "hood-60", "wall-60"].includes(f.name)) continue;
      const [l, r, n, far] = fixtureFootprint(f.name as FixtureName, [f.at[0] ?? 0, f.at[1] ?? 0, f.at[2] ?? 0], f.heading, f.scale);
      const what = `${label}: ${f.name} [${[l, r, n, far].map((v) => v.toFixed(2))}]`;
      assert.ok(l >= -w / 2 - .01 && r <= w / 2 + .01 && n >= -d / 2 - .01 && far <= d / 2 + .01, `${what} inside the walls`);
      // The door's own clear zone: a door wide and the apron deep, inside the door.
      assert.ok(far <= d / 2 - APRON || r <= doorX - .45 || l >= doorX + .45, `${what} clear of the door`);
      if (fixtureSheet(f.name as FixtureName).decor) continue;
      for (const [x = 0, z = 0] of stands)
        assert.ok(!(x > l + .02 && x < r - .02 && z > n + .02 && z < far - .02), `${what} clear of the place at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    }
  }
});

test("procedural fallback kitchen counter and fridge match metric kit heights", () => {
  const m = citySolids();
  withStandIns(() => {
    kitchenRun(m, { x: 0, back: -2, length: 2.4, sink: true, hob: true, carcass: "#85a39a", worktop: "#eddfc5" });
    fridge(m, -1.6, -2, .7, 1.7, .7);
  });
  const counterTops = m.faces
    .filter((f) => f.points.every((p) => p[0]! > -1.25 && p[0]! < 1.25))
    .flatMap((f) => f.points.map((p) => (p[1]! - FLOOR) / MODEL_PER_METRE));
  assert.ok(counterTops.some((y) => y > .82 && y < .98), "fallback worktop near 0.90 m");
  const fridgeMax = Math.max(
    ...m.faces
      .filter((f) => f.points.every((p) => p[0]! < -1.2))
      .flatMap((f) => f.points.map((p) => (p[1]! - FLOOR) / MODEL_PER_METRE)),
  );
  assert.ok(fridgeMax >= 1.65 && fridgeMax <= 1.85, `fallback fridge height ${fridgeMax.toFixed(3)} m`);
});
