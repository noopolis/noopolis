import assert from "node:assert/strict";
import { test } from "vitest";
import { forgetClosed } from "./cutaway-forget.ts";

test("a closed building lets its floors go only after it has stayed closed a while", () => {
  const forgotten: string[] = [], timers = new Map<number, () => void>();
  let next = 0;
  const fire = (): void => { for (const [handle, run] of [...timers]) { timers.delete(handle); run(); } };
  const frame = forgetClosed((id) => forgotten.push(id), 1000,
    { start: (run) => { timers.set(++next, run); return next; }, stop: (handle) => void timers.delete(handle as number) });
  frame("church");
  frame(null);
  frame("church");
  fire();
  assert.deepEqual(forgotten, [], "reopened within the wait, it keeps its floors");
  frame(null);
  frame(null);
  assert.equal(timers.size, 1, "one wait however often a closed view draws");
  fire();
  assert.deepEqual(forgotten, ["church"]);
  frame(null);
  assert.equal(timers.size, 0, "nothing more to let go");
  frame("flat");
  frame(null, true);
  assert.deepEqual(forgotten, ["church", "flat"], "overview exit forgets the closed building at once");
  assert.equal(timers.size, 0);
});
