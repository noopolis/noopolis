import assert from "node:assert/strict";
import test from "node:test";
import { canalWard } from "./canal-ward.js";
import { cityLayout } from "./city-layout.js";
import { streetMesh } from "./city-blocks.js";
import { cutawayBuilder, placeBounds } from "./city-cutaway.js";
import { cityCamera, placeAt } from "./city-painter.js";

test("zoom lowers the actual roof in place and the low wall stays on the viewer's side", () => {
  const city = cityLayout(canalWard(3)),
    street = streetMesh(city),
    home = city.places.get("home-anvil");
  const cut = cutawayBuilder(street),
    yaw = 0,
    original = street.owners.get(home.id),
    neighbor = city.places.get("home-amber");
  assert.equal(cut(home, 0, 0, yaw), null);
  const part = cut(home, 0, 0.4, yaw),
    full = cut(home, 0, 1, yaw);
  assert.ok(original.max[1] > part.mesh.owners.get(home.id).max[1]);
  assert.ok(part.mesh.owners.get(home.id).max[1] > full.mesh.owners.get(home.id).max[1]);
  assert.equal(
    full.end - full.first,
    original.faces.reduce((n, f) => n + 3 * (f.points.length - 2), 0),
  );
  const edge = (layer, side) => {
    const z = home.z + (side * home.shell.depth) / 2;
    const verts = layer.mesh.owners
      .get(home.id)
      .faces.flatMap((f) => f.points)
      .filter((p) => Math.abs(p[2] - z) < 0.00001);
    return Math.max(...verts.map((v) => v[1]));
  };
  assert.ok(edge(full, 1) < edge(full, -1));
  const reverse = cut(home, 0, 1, Math.PI);
  assert.ok(edge(reverse, -1) < edge(reverse, 1));
  assert.deepEqual(reverse.inside.seats, full.inside.seats);
  const camera = cityCamera(
    placeBounds(home),
    2,
    { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } },
    900,
    610,
  );
  const p = camera.project(neighbor.anchor);
  assert.equal(placeAt(street, camera, p.x, p.y), neighbor.id);
  assert.equal(placeAt(street, camera, p.x, p.y, full), neighbor.id);
  assert.deepEqual(full.inside.seats.map((n) => n.p.id).sort(), home.members.map((p) => p.id).sort());
});
