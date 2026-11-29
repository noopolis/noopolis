import assert from "node:assert/strict";
import test from "node:test";
import { installRoadChanges, mergeRoadChanges } from "./street-road-changes.js";
import { mergeWorkspace } from "../app/shared-state.js";

const close = (section, tick = 1) => ({ tick, section, closed: true });

test("a live road edit replaces that boundary and preserves authored changes on later ticks", () => {
  const north = close("north"), south = close("south", 2);
  const reopening = { ...south, closed: false };
  const world = { navigation: { links: [[0, 1, "north"], [1, 2, "south"]], changes: [south, close("north", 3)] } };
  const notes = { warnings: [] };
  assert.equal(installRoadChanges(world, notes, [north, close("removed"), reopening]), true);
  assert.deepEqual(world.navigation.changes, [north, reopening, close("north", 3)]);
  assert.match(notes.warnings[0], /removed/);
  assert.deepEqual(mergeRoadChanges([], [north, { ...north, closed: false }, north]), [north]);
  assert.throws(() => mergeRoadChanges([], [{ ...north, closed: "false" }]), /open or closed/);
  assert.throws(() => mergeRoadChanges([], [{ ...north, unknown: 10 }]), /open or closed/);
});

test("two editor tabs can add different road changes to the same day", () => {
  const project = { id: "town" }, base = { active: "town", societies: [project] };
  const edit = changes => ({ ...base, societies: [{ ...project, liveSession: { roadChanges: changes } }] });
  const first = close("high"), second = close("low");
  const merged = mergeWorkspace(base, edit([first]), edit([second]));
  assert.deepEqual(merged.societies[0].liveSession.roadChanges, [first, second]);
  const reopen = { ...first, closed: false };
  const next = mergeWorkspace(merged, edit([reopen, second]), edit([first, second, close("bridge", 5)]));
  assert.deepEqual(next.societies[0].liveSession.roadChanges, [reopen, second, close("bridge", 5)]);
});
