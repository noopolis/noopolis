import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import { clearRetryPause, nextRetryAt, nowMs } from "./retry-pause.ts";

describe.sequential("layer retry pause backoff", () => {
  afterEach(() => {
    clearRetryPause();
    vi.useRealTimers();
  });

  test("nextRetryAt doubles from 5 s up to 5 min and resets after success", async () => {
    vi.useFakeTimers();
    const pauses: number[] = [];
    for (let i = 0; i < 8; i++) {
      const start = nowMs();
      pauses.push(nextRetryAt("broken") - start);
    }
    assert.deepEqual(pauses, [5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000]);

    clearRetryPause("broken");
    assert.equal(nextRetryAt("broken") - nowMs(), 5_000);
  });

  test("a permanently broken file is asked at most 8 times in 10 minutes", async () => {
    vi.useFakeTimers();
    let asks = 0, retryAt = 0;
    for (let s = 0; s <= 600; s++) {
      if (nowMs() >= retryAt) {
        asks++;
        retryAt = nextRetryAt("always-broken");
      }
      await vi.advanceTimersByTimeAsync(1_000);
    }
    assert.ok(asks <= 8, `expected <= 8 asks in 10 min, got ${asks}`);
  });
});
