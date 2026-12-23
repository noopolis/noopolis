import { describe, expect, it } from "vitest";
import { ancientFinishId, type AncientFinish, ancientPaint, citySolids, illuminated, outlook, type Point } from "../../../shared/layout/index.ts";
import { asMesh, finishInk, readRoofInk } from "../../../shared/three/index.ts";
import { buildingFinishes } from "../layout/ancient-finishes.ts";
import { POMPEII_LM as C } from "../layout/skin-pompeii-landmarks.ts";
import { solidTriangles } from "./city-backdrop-landmarks.ts";
import { FacadeSink } from "./city-backdrop-sink.ts";

describe("triangle finish encoding", () => {
  it("distinguishes every face override from plain paint, lamps and windows in both vertex layouts", () => {
    const m = citySolids(), sink = new FacadeSink(128);
    m.finishes = buildingFinishes("pompeii")?.palette;
    const points: Point[] = [[0, 0, 0], [1, 0, 0], [1, 1, 0]];
    // The garden finishes stay on the walls of the tiles; no solid carries them.
    const tags = (Object.keys(ancientFinishId) as (keyof typeof ancientFinishId)[]).filter((name): name is AncientFinish => !name.startsWith("garden"));
    for (const name of tags) {
      m.face(points, ancientPaint(name, C.marble), 1, [.5, .9, 1]);
      sink.vertex(0, 0, 0, [230 / 255, 0, 0], .5, 0, 0, 0, 0, name);
    }
    m.face(points, illuminated(C.marble));
    m.face(points, outlook(C.marble));
    m.finishes = undefined;
    m.face(points, C.marble);
    expect(m.faces.slice(0, tags.length).map(f => f.paint.finish)).toEqual(tags);
    const v = asMesh(m).vertices, walls = sink.result(), backdrop = solidTriangles(m);
    const red = tags.map((tag, i) => {
      const expected = finishInk(115 / 255, tag);
      expect(v[i * 18 + 3]).toBeCloseTo(expected);
      expect(walls[i * 10 + 3]).toBeCloseTo(expected);
      expect(v[i * 18 + 15]).toBeCloseTo(expected + 115 / 255);
      expect(backdrop[i * 18 + 3]).toBeCloseTo(expected + 115 / 255);
      const [color, roof] = readRoofInk([expected,.2,.3]);
      expect(roof).toBeUndefined();
      expect(color[0]).toBeCloseTo(115 / 255);
      expect(expected).toBeGreaterThan(16);
      return expected;
    });
    expect(new Set(red).size).toBe(tags.length);
    expect(v.at(-49)).toBeLessThan(0);
    expect(v.at(-32)).toBeLessThan(0);
    expect(v.at(-15)).toBeCloseTo(230 / 255);
  });
});
