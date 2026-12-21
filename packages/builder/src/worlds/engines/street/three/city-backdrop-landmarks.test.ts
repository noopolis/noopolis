import assert from "node:assert/strict";
import { test } from "vitest";
import { centreOf } from "../layout/city-landmark-kit.ts";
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
  const [x, z] = centreOf(tower.rings[0]!);
  const pavilion = new Set<number>(), deck = new Set<number>(), cafe = new Set<number>();
  const beacons = new Set([263, 289, 315, 341, 361, 367.4]);
  let selfLitVerts = 0;
  // Locate each lit triangle by its centre. Subdividing a pane leaves its sector lit.
  for (let i = 0; i < data.length; i += 18) {
    maxY = Math.max(maxY, data[i + 1]!, data[i + 7]!, data[i + 13]!);
    const blue = data[i + 5]!;
    if (blue >= 0) continue;
    const mean = (axis: number) => (data[i + axis]! + data[i + axis + 6]! + data[i + axis + 12]!) / 3;
    const metres = mean(1) * CITY_UNIT;
    const angle = Math.atan2(mean(2) - z, mean(0) - x) / (2 * Math.PI) + 1;
    if (blue > -2.5) {
      assert.ok(metres < 8, "only pavilion windows use warm lamps");
      pavilion.add(Math.round(angle * 16) % 16);
    } else {
      selfLitVerts += 3;
      if (metres > 255) {
        for (const height of beacons) if (Math.abs(height - metres) < .5) beacons.delete(height);
      } else if (metres > 202 && metres < 210) {
        for (let v = 0; v < 18; v += 6) {
          const r = data[i + v + 3]!, g = data[i + v + 4]!, b = -3 - data[i + v + 5]!;
          assert.ok(r > g && g > b && b > 0 && r * 1.15 < .9, "encoded warm amber pane below bloom");
        }
        if (metres < 206) deck.add(Math.floor(angle * 24) % 24);
        else cafe.add(Math.floor(angle * 24) % 24);
      } else if (metres > 191.2 && metres < 222.8) assert.fail("steel must stay dark at " + metres + " m");
    }
  }
  assert.ok(Math.abs(maxY * CITY_UNIT - 368) < 2, "backdrop landmark reaches 368 m");
  for (const [name, lit, count] of [["pavilion", pavilion, 16], ["observation deck", deck, 24], ["restaurant", cafe, 24]] as const)
    for (let pane = 0; pane < count; pane++) assert.ok(lit.has(pane), name + " window " + pane + " is dark");
  assert.deepEqual([...beacons], [], "dark antenna beacons by height");
  assert.ok(selfLitVerts > 500, "self-lit sphere and beacon vertices encoded in backdrop (" + selfLitVerts + ")");
});
