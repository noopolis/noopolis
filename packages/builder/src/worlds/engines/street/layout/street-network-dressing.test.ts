import { test } from "vitest";
import assert from "node:assert/strict";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import type { MeshFace } from "../../../shared/layout/city-solids.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { metropolisScene } from "./street-models.ts";

const letters: StreetDressing = { roofName() {}, parkName() {}, boardName() {} };
const track = (faces: readonly MeshFace[]) => faces.filter((face) => face.owner === "@track/tram");

test("a skin that dresses rail as water draws a canal along the same track, and the trams keep their path", () => {
  const project = amsterdamGrid(1, { layout: "metropolis" });
  project.liveSession = { ...project.liveSession, publicTransport: { rail: { mode: "tram" } } };
  const rails = metropolisScene(project, true, false, letters);
  const canal = metropolisScene(project, true, false, { ...letters, networks: { rail: { drawAs: "water" } } });
  assert.ok(track(rails.mesh.faces).length > 0, "the fixture lays a tram track");
  // Same faces, same corners: only the paint differs, so nothing the session measures moves.
  assert.deepEqual(canal.mesh.faces.map((face) => face.points), rails.mesh.faces.map((face) => face.points));
  assert.deepEqual(canal.mesh.faces.filter((face) => face.owner !== "@track/tram"), rails.mesh.faces.filter((face) => face.owner !== "@track/tram"));
  const railPaint = new Set(track(rails.mesh.faces).map((face) => face.paint.css));
  const canalFaces = track(canal.mesh.faces);
  assert.ok(canalFaces.every((face) => !railPaint.has(face.paint.css)), "no rail colour is left on the canal");
  const water = canalFaces.filter((face) => face.paint.rgb[2] > face.paint.rgb[0] && face.paint.rgb[2] > face.paint.rgb[1]);
  assert.ok(water.length > canalFaces.length / 2, "most of the track is water-coloured");
  const path = (scene: typeof rails) => scene.streetRouter?.railLines.map((line) => line.stops.map((stop) => stop.ride));
  assert.ok(path(rails)?.length, "the trams run a line");
  assert.deepEqual(path(canal), path(rails));
});

test("a skin lays a track as cart ruts in stone on the same faces, and lists what it dressed", () => {
  const project = amsterdamGrid(1, { layout: "metropolis" });
  project.liveSession = { ...project.liveSession, publicTransport: { rail: { mode: "tram" }, buses: {} } };
  const rails = metropolisScene(project, true, false, letters);
  const inventory = new Set<string>();
  const ruts = metropolisScene(project, true, false, { ...letters, inventory, networks: { rail: { drawAs: "road", surface: "cart-ruts" } } });
  assert.deepEqual(track(ruts.mesh.faces).map((face) => face.points), track(rails.mesh.faces).map((face) => face.points));
  const railPaint = new Set(track(rails.mesh.faces).map((face) => face.paint.css));
  assert.ok(track(ruts.mesh.faces).every((face) => !railPaint.has(face.paint.css)), "no ballast or steel is left");
  assert.ok(inventory.has("rail:cart-ruts") && inventory.has("road:asphalt") && inventory.has("lamp:lamp-post"));

  // Stone furniture replaces the shelters and posts at the same stops; the session, built without a dressing, never sees it.
  const stone = new Set<string>();
  const roman = metropolisScene(project, true, false, { ...letters, inventory: stone,
    furniture: { stop: "milestone", station: "portico", lamp: "torch", crossing: "stepping-stones" } });
  for (const style of ["stop:milestone", "station:portico", "lamp:torch", "crossing:stepping-stones"]) assert.ok(stone.has(style), style);
  const stops = (scene: typeof rails) => [...scene.transit?.stations.values() ?? []].map((s) => [s.id, s.walk, s.ride]);
  assert.ok(stops(rails).length > 0);
  assert.deepEqual(stops(roman), stops(rails));
  assert.deepEqual(roman.streetPaths.lamps.map((lamp) => lamp.base), rails.streetPaths.lamps.map((lamp) => lamp.base));
});

test("Roman artwork keeps every Metropolis entrance and route in its layout position", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  const modern = metropolisScene(project, false);
  const roman = metropolisScene(project, false, false, { ...letters, architecture: "roman" });
  const doors = (scene: typeof modern) => [...scene.buildings.values()].map(({ id, entrance }) => [id, entrance]);
  assert.deepEqual(doors(roman), doors(modern));
  assert.deepEqual(roman.streetPaths.walk.edges, modern.streetPaths.walk.edges);
  assert.deepEqual(roman.streetPaths.road.edges, modern.streetPaths.road.edges);
});
