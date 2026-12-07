import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamJordaan } from "../../../simulation/catalog/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { sceneCamera as cityCamera } from "../layout/scene-camera.ts";
import { placeAt } from "../view/scene-picking.ts";
import { mountRoofName } from "./city-signs.ts";
import type { RoofPlace } from "./city-signs.ts";
import type { Point } from "../layout/scene-camera.ts";
import { drawCityPark } from "../../engines/street/layout/city-parks.ts";
import { placeCity } from "../../engines/street/layout/street-models.ts";
import { drawnMetropolisScene as metropolisScene, drawnNeighborhoodScene as neighborhoodScene, streetLettering }
  from "../../engines/street/three/street-drawing.ts";
import { streetNetwork } from "../../engines/street/layout/street-network.ts";
import type { StreetBuilding, StreetScene } from "../../engines/street/layout/street-scene.ts";

// A point read as three numbers, NaN where one is missing so any comparison fails.
const xyz = (p: Point): [number, number, number] => [p[0] ?? NaN, p[1] ?? NaN, p[2] ?? NaN];
const centroid = (points: readonly Point[]): [number, number, number] => {
  const total: [number, number, number] = [0, 0, 0];
  for (const p of points) {
    const [x, y, z] = xyz(p);
    total[0] += x; total[1] += y; total[2] += z;
  }
  return [total[0] / points.length, total[1] / points.length, total[2] / points.length];
};
const need = <T>(value: T | undefined): T => {
  assert.ok(value !== undefined);
  return value;
};

test("real letters fit the roof, keep the building owner and can be picked above the facade", () => {
  const mesh = cityMesh(), place: RoofPlace = { id: "press", name: "A&B Press 24", kind: "office", use: "press",
    x: 0, z: 0, shell: { width: 9, depth: 6, base: 0, height: 4 } };
  mesh.tag(place.id);
  mesh.box(0, 0, 0, 9, 4, 6, "#888888");
  mountRoofName(mesh, place);
  const sign = need(place.roofSign), faces = mesh.faces.slice(sign.firstFace, sign.firstFace + sign.faceCount);
  assert.equal(sign.name, place.name);
  assert.ok(sign.width <= place.shell.width && sign.at[1] > 4);
  assert.ok(faces.length > 25 && faces.every(f => f.owner === place.id));
  const front = need(faces.find(f => f.points.length === 3 &&
    f.points.every(p => xyz(p)[1] > 4 && p[2] === f.points[0]?.[2])));
  const center = centroid(front.points);
  const camera = cityCamera([-7,7,-5,5], 8, {yaw:0,tilt:.2,zoom:1,orbitPan:{x:0,y:0}}, 400, 300);
  const screen = camera.project(center);
  assert.equal(placeAt(mesh,camera,screen.x,screen.y),place.id);
});

test("park lettering floats above the trees and the real glyphs can be picked at different camera angles", () => {
  for (const metropolis of [false, true]) {
    const mesh = cityMesh(), park: StreetBuilding = { id: "garden", kind: "park", name: "Cedar Gardens", x: 2, z: -1, side: 1,
      use: "park", members: [], plan: { floors: [[]] }, district: "", unitSites: [],
      shell: { width: 0, depth: 0, base: 0, height: 0, first: 0, end: 0 }, entrance: [0, 0, 0], anchor: [0, 0, 0] };
    drawCityPark(mesh, park, metropolis, streetLettering);
    const sign = need(park.parkSign);
    assert.equal(sign.name, park.name);
    const trees = mesh.faces.slice(0, sign.firstFace), letters = mesh.faces.slice(sign.firstFace, sign.firstFace + sign.faceCount);
    const canopy = Math.max(...trees.flatMap(f => f.points.map(p => xyz(p)[1])));
    assert.ok(letters.length > 30 && letters.every(f => f.owner === park.id && f.points.every(p => xyz(p)[1] > canopy)));
    assert.ok(sign.width <= park.shell.width && sign.width > park.shell.width * .5);
    assert.ok(new Set(letters.flatMap(f => f.points.map(p => p[2]))).size >= 2);
    const cap = need(letters.find(f => f.points.length === 3 && f.points.every(p => p[2] === f.points[0]?.[2])));
    const center = centroid(cap.points);
    for (const yaw of [-.65, .8, 2.9]) {
      const camera = cityCamera([-5,9,-6,4], 5, { yaw, tilt:.55, zoom:1.2, orbitPan:{x:13,y:-8} }, 500, 360);
      const hit = camera.project(center);
      assert.equal(placeAt(mesh, camera, hit.x, hit.y), park.id);
    }
  }
});

test("cities use authored building and park names and signs move with a settlement", () => {
  const project = amsterdamJordaan({ layout: "metropolis" });
  need(project.teams.find(t => t.id === "herengracht-bank")).name = "Río & Co.";
  const city: StreetScene = metropolisScene(project);
  const press = need(city.buildings.get("herengracht-bank"));
  assert.equal(need(press.roofSign).name, "Río & Co.");
  for (const scene of [city, neighborhoodScene(project)]) for (const b of scene.buildings.values()) {
    const sign = need(b.kind === "park" ? b.parkSign : b.roofSign);
    assert.equal(sign.name, b.name);
    assert.ok(sign.faceCount > 30);
  }
  const park = need([...city.buildings.values()].find(b => b.kind === "park"));
  const signs = [need(press.roofSign), need(park.parkSign)], before = signs.map(sign => [...sign.at]);
  const [l = NaN, r = NaN, n = NaN, f = NaN] = city.bounds;
  const world: StreetScene = { id: "world", mesh: cityMesh(), bounds: city.bounds, height: 0, residentScale: 1,
    places: new Map(), memberships: new Map(), buildings: new Map(), districts: new Map(), blocks: [],
    streetPaths: streetNetwork() };
  placeCity(world,city,{ id:"province",name:"Province",pickId:"@province",x:(l+r)/2+40,z:(n+f)/2-25,bounds:city.bounds },3);
  for (const [i, sign] of signs.entries()) {
    const [bx = NaN, by = NaN, bz = NaN] = before[i] ?? [];
    assert.deepEqual(sign.at, [bx+40,by+3,bz-25]);
    assert.equal(world.mesh.faces[sign.firstFace]?.owner, i === 0 ? press.id : park.id);
  }
});
