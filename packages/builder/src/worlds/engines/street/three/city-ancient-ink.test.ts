import { describe, expect, it } from "vitest";
import { ancientFinishId, type AncientFinish, ancientPaint, citySolids, illuminated, outlook, grained, type Point, WAYS } from "../../../shared/layout/index.ts";
import { asMesh, finishInk, readRoofInk } from "../../../shared/three/index.ts";
import { buildingFinishes } from "../layout/ancient-finishes.ts";
import { POMPEII_LM as C } from "../layout/skin-pompeii-landmarks.ts";
import { solidTriangles } from "./city-backdrop-landmarks.ts";
import { FacadeSink } from "./city-backdrop-sink.ts";

const oakRgb = [0x8d, 0x6a, 0x48].map((c) => c / 255);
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
  it("carries the way of a grain beside the colour, in every corner and shade", () => {
    const m = citySolids(), points: Point[] = [[0, 0, 0], [1, 0, 0], [1, 0, 1]], oak = ancientPaint("timber", "#8d6a48");
    for (const [x, z] of [[1, 0], [0, 1], [-3, 2]] as const) { m.face(points, grained(oak, x, z)); m.face(points, grained(oak, x, z), 1, [.5, 1, 1]); }
    m.face(points, oak);
    const v = asMesh(m).vertices, plain = v.length - 18;
    for (let at = 0; at < plain; at += 6) {
      const [x, z] = ([[1, 0], [0, 1], [-3, 2]] as const)[Math.floor(at / 36)]!, dim = Math.floor(at / 18) % 2 && at % 18 === 0 ? .5 : 1, angle = Math.floor(v[at + 4]! / 2) / WAYS * 2 * Math.PI;
      expect(Math.abs(Math.cos(angle) * z - Math.sin(angle) * x) / Math.hypot(x, z)).toBeLessThan(.013);
      expect(Math.floor(v[at + 5]! / 2), "a length, so that the shader sees a way").toBe(1);
      readRoofInk([v[at + 3]!, v[at + 4]!, v[at + 5]!])[0].forEach((c, k) => { expect(c).toBeCloseTo(oakRgb[k]! * dim, 5); });
    }
    for (let at = plain; at < v.length; at += 6) expect([v[at + 4]! < 1, v[at + 5]! < 1]).toEqual([true, true]);
  });
});
