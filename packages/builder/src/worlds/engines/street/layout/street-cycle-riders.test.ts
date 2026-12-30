import { describe, expect, it } from "vitest";
import { worldUnitsPerMeter } from "@noopolis/model";
import { CYCLE_ROW_STRIDE } from "../../../core/index.ts";
import { placeRiders } from "./street-cycle-riders.ts";

const bounds = [-100, 100, -100, 100] as const;
const run = (rows: number[], maxTotal = 1000, clock = 0) => {
  const out: { x: number; z: number; moving: boolean }[] = [];
  const total = placeRiders({ rows, bounds, clock, residentScale: 0.7, y: 0, maxTotal }, (at, moving) => out.push({ x: at[0]!, z: at[2]!, moving }));
  return { total, out };
};

describe("placeRiders", () => {
  const metre = worldUnitsPerMeter(0.7);
  it("rolls riders along their link on its offset side", () => {
    const { total, out } = run([0, 0, 40, 0, 6, 0.5, 0, 0, 0]);
    expect(total).toBe(6);
    expect(out).toHaveLength(6);
    for (const rider of out) {
      expect(rider.moving).toBe(true);
      expect(rider.x).toBeGreaterThanOrEqual(0);
      expect(rider.x).toBeLessThanOrEqual(40);
      expect(Math.abs(rider.z - 0.5)).toBeLessThan(0.4 * metre);
    }
  });
  it("queues riders two abreast behind the stop line on red", () => {
    const { out } = run([0, 0, 40, 0, 5, 0, 1, 0, 0]);
    expect(out.every((rider) => !rider.moving)).toBe(true);
    const front = Math.max(...out.map((rider) => rider.x));
    expect(front).toBeLessThan(40);
    expect(out.filter((rider) => Math.abs(rider.x - front) < 1e-6)).toHaveLength(2);
  });
  it("draws only the riders that fit on a short link, but counts them all", () => {
    const { total, out } = run([0, 0, 2 * metre, 0, 30, 0, 0, 0, 0]);
    expect(total).toBe(30);
    expect(out.length).toBeLessThanOrEqual(3);
  });
  it("skips links outside the view and stops at the drawing budget", () => {
    expect(run([500, 500, 540, 500, 6, 0, 0, 0, 0]).out).toHaveLength(0);
    const rows = Array.from({ length: 4 }, (_, i) => [0, i * 10, 40, i * 10, 10, 0, 0, 0, 0]).flat();
    expect(rows.length / CYCLE_ROW_STRIDE).toBe(4);
    expect(run(rows, 15).out).toHaveLength(15);
  });
});

describe("cycle lanes beside the library people", () => {
  const metre = worldUnitsPerMeter(.7);
  function riders(held: boolean, clock: number, length = 116) {
    const rows = [11, 6, 3].flatMap((n, slot) => [0, 0, length * metre, 0, n, .5, +held, 0, slot]);
    const bikes: { id: string; slot: number; x: number; z: number; travel: number }[] = [];
    const total = placeRiders({ rows, bounds, clock, residentScale: .7, y: 0, maxTotal: 100, library: true }, (pose, moving, id, slot) => {
      expect(moving).toBe(!held);
      bikes.push({ id, slot, x: pose[0]! / metre, z: (pose[2]! - .5) / metre, travel: pose[4]! / metre });
    });
    expect(total).toBe(20);
    return bikes;
  }

  it.each([true, false])("shares the link across vehicle types, with singles and staggered pairs (held %s)", (held) => {
    const bikes = riders(held, 17), later = riders(held, 17.01);
    expect(bikes.map((b) => b.id)).toEqual(later.map((b) => b.id));
    expect(new Set(bikes.map((b) => b.id)).size).toBe(20);
    expect([0, 1, 2].map((s) => bikes.filter((b) => b.slot === s).length)).toEqual([11, 6, 3]);
    const sorted = bikes.map((b) => b.x).sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((x, i) => x - sorted[i]!);
    expect(gaps.some((x) => x < .55)).toBe(true);
    expect(gaps.filter((x) => x > 2.6).length).toBeGreaterThan(10);
    expect(new Set(gaps.map((x) => Math.round(x * 10))).size).toBeGreaterThan(5);
    for (const [i, b] of bikes.entries()) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(held ? 112.8 : 116);
      expect(Math.abs(b.z)).toBeLessThan(.5);
      if (held) expect(b.travel).toBe(0);
      else expect(later[i]!.travel - b.travel).toBeGreaterThan(0);
    }
  });

  it("keeps room for bars and front boxes through a lap and on short links", () => {
    for (const length of [2, 12, 27, 109]) for (const held of [true, false]) for (const clock of [0, 14, 109]) {
      const bikes = riders(held, clock, length);
      expect(bikes.length).toBeGreaterThan(0);
      for (const a of bikes) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        const beside = bikes.filter((b) => a !== b && Math.abs(a.x - b.x) < 2.6);
        expect(beside.length).toBeLessThanOrEqual(1);
        for (const b of beside) expect(Math.abs(a.z - b.z)).toBeGreaterThanOrEqual(.9);
      }
    }
  });
});

it("leaves space at a junction and between links that share a lane", () => {
  const scale = .7, metre = worldUnitsPerMeter(scale);
  const rows = [[-18, 0, 18, 0, 12, 0], [0, -18, 0, 18, 12, 0], [-4, 0, 34, 0, 9, .3]]
    .flatMap(row => [...row.map((x, i) => i === 4 ? x : x * metre), 0, 0, 0]);
  for (const clock of [0, 1, 2.7, 17]) {
    const placed: { x: number; z: number; heading: number }[] = [];
    expect(placeRiders({ rows, bounds, clock, residentScale: scale, y: 0, maxTotal: 80, library: true }, p => {
      placed.push({ x: p[0]! / metre, z: p[2]! / metre, heading: p[3]! });
    })).toBe(33);
    expect(placed.length).toBeGreaterThan(18);
    for (const a of placed) {
      let neighbours = 0;
      for (const b of placed) {
        if (b === a) continue;
        const x = b.x - a.x, z = b.z - a.z, c = Math.cos(a.heading), s = Math.sin(a.heading);
        const along = Math.abs(x * c + z * s), across = Math.abs(z * c - x * s);
        if (along >= 2.6) continue;
        expect(across).toBeGreaterThanOrEqual(.9);
        if (a.heading === b.heading && across < 1.6) neighbours++;
      }
      expect(neighbours).toBeLessThan(2);
    }
  }
});
