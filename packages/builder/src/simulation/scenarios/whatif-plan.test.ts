// What if plans on the café design: arm B's one change is made on a copy, the saved design stays as it is, and money
// moves only where Banking runs.
import assert from "node:assert/strict";
import { test } from "vitest";
import { removeBanking, validateSociety } from "@noopolis/model";
import { registryDocument, registryWorld } from "../catalog/index.ts";
import { branchDesign, branchRoads, movesMoney, placeStaff } from "../live/branch-plan.ts";

const cafe = (): ReturnType<typeof registryWorld> => registryWorld("society/scene-brewed-awakening");

test("an extra worker walks to the place and back the way they already walk, and joins its counter", () => {
  const before = cafe();
  const after = branchDesign(before, { kind: "staff", person: "dev-hayes", place: "brewed-awakening", start: "12:35", end: "15:30" });
  const trips = after.people.find((p) => p.id === "dev-hayes")?.trips ?? [];
  assert.deepEqual(trips.filter((t) => t.id.startsWith("what-if")).map((t) => [t.from, t.to, t.departure, t.minutes]),
    [["home-hayes", "brewed-awakening", "12:35", 4], ["brewed-awakening", "home-hayes", "15:30", 4]]);
  assert.ok(placeStaff(after, "brewed-awakening").has("dev-hayes"));
  assert.ok(!placeStaff(before, "brewed-awakening").has("dev-hayes"), "arm A's design is untouched");
  assert.equal(after.people.filter((p) => p.id !== "dev-hayes").every((p, i) => p === before.people.filter((q) => q.id !== "dev-hayes")[i]), true, "nobody else changes");
});

test("a street closes in the engine at the moment; the design stays the same", () => {
  const design = cafe(), change = { kind: "street" as const, section: "road/r/1", closed: true, label: "Road 1 closed" };
  assert.equal(branchDesign(design, change), design);
  assert.deepEqual(branchRoads(change, 40), [{ tick: 40, section: "road/r/1", closed: true }]);
});

test("money moves only with Banking: the café as the app opens it has it, the same design without it does not", () => {
  const app = validateSociety(registryDocument("society/scene-brewed-awakening"));
  assert.equal(movesMoney(app), true);
  removeBanking(app);
  assert.equal(movesMoney(app), false);
});
