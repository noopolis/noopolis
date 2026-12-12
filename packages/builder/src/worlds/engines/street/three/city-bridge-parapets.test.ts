import { describe, expect, it } from "vitest";
import type { Point2 } from "../../../shared/layout/index.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { onBridgeDeck } from "../layout/city-bridge-decks.ts";
import { drawParapets } from "./city-bridge-parapets.ts";

describe("drawParapets", () => {
  it("ends a bridge's walls where they come ashore, so none stands on land beside its deck", () => {
    // Muntplein in Amsterdam: bridge ways run on past the Singel onto the square, whose ground beside them is land.
    const map = cityMap("amsterdam"), sink = new BackdropSink(1 << 16);
    drawParapets(sink, map.ways, map.city, map);
    const data = sink.result(), ashore: Point2[] = [];
    for (let o = 0; o + 35 < data.length; o += 36) {
      const a: Point2 = [data[o]!, data[o + 2]!], b: Point2 = [data[o + 6]!, data[o + 8]!], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const m: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (length < 1e-3 || Math.hypot(m[0] - 16, m[1] - 284) > 18) continue;
      // Half a unit either side of the face: no water, and bare land on one of them.
      const sides = [1, -1].map((s): Point2 => [m[0] - ((b[1] - a[1]) / length) * s * 0.5, m[1] + ((b[0] - a[0]) / length) * s * 0.5]);
      if (!sides.some((p) => onWater(map, ...p)) && sides.some((p) => !onBridgeDeck(map, ...p))) ashore.push(m);
    }
    expect(ashore).toEqual([]);
  });
});
