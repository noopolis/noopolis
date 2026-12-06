import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";
import {
  drawLiftDoors, indoorLegsTiming, isLiftLinked, levelHeightAt, liftCabSolids, liftStep,
  type VerticalLink, type WalkLift,
} from "./vertical-links.ts";

test("isLiftLinked detects floor pairs served by a vertical link without affecting unlinked pairs", () => {
  const lifts: VerticalLink[] = [
    { id: "main", kind: "lift", floors: [0, 1], at: [0, 0], rideSeconds: 40, capacity: 12 },
  ];
  assert.equal(isLiftLinked(undefined, 0, 1), false);
  assert.equal(isLiftLinked(lifts, 0, 1), true);
  assert.equal(isLiftLinked(lifts, 1, 0), true);
  assert.equal(isLiftLinked(lifts, 1, 2), false);
});

test("liftStep advances up and down served stops and scales multi-stop ride time", () => {
  const lifts: WalkLift[] = [
    { id: "express", kind: "lift", floors: [0, 1, 3], at: [0, 0, 0], rideSeconds: 20, capacity: 10 },
  ];
  const upAll = liftStep(lifts, 0, 3);
  assert.equal(upAll?.toFloor, 3);
  assert.equal(upAll?.rideSeconds, 40);
  const upOne = liftStep(lifts, 0, 2);
  assert.equal(upOne?.toFloor, 1);
  assert.equal(upOne?.rideSeconds, 20);
  const down = liftStep(lifts, 3, 0);
  assert.equal(down?.toFloor, 0);
  assert.equal(down?.rideSeconds, 40);
  assert.equal(liftStep(lifts, 1, 2), undefined);
});

test("indoorLegsTiming computes exact lift ride time separately from walking legs", () => {
  const timing = indoorLegsTiming([
    { span: 2.4 },
    { span: 84.5, rideSeconds: 40 },
    { span: 3.6 },
  ], 0.6);
  assert.equal(timing.hasLift, true);
  assert.equal(timing.liftSeconds, 40);
  assert.ok(Math.abs(timing.walkSeconds - 10) < 1e-9);
  assert.ok(Math.abs(timing.totalSeconds - 50) < 1e-9);
  assert.equal(timing.legSeconds[1], 40);
});

test("drawLiftDoors and liftCabSolids emit finite geometry tagged for floor navigation", () => {
  const solids = citySolids();
  const landing = drawLiftDoors(solids, "fernsehturm", [0, 0], .14, 0, [0, 1], .73);
  assert.ok(landing);
  assert.equal(landing.index, 0);
  assert.ok(solids.owners.has("@stairs/1"), "door leaf tags target floor for click navigation");
  const cab = citySolids();
  liftCabSolids(cab, [10, 42, -5], .73, .5);
  assert.ok(cab.faces.length > 10);
  for (const face of cab.faces) for (const pt of face.points) assert.ok(pt.every(Number.isFinite));
});

test("levelHeightAt interpolates custom floor elevations accurately", () => {
  const levels = [0.34, 84.58, 86.25, 88.125];
  const ceilings = [4.17, 86.25, 88.125];
  const y0 = levelHeightAt(levels, 0, ceilings);
  const y1 = levelHeightAt(levels, 1, ceilings);
  const y2 = levelHeightAt(levels, 2, ceilings);
  assert.ok(y0 > 0.34 && y0 < 2.5);
  assert.ok(y1 > 84.5 && y1 < 86.25);
  assert.ok(y2 > 86.25 && y2 < 88.125);
  const mid = levelHeightAt(levels, 0.5, ceilings);
  assert.ok(Math.abs(mid - (y0 + y1) / 2) < 1e-9);
});
