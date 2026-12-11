import assert from "node:assert/strict";
import { test } from "vitest";
import { livesAt, portraitOf, validateSociety, worksAt } from "@noopolis/model";
import { gridSociety } from "../../simulation/cities/index.ts";
import { dropGroup, joinGroup, MAX_PEOPLE, resizeGroup, retypeGroup, startGroup, startingCount } from "./group-draft.ts";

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

test("someone already here joins a new club and keeps their home; cancelling leaves them as they were", () => {
  const s = gridSociety(6), before = structuredClone(s);
  const resident = s.people.find((p) => p.teamIds.some((id) => id !== s.rootGroupId));
  assert.ok(resident);
  const homes = [...resident.teamIds];
  const { team, draft } = startGroup(s, { parent: null, type: "Circle", back });
  joinGroup(s, resident, team.id);
  assert.deepEqual(resident.teamIds, [...homes.filter((id) => id !== s.rootGroupId), team.id]);
  validateSociety(s);
  dropGroup(s, draft);
  assert.deepEqual(s, before);
});

test("a new home takes in people with none, and a department starts empty for its organization's people", () => {
  const s = gridSociety(6);
  const { team: shop } = startGroup(s, { parent: null, type: "Organization", back });
  const staff = s.people.filter((p) => p.teamIds.includes(shop.id));
  // A machine at work, such as an espresso robot, is not taken home.
  const robot = staff[0]!;
  robot.senses = { body: "robot" };
  const { team: home, draft } = startGroup(s, { parent: null, type: "Household", back });
  const living = s.people.filter((p) => p.teamIds.includes(home.id));
  assert.deepEqual([draft.people.length, living.length], [0, 2], "no one new: two of the staff move in");
  assert.ok(living.every((p) => staff.includes(p) && p.teamIds.includes(shop.id)), "they keep their work");
  assert.ok(!living.includes(robot), "the robot stays at work");
  assert.match(home.name, / family/);
  const { team: unit, draft: department } = startGroup(s, { parent: shop.id, back });
  assert.deepEqual([unit.groupType, department.people.length], ["Team", 0]);
  validateSociety(s);
});

test("someone already here who joins a new workplace works there from then on; cancelling puts them back", () => {
  const s = gridSociety(6);
  const { team: bakery } = startGroup(s, { parent: null, type: "Organization", back });
  const { team: home } = startGroup(s, { parent: null, type: "Household", back });
  const parent = s.people.find((p) => p.teamIds.includes(home.id) && p.householdRole !== "child")!;
  parent.work = bakery.id;
  const before = structuredClone(s);
  const { team: office, draft } = startGroup(s, { parent: null, type: "Organization", back });
  const moved = joinGroup(s, parent, office.id);
  if (moved) draft.moved = [moved];
  assert.equal(worksAt(s, parent)?.id, office.id, "they work at the office now, not the bakery");
  assert.equal(livesAt(s, parent)?.id, home.id, "and still live at home");
  dropGroup(s, draft);
  assert.deepEqual(s, before, "cancelling the office puts them back at the bakery");
});

test("someone who joins another home lives there; a child joining a workplace keeps its school", () => {
  const s = gridSociety(6);
  const { team: first } = startGroup(s, { parent: null, type: "Household", back });
  const { team: second } = startGroup(s, { parent: null, type: "Household", back });
  const mover = s.people.find((p) => p.teamIds.includes(first.id))!;
  joinGroup(s, mover, second.id);
  assert.equal(livesAt(s, mover)?.id, second.id);
  const { team: school } = startGroup(s, { parent: null, type: "Organization", back });
  school.mapSymbol = "school";
  const { team: shop } = startGroup(s, { parent: null, type: "Organization", back });
  const child = { ...mover, id: "kid", name: "Kid", householdRole: "child" as const, teamIds: [first.id], work: school.id };
  s.people.push(child);
  assert.equal(joinGroup(s, child, shop.id), undefined);
  assert.equal(worksAt(s, child)?.id, school.id);
});

test("a new simulation's people get faces of their own, not initials", () => {
  const s = gridSociety(6);
  const { draft } = startGroup(s, { parent: null, back });
  const faces = draft.people.map((id) => portraitOf(s.people.find((p) => p.id === id) ?? { id, name: id }));
  assert.ok(faces.length && faces.every((face) => face >= 0), "a photo portrait, not initials (-1)");
});
