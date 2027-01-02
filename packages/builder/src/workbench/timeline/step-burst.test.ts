import { expect, it } from "vitest";
import { PICTURE_MS, StepBurst } from "./step-burst.ts";
import { SpeedMeter } from "./live-speed-meter.ts";

/** Plays `seconds` of pictures with steps of `cost` ms, and returns the steps of each picture. */
function play(stepMs: number, cost: number, seconds = 2): number[] {
  const burst = new StepBurst(), taken: number[] = [];
  for (let now = 0; now < seconds * 1000; now += PICTURE_MS) {
    burst.picture(now, stepMs);
    let at = now, steps = 0;
    do { burst.step(); at += cost; steps++; } while (burst.again(at, stepMs));
    taken.push(steps);
  }
  return taken;
}
const mean = (counts: number[]): number => counts.reduce((a, b) => a + b, 0) / counts.length;

it("keeps one step a picture up to the speed that needs more", () => {
  for (const stepMs of [1000, 100, PICTURE_MS]) expect(new Set(play(stepMs, .1))).toEqual(new Set([1]));
});
it("reaches 300 times the clock with five steps a picture", () => {
  expect(mean(play(1000 / 300, .5))).toBeCloseTo(5, 0);
});
it("stops at the budget and never piles up the steps it missed", () => {
  const slow = play(1000 / 300, 2.5);
  expect(Math.max(...slow)).toBe(3);
  const burst = new StepBurst();
  burst.picture(0, 3);
  burst.picture(5000, 3);
  burst.step();
  burst.picture(5016, 3);
  for (let i = 0; i < 7; i++) burst.step();
  expect(burst.again(5016, 3)).toBe(false);
});
it("shows the speed a burst really runs at", () => {
  const meter = new SpeedMeter(), speeds: (number | undefined)[] = [];
  for (let tick = 0, at = 0; tick < 60; tick++, at += tick % 3 ? 2 : PICTURE_MS - 4) speeds.push(meter.record(at, tick, 0, 1 / 60, 300));
  expect(speeds.at(-1)).toBe(180);
});
