import { describe, expect, it } from "vitest";
import { Rail } from "../layout/surveyed-fronts.ts";
import { drawHungBalconies } from "./city-backdrop-hung-balconies.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

// Two walls that meet at (12, 0): along x facing -z, then along z facing +x.
const walls: ExposedEdge[] = [{ index: 0, a: [0, 0], b: [12, 0], length: 12 }, { index: 1, a: [12, 0], b: [12, 12], length: 12 }];
type Quad = { points: number[][]; color: readonly number[] };
function draw(balconies: { edge: number; columns: number; floors: number }[]): Quad[] {
  const quads: Quad[] = [], sink = { quad: (a: number[], b: number[], c: number[], d: number[], color: number[]) => { quads.push({ points: [a, b, c, d], color }); } } as unknown as BackdropSink;
  const shell = { building: { use: "house", rings: [[[0, 0], [12, 0], [12, 12], [0, 12]]] }, floor: 0, seed: 3, area: 144, grid: { bay: 1.5, ground: 1.6, storey: 1.3 } };
  drawHungBalconies(sink, shell as unknown as Parameters<typeof drawHungBalconies>[1], walls, balconies, shell.grid, 9);
  return quads;
}
const reach = (quads: Quad[]): number => Math.max(...quads.flatMap((q) => q.points.map((p) => -p[2]!)));

describe("balconies of a street photo", () => {
  it("is one front over neighbouring columns, straight or in a curve", () => {
    const straight = draw([{ edge: 0, columns: 0b1100, floors: Rail.plaster + 1 }]), round = draw([{ edge: 0, columns: 0b1100, floors: Rail.plaster + Rail.round + 1 }]);
    const xs = straight.flatMap((q) => q.points.map((p) => p[0]!));
    // From the outer side of the first window to that of the last.
    expect(Math.min(...xs)).toBeCloseTo(3.15, 5);
    expect(Math.max(...xs)).toBeCloseTo(5.85, 5);
    expect(reach(straight)).toBeCloseTo(0.4, 5);
    expect(reach(round)).toBeGreaterThan(0.6);
    // A curve leaves the wall at both ends.
    expect(round.flatMap((q) => q.points).filter((p) => Math.abs(p[0]! - 3.15) < 1e-6).every((p) => Math.abs(p[2]!) < 1e-6)).toBe(true);
  });

  it("runs round a corner in one piece", () => {
    const quads = draw([{ edge: 0, columns: 1 << 7, floors: Rail.plaster + 1 }, { edge: 1, columns: 1, floors: Rail.plaster + 1 }]);
    // The corner stands out from both walls, and no side closes the balcony there.
    expect(quads.some((q) => q.points.some((p) => p[0]! > 12.2 && p[2]! < -0.2))).toBe(true);
    expect(quads.some((q) => q.points.every((p) => Math.abs(p[0]! - 12) < 1e-6))).toBe(false);
  });

  it("is closed as the photo shows: a parapet, glass, or bars to see through", () => {
    const area = (rail: number): number => draw([{ edge: 0, columns: 0b10, floors: rail + 1 }]).filter(({ points }) => points.every((p) => p[2]! < -0.39))
      .reduce((sum, { points: [a, b, c] }) => sum + Math.abs(b![0]! - a![0]!) * Math.abs(c![1]! - b![1]!), 0);
    const colour = (rail: number): string => draw([{ edge: 0, columns: 0b10, floors: rail + 1 }])[0]!.color.join();
    expect(new Set([0, Rail.plaster, Rail.white, Rail.red, Rail.glass].map(colour)).size).toBe(5);
    expect(area(0)).toBeLessThan(0.6 * area(Rail.plaster));
    expect(reach(draw([{ edge: 0, columns: 0b10, floors: Rail.glass + Rail.flush + 1 }]))).toBeCloseTo(0.03, 5);
  });
});
