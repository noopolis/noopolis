// The Doral plenary room follows the seat plan: one chair a seat from the chair's place at the dais to its right,
// a screen for a video seat, nothing for an empty one, all inside the ballroom's walls.
import assert from "node:assert/strict";
import { test } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { useMeasuredDoral } from "./doral-venue-test-support.ts";
import { cityMap } from "./city-map-data.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { DEFAULT_PLENARY_SEATS, doralBallroomFixtures, seatAngles, type PlenarySeat } from "./doral-venue-plenary.ts";

useMeasuredDoral(); // the measured resort of the detailed look
const map = cityMap("doral");
const ballroom = map.buildings.find((b) => b.name === "Legends Ballroom")!;
const frame = mapVisits(map, new Set()).open(mapBuildingId(ballroom.index))!.building.frame!;
const facesWith = (seats: readonly PlenarySeat[]): number => doralBallroomFixtures(frame, seats)[0]!.faces.length;

test("seats start at the chair's place and run evenly to its right", () => {
  const count = DEFAULT_PLENARY_SEATS.length;
  const angles = seatAngles(4, 2.3, count, -Math.PI / 2);
  assert.equal(angles.length, count);
  assert.ok(Math.abs(angles[0]! + Math.PI / 2) < 1e-9, "the chair's seat is at the dais side");
  assert.ok(Math.cos(angles[1]!) < 0, "seat 1 is on the chair's right hand (west, facing the table)");
  const point = (a: number): [number, number] => [4 * Math.cos(a), 2.3 * Math.sin(a)];
  const gaps = angles.map((a, k) => Math.hypot(...point(a).map((v, i) => v - point(angles[(k + 1) % count]!)[i]!) as [number, number]));
  assert.ok(Math.max(...gaps) / Math.min(...gaps) < 1.15, "seats are evenly apart along the rim");
});

test("the plenary draws one place a seat, a screen for video and nothing for an empty seat, inside its walls", () => {
  const all = facesWith(DEFAULT_PLENARY_SEATS);
  const oneFewer = DEFAULT_PLENARY_SEATS.slice(0, DEFAULT_PLENARY_SEATS.length - 1);
  const perSeat = all - facesWith(oneFewer);
  assert.ok(perSeat > 0, "each in-person seat draws its chair and desk");
  const emptied = DEFAULT_PLENARY_SEATS.map((s) => (s.index === 5 ? { ...s, mode: "empty" as const } : s));
  assert.equal(facesWith(emptied), all - perSeat, "an empty seat stays bare");
  const video = DEFAULT_PLENARY_SEATS.map((s) => (s.index === 5 ? { ...s, mode: "video" as const } : s));
  const withVideo = facesWith(video);
  assert.ok(withVideo < all && withVideo > all - perSeat, "a video seat draws a screen instead of a chair");
  const inside = (x: number, z: number): boolean => [[0, 0], [.05, 0], [-.05, 0], [0, .05], [0, -.05]].some(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], frame.rings));
  for (const face of doralBallroomFixtures(frame)[0]!.faces)
    for (const [x = 0, , z = 0] of face.points) assert.ok(inside(x, z), "plenary fixture inside the walls at " + [x, z]);
});

test("the opened ballroom draws the default plan's 39 places", () => {
  const opened = frame.fixtures?.[0]?.faces.length ?? 0;
  assert.equal(opened, facesWith(DEFAULT_PLENARY_SEATS), "the opened plenary uses the seat plan, not the plan's floors");
});
