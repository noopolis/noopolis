import assert from "node:assert/strict";
import { test } from "vitest";
import { scheduleDiscretePaint } from "./playback-paint.ts";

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
