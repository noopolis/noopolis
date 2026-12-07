// Amsterdam meets every line of the fidelity checklist a machine can check; a city that is not there fails.
import assert from "node:assert/strict";
import { test } from "vitest";
import { verifyCity } from "./city-verify-checks.ts";

test("Amsterdam passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("amsterdam");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 25);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("Florence passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("florence");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 30);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("Paris passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("paris");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 30);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("Berlin passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("berlin");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 30);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("Tokyo passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("tokyo");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 30);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("Rome passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("rome");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 30);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("Athens passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("athens");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 25);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("Pompeii passes every machine check and lists what needs a screenshot or a browser", { timeout: 120000 }, () => {
  const checks = verifyCity("pompeii");
  assert.deepEqual(checks.filter((check) => check.status === "fail").map((check) => check.label + ": " + check.detail), []);
  assert.ok(checks.filter((check) => check.status === "pass").length >= 25);
  assert.ok(checks.some((check) => check.status === "human") && checks.some((check) => check.status === "browser"));
});

test("a city with no folder fails", () => {
  assert.equal(verifyCity("atlantis")[0]?.status, "fail");
});
