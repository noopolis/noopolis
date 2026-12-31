import assert from "node:assert/strict";
import { test } from "vitest";
import { MotionLevel, motionRatios } from "./motion-level.ts";

const laptop = 1512 * 982;

/** Draws for `ms` at `cost` milliseconds a picture and returns the ratios used. */
function machine(level: MotionLevel, cost: (ratio: number, moving: boolean) => number, native = 2, area = laptop) {
  let now = 0;
  return (ms: number, moving: boolean): number[] => {
    const seen: number[] = [];
    for (const end = now + ms; now < end;) {
      const ratio = level.ratio(moving, native, area), frame = level.frame(moving), gap = cost(ratio, moving);
      seen.push(ratio);
      now += gap;
      level.note(now, gap, frame);
    }
    return seen;
  };
}
const changes = (seen: readonly number[]): number => seen.filter((ratio, i) => i && ratio !== seen[i - 1]).length;

test("a moving picture keeps whole samples a CSS pixel and only a very large window goes below", () => {
  assert.deepEqual(motionRatios(2, laptop), [2, 1]);
  assert.deepEqual(motionRatios(1.5, laptop), [1.5, 1]);
  assert.deepEqual(motionRatios(1, laptop), [1]);
  assert.deepEqual(motionRatios(1, 3840 * 2160), [1, .75, .5]);
  assert.deepEqual(motionRatios(2, 2560 * 1440), [2, 1, .75]);
  assert.deepEqual(motionRatios(1, 800 * 600, .5), [1, .75, .5]);
});

test("a fast card earns full sharpness in motion from its pictures at rest, and keeps it", () => {
  const draw = machine(new MotionLevel(), () => 16.7);
  assert.equal(draw(100, true)[0], 1, "nothing is known yet: the budget decides");
  draw(2000, false);
  assert.deepEqual([...new Set(draw(5000, true))], [2]);
});

test("a card that is only fast at rest changes once in a gesture, within half a second, and remembers it", () => {
  const draw = machine(new MotionLevel(), (ratio, moving) => moving && ratio > 1 ? 40 : 16.7);
  draw(2000, false);
  const first = draw(4000, true);
  assert.equal(changes(first), 1);
  assert.ok(first.filter((ratio) => ratio === 2).length * 40 <= 500);
  draw(2000, false);
  assert.deepEqual([...new Set(draw(4000, true))], [1], "the next gesture starts at the level that held");
  let tries = 0;
  for (let minute = 0; minute < 300; minute += 4) { draw(2000, false); if (draw(2000, true)[0] === 2) tries++; }
  assert.ok(tries <= 3, `tried full sharpness ${tries} times in five minutes`);
});

test("very slow pictures count: pictures of a second bring the level down after two of them", () => {
  const level = new MotionLevel(), draw = machine(level, (ratio, moving) => moving && ratio === 1 ? 1000 : 16.7, 1, 3840 * 2160);
  draw(2000, false);
  assert.deepEqual(draw(4000, true).slice(0, 3), [1, 1, .75]);
});

test("one stall among good pictures changes nothing", () => {
  let n = 0;
  const draw = machine(new MotionLevel(), (_, moving) => moving && ++n % 40 === 20 ? 90 : 16.7);
  draw(2000, false);
  assert.equal(changes(draw(6000, true)), 0);
});

test("a city that nearly stands still at rest runs softer and gets a sharp picture when it stops", () => {
  const level = new MotionLevel(), draw = machine(level, (ratio) => ratio > 1 ? 200 : 40);
  const seen = draw(6000, false);
  assert.deepEqual([seen[0], seen.at(-1)], [2, 1]);
  level.sharpen();
  assert.equal(level.ratio(false, 2, laptop), 2);
});
