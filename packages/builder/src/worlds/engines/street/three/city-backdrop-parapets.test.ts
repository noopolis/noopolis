import { describe, expect, it } from "vitest";
import { Parapet } from "../layout/surveyed-fronts.ts";
import { drawParapets } from "./city-backdrop-parapets.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

// Two walls that meet at (12, 0): along x facing -z, then along z facing +x.
const walls: ExposedEdge[] = [{ index: 0, a: [0, 0], b: [12, 0], length: 12 }, { index: 1, a: [12, 0], b: [12, 12], length: 12 }];
type Quad = { points: number[][]; color: readonly number[] };
function draw(balconies: { edge: number; columns: number; floors: number }[]): Quad[] {
  const quads: Quad[] = [], sink = { quad: (a: number[], b: number[], c: number[], d: number[], color: number[]) => { quads.push({ points: [a, b, c, d], color }); } } as unknown as BackdropSink;
  const shell = { building: { use: "house", rings: [[[0, 0], [12, 0], [12, 12], [0, 12]]] }, floor: 0, seed: 3, area: 144, grid: { bay: 1.5, ground: 1.6, storey: 1.3 } };
  drawParapets(sink, shell as unknown as Parameters<typeof drawParapets>[1], walls, balconies, shell.grid, 9);
  return quads;
}
const reach = (quads: Quad[]): number => Math.max(...quads.flatMap((q) => q.points.map((p) => -p[2]!)));

describe("balconies behind a parapet", () => {
  it("is one front over neighbouring columns, straight or in a curve", () => {
    const straight = draw([{ edge: 0, columns: 0b1100, floors: Parapet.plaster + 1 }]), round = draw([{ edge: 0, columns: 0b1100, floors: Parapet.plaster + Parapet.round + 1 }]);
    const xs = straight.flatMap((q) => q.points.map((p) => p[0]!));
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([3, 6]);
    expect(reach(straight)).toBeCloseTo(0.4, 5);
    expect(reach(round)).toBeGreaterThan(0.6);
    // A curve leaves the wall at both ends.
    expect(round.flatMap((q) => q.points).filter((p) => p[0] === 3).every((p) => Math.abs(p[2]!) < 1e-6)).toBe(true);
  });

  it("runs round a corner in one piece", () => {
    const quads = draw([{ edge: 0, columns: 1 << 7, floors: Parapet.plaster + 1 }, { edge: 1, columns: 1, floors: Parapet.plaster + 1 }]);
    // The corner stands out from both walls, and no side closes the balcony there.
    expect(quads.some((q) => q.points.some((p) => p[0]! > 12.2 && p[2]! < -0.2))).toBe(true);
    expect(quads.some((q) => q.points.every((p) => Math.abs(p[0]! - 12) < 1e-6))).toBe(false);
  });

  it("has the colour the photo shows, and leaves railings to the others", () => {
    const colour = (tone: number): string => draw([{ edge: 0, columns: 1, floors: tone + 1 }])[0]!.color.map((v) => v.toFixed(2)).join();
    expect(new Set([Parapet.plaster, Parapet.white, Parapet.red].map(colour)).size).toBe(3);
    expect(draw([{ edge: 0, columns: 1, floors: 1 }])).toEqual([]);
  });
});
