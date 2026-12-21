// Real cities meet every deterministic line of the fidelity checklist; performance benchmarks are never required.
import assert from "node:assert/strict";
import { test } from "vitest";
import { verifyCity } from "./city-verify-checks.ts";

for (const [city, minPass] of [
  ["amsterdam", 25],
  ["florence", 30],
  ["paris", 30],
  ["berlin", 30],
  ["tokyo", 30],
  ["rome", 30],
  ["athens", 25],
  ["pompeii", 25],
] as const) {
  test(`${city} passes every machine check and lists what needs a screenshot without requiring benchmarks`, { timeout: 120000 }, () => {
    const checks = verifyCity(city);
    assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
    assert.ok(checks.filter((check) => check.status === "pass").length >= minPass);
    assert.ok(checks.some((check) => check.status === "human"));
    assert.equal(checks.some((check) => check.status === "browser"), false);
  });
}

test("a city with no folder fails", () => {
  assert.equal(verifyCity("atlantis")[0]?.status, "fail");
});
