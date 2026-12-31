import assert from "node:assert/strict";
import { test, vi } from "vitest";
import type { LiveFrame } from "../../simulation/live/index.ts";
import { createPaintGate, createSeekProgressCoalescer, PAINT_WAIT_MS, scheduleDiscretePaint, SLOW_PAINT_WAIT_MS } from "./playback-paint.ts";

test("scheduleDiscretePaint paints synchronously when paused and coalesces onto rAF when running", () => {
  const painted: string[] = [];
  const pending = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  const req = (cb: FrameRequestCallback): number => {
    const id = nextId++;
    pending.set(id, cb);
    return id;
  };
  const cancel = (id: number): void => { pending.delete(id); };

  const pausedCleanup = scheduleDiscretePaint(false, () => painted.push("paused"), req, cancel);
  assert.equal(pausedCleanup, undefined);
  assert.deepEqual(painted, ["paused"]);
  assert.equal(pending.size, 0);

  const firstCleanup = scheduleDiscretePaint(true, () => painted.push("tick-1"), req, cancel);
  assert.equal(painted.length, 1, "running discrete paint waits for rAF");
  assert.equal(pending.size, 1);

  // A second tick arriving before rAF cancels the stale paint so only the latest tick draws.
  firstCleanup?.();
  scheduleDiscretePaint(true, () => painted.push("tick-2"), req, cancel);
  assert.equal(pending.size, 1);
  for (const cb of [...pending.values()]) cb(16);
  assert.deepEqual(painted, ["paused", "tick-2"]);
});

test("createPaintGate runs immediately once a frame painted and defers until paint when slower than stepMs", () => {
  const gate = createPaintGate();
  const f1 = { tick: 1 } as LiveFrame;
  const f2 = { tick: 2 } as LiveFrame;
  const steps: string[] = [];

  // Already painted (fast GPU path): step runs synchronously with zero added delay.
  gate.markPainted(f1);
  gate.whenPainted(f1, () => steps.push("after-f1"));
  assert.deepEqual(steps, ["after-f1"]);

  // Not yet painted (slow renderer path): step waits until f2 actually paints, then runs once.
  const cancel = gate.whenPainted(f2, () => steps.push("after-f2"));
  assert.deepEqual(steps, ["after-f1"]);
  gate.markPainted(f2);
  gate.markPainted(f2);
  assert.deepEqual(steps, ["after-f1", "after-f2"]);
  cancel();

  // Cancelled wait does not fire on subsequent paint.
  const f3 = { tick: 3 } as LiveFrame;
  const stop = gate.whenPainted(f3, () => steps.push("after-f3"));
  stop();
  gate.markPainted(f3);
  assert.deepEqual(steps, ["after-f1", "after-f2"]);
});

test("a tick waits for its painted frame no longer than the limit, then the clock goes on once", () => {
  vi.useFakeTimers();
  try {
    const gate = createPaintGate(), steps: string[] = [];
    const f1 = { tick: 1 } as LiveFrame, f2 = { tick: 2 } as LiveFrame, f3 = { tick: 3 } as LiveFrame;
    gate.whenPainted(f1, () => steps.push("after-f1"));
    vi.advanceTimersByTime(PAINT_WAIT_MS - 1);
    assert.equal(steps.length, 0);
    vi.advanceTimersByTime(1);
    assert.deepEqual(steps, ["after-f1"]);
    gate.markPainted(f1);
    assert.deepEqual(steps, ["after-f1"], "a late paint does not step again");

    // A pause takes the wait back, limit included.
    gate.whenPainted(f2, () => steps.push("after-f2"))();
    vi.advanceTimersByTime(PAINT_WAIT_MS * 2);
    assert.deepEqual(steps, ["after-f1"]);

    // A frame painted in time leaves no limit behind.
    gate.whenPainted(f3, () => steps.push("after-f3"));
    gate.markPainted(f3);
    vi.advanceTimersByTime(PAINT_WAIT_MS * 2);
    assert.deepEqual(steps, ["after-f1", "after-f3"]);
  } finally { vi.useRealTimers(); }
});

