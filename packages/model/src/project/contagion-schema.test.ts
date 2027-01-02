import assert from "node:assert/strict";
import { test } from "vitest";
import { contagionSchema } from "./contagion-schema.ts";

test("contagionSchema parses a full stochastic contagion config with defaults", () => {
  const parsed = contagionSchema.parse({
    pathogen: "COVID-19",
    initialInfected: ["nico"],
    randomInitial: { pool: ["tomas", "lucia", "vale"], count: 1 },
    baseSpreadPerMinute: 0.02,
    incubationMinutes: [35, 95],
    responders: ["elena"],
    dispatchBase: "same-post",
  });
  assert.equal(parsed.pathogen, "COVID-19");
  assert.deepEqual(parsed.initialInfected, ["nico"]);
  assert.equal(parsed.asymptomaticFactor, 0.35);
  assert.equal(parsed.treatedFactor, 0.08);
  assert.equal(parsed.presymptomaticMinutes, 720);
  assert.deepEqual(parsed.prodromeMinutes, [240, 480]);
  assert.deepEqual(parsed.dispatchDelayMinutes, [240, 480]);
  assert.equal(parsed.visitMinutes, 24);
  assert.equal(parsed.recoveryMinutes, 5760);
  assert.equal(parsed.vulnerableAge, 65);
});

test("contagionSchema rejects out-of-range probabilities and unknown keys", () => {
  assert.throws(() => contagionSchema.parse({
    pathogen: "COVID-19",
    baseSpreadPerMinute: 1.5,
    incubationMinutes: [30, 60],
  }));
  assert.throws(() => contagionSchema.parse({
    pathogen: "COVID-19",
    baseSpreadPerMinute: 0.02,
    incubationMinutes: [30, 60],
    extra: true,
  }));
});
