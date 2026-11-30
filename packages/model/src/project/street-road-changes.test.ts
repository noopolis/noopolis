import assert from "node:assert/strict";
import { test } from "vitest";
import type { RoadChange } from "./schema.ts";
import type { SimWorld } from "./simfile.ts";
import { installRoadChanges, mergeRoadChanges } from "./street-road-changes.ts";

const close = (section: string, tick = 1): RoadChange => ({ tick, section, closed: true });

test("a live road edit replaces that boundary and preserves authored changes on later ticks", () => {
  const north = close("north"), south = close("south", 2);
  const reopening = { ...south, closed: false };
  const world: SimWorld = { clock: {}, navigation: { links: [[0, 1, "north"], [1, 2, "south"]], changes: [south, close("north", 3)] } };
  const notes: { warnings: string[] } = { warnings: [] };
  assert.equal(installRoadChanges(world, notes, [north, close("removed"), reopening]), true);
  assert.deepEqual(world.navigation?.changes, [north, reopening, close("north", 3)]);
  assert.match(notes.warnings[0] ?? "", /removed/);
  assert.deepEqual(mergeRoadChanges([], [north, { ...north, closed: false }, north]), [north]);
  assert.throws(() => mergeRoadChanges([], [{ ...north, closed: "false" }]), /open or closed/);
  assert.throws(() => mergeRoadChanges([], [{ ...north, unknown: 10 }]), /open or closed/);
});
