import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, inFootprint, roomPieces } from "../../../shared/layout/index.ts";
import type { Point2, PlaceFrame } from "../../../shared/layout/index.ts";
import { rondeLutherseDrum, rondeLutherseParts } from "./amsterdam-landmark-ronde-lutherse.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { LANDMARK_TOP, mapLandmark } from "./city-map-landmarks.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";

const map = cityMap("amsterdam");
// The Nieuwe Kerk is mapped without its name: it is found by its area's point.
const named = (name: string): MapBuilding => map.buildings.find((b) => !b.hidden && b.partOf === undefined &&
  (name === "Nieuwe Kerk" ? !b.name && !!mapLandmark(map, b) : b.name === name))!;
const LANDMARKS = ["Oude Kerk", "Koninklijk Paleis", "Nieuwe Kerk", "Westerkerk", "Westertoren", "Zuiderkerk", "Nationale Opera en Ballet", "NRC-gebouw", "Koepelkerk"];
const CHURCHES = ["Westerkerk", "Oude Kerk", "Nieuwe Kerk", "Zuiderkerk"];
const metres = (units: number): number => units * CITY_UNIT;

// A landmark's model: its box in the world and its highest point, in metres over the ground.
function model(name: string): { b: MapBuilding; top: number; box: [number, number, number, number]; faces: number } {
  const b = named(name), m = citySolids();
  mapLandmark(map, b)!.draw(m, map, b);
  const box: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  let top = 0;
  for (const { points } of m.faces) for (const [x = 0, y = 0, z = 0] of points) {
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.max(box[1], x), Math.min(box[2], z), Math.max(box[3], z)];
    top = Math.max(top, y);
  }
  return { b, top: metres(top), box, faces: m.faces.length };
}

test("the landmarks are found by their mapped names, and nothing else is one", () => {
  for (const name of LANDMARKS) assert.ok(mapLandmark(map, named(name)), name);
  assert.equal(map.buildings.filter((b) => mapLandmark(map, b)).length, LANDMARKS.length);
  assert.equal(named("Nieuwe Kerk").index, map.buildings.find((b) => inFootprint([-35.1, -37.4], b.rings) && b.partOf === undefined)!.index);
});

test("each landmark stands on its mapped footprint at its real height", () => {
  // Real heights: the Oude Kerk's tower 67 m, the palace's cupola with its ship 51 m, the Westertoren 87 m, the Zuidertoren 60 m,
  // the Ronde Lutherse Kerk's lantern 46 m (the 3D BAG's highest roof point).
  for (const [name, height] of [["Oude Kerk", 67], ["Koninklijk Paleis", 51], ["Westertoren", 87], ["Zuiderkerk", 60], ["Koepelkerk", 46]] as const) {
    const { top } = model(name);
    assert.ok(Math.abs(top - height) < height * .05, name + " rises " + top.toFixed(1) + " m");
    assert.ok(top <= metres(LANDMARK_TOP), name + " stays under the backdrop's ceiling");
  }
  for (const name of LANDMARKS) {
    const { b, box } = model(name), [l, r, n, f] = b.box;
    // Cornices, buttresses and clock faces stand proud of the walls by a metre or so, never more.
    for (const [drawn, mapped] of [[box[0], l], [box[2], n]] as const) assert.ok(mapped - drawn < 1.2, name + " west and north");
    for (const [drawn, mapped] of [[box[1], r], [box[3], f]] as const) assert.ok(drawn - mapped < 1.2, name + " east and south");
  }
  // The palace's front on the Dam is 80 m long and the block about 60 m deep; the Westerkerk's nave about 58 m long.
  const palace = model("Koninklijk Paleis").box;
  assert.ok(Math.abs(metres(palace[3] - palace[2]) - 80) < 6, "palace front " + metres(palace[3] - palace[2]).toFixed(0) + " m");
  assert.ok(Math.abs(metres(palace[1] - palace[0]) - 65) < 8, "palace depth " + metres(palace[1] - palace[0]).toFixed(0) + " m");
  const church = model("Westerkerk").box;
  assert.ok(metres(Math.max(church[1] - church[0], church[3] - church[2])) > 50, "the Westerkerk is long");
});

