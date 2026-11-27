import assert from "node:assert/strict";
import test from "node:test";
import { canalMetropolis } from "./canal-ward.js";
import { cityMesh } from "./city-mesh.js";
import { cityCamera, placeAt } from "./city-painter.js";
import { mountRoofName } from "./city-signs.js";
import { metropolisScene, neighborhoodScene, placeCity } from "./street-models.js";

test("real letters fit the roof, keep the building owner and can be picked above the facade", () => {
  const mesh = cityMesh(), place = { id: "press", name: "A&B Press 24", kind: "office", use: "press",
    x: 0, z: 0, shell: { width: 9, depth: 6, base: 0, height: 4 } };
  mesh.tag(place.id);
  mesh.box(0, 0, 0, 9, 4, 6, "#888888");
  mountRoofName(mesh, place);
  const sign = place.roofSign, faces = mesh.faces.slice(sign.firstFace, sign.firstFace + sign.faceCount);
  assert.equal(sign.name, place.name);
  assert.ok(sign.width <= place.shell.width && sign.at[1] > 4);
  assert.ok(faces.length > 25 && faces.every(f => f.owner === place.id));
  const front = faces.find(f => f.points.length === 3 && f.points.every(p => p[1] > 4 && p[2] === f.points[0][2]));
  const center = [0,1,2].map(axis => front.points.reduce((sum,p) => sum + p[axis],0) / 3);
  const camera = cityCamera([-7,7,-5,5], 8, {yaw:0,tilt:.2,zoom:1,orbitPan:{x:0,y:0}}, 400, 300);
  const screen = camera.project(center);
  assert.equal(placeAt(mesh,camera,screen.x,screen.y),place.id);
});

test("cities use authored building names, open parks retain their place label, and signs move with a settlement", () => {
  const project = canalMetropolis(1);
  project.teams.find(t => t.id === "lockside-works").name = "Río & Co.";
  const city = metropolisScene(project);
  const press = city.buildings.get("lockside-works");
  assert.equal(press.roofSign.name, "Río & Co.");
  for (const scene of [city, neighborhoodScene(project)]) for (const b of scene.buildings.values()) {
    if (b.kind === "park") { assert.ok(!b.roofSign); continue; }
    assert.equal(b.roofSign.name, b.name);
    assert.ok(b.roofSign.faceCount > 30);
  }
  const [l,r,n,f] = city.bounds, before = [...press.roofSign.at];
  const world = { mesh: cityMesh(), places: new Map(), memberships: new Map(), buildings: new Map(), districts: new Map() };
  placeCity(world,city,{ id:"province",pickId:"@province",x:(l+r)/2+40,z:(n+f)/2-25 },3);
  assert.deepEqual(press.roofSign.at,[before[0]+40,before[1]+3,before[2]-25]);
  assert.equal(world.mesh.faces[press.roofSign.firstFace].owner,press.id);
});
