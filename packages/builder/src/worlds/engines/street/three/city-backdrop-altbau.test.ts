import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { drawAltbauFront, frontKind } from "./city-backdrop-altbau.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

type P3 = readonly [number, number, number];
const recorder = (): { sink: BackdropSink; points: P3[] } => {
  const points: P3[] = [];
  const sink = { quad: (...args: unknown[]) => { for (const a of args.slice(0, 4)) points.push(a as P3); } } as unknown as BackdropSink;
  return { sink, points };
};
const berlin = cityMap("berlin");
const find = (kind: string | undefined) => berlin.buildings.find((b) => !b.outline && !b.hidden && frontKind("berlin", b) === kind && b.use === "house")!;
// A front 12 units long along x, the street to the north (negative z).
const front: ExposedEdge[] = [{ index: 0, a: [0, 0], b: [12, 0], length: 12 }];
const dress = (kind: string | undefined, eave = 9): P3[] => {
  const { sink, points } = recorder();
  drawAltbauFront(sink, "berlin", { building: find(kind), floor: 0, top: 11, seed: 3, area: 300 }, front, eave);
  return points;
};

describe("Berlin fronts", () => {
  it("an Altbau front carries stacked balconies on the street side and a cornice under its eave, never above it", () => {
    const points = dress("altbau");
    expect(points.length).toBeGreaterThan(0);
    expect(points.every((p) => p[2] <= 1e-9 && p[2] > -0.45)).toBe(true);
    expect(Math.max(...points.map((p) => p[1]))).toBeLessThanOrEqual(9);
    const levels = new Set(points.filter((p) => p[2] < -0.39).map((p) => Math.round(p[1] * 10)));
    expect(levels.size).toBeGreaterThanOrEqual(4);
    expect(Math.min(...points.map((p) => p[1]))).toBeGreaterThan(1.2);
  });

  it("a Plattenbau front carries loggia stacks, and a postwar or Amsterdam house nothing", () => {
    const slab = dress("platte", 20);
    expect(slab.filter((p) => Math.abs(p[2] + 0.34) < 1e-6).length).toBeGreaterThan(0);
    expect(dress(undefined).length).toBe(0);
    const amsterdam = cityMap("amsterdam").buildings.find((b) => b.use === "house" && !b.outline)!;
    expect(frontKind("amsterdam", amsterdam)).toBeUndefined();
  });
});

describe("Berlin stucco", () => {
  it("paints Berlin's walls in the facade shader's Gruenderzeit stucco mode, and leaves Amsterdam's plain", async () => {
    const { cityBackdrop } = await import("./city-backdrop.ts");
    expect(cityBackdrop(berlin, new Set()).facadeMode).toBe(2);
    expect(cityBackdrop(cityMap("amsterdam"), new Set()).facadeMode).toBeUndefined();
  });
});
