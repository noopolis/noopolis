import assert from "node:assert/strict";
import { test } from "vitest";
import { rememberRunning, startsRunning, startsSky } from "./live-playback-hooks.ts";

test("a paused world stays paused when the viewer comes back from another view", () => {
  assert.equal(startsRunning("town", true), true, "a world opens playing");
  rememberRunning("town", false);
  assert.equal(startsRunning("town", true), false, "paused, it reopens paused");
  assert.equal(startsRunning("village", true), true, "another world is not affected");
  rememberRunning("town", true);
  assert.equal(startsRunning("town", true), true);
});

test("only a seek the viewer asked for, a restart or a step back starts the sky again", () => {
  assert.equal(startsSky({ tick: 40, sought: true }, 30, false), true);
  assert.equal(startsSky({ tick: 30, sought: true }, 30, true), false);
  assert.equal(startsSky({ tick: 31, sought: false }, 30, false), false);
  assert.equal(startsSky({ tick: 0 }, 30, true), true);
  assert.equal(startsSky({ tick: 28, sought: true }, 30, true), true);
});
