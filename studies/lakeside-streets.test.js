import assert from "node:assert/strict";
import test from "node:test";
import { europeanDistrict } from "../src/european-district.js";
import { sceneBranch } from "../src/scene-kind.js";
import { cityLayout } from "../src/city-layout.js";
import { streetMesh } from "../src/city-blocks.js";
import { lakesideStreets, walkingRoute } from "./lakeside-streets.js";

test("the six Lakeside doors, both blocks and Quill's whole walk reach the proposed paving", () => {
  const project = europeanDistrict(),
    city = cityLayout(sceneBranch(project, "lakeside"));
  const before = streetMesh(city),
    { mesh, crossings } = lakesideStreets(city);
  const paving = mesh.faces
    .slice(before.faces.length)
    .filter((f) => f.points.every((p) => p[1] >= 0.36 && p[1] === f.points[0][1]));
  function paved(x, z) {
    return paving.some(
      ({ points: p }) =>
        x >= p[0][0] - 0.0001 && x <= p[2][0] + 0.0001 && z >= p[0][2] - 0.0001 && z <= p[2][2] + 0.0001,
    );
  }
  for (const place of city.places.values()) {
    const x = place.x + (place.kind === "house" ? 0.2 * place.shell.width : 0);
    assert.ok(paved(x, place.z - (place.side * place.shell.depth) / 2), place.name);
  }
  const person = project.people.find((p) => p.id === "quill-3"),
    route = walkingRoute(city, crossings, person);
  assert.equal(route.home.name, person.trips[0].from);
  assert.equal(route.work.name, person.trips[0].to);
  for (let i = 1; i < route.points.length; i++) {
    const [x, z] = route.points[i - 1],
      [xx, zz] = route.points[i];
    for (let t = 0; t <= 1; t += 0.05) assert.ok(paved(x + (xx - x) * t, z + (zz - z) * t));
  }
  const [first, second] = city.blocks;
  assert.ok(paved(first.x - city.width / 2 + 0.56, (first.z + second.z) / 2));
  assert.ok(paved(city.channelX, first.z + 1.61));
});
