import { expect, test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { terrainGroundFloats as FLOATS } from "../../../shared/three/index.ts";
import { buildHorizonDraw } from "./city-backdrop-horizon.ts";

test("the coarse land round Rome never passes over a street of the city", () => {
  const map = cityMap("rome"), vertices = buildHorizonDraw(map)!.vertices.read(), over: string[] = [];
  const cells = new Map<string, number[]>(), CELL = 32, key = (x: number, z: number): string => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
  for (let at = 0; at < vertices.length; at += FLOATS * 3) {
    const xs = [0, 1, 2].map((k) => vertices[at + k * FLOATS]!), zs = [0, 1, 2].map((k) => vertices[at + k * FLOATS + 2]!);
    if (Math.max(...xs) - Math.min(...xs) > 200 || Math.max(...zs) - Math.min(...zs) > 200) continue;
    for (let x = Math.floor(Math.min(...xs) / CELL); x <= Math.floor(Math.max(...xs) / CELL); x++)
      for (let z = Math.floor(Math.min(...zs) / CELL); z <= Math.floor(Math.max(...zs) / CELL); z++) {
        const list = cells.get(x + "," + z);
        if (list) list.push(at); else cells.set(x + "," + z, [at]);
      }
  }
  let asked = 0;
  for (const { points } of map.ways) for (const [x, z] of points) for (const at of cells.get(key(x, z)) ?? []) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2].flatMap((k) => [...vertices.subarray(at + k * FLOATS, at + k * FLOATS + 3)]) as [number, number, number, number, number, number, number, number, number];
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-9) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
    if (u < 0 || v < 0 || u + v > 1) continue;
    asked++;
    const rise = u * ay + v * by + (1 - u - v) * cy - GROUND_Y - map.groundOffset(x, z);
    if (rise > 0.3) over.push(`${x.toFixed(0)},${z.toFixed(0)} by ${rise.toFixed(1)}`);
  }
  expect(asked).toBeGreaterThan(500);
  expect(over).toEqual([]);
}, 60_000);
