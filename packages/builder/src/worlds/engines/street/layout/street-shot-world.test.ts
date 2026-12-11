import assert from "node:assert/strict";
import { test } from "vitest";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import type { StreetBuilding } from "./street-scene.ts";
import { roomLevels, shotWorld } from "./street-shot-world.ts";

// A square map building from -2 to 2 on both axes, up to 3 units, and a fake map that finds it anywhere.
const block = (extra: Partial<MapBuilding> = {}): MapBuilding =>
  ({ rings: [[[-2, -2], [2, -2], [2, 2], [-2, 2]]], top: 3, base: 0, ...extra }) as unknown as MapBuilding;
const mapOf = (...buildings: MapBuilding[]): CityMap => ({ buildingsNear: () => buildings, groundOffset: () => 0 }) as unknown as CityMap;
// A three-storey place without a plan frame: a box 4 wide and 6 deep at (10, 0), 3 tall.
const place = { x: 10, z: 0, shell: { width: 4, depth: 6, base: 0, height: 3 }, plan: { floors: [[], [], []] } } as unknown as StreetBuilding;

test("outdoors the eye keeps out of the map's buildings, under their roofs, and out of passing vehicles", () => {
  const world = shotWorld(mapOf(block()), undefined, [{ x: 6, z: 0, r: 1, top: 2 }]);
  assert.equal(world.open(0, 1, 0), false, "inside the walls");
  assert.equal(world.open(0, 3.5, 0), true, "well over the roof");
  assert.equal(world.open(3, 1, 0), true, "in the street beside it");
  assert.equal(world.open(3, -.1, 0), false, "under the ground");
  assert.equal(world.open(6.5, 1, 0), false, "inside a tram");
  assert.equal(world.open(6.5, 2.5, 0), true, "over the tram");
  assert.equal(shotWorld(mapOf(block({ hidden: true }))).open(0, 1, 0), true, "a building the map hides stands nowhere");
});

test("indoors the eye stays on the subject's floor, between its floor and ceiling and inside its walls", () => {
  assert.deepEqual(roomLevels({ building: place, floor: 1 }), { base: 1, ceiling: 2 });
  assert.deepEqual(roomLevels({ building: place, floor: 9 }), { base: 2, ceiling: 3 }, "a floor past the top is the top floor");
  const world = shotWorld(mapOf(), { building: place, floor: 1 });
  assert.equal(world.open(10, 1.5, 0), true);
  assert.equal(world.open(10, 2.5, 0), false, "on the floor above");
  assert.equal(world.open(10, .5, 0), false, "on the floor below");
  assert.equal(world.open(12.5, 1.5, 0), false, "through the wall");
  assert.equal(world.open(10, 1.5, 2.8), true, "the box is deeper than wide");
});