test("the Koepelkerk's dome stands on the middle of its round body, whose ring roof rises from the drum to a ridge", () => {
  const b = named("Koepelkerk"), { c, r } = rondeLutherseDrum(map, b), body = rondeLutherseParts(map, b).body!.rings[0]!;
  const from = (p: readonly number[]): number => Math.hypot(p[0]! - c[0], p[1]! - c[1]);
  // The body's outer wall is a circle's arc: find its middle, which the 3D BAG puts under the lantern.
  const arc = body.filter((p) => from(p) > r + 2);
  let best = { x: 0, z: 0, spread: Infinity };
  for (let x = c[0] - 2; x <= c[0] + 2; x += .02) for (let z = c[1] - 2; z <= c[1] + 2; z += .02) {
    const d = arc.map((p) => Math.hypot(p[0] - x, p[1] - z)), mean = d.reduce((a, q) => a + q, 0) / d.length;
    const spread = d.reduce((a, q) => a + (q - mean) ** 2, 0);
    if (spread < best.spread) best = { x, z, spread };
  }
  assert.ok(metres(Math.hypot(best.x - c[0], best.z - c[1])) < 1, "the dome stands off the body's middle");
  // The ring roof, from the drum to the outer wall: highest halfway out, as the 3D BAG measures it, not at the drum.
  const m = citySolids(), far = Math.max(...body.map(from)), ridge = (r + far) / 2, top = new Map<number, number>();
  mapLandmark(map, b)!.draw(m, map, b);
  for (const { points } of m.faces) for (const [x = 0, y = 0, z = 0] of points) {
    const d = from([x, z]);
    if (metres(y) < 22 && d > r + .3 && inFootprint([x, z], [body])) top.set(Math.round(d * 2), Math.max(top.get(Math.round(d * 2)) ?? 0, y));
  }
  const at = (d: number): number => metres(top.get(Math.round(d * 2)) ?? 0);
  assert.ok(Math.abs(at(ridge) - 20.9) < .4, "ridge " + at(ridge).toFixed(1) + " m");
  assert.ok(at(r + .5) < 19.6 && at(far - 1) < 19.6, "the roof falls to the drum and to the eave");
});

// Whether a plan point (about the frame's origin) stands on the footprint, `slack` units in from its walls at most.
const onPlan = (frame: PlaceFrame, [x, z]: Point2, slack = .05): boolean =>
  [[0, 0], [slack, 0], [-slack, 0], [0, slack], [0, -slack]].some(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], frame.rings));

test("opened, each church lays its rooms beside its nave, its fixtures inside its walls, every room opening on the nave", () => {
  const visits = mapVisits(map, new Set());
  for (const name of CHURCHES) {
    const { building } = visits.open(mapBuildingId(named(name).index))!, frame = building.frame!, { hall, hallRun } = frame.layout;
    assert.ok(hall[1] - hall[0] > 8, name + " has a wide nave");
    for (const rooms of building.plan.floors) for (const piece of roomPieces(frame, rooms)) {
      assert.ok(piece.strip[3] <= hall[0] + 1e-6 || piece.strip[2] >= hall[1] - 1e-6, name + " " + piece.room.name + " beside the nave");
      // A room opens on the nave, or on a lane that leads to it.
      const door: Point2 = [piece.doorX, piece.doorZ];
      assert.ok(door[0] >= hallRun[0] - 1e-6 && door[0] <= hallRun[1] + 1e-6 && (Math.abs(door[1] - hall[0]) < 1e-6 || Math.abs(door[1] - hall[1]) < 1e-6
        || !!piece.lane), name + " " + piece.room.name + " opens on the nave");
    }
    const fixtures = frame.fixtures?.[0];
    assert.ok(fixtures && fixtures.faces.length > 200, name + " is furnished");
    for (const face of fixtures.faces) for (const [x = 0, , z = 0] of face.points) assert.ok(onPlan(frame, [x, z], .6), name + " fixture inside");
    const names = fixtures.labels.map((label) => label.name);
    for (const expected of ["Nave", "Organ", "Pulpit"]) assert.ok(names.includes(expected), name + " " + expected);
  }
  const wester = visits.open(mapBuildingId(named("Westerkerk").index))!.building.frame!;
  assert.ok(wester.fixtures?.[0]?.labels.some((label) => label.name === "Rembrandt memorial"));
});

test("the organ stands at the west end of each church, the Oude Kerk's against its tower", () => {
  const visits = mapVisits(map, new Set());
  for (const name of CHURCHES) {
    const frame = visits.open(mapBuildingId(named(name).index))!.building.frame!;
    const organ = frame.fixtures![0]!.labels.find((label) => label.name === "Organ")!, nave = frame.fixtures![0]!.labels.find((label) => label.name === "Nave")!;
    const world = (p: readonly number[]): number => frame.x + p[0]! * Math.cos(frame.yaw) - p[2]! * Math.sin(frame.yaw);
    assert.ok(world(organ.at) < world(nave.at), name + " organ to the west");
  }
});
