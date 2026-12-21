// Unit tests for landing slideshow duration parsing helpers.
import assert from "node:assert/strict";
import { test } from "vitest";
import { parseDurationMs } from "./landing-media.ts";

test("parseDurationMs parses bare numbers, ms, s and falls back cleanly", () => {
  assert.equal(parseDurationMs("1600", 1200), 1600);
  assert.equal(parseDurationMs("900ms", 1200), 900);
  assert.equal(parseDurationMs("1.6s", 1200), 1600);
  assert.equal(parseDurationMs("0", 1200), 0);
  assert.equal(parseDurationMs(" 750ms ", 1200), 750);
  assert.equal(parseDurationMs(undefined, 1200), 1200);
  assert.equal(parseDurationMs("", 1200), 1200);
  assert.equal(parseDurationMs("-50", 1200), 1200);
  assert.equal(parseDurationMs("invalid", 1200), 1200);
});
