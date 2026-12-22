import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import { cinematicLighting, liveCityLighting, pinCinematicLighting } from "./cinematic-lighting.ts";

afterEach(() => {
  pinCinematicLighting(null);
  vi.unstubAllGlobals();
});

describe("cinematicLighting opt-in flag", () => {
  test("defaults to off in standard sessions and honours pin overrides", () => {
    assert.equal(cinematicLighting(), false);
    pinCinematicLighting(true);
    assert.equal(cinematicLighting(), true);
    pinCinematicLighting(false);
    assert.equal(cinematicLighting(), false);
  });
});

test("only high-quality city views use live daylight, preserving overrides and capture", () => {
  assert.equal(liveCityLighting("high"), "interactive");
  assert.equal(liveCityLighting("medium"), false);
  assert.equal(liveCityLighting("low"), false);
  assert.equal(cinematicLighting(), false);
  vi.stubGlobal("location", { search: "?lighting=standard" });
  assert.equal(liveCityLighting("high"), false);
  vi.stubGlobal("location", { search: "?capture=landing" });
  assert.equal(liveCityLighting("high"), true);
  pinCinematicLighting(false);
  assert.equal(liveCityLighting("high"), false);
});
