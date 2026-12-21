import { describe, expect, it } from "vitest";
import { eyeCamera } from "../layout/index.ts";
import { WAKES, type TrafficItem } from "../three/index.ts";
import { waterFrame } from "./water-frame.ts";

// A street eye over the origin looking down -z, and boats (or a bus) at points with a heading.
const camera = eyeCamera([0, 6, 20], 0, 0.3, 60, 400, 300);
const item = (mode: string, x: number, z: number, heading = 0): TrafficItem =>
  ({ mode, at: [x, -0.5, z], turn: [Math.cos(heading), Math.sin(heading)] }) as unknown as TrafficItem;

describe("the water of a frame", () => {
  it("draws the wakes of the boats nearest the middle of the view, each at its place and heading", () => {
    const boats = Array.from({ length: WAKES + 3 }, (_, i) => item("boat", i * 3, -10, 0.5));
    const water = waterFrame([item("bus", 0, -10), ...boats], { idle: 12 }, camera)!;
    expect(water.clock).toBe(12);
    expect(Array.from(water.wakes.subarray(0, 4)).map((n) => Math.round(n * 1000) / 1000)).toEqual([0, -10, 0.878, 0.479]);
    // The bus leaves no wake; past the eight nearest, the boats farthest out are left out.
    const xs = Array.from({ length: WAKES }, (_, i) => water.wakes[i * 4]!);
    expect(xs).toEqual(Array.from({ length: WAKES }, (_, i) => i * 3));
  });

  it("holds the ripples still for a viewer who asks for reduced motion, and draws nothing with no boat and no clock", () => {
    expect(waterFrame([item("boat", 0, -10)], { idle: 12, reducedMotion: true }, camera)?.clock).toBe(0);
    expect(waterFrame([item("bus", 0, -10)], { idle: 0 }, camera)).toBeNull();
    expect(waterFrame(undefined, null, camera)).toBeNull();
  });
});
