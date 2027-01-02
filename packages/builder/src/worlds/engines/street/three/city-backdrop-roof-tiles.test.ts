import { expect, test, vi } from "vitest";
import type { TileLevel, TileSource } from "../../../shared/three/index.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { openingRoofTiles } from "./city-backdrop-roof-tiles.ts";

test("a new roof section changes only its own tile versions", () => {
  const level: TileLevel = { size: 96, from: 0, floor: 0, ceiling: 16, box: () => [0, 96, 0, 96], build: () => ({ flats: new Float32Array() }) };
  const levels = [level, level, level];
  const tiles: TileSource = { left: 0, near: 0, width: 384, depth: 192, levels };
  const roof = openingRoofTiles(tiles, { key: (size, [x]) => Math.floor(x / size), keyAt: (_, col) => col }, levels);
  const a = { centre: [10, 0] } as MapBuilding;
  const b = { centre: [210, 0] } as MapBuilding;
  const onA = vi.fn(), onB = vi.fn();
  const version = () => levels[1]?.drawnFrom?.(0, 0);

  roof.addRoofs([a], onA);
  const stamp = version();
  expect(stamp).toBeDefined();
  roof.addRoofs([b], onB);

  expect(tiles.generation?.()).toBe(2);
  expect(version()).toBe(stamp);
  expect(levels[1]?.drawnFrom?.(1, 0)).not.toBe(stamp);
  tiles.onTileDrawn?.(1, 0, 0);
  tiles.onTileDrawn?.(2, 0, 0);
  expect(onA).toHaveBeenCalledTimes(1);
  expect(onB).not.toHaveBeenCalled();
});
