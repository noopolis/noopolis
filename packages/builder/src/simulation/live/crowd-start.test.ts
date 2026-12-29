import assert from "node:assert/strict";
import { test } from "vitest";
import { crowdStart } from "./crowd-start.ts";
import type { LiveWorld } from "./live-routines.ts";
import { crowdTicks } from "./opening-day.ts";

const world = (count: number): LiveWorld => ({ cohorts: { crowd: { count } } }) as Partial<LiveWorld> as LiveWorld;

test("the crowd comes in once its session can be open, by the speed the compile has shown", () => {
  const choose = (compile: number, count: number, rate = .004, slower?: number): number => {
    let now = 1000;
    const from = crowdStart({ tick: 10, at: 1000, rate, ...(slower && { slower }) }, () => now);
    now += compile;
    return from(world(count));
  };
  const fast = choose(2000, 300_000), slow = choose(6000, 300_000);
  assert.ok(fast > 10 + 2000 * .004, "never at a tick the clock has passed");
  assert.ok(Math.abs((slow - 10) / (fast - 10) - 3) < 1e-9, "a computer three times slower gets three times as long");
  assert.ok(choose(2000, 900_000) > fast, "more people take longer to open");
  assert.ok(choose(2000, 300_000, .004, 1.5) > fast, "and so does a second try");
  assert.equal(choose(2000, 300_000, 0), 10, "a paused clock stays where it is");
  assert.equal(crowdStart({ from: 48 })(world(1)), 48);
});

test("a crowd's day opens on a whole minute, two ticks or more before it is seen, and a kept tick stays the same", () => {
  assert.deepEqual(crowdTicks(0, .25), { opens: 0, shown: 0 });
  for (const minutes of [.25, .5, 1, 5]) for (const earliest of [1, 7.2, 30, 121]) {
    const { opens, shown } = crowdTicks(earliest, minutes);
    assert.ok(Number.isInteger(opens * minutes) && opens > 0 && shown >= earliest && shown >= opens + 2);
    assert.deepEqual(crowdTicks(shown, minutes), { opens, shown });
  }
});
