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
