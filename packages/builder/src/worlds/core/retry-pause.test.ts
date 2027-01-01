import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import { clearRetryPause, hasRetryPause, isRetryPaused, nextRetryAt, nowMs, onRetryWake, retryWakeVersion } from "./retry-pause.ts";

describe.sequential("layer retry pause backoff and single-timer wake", () => {
  afterEach(() => {
    clearRetryPause();
    vi.useRealTimers();
  });

  test("nextRetryAt doubles from 5 s up to 60 s, never stops, and resets after success", () => {
    vi.useFakeTimers();
    const pauses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const start = nowMs();
      pauses.push(nextRetryAt("broken") - start);
    }
    assert.deepEqual(pauses, [5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);

    clearRetryPause("broken");
    assert.equal(nextRetryAt("broken") - nowMs(), 5_000);
  });

  test("a permanently broken file keeps retrying with <= 60 s pauses and <= 13 asks in 10 minutes", async () => {
    vi.useFakeTimers();
    let asks = 0, retryAt = 0;
    for (let s = 0; s <= 600; s++) {
      if (nowMs() >= retryAt) {
        asks++;
        retryAt = nextRetryAt("always-broken");
      }
      await vi.advanceTimersByTimeAsync(1_000);
    }
    assert.ok(asks >= 10 && asks <= 13, `expected 10..13 asks in 10 min, got ${asks}`);
  });

  test("arms one timer for a still scene, wakes once when a pause ends, and wakes once on recovery", async () => {
    vi.useFakeTimers();
    let wakes = 0;
    const stop = onRetryWake(() => { wakes++; });
    try {
      // Clean-load clear never causes an extra repaint.
      clearRetryPause("never-failed");
      await Promise.resolve();
      assert.equal(wakes, 0);

      const v0 = retryWakeVersion();
      nextRetryAt("tile-a"); // 5 s
      nextRetryAt("tile-b"); // 5 s
      nextRetryAt("tile-b"); // 10 s
      assert.equal(isRetryPaused("tile-a"), true);
      assert.equal(hasRetryPause(), true);

      await vi.advanceTimersByTimeAsync(4_900);
      assert.equal(wakes, 0, "does not wake before pause expires");

      await vi.advanceTimersByTimeAsync(200);
      assert.equal(wakes, 1, "one repaint when earliest pause ends");
      assert.equal(retryWakeVersion() > v0, true, "wake version bumps for stationary caches");
      assert.equal(isRetryPaused("tile-a"), false);
      assert.equal(isRetryPaused("tile-b"), true);

      // Not a loop: nothing else wakes until tile-b's 10 s pause ends.
      await vi.advanceTimersByTimeAsync(3_000);
      assert.equal(wakes, 1);

      await vi.advanceTimersByTimeAsync(2_200);
      assert.equal(wakes, 2, "second single wake when tile-b's pause ends");
      assert.equal(hasRetryPause(), false);

      // No more timers armed once all pauses elapsed.
      await vi.advanceTimersByTimeAsync(120_000);
      assert.equal(wakes, 2);

      // Recovering a previously failed key triggers one repaint via microtask so paused scenes draw it.
      clearRetryPause("tile-a");
      await Promise.resolve();
      assert.equal(wakes, 3);
    } finally {
      stop();
    }
  });

  test("a 513th broken file takes neither the pause, the backoff nor the wake of the 512 before it", async () => {
    vi.useFakeTimers();
    const keys = Array.from({ length: 1_500 }, (_, i) => "file-" + i);
    let wakes = 0;
    const stop = onRetryWake(() => { wakes++; });
    try {
      for (const key of keys.slice(0, 512)) nextRetryAt(key); // due at 5 s
      await vi.advanceTimersByTimeAsync(1_000);
      for (const key of keys.slice(512)) nextRetryAt(key); // due at 6 s
      assert.equal(vi.getTimerCount(), 1, "one timer for all of them");
      assert.equal(keys.filter(isRetryPaused).length, 1_500);

      await vi.advanceTimersByTimeAsync(4_100);
      assert.equal(wakes, 1, "the first 512 wake on time");
      await vi.advanceTimersByTimeAsync(1_000);
      assert.equal(wakes, 2);
      assert.equal(vi.getTimerCount(), 0);
      for (const key of keys) assert.equal(nextRetryAt(key) - nowMs(), 10_000, key + " keeps its backoff");
    } finally {
      stop();
    }
  });

  test("clearing the earliest pause moves the timer to the next one", async () => {
    vi.useFakeTimers();
    const start = nowMs(), at: number[] = [];
    const stop = onRetryWake(() => { at.push(Math.round(nowMs() - start)); });
    try {
      nextRetryAt("a"); // due at 5 s
      await vi.advanceTimersByTimeAsync(1_000);
      nextRetryAt("b"); // due at 6 s
      await vi.advanceTimersByTimeAsync(1_000);
      clearRetryPause("a");
      assert.equal(vi.getTimerCount(), 1);
      await vi.advanceTimersByTimeAsync(60_000);
      assert.deepEqual(at, [2_000, 6_025], "one wake for the recovery and one for b");
    } finally {
      stop();
    }
  });

  test("a loader that fails again before its wake moves the timer too", async () => {
    vi.useFakeTimers();
    const start = nowMs(), at: number[] = [];
    const stop = onRetryWake(() => { at.push(Math.round(nowMs() - start)); });
    try {
      nextRetryAt("a"); // due at 5 s
      await vi.advanceTimersByTimeAsync(2_000);
      nextRetryAt("a"); // due at 12 s
      await vi.advanceTimersByTimeAsync(60_000);
      assert.deepEqual(at, [12_025]);
    } finally {
      stop();
    }
  });

  test("asking about a pause that just ended does not take its wake", async () => {
    vi.useFakeTimers();
    const start = nowMs(), at: number[] = [];
    const stop = onRetryWake(() => { at.push(Math.round(nowMs() - start)); });
    try {
      nextRetryAt("a"); // due at 5 s
      await vi.advanceTimersByTimeAsync(10);
      nextRetryAt("b"); // due at 5.01 s
      await vi.advanceTimersByTimeAsync(5_000);
      assert.equal(isRetryPaused("a") || isRetryPaused("b") || hasRetryPause(), false);
      clearRetryPause("a");
      await vi.advanceTimersByTimeAsync(60_000);
      assert.deepEqual(at, [5_010, 5_035], "a recovers, b still gets its own wake");
    } finally {
      stop();
    }
  });

  test("files nobody asks for again are forgotten once there are many, waiting ones never", async () => {
    vi.useFakeTimers();
    const stop = onRetryWake(() => {});
    try {
      for (let i = 0; i < 600; i++) nextRetryAt("gone-" + i);
      await vi.advanceTimersByTimeAsync(290_000);
      for (let i = 0; i < 5; i++) nextRetryAt("slow"); // due 60 s later
      await vi.advanceTimersByTimeAsync(59_000);
      nextRetryAt("slow"); // due 60 s later again
      await vi.advanceTimersByTimeAsync(2_000);
      nextRetryAt("new");
      assert.equal(isRetryPaused("slow"), true);
      assert.equal(nextRetryAt("slow") - nowMs(), 60_000, "the waiting file keeps its backoff");
      for (let i = 0; i < 600; i++) assert.equal(nextRetryAt("gone-" + i) - nowMs(), 5_000, "a file idle for 5 minutes starts over");
    } finally {
      stop();
    }
  });

  test("no timer runs without a listener", () => {
    vi.useFakeTimers();
    nextRetryAt("a");
    assert.equal(vi.getTimerCount(), 0);
    const stop = onRetryWake(() => {}), stopOther = onRetryWake(() => {});
    assert.equal(vi.getTimerCount(), 1);
    stop();
    assert.equal(vi.getTimerCount(), 1);
    stopOther();
    assert.equal(vi.getTimerCount(), 0);
  });
});
