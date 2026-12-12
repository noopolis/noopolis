import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { gableShape } from "../layout/city-gable-shapes.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawCanalHouse, frontGable } from "./city-canal-gables.ts";
import { DetailIndex } from "./city-detail-index.ts";

describe("canal house gables", () => {
  const map = cityMap("amsterdam"), index = new DetailIndex(map);
  const houses = map.buildings.filter((b) => !b.hidden && !b.outline && b.roofModel);
  const dressed = (year: (y: number) => boolean) => houses.filter((b) => year(b.year)).map((b) => ({ b, front: frontGable(index, b, b.roofModel!) }))
    .filter((h) => h.front).slice(0, 30);

  it("stands a dated house's front gable over its ridge, facing the road, with a beam under its top", () => {
    const old = dressed((y) => y >= 1640 && y < 1790);
    expect(old.length).toBe(30);
    for (const { b, front } of old) {
      const shell = shellOf(b, b, map.city), sink = new BackdropSink(1 << 12);
      expect(drawCanalHouse(sink, index, b, b.roofModel!, shell.wall, shell.seed)).toBe(true);
      const vertices = sink.result(), [nx, nz] = front!.normal;
      let top = -Infinity, out = 0;
      for (let i = 0; i < vertices.length; i += 6) {
        top = Math.max(top, vertices[i + 1]!);
        out = Math.max(out, (vertices[i]! - front!.a[0]) * nx + (vertices[i + 2]! - front!.a[1]) * nz);
      }
      if (gableShape(b.year, b.use, shell.seed, front!.width)) expect(top).toBeGreaterThan(GROUND_Y + front!.eave + front!.rise);
      // The hoisting beam reaches out over the street.
      expect(out).toBeGreaterThan(0.4);
      expect(index.nearestRoad(front!.a[0] + nx, front!.a[1] + nz, 13)).not.toBeNull();
    }
  });

  it("leaves a modern house's front plain: no period gable and no beam", () => {
    const modern = dressed((y) => y >= 1960);
    expect(modern.length).toBeGreaterThan(5);
    for (const { b, front } of modern) {
      const shell = shellOf(b, b, map.city), sink = new BackdropSink(1 << 12);
      drawCanalHouse(sink, index, b, b.roofModel!, shell.wall, shell.seed);
      expect(gableShape(b.year, b.use, shell.seed, front!.width)).toBeUndefined();
      expect(sink.result().length).toBe(0);
    }
  });
});
