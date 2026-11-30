import { test } from "vitest";
import assert from "node:assert/strict";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import type { MeshFace } from "../../../shared/layout/city-solids.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { metropolisScene } from "./street-models.ts";

const letters: StreetDressing = { roofName() {}, parkName() {}, boardName() {} };
const track = (faces: readonly MeshFace[]) => faces.filter((face) => face.owner === "@track/tram");

test("a skin that dresses rail as water draws a canal along the same track, and the trams keep their path", () => {
  const project = canalMetropolis(2);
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
