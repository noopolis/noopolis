// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalWard, registryTemplate, blankProject, projectFromTemplate, captureTemplate, placeTemplate } from "../../../simulation/catalog/index.ts";
import { hasCity } from "@noopolis/model";
import { cityLayout, floorPlan } from "./city-layout.ts";
import { streetMesh } from "../../engines/street/three/city-blocks.ts";
import { interiorMesh } from "../three/city-interiors.ts";
import { sceneCamera as cityCamera } from "../layout/scene-camera.ts";
import { placeAt } from "../view/scene-picking.ts";
import { projectFiles } from "../../../simulation/export/index.ts";
import { dropNode, teamFields, validateSociety } from "@noopolis/model";

test("a home and school share the actual resident, including designs saved before household roles", () => {
  const s = canalWard(1),
    [parent, child] = s.people;
  for (const p of s.people) delete p.householdRole;
  for (const t of s.teams) delete t.cityDistrict;
  const c = cityLayout(s),
    house = c.places.get("home-alder"),
    school = c.places.get("lockside-school");
  assert.equal(c.blocks.length, 1);
  assert.deepEqual(house.members, [parent, child]);
  assert.equal(school.members[0], child);
  assert.equal(house.plan.rooms.filter((r) => r.name === "Child’s room").length, 1);
  assert.equal(house.plan.bedrooms, 2);
  assert.equal(house.plan.rooms.filter((r) => r.type === "bath").length, 1);
  const pupilOutsideWard = { ...child, id: "adult-student", householdRole: "adult" };
  assert.equal(
    floorPlan({ kind: "house", members: [pupilOutsideWard] }, []).rooms.some((r) => r.name === "Child’s room"),
    false,
  );
  const empty = floorPlan({ kind: "house", members: [] }, []);
  assert.equal(empty.bedrooms, 0);
});

test("the full city maps 60 actual buildings, including five distinct public workplaces", () => {
  const s = canalWard(),
    c = cityLayout(s);
  assert.equal(c.districts.size, 5);
  assert.equal(c.places.size, 60);
  assert.equal(new Set([...c.places.values()].map((p) => p.x + "/" + p.z)).size, 60);
  assert.deepEqual(
    new Set([...c.places.values()].filter((p) => p.kind === "office").map((p) => p.use)),
    new Set(["market", "press", "library", "workshop", "depot"]),
  );
  for (const d of c.districts.values()) {
    assert.equal(d.places.filter((p) => p.kind === "house").length, 10);
    assert.equal(d.places.filter((p) => p.kind === "school").length, 1);
    assert.equal(d.places.filter((p) => p.kind === "office").length, 1);
  }
  const office = c.places.get("lockside-works");
  assert.deepEqual(
    office.plan.floors.map((rooms) => rooms.flatMap((r) => r.people).length),
    [12, 10],
  );
  assert.equal(new Set(office.plan.floors.flat(2).flatMap((r) => r.people)).size, 22);
  const extra = { ...teamFields("editors", "Editors", office.id), groupType: "Team" };
  s.teams.push(extra);
  const person = office.members[0];
  person.teamIds.push(extra.id);
  assert.equal(cityLayout(s).places.get(office.id).members.length, 22);
  person.teamIds = person.teamIds.filter((id) => id !== office.id);
  assert.ok(cityLayout(s).places.get(office.id).members.includes(person));
  const withoutDistrict = { ...s, teams: s.teams.map((g) => Object.fromEntries(Object.entries(g).filter(([key]) => key !== "cityDistrict"))) };
  assert.equal(cityLayout(withoutDistrict).places.get("lockside-works").district, "lockside");
});

test("reusable families carry room assignments, and location references stay in their own copy", () => {
  const s = blankProject("New town"),
    t = registryTemplate("team/lumen-household");
  const roots = [placeTemplate(s, t), placeTemplate(s, t)],
    c = cityLayout(s);
  for (const root of roots) {
    const home = c.places.get(root);
    assert.equal(home.plan.bedrooms, 3);
    assert.deepEqual(
      home.plan.rooms.filter((r) => r.type === "bedroom").map((r) => r.people.length),
      [2, 1, 1],
    );
  }
  assert.notEqual(c.places.get(roots[0]).members[0].id, c.places.get(roots[1]).members[0].id);
  const solo = projectFromTemplate(t);
  assert.ok(hasCity(solo));
  const roomsBefore = cityLayout(solo).places.get(solo.rootGroupId).plan.bedrooms;
  solo.relations = solo.relations.filter((r) => r.type !== "Is partnered with");
  assert.equal(cityLayout(solo).places.get(solo.rootGroupId).plan.bedrooms, roomsBefore + 1);
  const native = projectFiles(solo);
  for (const [name, content] of Object.entries(native))
    if (name.endsWith("Spawnfile")) assert.doesNotMatch(content, /householdRole|cityDistrict|buildingUse|bedroom/);
  const ward = canalWard(1);
  const nested = placeTemplate(s, captureTemplate(ward, ward));
  const inserted = s.teams.find((g) => g.name === "The Canal Ledger");
  const location = s.teams.find((g) => g.id === inserted.cityDistrict);
  assert.equal(location.name, "Lockside");
  assert.equal(location.parentId, nested);
  assert.equal(captureTemplate(s, inserted).teams[0].cityDistrict, undefined);
  dropNode(s, location);
  validateSociety(s);
  assert.equal(inserted.cityDistrict, undefined);
});

test("visible roofs and desks can be picked in orthographic city and floor projection", () => {
  const c = cityLayout(canalWard(3)),
    mesh = streetMesh(c);
  const cam = { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const building = c.places.get("home-alder");
  for (const plan of [false, true]) {
    const camera = cityCamera(c.bounds, 5.1, cam, 960, 640, plan),
      roof = camera.project(building.anchor);
    assert.equal(placeAt(mesh, camera, roof.x, roof.y), building.id);
  }
  const office = c.places.get("lockside-works"),
    inside = interiorMesh(office, 0);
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
  s.teams.find((g) => g.id === id).cityDistrict = "terrace";
  s.teams.push(
    { ...teamFields("studio", "Studio", "terrace"), groupType: "Team" },
    teamFields("audio", "Audio", "studio"),
  );
  s.people[0].teamIds.push("audio");
  const c = cityLayout(s);
  assert.deepEqual([...c.districts.keys()], ["terrace"]);
  assert.equal(c.places.get("studio").members[0], s.people[0]);
  assert.equal(c.places.has("audio"), false);
});
