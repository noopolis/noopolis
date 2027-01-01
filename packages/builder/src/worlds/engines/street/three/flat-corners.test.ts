// Flat shader values come from a triangle's first corner (webgl-renderer.ts). A mesh either gives its three corners the
// same ones, or, like the far ground, is turned so that the corner it was laid out for comes first.
import { expect, it } from "vitest";
import { facadeFloats, Surface, terrainGroundFloats } from "../../../shared/three/index.ts";
import { cityIds } from "../layout/city-registry.ts";
import { cityMap, loadCityMap } from "../layout/city-map-data.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { buildHorizonDraw } from "./city-backdrop-horizon.ts";

// Buenos Aires is drawn as a plan, without a surveyed map.
const mapped = cityIds().filter((id) => id !== "buenos-aires");

// Triangles whose corners differ in what `flat` reads from a vertex.
function uneven(vertices: Float32Array, stride: number, flat: (vertex: Float32Array) => number | string): number {
  let count = 0;
  for (let at = 0; at < vertices.length; at += 3 * stride) {
    const [a, b, c] = [0, 1, 2].map((k) => flat(vertices.subarray(at + k * stride, at + (k + 1) * stride)));
    if (a !== b || b !== c) count++;
  }
  return count;
}
// What the model shader reads from a colour (shader-chunks.ts): the kind of lamp or glass, and the roof cover.
const modelFlat = (v: Float32Array): string => {
  const red = v[3]!, green = v[4]!, blue = v[5]!;
  const lamp = blue < -6.5 ? 5 : blue < -4.5 ? 4 : blue < -2.5 ? 2 : blue < 0 ? 1 : 0;
  return [lamp, green < 0, ...(red < 1.5 ? [] : [red, green, blue].map((n) => Math.floor(n / 2)))].join();
};
// Rutted basalt keeps the way to its wheel tracks in the code's fraction, which the ground shader does not read flat.
const groundFlat = (v: Float32Array): number => Math.floor(v[6]!) === Surface.ruttedBasalt ? Surface.ruttedBasalt : v[6]!;

it.each(mapped)("gives the three corners of every tile triangle of %s the same flat values", async (city) => {
  await loadCityMap(city);
  const { tiles } = cityBackdrop(cityMap(city), new Set());
  while (tiles.prepare && !tiles.prepare());
  let triangles = 0;
  for (const level of tiles.levels) {
    const columns = Math.ceil(tiles.width / level.size), rows = Math.ceil(tiles.depth / level.size);
    // The tiles on a diagonal line through the city: its middle, its edges, water, rails and squares.
    for (let column = 0; column < columns; column++) {
      const row = Math.min(rows - 1, Math.floor((column + 0.5) * rows / columns));
      if (!level.box(column, row)) continue;
      const { flats, facades = new Float32Array(), ground = new Float32Array(),
        paintings = new Float32Array(), decals = new Float32Array() } = level.build(column, row);
      const stride = tiles.groundFloats ?? 7;
      expect(uneven(flats, 6, modelFlat), `flats of ${column}/${row}`).toBe(0);
      expect(uneven(facades, facadeFloats, (v) => `${v[9]} ${Math.floor(v[3]! / 2)}`), `walls of ${column}/${row}`).toBe(0);
      expect(uneven(ground, stride, groundFlat), `ground of ${column}/${row}`).toBe(0);
      for (const art of [paintings, decals]) expect(uneven(art, 12, (v) => v.slice(8).join()), `paintings of ${column}/${row}`).toBe(0);
      triangles += flats.length / 18 + facades.length / 30 + ground.length / (3 * stride);
    }
  }
  expect(triangles).toBeGreaterThan(0);
}, 60_000);

it("turns the far ground, whose shore triangles mix land and water, so that the old last corner comes first", async () => {
  let mixed = 0;
  for (const city of mapped) {
    await loadCityMap(city);
    const map = cityMap(city), draw = map.horizon && buildHorizonDraw(map);
    if (!draw) continue;
    // The grid and its rim; the river's own water follows.
    const vertices = draw.vertices.read(), stride = terrainGroundFloats, grid = (map.horizon!.rows + 1) * (map.horizon!.cols + 1) * 6 * stride;
    for (let at = 0; at < grid; at += 3 * stride) {
      const corners = [0, 1, 2].map((k) => ({ x: vertices[at + k * stride]!, code: vertices[at + k * stride + 6]! }));
      if (new Set(corners.map(({ code }) => code)).size === 1) continue;
      mixed++;
      // Every triangle of the grid was laid out to end on its far column.
      if (corners[0]!.x < Math.max(...corners.map(({ x }) => x))) throw new Error(`${city}: the surface of the wrong corner at ${corners[0]!.x}`);
    }
  }
  expect(mixed).toBeGreaterThan(100);
}, 60_000);
