import assert from "node:assert/strict";
import { test } from "vitest";
import { rememberRunning, startsRunning } from "./live-playback-hooks.ts";

test("a paused world stays paused when the viewer comes back from another view", () => {
  assert.equal(startsRunning("town", true), true, "a world opens playing");
  rememberRunning("town", false);
  assert.equal(startsRunning("town", true), false, "paused, it reopens paused");
  assert.equal(startsRunning("village", true), true, "another world is not affected");
  rememberRunning("town", true);
  assert.equal(startsRunning("town", true), true);
});
