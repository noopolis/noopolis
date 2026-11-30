// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis } from "../../../simulation/catalog/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { sceneCamera as cityCamera } from "../layout/scene-camera.ts";
import { placeAt } from "../view/scene-picking.ts";
import { mountRoofName } from "./city-signs.ts";
import { drawCityPark } from "../../engines/street/three/city-parks.ts";
import { metropolisScene, neighborhoodScene, placeCity } from "../../engines/street/three/street-models.ts";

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

test("park lettering floats above the trees and the real glyphs can be picked at different camera angles", () => {
  for (const metropolis of [false, true]) {
    const mesh = cityMesh(), park = { id: "garden", kind: "park", name: "Cedar Gardens", x: 2, z: -1, side: 1 };
    drawCityPark(mesh, park, metropolis);
    const sign = park.parkSign;
    assert.equal(sign?.name, park.name);
    const trees = mesh.faces.slice(0, sign.firstFace), letters = mesh.faces.slice(sign.firstFace, sign.firstFace + sign.faceCount);
    const canopy = Math.max(...trees.flatMap(f => f.points.map(p => p[1])));
    assert.ok(letters.length > 30 && letters.every(f => f.owner === park.id && f.points.every(p => p[1] > canopy)));
    assert.ok(sign.width <= park.shell.width && sign.width > park.shell.width * .5);
    assert.ok(new Set(letters.flatMap(f => f.points.map(p => p[2]))).size >= 2);
    const cap = letters.find(f => f.points.length === 3 && f.points.every(p => p[2] === f.points[0][2]));
    const center = [0,1,2].map(axis => cap.points.reduce((sum, p) => sum + p[axis], 0) / 3);
    for (const yaw of [-.65, .8, 2.9]) {
      const camera = cityCamera([-5,9,-6,4], 5, { yaw, tilt:.55, zoom:1.2, orbitPan:{x:13,y:-8} }, 500, 360);
      const hit = camera.project(center);
      assert.equal(placeAt(mesh, camera, hit.x, hit.y), park.id);
    }
  }
});

test("cities use authored building and park names and signs move with a settlement", () => {
  const project = canalMetropolis(1);
  project.teams.find(t => t.id === "lockside-works").name = "Río & Co.";
  const city = metropolisScene(project);
  const press = city.buildings.get("lockside-works");
  assert.equal(press.roofSign.name, "Río & Co.");
  for (const scene of [city, neighborhoodScene(project)]) for (const b of scene.buildings.values()) {
    const sign = b.kind === "park" ? b.parkSign : b.roofSign;
    assert.equal(sign.name, b.name);
    assert.ok(sign.faceCount > 30);
  }
  const park = [...city.buildings.values()].find(b => b.kind === "park");
  const signs = [press.roofSign, park.parkSign], before = signs.map(sign => [...sign.at]);
  const [l,r,n,f] = city.bounds;
  const world = { mesh: cityMesh(), places: new Map(), memberships: new Map(), buildings: new Map(), districts: new Map() };
  placeCity(world,city,{ id:"province",pickId:"@province",x:(l+r)/2+40,z:(n+f)/2-25 },3);
  for (const [i, sign] of signs.entries()) {
    assert.deepEqual(sign.at, [before[i][0]+40,before[i][1]+3,before[i][2]-25]);
    assert.equal(world.mesh.faces[sign.firstFace].owner, i === 0 ? press.id : park.id);
  }
});
