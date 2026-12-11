import { describe, expect, it } from "vitest";
import { queuedDistance } from "./street-signal-queue.ts";
import { metres, QUEUE_GAP_M, VEHICLE_SIZES } from "../../../shared/layout/index.ts";

// A city signal 300 units along a 600-unit route: a 14-tick cycle, open for 7 (amber at tick 6), one second a tick.
const signals = [{ cycleTicks: 14, openTicks: 7, offsetTicks: 0 }];
const metre = 1 / 1.75, speed = 8 * metre, gap = metres(VEHICLE_SIZES.van.length + QUEUE_GAP_M), brake = 2.6 * metre, dt = .05;
const light = .15 / gap, heavy = .4 / gap;

// A car's unwrapped distance, sampled every `dt` ticks over `ticks`, its slot crossing the stop line at tick `crossing`.
function run(crossing: number, density: number, length = 600, ticks = 2 * length / speed): number[] {
  const route = { length, signals: [{ dist: length / 2, signalIdx: 0 }] }, line = length / 2 - 1.45;
  const signed = (d: number): number => ((d + 1.5 * length) % length) - length / 2;
  const out: number[] = [];
  let last = 0;
  for (let t = 0; t <= ticks + 1e-9; t += dt) {
    const { dist } = queuedDistance(line + speed * (t - crossing), route, signals, t, speed, 1, density);
    out.push(out.length ? out[out.length - 1]! + signed(dist - last) : dist);
    last = dist;
  }
  return out;
}

const at = (tick: number): number => Math.round(tick / dt);
const steps = (path: number[]): number[] => path.slice(1).map((d, i) => d - path[i]!);

describe("queuedDistance", () => {
  it.each([["light", light], ["heavy", heavy]])("moves every car in %s traffic on without jumps, braking at most comfortably", (_, density) => {
    for (let crossing = 0; crossing < 14; crossing += .5) {
      const path = run(crossing, density), v = steps(path);
      expect(Math.min(...v)).toBeGreaterThanOrEqual(-1e-9);
      // Back on its slot's pace within half a route, never faster than half again its pace on the way.
      expect(Math.max(...v)).toBeLessThan(1.5 * speed * dt);
      expect(Math.min(...v.slice(1).map((s, i) => (s - v[i]!) / (dt * dt)))).toBeGreaterThan(-brake * 1.02);
    }
  });

  it("never jumps, even on a route too short to win back the time at a city pace", () => {
    for (let crossing = 0; crossing < 14; crossing += .5) {
      const v = steps(run(crossing, heavy, 100));
      expect(Math.min(...v)).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.max(...v)).toBeLessThan(10 * speed * dt);
    }
  });

  it("holds a car reaching the line on red before the line until green", () => {
    const path = run(10, light), red = path.slice(at(12), at(14));
    expect(Math.max(...red)).toBeLessThan(300 - 1.45);
    expect(Math.max(...red) - Math.min(...red)).toBeLessThan(1e-6);
  });

  it("queues cars a stopped car length apart and starts them a reaction time after one another", () => {
    const front = run(10, heavy), back = run(10 + 1 / (heavy * speed), heavy);
    expect(Math.min(...front.map((d, i) => d - back[i]!))).toBeGreaterThan(gap * .95);
    // A full-size car never touches the one ahead: at least a metre stays between the bumpers.
    expect(Math.min(...front.map((d, i) => d - back[i]!))).toBeGreaterThan(metres(VEHICLE_SIZES.van.length + 1));
    const moves = (path: number[]): number => path.findIndex((d, i) => i > at(14) && d - path[i - 1]! > 1e-4);
    expect((moves(back) - moves(front)) * dt).toBeGreaterThan(1);
  });

  it("lets a car reaching the line late in the green roll on behind the leaving queue without stopping", () => {
    const v = steps(run(19.5, light)).slice(at(14), at(24));
    expect(Math.min(...v)).toBeGreaterThan(.5 * speed * dt);
  });

  it("is a pure function of the clock", () => {
    const route = { length: 600, signals: [{ dist: 300, signalIdx: 0 }] };
    const sample = (t: number) => queuedDistance(250 + speed * t, route, signals, t, speed, 1, heavy);
    expect(sample(47.3)).toEqual(sample(47.3));
  });
});
