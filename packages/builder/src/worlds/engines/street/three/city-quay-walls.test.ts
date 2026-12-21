import assert from "node:assert/strict";
import { test } from "vitest";
import { waterLevel } from "../layout/city-canal-level.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawBridgeArches, drawQuayWalls } from "./city-quay-walls.ts";

const map = cityMap("amsterdam"), water = waterLevel("amsterdam");

test("the quay walls rise from under the sunken water to the coping at street level", () => {
  const sink = new BackdropSink();
  drawQuayWalls(sink, map, map.water.slice(0, 40));
  const flats = sink.result(), heights = flats.filter((_, i) => i % 6 === 1);
  assert.ok(heights.length > 1000, heights.length + " wall vertices");
  assert.ok(Math.min(...heights) < water && Math.max(...heights) > GROUND_Y, "the walls span the drop");
  assert.ok(Math.max(...heights) < GROUND_Y + 0.01, "no wall stands over the coping");
});

test("every bridge over the canals stands on an arch springing from just over the water", () => {
  const sink = new BackdropSink(), bridges = map.ways.map((_, i) => i);
  drawBridgeArches(sink, map, bridges);
  const heights = sink.result().filter((_, i) => i % 6 === 1);
  assert.ok(heights.length > 1000);
  assert.ok(Math.min(...heights) > water, "no arch dips into the water");
});

test("a city whose water lies flush with its streets draws no walls or arches", () => {
  const flush = { ...map, city: "florence" }, sink = new BackdropSink();
  drawQuayWalls(sink, flush, map.water);
  drawBridgeArches(sink, flush, map.ways.map((_, i) => i));
  assert.equal(sink.result().length, 0);
});
