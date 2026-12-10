import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { gridSociety } from "../../simulation/cities/index.ts";
import { dropGroup, MAX_PEOPLE, resizeGroup, retypeGroup, startGroup, startingCount } from "./group-draft.ts";

const back = { selected: null, tab: "about" as const };

test("a new group goes into the project at once with its people, and cancelling takes all of it out again", () => {
  const s = gridSociety(6), before = structuredClone(s);
  const { team, draft } = startGroup(s, { parent: null, back });
  assert.ok(s.teams.includes(team));
  assert.equal(draft.people.length, startingCount[team.groupType ?? ""]);
  assert.ok(draft.people.every((id) => s.people.find((p) => p.id === id)?.teamIds.includes(team.id)));
  validateSociety(s);
  dropGroup(s, draft);
  assert.deepEqual(s, before);
});

test("a new type renames an untouched group and keeps a name the user typed", () => {
  const s = gridSociety(6);
  const { team, draft } = startGroup(s, { parent: null, back });
  retypeGroup(s, draft, "Organization");
  assert.equal(team.groupType, "Organization");
  assert.equal(draft.people.length, startingCount.Organization, "an untouched head count follows the type");
  const staff = draft.people.map((id) => s.people.find((p) => p.id === id));
  assert.equal(new Set(staff.map((p) => p?.name.split(" ")[0])).size, staff.length, "no first name twice");
  assert.equal(new Set(staff.map((p) => p?.role)).size, staff.length, "each has a role of their own");
  assert.equal(s.people.filter((p) => p.teamIds.includes(team.id)).length, draft.people.length, "the old people are gone");
  team.name = "Night Bakers";
  draft.named = true;
  retypeGroup(s, draft, "Circle");
  assert.equal(team.name, "Night Bakers");
  validateSociety(s);
});

test("the head count stays within bounds and keeps the first people", () => {
  const s = gridSociety(6);
  const { draft } = startGroup(s, { parent: null, back });
  const first = draft.people[0];
  resizeGroup(s, draft, 5);
  assert.equal(draft.people.length, 5);
  resizeGroup(s, draft, 40);
  assert.equal(draft.people.length, MAX_PEOPLE);
  resizeGroup(s, draft, 1);
  assert.deepEqual(draft.people, [first]);
  assert.equal(new Set(s.people.map((p) => p.id)).size, s.people.length);
  validateSociety(s);
});
