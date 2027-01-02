import { expect, it } from "vitest";
import { DOT_INSTANCE_FLOATS } from "../../../shared/layout/index.ts";
import { trafficInstances } from "../../../shared/three/index.ts";
import { trafficBlend, trafficSample } from "./street-traffic-blend.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

const frame = (ids: string[], x: number[]): DrawnTraffic => {
  const data = new Float32Array(ids.length * DOT_INSTANCE_FLOATS);
  x.forEach((v, i) => { data[i * DOT_INSTANCE_FLOATS] = v; data[i * DOT_INSTANCE_FLOATS + 3] = 4; });
  return { dots: { data, count: ids.length, ids, cars: new Set(ids) }, items: trafficInstances(ids.map((id, i) => ({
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

it("never slides a slot back across a short pavement when its lap changes", () => {
  const room = { nodes: new Float32Array(30), count: 3, step: 1, wide: 1, narrow: 1, from: 0, to: 2 };
  const walk = (x: number, lap: number) => {
    const f = frame(["walker", "car"], [x, x]);
    return { ...f, items: [], dots: { ...f.dots!, walks: new Map([["walker",
      { room, along: x, side: 0, lap, tick: lap, speed: 2, dir: 1 }]]), cars: new Set(["car"]) } };
  };
  const halfway = trafficBlend(trafficSample(walk(1.9, 0)), trafficSample(walk(.1, 1)), 1)!(.5);
  expect(halfway.dots!.data[0]).toBeCloseTo(.1);
  expect(halfway.dots!.data[DOT_INSTANCE_FLOATS]).toBeCloseTo(1);
});

it("follows a bend and rejects closed ground, a different path, or a skipped walk", () => {
  const room = { nodes: new Float32Array(30), count: 3, step: 1, wide: 1, narrow: 1, from: 0, to: 2 };
  room.nodes[10] = room.nodes[20] = room.nodes[22] = 1;
  const a = { room, along: 0, side: 0, lap: 0, tick: 0, speed: 2, dir: 1 };
  const b = { ...a, along: 2, tick: 1 };
  const walk = (point: typeof a) => {
    const f = frame(["walker"], [point.tick]);
    f.dots!.data[2] = point.tick;
    return { ...f, items: [], dots: { ...f.dots!, walks: new Map([["walker", point]]), cars: new Set<string>() } };
  };
  const motion = (end: typeof b) => trafficBlend(walk(a), walk(end), 1);
  expect([...motion(b)!(.5).dots!.data.slice(0, 3)]).toEqual([1, 0, 0]);
  expect(motion({ ...b, room: { ...room } })).toBeUndefined();
  expect(motion({ ...b, tick: .01 })).toBeUndefined();
  const strip = { ...room, house: (x: number, z: number) => x > .9 && z < .1 };
  expect(trafficBlend(walk({ ...a, room: strip }), walk({ ...b, room: strip }), 1)).toBeUndefined();
  room.nodes[19] = 1;
  expect(motion(b)).toBeUndefined();
});
