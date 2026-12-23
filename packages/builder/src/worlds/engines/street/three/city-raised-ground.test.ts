// The ground draws layer by layer, whatever its depth. So the floor and track bed of a raised station need layers of
// their own, over the paint and tram rails of the street beneath, or those lines show on the platform.
import { expect, it } from "vitest";
import { groundFloats } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { Layer } from "./city-ground-layers.ts";
import { cityDetail } from "./city-detail.ts";
import { DetailIndex, TILE, tileGrid } from "./city-detail-index.ts";

// Higher than any kerb, bridge deck or street paint.
const RAISED = GROUND_Y + 3 / CITY_UNIT;

it.each(["berlin", "amsterdam", "paris", "tokyo"])("keeps the raised station floors of %s over the lines of the streets beneath", (city) => {
  const map = cityMap(city), index = new DetailIndex(map), detail = cityDetail(() => index), grid = tileGrid(map.bounds), [left, , near] = map.bounds;
  const tiles = new Set<number>();
  for (const { kind, box } of map.cover) {
    if (kind !== "platform") continue;
    for (let c = Math.floor((box[0] - left) / TILE); c <= Math.floor((box[1] - left) / TILE); c++)
      for (let r = Math.floor((box[2] - near) / TILE); r <= Math.floor((box[3] - near) / TILE); r++)
        if (c >= 0 && r >= 0 && c < grid.columns && r < grid.rows) tiles.add(r * grid.columns + c);
  }
  expect(tiles.size).toBeGreaterThan(0);
  const raised = new Set<number>(), street = new Set<number>();
  for (const tile of tiles) {
    const { ground = new Float32Array(), layers = [] } = detail.build(tile % grid.columns, Math.floor(tile / grid.columns));
    for (let layer = 0; layer + 1 < layers.length; layer++)
      for (let v = layers[layer]!; v < layers[layer + 1]!; v++) (ground[v * groundFloats + 1]! > RAISED ? raised : street).add(layer);
  }
  expect([...raised].filter((layer) => layer < Layer.raisedTrack)).toEqual([]);
  expect([...street].filter((layer) => layer >= Layer.raisedTrack)).toEqual([]);
  if (city === "berlin") expect([...raised].sort()).toEqual([Layer.raisedTrack, Layer.raisedFloor]);
}, 60_000);