test("createPaintGate adapts to slow active renderers without stalling when frames stop arriving", () => {
  vi.useFakeTimers();
  try {
    let clock = 1000;
    const gate = createPaintGate(() => clock), steps: string[] = [];
    const advance = (ms: number): void => { clock += ms; vi.advanceTimersByTime(ms); };
    const f1 = { tick: 1 } as LiveFrame, f2 = { tick: 2 } as LiveFrame, f3 = { tick: 3 } as LiveFrame;
    const f4 = { tick: 4 } as LiveFrame, f5 = { tick: 5 } as LiveFrame, f6 = { tick: 6 } as LiveFrame;

    // First slow frame takes 900 ms across initial 250 ms timeouts; markPainted learns the real frame time.
    gate.whenPainted(f1, () => steps.push("f1-timeout"));
    advance(PAINT_WAIT_MS);
    assert.deepEqual(steps, ["f1-timeout"]);
    gate.whenPainted(f2, () => steps.push("f2"));
    advance(650);
    gate.markPainted(f2);
    assert.deepEqual(steps, ["f1-timeout", "f2"]);

    // Next tick waits for the adapted limit (~1125 ms) instead of firing another timeout at 250 ms.
    gate.whenPainted(f3, () => steps.push("f3"));
    advance(800);
    assert.deepEqual(steps, ["f1-timeout", "f2"], "does not pile up ticks while slow paint is in flight");
    gate.markPainted(f3);
    assert.deepEqual(steps, ["f1-timeout", "f2", "f3"]);

    // If rAF stops completely (no markPainted), timeouts decay back down to PAINT_WAIT_MS.
    gate.whenPainted(f4, () => steps.push("f4-timeout"));
    advance(SLOW_PAINT_WAIT_MS);
    assert.deepEqual(steps, ["f1-timeout", "f2", "f3", "f4-timeout"]);
    for (let i = 0; i < 4; i++) {
      gate.whenPainted({ tick: 10 + i } as LiveFrame, () => {});
      advance(SLOW_PAINT_WAIT_MS);
    }
    gate.whenPainted(f5, () => steps.push("f5-timeout"));
    advance(PAINT_WAIT_MS);
    assert.deepEqual(steps, ["f1-timeout", "f2", "f3", "f4-timeout", "f5-timeout"]);

    // Once frames paint quickly again before whenPainted, the gate stays at PAINT_WAIT_MS.
    gate.markPainted(f6);
    gate.whenPainted(f6, () => steps.push("f6-fast"));
    assert.equal(steps.at(-1), "f6-fast");
  } finally { vi.useRealTimers(); }
});

test("createSeekProgressCoalescer merges bursts onto rAF and paces heavy preview draws on slow renderers", () => {
  const labels: number[] = [], shown: number[] = [];
  const queue = new Map<number, FrameRequestCallback>();
  let id = 1, clock = 0;
  const coalescer = createSeekProgressCoalescer<number>(
    (tick) => labels.push(tick),
    (tick) => shown.push(tick),
    {
      requestFrame: (cb) => { const next = id++; queue.set(next, cb); return next; },
      cancelFrame: (k) => { queue.delete(k); },
      now: () => clock,
    },
  );
  const stepRaf = (advanceMs: number): void => {
    clock += advanceMs;
    const entries = [...queue.entries()];
    queue.clear();
    for (const [, cb] of entries) cb(clock);
  };
  coalescer.push(32); coalescer.push(64); coalescer.push(96);
  assert.deepEqual([labels, shown], [[], []]);
  stepRaf(16);
  assert.deepEqual([labels, shown], [[96], [96]]);
  // Simulate a slow 200ms software render: subsequent ticks update labels without queueing another 3D draw until cooldown passes.
  coalescer.push(128);
  stepRaf(200);
  assert.deepEqual([labels, shown], [[96, 128], [96]]);
  coalescer.push(160);
  stepRaf(100);
  assert.deepEqual([labels, shown], [[96, 128, 160], [96]]);
  // Cooldown expires after gap * 6 = 1200ms: the next preview draws again.
  coalescer.push(192);
  stepRaf(1200);
  assert.deepEqual([labels, shown], [[96, 128, 160, 192], [96, 192]]);
  coalescer.push(224);
  coalescer.cancel();
  stepRaf(2000);
  assert.deepEqual([labels, shown], [[96, 128, 160, 192], [96, 192]]);
});
