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
  // The pavilion uses standard lamplight. The two panoramic rings now
  // emit their own amber colour, distinct from the white uplights and red beacons.
  let pavilion = 0, deck = 0, cafe = 0;
  let selfLitVerts = 0;
  for (let i = 0; i < data.length; i += 6) {
    const y = data[i + 1]!, blue = data[i + 5]!;
    if (y > maxY) maxY = y;
    if (blue < -2.5) {
      selfLitVerts++;
      const metres = y * CITY_UNIT;
      if (metres > 202 && metres < 210) {
        const r = data[i + 3]!, g = data[i + 4]!, b = -3 - blue;
        assert.ok(r > g && g > b && b > 0 && r * 1.15 < .9, "encoded warm amber pane below bloom");
        if (metres < 206) deck++;
        else cafe++;
      }
    } else if (blue < 0) {
      assert.ok(y * CITY_UNIT < 8, "standard lamp belongs to the pavilion");
      pavilion++;
    }
  }
  assert.ok(Math.abs(maxY * CITY_UNIT - 368) < 2, "backdrop landmark reaches 368 m (" + (maxY * CITY_UNIT).toFixed(1) + " m)");
  assert.deepEqual([pavilion, deck, cafe], [16 * 6, 24 * 6, 24 * 6], "every glazed panel emits on the right channel");
  const warmLampVerts = pavilion + deck + cafe;
  assert.ok(warmLampVerts > 100, "emissive warm-lamp vertices encoded in backdrop (" + warmLampVerts + ")");
  assert.ok(selfLitVerts > 500, "self-lit sphere and beacon vertices encoded in backdrop (" + selfLitVerts + ")");
});
