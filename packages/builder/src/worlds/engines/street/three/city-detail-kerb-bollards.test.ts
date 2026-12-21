import { describe, expect, it } from "vitest";
import type { BackdropSink, Rgb } from "./city-backdrop-sink.ts";
import { BOLLARD_GAP, kerbBollards, linesKerbs } from "./city-detail-kerb-bollards.ts";

type P3 = readonly [number, number, number];
const RED: Rgb = [0.37, 0.13, 0.1], CAP: Rgb = [0.43, 0.16, 0.13];
const recorder = (): { sink: BackdropSink; points: P3[] } => {
  const points: P3[] = [];
  const sink = { quad: (...args: unknown[]) => { for (const a of args.slice(0, 4)) points.push(a as P3); } } as unknown as BackdropSink;
  return { sink, points };
};

describe("Amsterdammertjes", () => {
  it("line only Amsterdam's ordinary streets", () => {
    expect(linesKerbs("amsterdam", "street")).toBe(true);
    expect(linesKerbs("amsterdam", "main")).toBe(false);
    expect(linesKerbs("paris", "street")).toBe(false);
  });

  it("stand evenly along a kerb run, on the sidewalk side, waist high", () => {
    const { sink, points } = recorder();
    const count = kerbBollards(sink, [0, 0], [4, 0], [2, 1], 0.2, RED, CAP);
    expect(count).toBe(Math.floor(4 / BOLLARD_GAP));
    expect(points.every((p) => p[2] > 0.05 && p[2] < 0.15)).toBe(true);
    expect(Math.max(...points.map((p) => p[1])) - 0.2).toBeCloseTo(0.34, 5);
    const xs = [...new Set(points.map((p) => Math.round(p[0] * 10) / 10))];
    expect(Math.min(...xs)).toBeGreaterThan(0.3);
    expect(Math.max(...xs)).toBeLessThan(3.7);
  });

  it("follow the side the sidewalk lies on and skip a run shorter than one gap", () => {
    const { sink, points } = recorder();
    kerbBollards(sink, [0, 0], [4, 0], [2, -1], 0, RED, CAP);
    expect(points.every((p) => p[2] < -0.05)).toBe(true);
    expect(kerbBollards(recorder().sink, [0, 0], [BOLLARD_GAP * 0.9, 0], [0, 1], 0, RED, CAP)).toBe(0);
  });

  it("leave out a post where the kerb runs into a building, even by its edge", () => {
    const all = recorder(), some = recorder();
    kerbBollards(all.sink, [0, 0], [4, 0], [2, 1], 0, RED, CAP);
    // A wall face at x = 2.05: the post centred just short of it would still poke through.
    kerbBollards(some.sink, [0, 0], [4, 0], [2, 1], 0, RED, CAP, (x) => x > 2.05);
    expect(some.points.length).toBeGreaterThan(0);
    expect(some.points.length).toBeLessThan(all.points.length);
    expect(Math.max(...some.points.map((p) => p[0]))).toBeLessThan(2.05);
  });
});
