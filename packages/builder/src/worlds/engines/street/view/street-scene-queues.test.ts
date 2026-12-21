import { expect, test } from "vitest";
import { normalizeLiveFrame } from "../../../core/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { createSceneQueues } from "./street-scene-queues.ts";

test("only visible FIFO ranks need places and a visitor keeps the same id after service", () => {
  const calls = new Set<string>();
  const draw = createSceneQueues({ stocks: {}, queues: { line: { at: "grocer" } }, sources: {}, rules: [], probes: {} },
    (place, id) => {
      calls.add(id);
      return { inside: { id: place, floor: 1 }, at: [Number(id.split(".").at(-1)), 0, 0], interiorScale: 0.8 };
    }, 1, { dataset: {} } as HTMLCanvasElement);
  function frame(waiting: number, departed: number, open?: string, progress = 1) {
    const poses: StreetPose[] = [];
    const queues = [{ seed: "market", id: "line", waiting, departed, before: 4, left: 4 }];
    draw(poses, normalizeLiveFrame({ tick: 1, renderTick: progress, scene: { queues } }), open, 1);
    return poses;
  }
  expect(frame(4, 4)).toHaveLength(0);
  expect(frame(4, 4, "park")).toHaveLength(0);
  expect(calls.size).toBe(0);
  expect(frame(4, 4, "grocer")[2]).toMatchObject({ id: "market.line.7", at: [2, 0, 0], scale: 0.8 });
  expect(frame(3, 6, "grocer", 0.5)[0]).toMatchObject({ id: "market.line.7", at: [1, 0, 0], moving: true });
  expect(frame(3, 6, "grocer")[0]).toMatchObject({ id: "market.line.7", at: [0, 0, 0] });
  expect(frame(0, 10, "grocer")).toHaveLength(0);
  expect(calls.size).toBe(4);
  expect(frame(50000, 10, "grocer")).toHaveLength(32);
});

test("the queue follows the same indoor path when visitors enter, wait and leave", () => {
  const inside = { id: "grocer", floor: 0 };
  const walk = Object.assign((t: number) => ({
    at: [10 * t, 0, 0] as [number, number, number], heading: 0, stride: t, scale: 1, mode: "walk" as const, inside,
  }), { legs: [{ span: 10 }], observed: () => undefined });
  const door = { at: [10, 0, 0] as [number, number, number], inside, interiorScale: 1, indoor: () => walk };
  const draw = createSceneQueues({ stocks: {}, queues: { line: { at: "grocer" } }, sources: {}, rules: [], probes: {} },
    () => door, 1, { dataset: {} } as HTMLCanvasElement);
  function frame(waiting: number, before: number, departed: number, renderTick: number) {
    const poses: StreetPose[] = [];
    const queues = [{ seed: "market", id: "line", waiting, departed, before, left: 0 }];
    draw(poses, normalizeLiveFrame({ tick: 1, renderTick, scene: { queues } }), "grocer", 0);
    return poses;
  }
  expect(frame(1, 0, 0, .5)[0]).toMatchObject({ at: [5, 0, 0], moving: true });
  const line = frame(4, 3, 0, 1);
  expect(line).toHaveLength(4);
  expect(line[3]?.at?.[0]).toBeCloseTo(7.3);
  expect(frame(0, 1, 1, .5)[0]).toMatchObject({ at: [5, 0, 0], moving: true, heading: Math.PI });
  expect(frame(0, 1, 1, 1)).toHaveLength(0);
});
