import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { blankProject } from "../catalog/index.ts";
import { planWorldDraft, sizeWorldDraft, type WorldTotals } from "../world/world-builder.ts";
import { populationInfo } from "../world/world-population.ts";
import type { TransportPatch } from "../world/world-transport.ts";
import { at, find, must, tripsOf } from "../world/world-test-support.ts";

function apply(project: Society, totals: WorldTotals, transport: TransportPatch = {}) {
  return planWorldDraft(project, sizeWorldDraft(project, totals, populationInfo(project)), transport);
}

test("adding a house to a populated world keeps existing residents on actual home-to-work schedules", () => {
  const blank = blankProject("Towpath", "society", "metropolis");
  const first = apply(blank, { houses: 2, agents: 6 });
  const second = apply(first, { houses: 3 });
  assert.deepEqual(second.people.map(p => p.id), first.people.map(p => p.id));
  const relocated = second.people.filter((person, i) => person.teamIds[0] !== at(first.people, i).teamIds[0]);
  assert.ok(relocated.length);
  for (const person of relocated) {
    assert.equal(person.trips?.[0]?.from, person.teamIds[0]);
    assert.equal(at(tripsOf(person), -1).to, person.teamIds[0]);
  }
  assert.deepEqual(apply(second, { houses: 0, agents: 0 }).people, []);
});

test("choosing a travel mode preserves edited profiles and allows unedited generated residents to be removed", () => {
  const blank = blankProject("Footpaths", "society", "metropolis");
  const first = apply(blank, { houses: 2, agents: 6 });
  assert.ok(first.people.some(p => must(p.trips).some(t => t.mode === "Car")));
  at(first.people, 0).instructions = "Write the morning bulletin.";
  const onFoot = apply(first, {}, { modes: ["walk"] });
  assert.equal(populationInfo(onFoot).minAgents, 1);
  assert.ok(onFoot.people.every(p => must(p.trips).every(t => t.mode === "Walk")));
  const smaller = apply(onFoot, { agents: 1, houses: 1 });
  assert.equal(at(smaller.people, 0).instructions, at(first.people, 0).instructions);
  assert.deepEqual(tripsOf(find(first.people, p => tripsOf(p)[0].mode === "Car")).map(t => t.mode), ["Car", "Car"]);
});
