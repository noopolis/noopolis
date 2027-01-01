// A page keeps the layout its worker works out: the parts it posts, cloned as a message would be, must give the page
// the very layout, floors and session that laying the world out in place gives.
import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { adoptMapLayoutPart, cityMapLaidOut, cityMapLayout, cityMapLayoutParts } from "./city-map-layout.ts";

const floorsOf = (project: ReturnType<typeof validateSociety>) => cityMapLayout(project).placed.map(({ site, footprint }) =>
  [site.place.id, footprint?.frame.layout, footprint?.frame.levels, footprint?.floors().map((rooms) => rooms.map((room) => room.name))]);

test("a layout adopted from a worker's parts is the one laid out in place, floors and session alike", { timeout: 60000 }, () => {
  const project = validateSociety(amsterdamSociety()), other = { ...project, name: project.name + " elsewhere" };
  const inPlace = prepareSession(project), floors = floorsOf(project);
  const parts = structuredClone([...cityMapLayoutParts(project)]);
  assert.deepEqual(parts.map((part) => Object.keys(part)), [["design", "layout"], ["design", "floors"]]);
  cityMapLayout(other);
  assert.equal(cityMapLaidOut(project), false);
  for (const part of parts) adoptMapLayoutPart(project, part);
  assert.equal(cityMapLaidOut(project), true);
  assert.deepEqual(floorsOf(project), floors);
  const adopted = prepareSession(project);
  assert.equal(adopted.error, undefined);
  assert.equal(adopted.key, inPlace.key);

  // The page takes the worker's floors instead of planning them again.
  const [layout, planned] = structuredClone(parts);
  assert.ok(layout && planned && "floors" in planned);
  const [id, plan] = Object.entries(planned.floors)[0]!;
  plan.levels = plan.levels.map((level) => level + 1);
  cityMapLayout(other);
  adoptMapLayoutPart(project, layout);
  adoptMapLayoutPart(project, planned);
  const footprint = cityMapLayout(project).placed.find(({ site }) => site.place.id === id)?.footprint;
  assert.deepEqual(footprint?.frame.levels, plan.levels);
});

test("a design edited while the worker is at it takes nothing of the older plan: a new home gets its place, and no room is missing", { timeout: 60000 }, () => {
  const project = validateSociety(amsterdamSociety()), homes = project.teams.filter((team) => team.groupType === "Household"), home = homes[0];
  assert.ok(home);
  const live = (id: string) => project.people.filter((person) => person.teamIds.includes(id));
  const family = homes.find((team) => live(team.id).length > 2), guest = project.people.find((person) => !person.teamIds.includes(home.id));
  assert.ok(family && guest);
  const older = structuredClone([...cityMapLayoutParts(project)]);
  // Edited in place, as the builder does: a home comes with four people, and a family's home keeps one.
  project.teams.push({ ...home, id: "home-added", name: "Canal house" });
  project.people.push(...[1, 2, 3, 4].map((n) => ({ ...structuredClone(guest), id: "new-" + n, name: "New " + n, teamIds: ["home-added"] })));
  for (const person of live(family.id).slice(1)) person.teamIds = person.teamIds.filter((id) => id !== family.id);
  for (const part of older) adoptMapLayoutPart(project, part);
  const { placed } = cityMapLayout(project), rooms = (id: string) => placed.find(({ site }) => site.place.id === id)?.footprint?.floors().flat() ?? [];
  assert.deepEqual(placed.filter(({ footprint }) => footprint?.floors().flat().includes(undefined as never)).map(({ site }) => site.place.id), [], "places with a missing room");
  assert.equal(new Set(rooms("home-added").flatMap((room) => room.people.map((person) => person.id))).size, 4, "a bed for each who moved in");
});
