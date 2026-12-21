import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";
import { fixtureContact } from "./interior-kit.ts";
import { fixturesInUse, hiddenFixturePart } from "./kit-use.ts";
import { furnishPlanRoom } from "./plan-furnish.ts";
import type { InteriorPlace, PlanRoom } from "./interior-types.ts";

const place: InteriorPlace = { id: "home", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
const kitchen: PlanRoom = { type: "kitchen", name: "Kitchen", people: [] };

function furnished() {
  const m = citySolids();
  const room = furnishPlanRoom(m, place, kitchen, { index: 0, i: 0, width: 3.6, depth: 4.2, front: 1.5, walk: { door: [0, 2.1], apron: .9 } });
  return { m, room };
}

test("a cook standing at the stove's spot sets it going; walking past or standing elsewhere does not", () => {
  const { m, room } = furnished(), stove = m.fixtures.find((f) => f.name === "cooker-60")!, fridge = m.fixtures.find((f) => f.name === "fridge")!;
  const cook = room.homePlaces?.find((p) => p.use === "stove"), cold = room.homePlaces?.find((p) => p.use === "fridge");
  assert.ok(cook && cold, "the kitchen has a place at the stove and one at the fridge");
  const spot = fixtureContact("cooker-60", "use", [stove.at[0] ?? 0, stove.at[1] ?? 0, stove.at[2] ?? 0], stove.heading, stove.scale)!;
  assert.ok(Math.hypot(cook.at[0] - spot[0], cook.at[2] - spot[2]) < 1e-9, "the cook's place is the stove's spot");
  assert.deepEqual([...fixturesInUse(m.fixtures, [{ at: cook.at, walking: false }])], [stove.id]);
  assert.deepEqual([...fixturesInUse(m.fixtures, [{ at: cold.at, walking: false }])], [fridge.id]);
  assert.equal(fixturesInUse(m.fixtures, [{ at: cook.at, walking: true }]).size, 0, "walking past");
  assert.equal(fixturesInUse(m.fixtures, [{ at: [cook.at[0], cook.at[1], cook.at[2] + 1.2], walking: false }]).size, 0, "a step away");
});

test("each moving part shows only in its own state", () => {
  const used = new Set(["0.1:kit/stove/2"]);
  assert.equal(hiddenFixturePart("0.1:kit/stove/2/on", used), false);
  assert.equal(hiddenFixturePart("0.1:kit/stove/2/off", used), true);
  assert.equal(hiddenFixturePart("0.1:kit/fridge/on", used), true);
  assert.equal(hiddenFixturePart("0.1:kit/fridge/off", used), false);
  assert.equal(hiddenFixturePart("robot-7", used), undefined);
});
