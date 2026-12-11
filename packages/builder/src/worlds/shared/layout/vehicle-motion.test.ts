import { describe, expect, it } from "vitest";
import { routeMotion } from "./vehicle-motion.ts";

const metre = 1 / 1.75, clock = (tick: number) => ({ tick, tickSeconds: 1, metre });
const straight = (): number => 0;
// Braking from 9 m/s at 2.6 m/s² to a stop at tick 10 + 9 / 2.6, then standing.
const braking = (t: number): number => {
  const s = Math.min(Math.max(t - 10, 0), 9 / 2.6);
  return (9 * Math.min(t, 10) + 9 * s - 1.3 * s * s) * metre;
};

describe("routeMotion", () => {
  it("reads speed and rolled distance from the route", () => {
    const m = routeMotion((t) => 8 * t * metre, straight, clock(20));
    expect(m.speed).toBeCloseTo(8, 6);
    expect(m.travel).toBeCloseTo(160 * metre, 6);
    expect(m.sprung).toBeCloseTo(0, 6);
    expect(m.braking).toBe(false);
  });

  it("lights the brakes and dives the body while braking, then rocks back once stopped", () => {
    const during = routeMotion(braking, straight, clock(11.5));
    expect(during.braking).toBe(true);
    expect(during.sprung).toBeLessThan(-1.5);
    const stopped = 10 + 9 / 2.6;
    const after = [.3, .6, .9].map((dt) => routeMotion(braking, straight, clock(stopped + dt)).sprung);
    expect(Math.max(...after)).toBeGreaterThan(.3);
    expect(Math.abs(routeMotion(braking, straight, clock(stopped + 4)).sprung)).toBeLessThan(.15);
  });

  it("blinks the indicator towards a bend ahead and not on a straight", () => {
    // A right turn (heading growing) 10 m ahead of a car at 30 m.
    const bend = (travel: number): number => (travel / metre > 40 ? Math.PI / 2 : 0);
    const signals = Array.from({ length: 8 }, (_, i) => routeMotion((t) => (30 + 2 * t) * metre, bend, clock(i * .25)).signal);
    expect(new Set(signals)).toEqual(new Set([0, 1]));
    expect(routeMotion((t) => 8 * t * metre, straight, clock(3)).signal).toBe(0);
  });

  it("is a pure function of the clock", () => {
    expect(routeMotion(braking, straight, clock(12.3))).toEqual(routeMotion(braking, straight, clock(12.3)));
  });
});
