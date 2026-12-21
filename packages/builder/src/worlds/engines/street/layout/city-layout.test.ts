import assert from "node:assert/strict";
import { test } from "vitest";
import {
  registryTemplate, blankProject, projectFromTemplate, captureTemplate, placeTemplate,
} from "../../../../simulation/catalog/index.ts";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { hasCity } from "@noopolis/model";
import { cityLayout, floorPlan, interiorMesh, sceneCamera as cityCamera } from "../../../shared/layout/index.ts";
import { streetMesh } from "./city-blocks.ts";
import { placeAt } from "../../../shared/view/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { dropNode, teamFields, validateSociety } from "@noopolis/model";
import type { Team } from "@noopolis/model";
import type { CameraPose, Point, CityPlace, FloorPlan, InteriorPlace } from "../../../shared/layout/index.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";

// Houses and workplaces carry a floor plan; the place's plan type is the union with the building layout.
const plan = (place: CityPlace): FloorPlan => place.plan as FloorPlan;

test("a home and school share the actual resident, including designs saved before household roles", () => {
  const s = gridSociety(3),
    homeTeam = must(s.teams.find((t) => t.id === "home-1")),
    homeMembers = s.people.filter((p) => p.teamIds.includes(homeTeam.id)),
    child = must(homeMembers.find((p) => p.householdRole === "child"));
  for (const p of s.people) delete p.householdRole;
  child.role = "Student";
  for (const t of s.teams) delete t.cityDistrict;
  const c = cityLayout(s),
    house = must(c.places.get("home-1")),
    school = must(c.places.get("north-school"));
  assert.ok(c.blocks.length >= 1);
  assert.deepEqual(house.members, homeMembers);
  assert.ok(school.members.includes(child));
  assert.equal(plan(house).rooms.filter((r) => r.name === "Child’s room").length, 1);
  assert.equal(plan(house).bedrooms, 2);
  assert.equal(plan(house).rooms.filter((r) => r.type === "bath").length, 1);
  const pupilOutside = { ...child, id: "adult-student", householdRole: "adult" };
  assert.equal(
    floorPlan({ kind: "house", members: [pupilOutside] }, []).rooms.some((r) => r.name === "Child’s room"),
    false,
  );
  const empty = floorPlan({ kind: "house", members: [] }, []);
  assert.equal(empty.bedrooms, 0);
});

test("the full neutral grid maps every building and distinct public workplace across four quarters", () => {
  const s = gridSociety(20),
    c = cityLayout(s);
  assert.equal(c.districts.size, 4);
  const expectedBuildings = 20 + s.teams.filter((t) => t.groupType === "Organization").length + (s.outdoorPlaces?.length ?? 0);
  assert.equal(c.places.size, expectedBuildings);
  assert.equal(new Set([...c.places.values()].map((p) => p.x + "/" + p.z)).size, expectedBuildings);
  const uses = new Set([...c.places.values()].filter((p) => p.kind === "office").map((p) => p.use));
  for (const use of ["market", "press", "library", "workshop", "depot"]) assert.ok(uses.has(use), "includes " + use);
  for (const d of c.districts.values()) {
    assert.equal(d.places.filter((p) => p.kind === "house").length, 5);
    assert.ok(d.places.filter((p) => p.kind === "office").length >= 1);
  }
  const office = must(c.places.get("south-library"));
  const initialCount = office.members.length;
  assert.equal(new Set(office.plan.floors.flat(2).flatMap((r) => r.people)).size, initialCount);
  const extra = { ...teamFields("editors", "Editors", office.id), groupType: "Team" };
  s.teams.push(extra);
  const person = must(office.members[0]);
  person.teamIds.push(extra.id);
  assert.equal(must(cityLayout(s).places.get(office.id)).members.length, initialCount);
  person.teamIds = person.teamIds.filter((id) => id !== office.id);
  assert.ok(must(cityLayout(s).places.get(office.id)).members.includes(person));
  const withoutDistrict = { ...s, teams: s.teams.map((g) => Object.fromEntries(Object.entries(g).filter(([key]) => key !== "cityDistrict")) as Team) };
  assert.equal(must(cityLayout(withoutDistrict).places.get("south-library")).district, "south");
});

