// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalWard, registryWorld } from "../../../simulation/catalog/index.ts";
import { sceneBranch } from "@noopolis/model";
import { cityLayout } from "../layout/city-layout.ts";
import { streetMesh } from "../../engines/street/three/city-blocks.ts";
import { cutawayBuilder, floorInWorld, placeBounds } from "./city-cutaway.ts";
import { sceneCamera as cityCamera } from "../layout/scene-camera.ts";
import { placeAt } from "../view/scene-picking.ts";
import { anchorsOnly } from "./city-mesh.ts";

test("finding a resident on a closed floor allocates no polygons and matches the opened room", () => {
  const city = cityLayout(canalWard(3));
  streetMesh(city);
  for (const id of ["home-anvil", "lockside-works"]) {
    const building = city.places.get(id);
    const landmarks = floorInWorld(building, 0, anchorsOnly), visible = floorInWorld(building, 0);
    assert.equal(landmarks.faces.length, 0);
    assert.ok(visible.faces.length > 50);
    assert.deepEqual(landmarks.seats, visible.seats);
    assert.deepEqual(landmarks.labels, visible.labels);
  }
});

test("zoom removes the roof, preserves the far wall and traces the near wall and room partitions", () => {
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
  assert.ok(part.layers[2].alpha > 0 && part.layers[2].alpha < 1);
  assert.equal(part.layers[1].alpha, 1);
  assert.equal(full.layers[2].alpha, 0);
  assert.equal(full.layers[1].alpha, 0);
  assert.equal(part.mesh, full.mesh);
  assert.ok(original.max[1] > full.mesh.owners.get(home.id).max[1]);
  assert.equal(
    full.end - full.first,
    original.faces.reduce((n, f) => n + 3 * (f.points.length - 2), 0),
  );
  const edge = (layer, side) => {
    const z = home.z + (side * home.shell.depth) / 2;
    const verts = layer.mesh.owners
      .get(home.id)
      .faces.filter((f) => f.points.every((p) => Math.abs(p[2] - z) < 0.00001))
      .flatMap((f) => f.points);
    return Math.max(...verts.map((v) => v[1]));
  };
  assert.ok(edge(full, 1) < edge(full, -1));
  assert.ok(edge(full, -1) >= home.shell.base + home.shell.height - 0.07);
  const front = full.contours.filter((w) => w.exterior);
  assert.equal(front.length, 1);
  assert.ok(front[0].corners.every((v) => Math.abs(v[2] - home.z - home.shell.depth / 2) < 0.001));
  assert.ok(full.contours.some((w) => !w.exterior));
  const reverse = cut(home, 0, 1, Math.PI);
  assert.ok(edge(reverse, -1) < edge(reverse, 1));
  assert.ok(reverse.contours.filter((w) => w.exterior).every((w) => w.corners.every((p) => p[2] < home.z)));
  assert.equal(cut(home, 0, 1, 0, true).contours.filter((w) => w.exterior).length, 0);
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

test("the street uses the summit's saved rooms and seats on each floor", () => {
  const project = registryWorld("society/european-summit-district");
  const team = project.teams.find((g) => g.parentId === "summit-venue");
  project.teams.push({ ...team, id: "observers", name: "Observer delegation" });
  const guest = project.people.find((p) => p.teamIds.includes(team.id));
  guest.teamIds = ["observers"];
  const city = cityLayout(sceneBranch(project, "lakeside"));
  const cut = cutawayBuilder(streetMesh(city));
  const venue = city.places.get("summit-venue");
  const ground = cut(venue, 0, 1, 0);
  const upper = cut(venue, 1, 1, 0);

  assert.equal(venue.plan.floors.length, 2);
  assert.ok(ground.inside.labels.some((n) => n.name === "Plenary"));
  assert.deepEqual(upper.inside.labels.map((n) => n.name), ["Observer delegation"]);
  assert.ok(upper.inside.base > ground.inside.ceiling);
  assert.equal(upper.inside.seats[0].p, guest);
  assert.deepEqual([...upper.mesh.owners.keys()].sort(), [venue.id, guest.id, "@stairs/0"].sort());
  assert.ok(ground.mesh.owners.has("@stairs/1"));
  assert.ok(upper.contours.some(w => !w.exterior));
  const camera = cityCamera(placeBounds(venue),4,{zoom:1,orbitPan:{x:0,y:0}},800,600,true);
  for (const [level,next] of [[ground,1],[upper,0]]) {
    const at=camera.project(level.stairs.at);
    assert.equal(placeAt(level.mesh,camera,at.x,at.y),"@stairs/"+next);
  }
  assert.equal(upper.layers[2].alpha, 0);
});

test("a building with a hierarchy view opens onto its team and staff in the city", () => {
  const project = registryWorld("society/european-summit-district");
  project.teams.find((g) => g.id === "airport").sceneRenderer = "hierarchy";
  const city = cityLayout(sceneBranch(project, "lakeside"));
  const cut = cutawayBuilder(streetMesh(city));
  const airport = city.places.get("airport");
  const floor = cut(airport, 0, 1, 0);
  assert.ok(floor, "the airport roof opens");
  assert.equal(floor.layers[2].alpha, 0);
  assert.deepEqual(floor.inside.labels.map((n) => n.name), ["Terminal operations"]);
  assert.deepEqual(floor.inside.seats.map((n) => n.p.id).sort(), airport.members.map((p) => p.id).sort());
});
