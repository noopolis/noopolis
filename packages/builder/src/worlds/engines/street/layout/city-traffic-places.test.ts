import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { describe, it } from "vitest";
import { parkedHalfSize } from "./city-traffic-places.ts";

type Spot = readonly number[];
type Bay = { readonly spots: readonly Spot[] };
type Baked = { readonly scale: number; readonly parking: readonly Bay[]; readonly depots: readonly Bay[]; readonly taxiRanks: readonly Bay[] };

const citiesDir = new URL("../../../../../../registry/cities/", import.meta.url);

function corners(spot: Spot, halfLen: number, halfWidth: number): [number, number][] {
  const [x = 0, , z = 0, yaw = 0] = spot, c = Math.cos(yaw), s = Math.sin(yaw);
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a = 0, b = 0]) =>
    [x + c * halfLen * a - s * halfWidth * b, z + s * halfLen * a + c * halfWidth * b]);
}

// Separating axis test for two convex quads.
function overlap(a: [number, number][], b: [number, number][]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const p = poly[i]!, q = poly[(i + 1) % 4]!;
      const ax = p[1] - q[1], az = q[0] - p[0];
      const pa = a.map((v) => v[0] * ax + v[1] * az), pb = b.map((v) => v[0] * ax + v[1] * az);
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
  }
  return true;
}

describe("baked parking bays", () => {
  const cities = readdirSync(citiesDir).filter((id) => existsSync(new URL(`${id}/traffic.json`, citiesDir)));
  it("covers the baked cities", () => assert.ok(cities.length >= 8, cities.join()));
  for (const id of cities) {
    it(`hold full-size cars apart in ${id}`, () => {
      const baked = JSON.parse(readFileSync(new URL(`${id}/traffic.json`, citiesDir), "utf8")) as Baked;
      const [halfLen, halfWidth] = parkedHalfSize(baked.scale);
      const quads = [...baked.parking, ...baked.depots, ...baked.taxiRanks]
        .flatMap((bay) => bay.spots).map((spot) => corners(spot, halfLen, halfWidth));
      const clashes: number[][] = [];
      for (let i = 0; i < quads.length; i++) {
        for (let k = i + 1; k < quads.length; k++) if (overlap(quads[i]!, quads[k]!)) clashes.push([i, k]);
      }
      assert.deepEqual(clashes, [], `${id}: ${clashes.length} parked cars overlap`);
    });
  }
});