test("reusable families carry room assignments, and location references stay in their own copy", () => {
  const s = blankProject("New town"),
    t = registryTemplate("team/lumen-household");
  const roots = [placeTemplate(s, t), placeTemplate(s, t)],
    c = cityLayout(s);
  for (const root of roots) {
    const home = must(c.places.get(root));
    assert.equal(plan(home).bedrooms, 3);
    assert.deepEqual(
      plan(home).rooms.filter((r) => r.type === "bedroom").map((r) => r.people.length),
      [2, 1, 1],
    );
  }
  assert.notEqual(must(must(c.places.get(must(roots[0]))).members[0]).id, must(must(c.places.get(must(roots[1]))).members[0]).id);
  const solo = projectFromTemplate(t);
  assert.ok(hasCity(solo));
  const roomsBefore = plan(must(cityLayout(solo).places.get(must(solo.rootGroupId)))).bedrooms;
  solo.relations = solo.relations.filter((r) => r.type !== "Is partnered with");
  assert.equal(plan(must(cityLayout(solo).places.get(must(solo.rootGroupId)))).bedrooms, roomsBefore + 1);
  const native = projectFiles(solo);
  for (const [name, content] of Object.entries(native)) {
    if (!name.endsWith("Spawnfile")) continue;
    assert.equal(typeof content, "string");
    assert.doesNotMatch(content as string, /householdRole|cityDistrict|buildingUse|bedroom/);
  }
  const slice = gridSociety(1);
  const nested = placeTemplate(s, captureTemplate(slice, slice));
  const inserted = must(s.teams.find((g) => g.name === "North Printshop"));
  const location = must(s.teams.find((g) => g.id === inserted.cityDistrict));
  assert.equal(location.name, "North");
  assert.equal(location.parentId, nested);
  assert.equal(must(captureTemplate(s, inserted).teams[0]).cityDistrict, undefined);
  dropNode(s, location);
  validateSociety(s);
  assert.equal(inserted.cityDistrict, undefined);
});

test("visible roofs and desks can be picked in orthographic city and floor projection", () => {
  const c = cityLayout(gridSociety(3)),
    mesh = streetMesh(c);
  const cam: CameraPose = { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const building = must(c.places.get("home-1")) as CityPlace & { anchor: Point };
  for (const plan of [false, true]) {
    const camera = cityCamera(c.bounds, 5.1, cam, 960, 640, plan),
      roof = camera.project(building.anchor);
    assert.equal(placeAt(mesh, camera, roof.x, roof.y), building.id);
  }
  const office = must(c.places.get("north-press")),
    inside = interiorMesh(office as unknown as InteriorPlace, 0);
  const camera = cityCamera(inside.bounds, inside.height, cam, 960, 640, true);
  for (const { p, x, z } of inside.seats) {
    const spot = camera.project([x, 1, z]);
    assert.equal(placeAt(inside.mesh, camera, spot.x, spot.y), p.id);
  }
});

test("independent teams get a workplace, and moving a house leaves no empty district label", () => {
  const s = blankProject("New city");
  const areas = ["willow", "terrace"].map((id) => ({ ...teamFields(id, id), groupType: "Circle" }));
  s.teams.push(...areas);
  const id = placeTemplate(s, registryTemplate("team/quill-household"), "willow");
  must(s.teams.find((g) => g.id === id)).cityDistrict = "terrace";
  s.teams.push(
    { ...teamFields("studio", "Studio", "terrace"), groupType: "Team" },
    teamFields("audio", "Audio", "studio"),
  );
  must(s.people[0]).teamIds.push("audio");
  const c = cityLayout(s);
  assert.deepEqual([...c.districts.keys()], ["terrace"]);
  assert.equal(must(c.places.get("studio")).members[0], s.people[0]);
  assert.equal(c.places.has("audio"), false);
});

test("a team of two or more inside a workplace gets a room named after it, and the rest share the offices", () => {
  const s = blankProject("New city");
  s.teams.push(
    { ...teamFields("terrace", "terrace"), groupType: "Circle" },
    { ...teamFields("studio", "Studio", "terrace"), groupType: "Team" },
    teamFields("audio", "Audio", "studio"),
    teamFields("video", "Video", "studio"),
  );
  placeTemplate(s, registryTemplate("team/quill-household"), "terrace");
  const base = must(s.people[0]);
  for (const [id, team] of [["a1", "audio"], ["a2", "audio"], ["v1", "video"], ["s1", "studio"]] as const)
    s.people.push({ ...base, id, name: id, teamIds: [team] });
  const studio = plan(must(cityLayout(s).places.get("studio")));
  const rooms = studio.floors.flat().filter((room) => room.people.length).map((room) => [room.name, room.people.map((p) => p.id)]);
  assert.deepEqual(rooms, [["Audio", ["a1", "a2"]], ["Office 1", ["v1", "s1"]]]);
});
