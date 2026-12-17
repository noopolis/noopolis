import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawLandmark } from "./city-backdrop-landmarks.ts";

test("drawLandmark draws Berliner Fernsehturm at 368 m and encodes warm lamps and self-lit glow for backdrop tiles", () => {
  const map = cityMap("berlin");
  const tower = map.buildings.find((b) => b.name === "Berliner Fernsehturm" && !b.hidden && b.partOf === undefined)!;
  assert.ok(tower, "Berliner Fernsehturm exists in Berlin map");
  const sink = new BackdropSink(1 << 14);
  drawLandmark(sink, map, tower);
  const data = sink.result();
  assert.ok(data.length > 0 && data.length % 18 === 0, "whole 6-float triangles emitted");
  let maxY = 0;
  let pavilion = 0, deck = 0, cafe = 0, beacons = 0;
  let selfLitVerts = 0;
  for (let i = 0; i < data.length; i += 6) {
    const y = data[i + 1]!, blue = data[i + 5]!;
    if (y > maxY) maxY = y;
    const metres = y * CITY_UNIT;
    if (blue < -2.5) {
      selfLitVerts++;
      if (metres > 202 && metres < 206) deck++;
      if (metres > 206 && metres < 210) cafe++;
      if (metres > 255) beacons++;
    } else if (blue < 0) {
      assert.ok(metres < 8, "only pavilion windows use the warm lamp encoding");
      pavilion++;
    }
  }
  assert.ok(Math.abs(maxY * CITY_UNIT - 368) < 2, "backdrop landmark reaches 368 m (" + (maxY * CITY_UNIT).toFixed(1) + " m)");
  // Each pane contributes two triangles. The ball has two independently lit rings above the pavilion.
  assert.equal(pavilion, 16 * 6, "all pavilion windows use warm lamps");
  assert.equal(deck, 24 * 6, "each observation deck pane has its own glow");
  assert.equal(cafe, 24 * 6, "each restaurant pane has its own glow");
  assert.equal(beacons, 6 * 10 * 6, "all six antenna beacons glow");
  assert.ok(selfLitVerts > 500, "self-lit sphere and beacon vertices encoded in backdrop (" + selfLitVerts + ")");
});
