import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { benchmarkTimer } from "./benchmark-driver.ts";

afterEach(() => vi.unstubAllEnvs());

test("a routine check never starts a benchmark clock", () => {
  const clock = vi.fn(() => 123);
  for (const flag of [undefined, "", "0", "true"]) {
    vi.stubEnv("NOOPOLIS_BENCHMARKS", flag);
    assert.equal(benchmarkTimer(clock), undefined);
  }
  assert.equal(clock.mock.calls.length, 0);
});

test("an explicit request enables the clock and reports the interval", () => {
  vi.stubEnv("NOOPOLIS_BENCHMARKS", "1");
  let time = 20;
  const elapsed = benchmarkTimer(() => time);
  time = 35;
  assert.equal(elapsed?.(), 15);
});
