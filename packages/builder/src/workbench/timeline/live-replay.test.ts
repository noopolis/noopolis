import assert from "node:assert/strict";
import { test } from "vitest";
import { logAt, pastTick, replyOfRecord } from "./live-replay.ts";

test("a past minute is the latest tick its clock read it, now and ahead are not past", () => {
  // Live at tick 200, 08:00, a quarter minute a tick: 07:30 was 120 ticks back.
  assert.equal(pastTick(450, 200, 480, 0.25), 80);
  assert.equal(pastTick(480, 200, 480, 0.25), -1);
  assert.equal(pastTick(481, 200, 480, 0.25), -1, "a minute ahead wraps to a day back, before the run began");
  assert.equal(pastTick(300, 200, 480, 0.25), -1, "before the run began");
  assert.equal(pastTick(1430, 100, 30, 1), 60, "across midnight");
});

test("the log at a tick holds only what was said by then", () => {
  const lines = [1, 2, 2, 5, 9].map((tick) => ({ tick, text: "t" + tick, parts: [] }));
  assert.deepEqual(logAt(lines, 4).map((line) => line.tick), [1, 2, 2]);
});

test("a recorded tick replays as a read-only frame reply", () => {
  const frame = { tick: 3, loop: 0, agents: [] };
  const reply = replyOfRecord({ frame, simTime: 45, localMinute: 480.75, events: [], messages: [], actResults: [] });
  assert.equal(reply.frame, frame);
  assert.equal(reply.sought, true);
  assert.equal(reply.done, false);
});
