import { expect, it } from "vitest";
import { DOT_INSTANCE_FLOATS } from "../../../shared/layout/index.ts";
import { trafficInstances } from "../../../shared/three/index.ts";
import { trafficBlend, trafficSample } from "./street-traffic-blend.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

const frame = (ids: string[], x: number[]): DrawnTraffic => {
  const data = new Float32Array(ids.length * DOT_INSTANCE_FLOATS);
  x.forEach((v, i) => { data[i * DOT_INSTANCE_FLOATS] = v; data[i * DOT_INSTANCE_FLOATS + 3] = 4; });
  return { dots: { data, count: ids.length, ids }, items: trafficInstances(ids.map((id, i) => ({
    id, mode: "drive", at: [x[i]!, 0, 0],
  })), "modern", {}), crowd: [], drawnWalkers: ids.length, drawnDots: ids.length, drawnRobots: 0 };
};

it("moves each distant body and dot from its own position even when the draw order changes", () => {
  const from = frame(["a", "b"], [0, 6]), previous = trafficSample(from);
  from.dots!.data.fill(99);
  const target = frame(["b", "c", "a"], [4, 8, 2]);
  const blend = trafficBlend(previous, trafficSample(target), 1)!;
  const half = blend(.5);
  expect(half.items.map(item => item.at[0])).toEqual([5, 8, 1]);
  expect(Array.from(half.dots!.data.filter((_, i) => i % DOT_INSTANCE_FLOATS === 0))).toEqual([5, 8, 1]);
  expect(half.dots!.data[3]).toBe(4);
  expect(target.items.map(item => item.at[0])).toEqual([4, 8, 2]);
  expect(target.dots!.data[0]).toBe(4);
  expect(blend(1).items.map(item => item.at[0])).toEqual([4, 8, 2]);
});

it("does not paint an unchanged map or connect a wrap across town", () => {
  const previous = trafficSample(frame(["a", "b"], [0, 10]));
  expect(trafficBlend(previous, trafficSample(frame(["a", "b"], [0, 10])), 1)).toBeUndefined();
  expect(trafficBlend(previous, trafficSample(frame(["a", "b"], [800, 10])), 1)).toBeUndefined();
});
