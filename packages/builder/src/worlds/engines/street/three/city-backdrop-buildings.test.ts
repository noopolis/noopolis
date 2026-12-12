import { expect, test } from "vitest";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { drawBuildings } from "./city-backdrop-buildings.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";

function house(index: number, x: number, h: number, gz: number): MapBuilding {
  return { index, use: "house", roof: "flat", base: 0, top: h, year: 0, centre: [x + 2, 3], box: [x, x + 4, 0, 6],
    rings: [[[x, 0], [x + 4, 0], [x + 4, 6], [x, 6]]],
    roofModel: { base: 0, pieces: [{ planes: [{ x, z: 0, h, gx: 0, gz }] }] } };
}

function partyWall(mine: MapBuilding, neighbour: MapBuilding) {
  const facades = new FacadeSink(512);
  drawBuildings(new BackdropSink(128), { facades, red: new Map() }, [mine], [neighbour], () => undefined);
  const buffer = facades.result(), triangles = [];
  for (let i = 0; i < buffer.length; i += 30) {
    const tri = [i, i + 10, i + 20].map(j =>
      ({ x: buffer[j]!, y: buffer[j + 1]! - GROUND_Y, z: buffer[j + 2]!, roof: buffer[j + 8]! }));
    if (tri.every(p => p.x === 4)) triangles.push(tri);
  }
  return triangles;
}

test("a party wall ending at its neighbour's roof emits only the triangle with area", () => {
  const triangles = partyWall(house(0, 0, 5, 0), house(1, 4, 2, 0.75));
  expect(triangles).toHaveLength(1);
  expect(new Set(triangles[0]!.map(p => [p.z, p.y].join())).size).toBe(3);
});

test("crossing roofs split the exposed wall at the crossing in both directions", () => {
  const a = house(0, 0, 5, 0), b = house(1, 4, 2, 1);
  for (const [mine, neighbour] of [[a, b], [b, a]] as const) {
    const triangles = partyWall(mine, neighbour);
    const points = triangles.flat();
    expect(points.some(p => Math.abs(p.z - 3) < 0.001 && Math.abs(p.y - 5) < 0.001)).toBe(true);
    expect(triangles).toHaveLength(1);
    for (const p of points) {
      expect(p.y).toBeLessThanOrEqual(p.roof + 0.0001);
      expect(p.z * (mine === a ? 1 : -1)).toBeLessThanOrEqual((mine === a ? 3 : -3) + 0.001);
    }
  }
});
