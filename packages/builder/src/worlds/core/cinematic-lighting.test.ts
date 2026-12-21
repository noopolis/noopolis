import assert from "node:assert/strict";
import { afterEach, describe, test } from "vitest";
import { cinematicLighting, pinCinematicLighting } from "./cinematic-lighting.ts";

afterEach(() => {
  pinCinematicLighting(null);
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
