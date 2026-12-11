import { describe, expect, it } from "vitest";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { ELM_REACH, ELM_TOP, drawTrees } from "./city-backdrop-lines.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";

const trees: [number, number][] = Array.from({ length: 12 }, (_, i) => [i * 9, (i % 3) * 7]);
const draw = (city: string, which: number[]): Float32Array => {
  const sink = new BackdropSink(1 << 12);
  drawTrees(sink, trees, which, city);
  return sink.result();
};
// Each vertex's height and brightness (the largest colour channel).
const vertices = (floats: Float32Array): { y: number; light: number }[] =>
  Array.from({ length: floats.length / 6 }, (_, i) => ({ y: floats[i * 6 + 1]!, light: Math.max(floats[i * 6 + 3]!, floats[i * 6 + 4]!, floats[i * 6 + 5]!) }));

describe("Amsterdam elms", () => {
  it("cost at most 34 triangles each, a few more than the plain crown's 30", () => {
    expect(draw("amsterdam", [0]).length / 18).toBeLessThanOrEqual(34);
    expect(draw("paris", [0]).length / 18).toBe(30);
  });

  it("keep inside the reach a house tile's box and the ghosts allow a tree, whatever their seed", () => {
    const many: [number, number][] = Array.from({ length: 3000 }, (_, i) => [(i % 60) * 10, Math.floor(i / 60) * 10]), sink = new BackdropSink(1 << 20);
    drawTrees(sink, many, many.map((_, i) => i), "amsterdam");
    const floats = sink.result();
    for (let v = 0; v < floats.length; v += 6) {
      const x = floats[v]!, z = floats[v + 2]!;
      expect(Math.hypot(x - Math.round(x / 10) * 10, z - Math.round(z / 10) * 10)).toBeLessThanOrEqual(ELM_REACH + 1e-4);
      expect(floats[v + 1]!).toBeLessThanOrEqual(GROUND_Y + ELM_TOP + 1e-4);
    }
  });

  it("are lit on top and shaded underneath", () => {
    const crown = vertices(draw("amsterdam", [0])).slice(12);
    const low = Math.min(...crown.map((v) => v.y)), high = Math.max(...crown.map((v) => v.y));
    const mean = (pick: (y: number) => boolean) => {
      const chosen = crown.filter((v) => pick(v.y));
      return chosen.reduce((sum, v) => sum + v.light, 0) / chosen.length;
    };
    expect(mean((y) => y > low + 0.75 * (high - low))).toBeGreaterThan(mean((y) => y < low + 0.25 * (high - low)) * 1.4);
  });

  it("shade softly across each leaf facet instead of one flat colour per facet", () => {
    const crown = vertices(draw("amsterdam", [0])).slice(12);
    let graded = 0;
    for (let i = 0; i < crown.length; i += 3) if (Math.abs(crown[i]!.light - crown[i + 2]!.light) > 0.02) graded++;
    expect(graded).toBeGreaterThan(crown.length / 3 * 0.8);
  });

  it("each grow an outline of their own", () => {
    const outline = (i: number): string => {
      const [x, z] = trees[i]!;
      return vertices(draw("amsterdam", [i])).map((v) => v.y.toFixed(2)).join() + ":" + x + z;
    };
    const shapes = new Set(trees.map((_, i) => outline(i).split(":")[0]));
    expect(shapes.size).toBeGreaterThan(trees.length * 0.75);
  });
});
