// Real cities meet every deterministic line of the fidelity checklist; performance benchmarks are never required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { verifyCity } from "./city-verify-checks.ts";
import { compareCityDataCounts } from "./city-verify-data-diff.ts";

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

test("compareCityDataCounts fails when baked traffic.json loses a road link or node", () => {
  const traffic = JSON.parse(readFileSync(new URL("../../registry/cities/amsterdam/traffic.json", import.meta.url), "utf8")) as NonNullable<Parameters<typeof compareCityDataCounts>[1]>;
  assert.equal(compareCityDataCounts("amsterdam", traffic, traffic, undefined, undefined).ok, true);
  const dropped = { ...traffic, links: traffic.links.slice(0, -1) };
  const result = compareCityDataCounts("amsterdam", traffic, dropped, undefined, undefined);
  assert.equal(result.ok, false);
  assert.match(result.detail, /links/);
});
