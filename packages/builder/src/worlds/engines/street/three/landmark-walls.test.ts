import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { mapVisits } from "../layout/city-map-visit.ts";
import { landmarkWallGaps } from "./landmark-wall-gaps-test-support.ts";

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
test("the Oude Kerk, the Westerkerk and the Paleis show no street through their walls when opened", () => {
  for (const name of ["Oude Kerk", "Westerkerk", "Koninklijk Paleis"]) {
    const spots = gapSpots(name);
    assert.deepEqual(spots, [], `${name} has wall gaps at ${spots.slice(0, 6).join(" ")}`);
  }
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
