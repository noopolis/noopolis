// Guards that the near-camera detail's ground layer (road paint) uses the backdrop's ground stride: on a hilly map
// the ground carries normals (terrainGroundFloats), and paint written in the flat stride drew as screen-wide
// streaks once a modern city with terrain (Évian) painted its roads.
import { expect, it } from "vitest";
import { terrainGroundFloats } from "../../../shared/three/ground-shader.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityBackdrop } from "./city-backdrop.ts";

it("paints a hilly modern city's roads in the terrain ground stride with real normals", () => {
  const map = cityMap("evian");
  const { tiles } = cityBackdrop(map, new Set());
  while (tiles.prepare && !tiles.prepare());
  expect(tiles.groundFloats).toBe(terrainGroundFloats);
  const detail = tiles.levels.at(-1)!;
  let painted = 0;
  for (let row = 0; row < Math.ceil(tiles.depth / detail.size); row++)
    for (let column = 0; column < Math.ceil(tiles.width / detail.size); column++) {
      if (!detail.box(column, row)) continue;
      const { ground, layers } = detail.build(column, row);
      if (!ground?.length) continue;
      painted++;
      expect(ground.length % terrainGroundFloats).toBe(0);
      expect(layers?.at(-1)).toBe(ground.length / terrainGroundFloats);
      for (let i = 0; i < ground.length; i += terrainGroundFloats) {
        const ny = ground[i + 8]!;
        expect(ny > 0.5 && ny <= 1.0001, "an upward ground normal").toBe(true);
      }
    }
  expect(painted).toBeGreaterThan(10);
});
