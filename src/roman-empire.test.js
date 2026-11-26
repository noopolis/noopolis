import assert from "node:assert/strict";
import test from "node:test";
import { cityCamera, placeAt } from "./city-painter.js";
import { emptySociety, teamFields } from "./model.js";
import { romanCoast } from "./roman-empire-landscape.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { romanEmpireScene, romanScope } from "./roman-empire-scene.js";
import { validateSociety } from "./validation.js";

test("Roman Empire is a valid editable society with real nested cities, families and workplaces", () => {
  const project = romanEmpire();
  validateSociety(project);
  assert.deepEqual(project, romanEmpire());
  assert.equal(project.sceneRenderer, "roman-empire");
  assert.equal(project.cityArchitecture, "roman");
  for (const id of ["rome", "ostia", "pompeii"]) {
    const city = project.teams.find(group => group.id === id);
    assert.equal(city.sceneRenderer, "metropolis");
    assert.equal(city.cityArchitecture, undefined);
    const children = project.teams.filter(group => group.parentId === city.id);
    assert.deepEqual(children.map(group => group.groupType), ["Household", "Organization"]);
    assert.ok(project.people.some(person => children.every(group => person.teamIds.includes(group.id))));
  }
});

test("the capital is inland, the port touches the coast, and region picks map to real group IDs", () => {
  const project = romanEmpire(), scene = romanEmpireScene(project);
  const capital = scene.places.get("rome"), port = scene.places.get("ostia");
  assert.equal(capital.type, "capital");
  assert.equal(port.type, "port");
  assert.ok(capital.x - romanCoast(capital.z) > 20);
  assert.ok(scene.mesh.owners.get(port.id).min[0] < romanCoast(port.z));
  const camera = cityCamera(scene.bounds, scene.height,
    { yaw: -.24, tilt: .87, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1000, 680);
  const point = camera.project([capital.x - 4, 4, capital.z - 2]);
  assert.equal(placeAt(scene.mesh, camera, point.x, point.y), "rome");
  const province = romanScope(scene, project, "latium");
  assert.deepEqual(province.groups, ["rome", "ostia"]);
  assert.equal(province.residents.filter(person => person.id === "stylus-02").length, 1);
  assert.ok(province.bounds[3] - province.bounds[2] < scene.bounds[3] - scene.bounds[2]);
});

test("empty and existing societies render without borrowing preset geography or identities", () => {
  const project = emptySociety("My Society"), blank = romanEmpireScene(project);
  assert.equal(blank.places.size, 0);
  assert.ok(blank.mesh.faces.length > 0);
  project.teams.push(
    teamFields("first", "First"), teamFields("second", "Second", "first"),
    teamFields("third", "Third", "second"), teamFields("last", "Last", "third"),
  );
  const person = { ...romanEmpire().people[0], teamIds: ["last"] };
  project.people.push(person);
  const scene = romanEmpireScene(project);
  assert.deepEqual([...scene.places.keys()], ["first", "second"]);
  const scope = romanScope(scene, project, "third");
  assert.equal(scope.marker.id, "second");
  assert.deepEqual(scope.groups, ["last"]);
  assert.deepEqual(scope.residents, [person]);
});
