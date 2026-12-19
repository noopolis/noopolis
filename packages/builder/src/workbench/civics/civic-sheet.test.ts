// Unit tests for V33 Civic sheet summary and governance chain derivation.
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { summarizeCivicSheet } from "./civic-sheet.ts";

describe("V33 Civic sheet summary", () => {
  test("summarizes Rome's active government, seat, and rules", () => {
    const rome = validateSociety(registryDocument("society/rome"));
    const summary = summarizeCivicSheet(rome);
    assert.equal(summary.active, true);
    assert.equal(summary.hallName, "Curia Julia");
    assert.ok(summary.ruleCount >= 4);
    assert.equal(summary.chain.length, 3);
    assert.equal(summary.chain[0]?.label, "Curia Julia");
    assert.ok(summary.specs.some((spec) => spec.key === "Government" && spec.value.includes("Senate")));
  });

  test("summarizes Amsterdam cleanly even before officials are seated", () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const summary = summarizeCivicSheet(amsterdam);
    assert.equal(summary.chain.length, 3);
    assert.equal(summary.specs.length, 4);
    assert.ok(summary.subtitle.length > 0);
  });
});
