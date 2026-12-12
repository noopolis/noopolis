import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { mapVisits } from "../layout/city-map-visit.ts";
import { landmarkWallFaults, landmarkWallGaps } from "./landmark-wall-gaps-test-support.ts";

const map = cityMap("amsterdam"), visits = mapVisits(map, new Set());
const named = (name: string): MapBuilding => map.buildings.find((b) => b.name === name && b.partOf === undefined)!;
// The spots, to a tenth, where an opened landmark shows the street through its walls.
function gapSpots(name: string): string[] {
  const visit = visits.open(`map/${named(name).index}`);
  assert.ok(visit, `${name} opens`);
  return [...new Set(landmarkWallGaps(visit).map((g) => g.at.map((n) => n.toFixed(1)).join(",")))];
}

// A church drawn from its mapped parts keeps a wall all round its opened floor, from every side: where a kerkhuisje
// stands against part of a wall, and where the outline mapped round the parts takes in buttresses and steps.
test("the Oude Kerk, the Westerkerk, the Zuiderkerk and the Paleis show no street through their walls when opened", () => {
  for (const name of ["Oude Kerk", "Westerkerk", "Zuiderkerk", "Koninklijk Paleis"]) {
    const spots = gapSpots(name);
    assert.deepEqual(spots, [], `${name} has wall gaps at ${spots.slice(0, 6).join(" ")}`);
  }
});

// Every landmark keeps the walls along its outline standing when opened: only gates, arches and columns stay open.
test("no Amsterdam landmark drops a wall when opened", () => {
  assert.deepEqual(landmarkWallFaults("amsterdam"), []);
});

// The Zuiderkerk's hall walls stand from the ground to its mapped eave (13 m), under the roof to its ridge.
test("the Zuiderkerk's hall walls reach its eave", () => {
  const church = named("Zuiderkerk"), hall = church.parts!.map((i) => map.buildings[i]!).find((p) => p.top < 6)!;
  const shell = visits.open(`map/${church.index}`)!.shell.faces.filter((face) => {
    const [a, b] = face.points, ys = face.points.map((p) => p[1]!);
    const across = (p: readonly number[]): number => (p[0]! - a![0]!) * (b![2]! - a![2]!) - (p[2]! - a![2]!) * (b![0]! - a![0]!);
    return Math.min(...ys) < .5 && face.points.every((p) => Math.abs(across(p)) < .02);
  });
  const ring = hall.rings[0]!;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, mid = [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2];
    const top = Math.max(0, ...shell.filter((face) => face.points.some((p, k) => {
      const q = face.points[(k + 1) % face.points.length]!, dx = q[0]! - p[0]!, dz = q[2]! - p[2]!, length = dx * dx + dz * dz;
      const t = length ? Math.max(0, Math.min(1, ((mid[0]! - p[0]!) * dx + (mid[1]! - p[2]!) * dz) / length)) : 0;
      return Math.hypot(mid[0]! - p[0]! - dx * t, mid[1]! - p[2]! - dz * t) < .3;
    })).flatMap((face) => face.points.map((p) => p[1]!)));
    assert.ok(top >= hall.top - 1e-6, `the hall wall ${i} stands ${top.toFixed(2)} of ${hall.top.toFixed(2)} units`);
  });
});

// The houses built against the Oude Kerk stand at least a storey (3 m), as their mapped heights say.
test("the houses against the Oude Kerk stand at least a storey tall", () => {
  const church = named("Oude Kerk"), parts = church.parts!.map((i) => map.buildings[i]!).filter((p) => p.base < .3);
  const near = (p: readonly number[], ring: readonly (readonly number[])[]): boolean => ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length]!, dx = b[0]! - a[0]!, dz = b[1]! - a[1]!;
    const t = Math.max(0, Math.min(1, ((p[0]! - a[0]!) * dx + (p[1]! - a[1]!) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(p[0]! - a[0]! - dx * t, p[1]! - a[1]! - dz * t) < .3;
  });
  const against = map.buildings.filter((b) => b.partOf === undefined && b !== church &&
    b.rings[0]!.some((p) => parts.some((part) => near(p, part.rings[0]!))));
  assert.ok(against.some((b) => b.index === 13147), "the canal house on the church's west side is against it");
  for (const b of against) assert.ok(b.top >= 1.25 - 1e-6, `map/${b.index} stands ${b.top} units`);
});
