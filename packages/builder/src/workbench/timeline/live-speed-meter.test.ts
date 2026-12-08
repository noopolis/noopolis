import assert from "node:assert/strict";
import { test } from "vitest";
import { SpeedMeter, runningSpeed, speedLabel } from "./live-speed-meter.ts";

// Paris at 300x asks for a 15-second tick every 50 ms; its rush steps take about 160 ms.
const play = (meter: SpeedMeter, intervalMs: number, steps: number, requested = 300, from = 0): number | undefined => {
  let shown: number | undefined;
  for (let i = 0; i <= steps; i++) shown = meter.record((from + i) * intervalMs, from + i, 0, 0.25, requested);
  return shown;
};

test("a clock that keeps up shows the chosen speed", () => {
  assert.equal(play(new SpeedMeter(), 50, 10), undefined);
  assert.equal(play(new SpeedMeter(), 52, 10), undefined, "within 10% of the chosen speed");
  assert.equal(speedLabel(300, undefined), "300× (5m/s)");
});

test("a clock that cannot keep up shows the speed it really runs at", () => {
  const meter = new SpeedMeter();
  assert.equal(play(meter, 160, 10), 94, "15 s of world every 160 ms is 94x, not 300x");
  assert.equal(speedLabel(300, 94), "300× (5m/s), running at 94× (as fast as this world can step)");
  assert.equal(runningSpeed(0.25, 60, [160, 160, 160]), undefined, "the same steps keep up at 60x");
  assert.equal(runningSpeed(0.25, 300, [3000, 3000, 3000]), 5);
  assert.equal(runningSpeed(0.25, 10, [4000, 4000, 4000]), 3.8);
});

test("a seek, a restart or a new loop starts the measure again", () => {
  const meter = new SpeedMeter();
  play(meter, 160, 10);
  assert.equal(meter.record(5000, 40, 0, 0.25, 300), undefined, "a jump of ticks is not a step");
  assert.equal(meter.record(5160, 41, 0, 0.25, 300), undefined, "one interval is too few to say");
  meter.reset();
  assert.equal(play(meter, 160, 2), undefined);
  assert.equal(play(meter, 160, 3, 300, 3), 94);
});
