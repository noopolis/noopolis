import assert from "node:assert/strict";
import { test } from "vitest";
import { groupPurpose, suggestGroupName, suggestMemberName, suggestPersonName, suggestRole } from "./suggested-names.ts";

const fixed = (n: number) => () => n;

test("names fit the city and never repeat one already taken", () => {
  assert.equal(suggestPersonName([], "amsterdam", fixed(0)), "Daan de Vries");
  assert.equal(suggestPersonName(["Daan de Vries"], "amsterdam", fixed(0)), "Daan de Vries 2");
  assert.equal(suggestPersonName([], "pompeii", fixed(0)), "Marcus Valerius");
  assert.equal(suggestPersonName([], "city", fixed(0)), "Maya Johnson");
  assert.equal(suggestGroupName("Household", [], "amsterdam", fixed(0)), "de Vries family");
  assert.equal(suggestGroupName("Household", [], "pompeii", fixed(0)), "House of Valerius");
  assert.equal(suggestMemberName([], "de Vries family", "amsterdam", fixed(0.5)), "Noor de Vries");
  assert.match(suggestGroupName("Organization", [], "paris", fixed(0)), /^Martin /);
  assert.equal(suggestGroupName("Circle", ["Book Club"], undefined, fixed(0)), "Book Club 2");
});

test("each group type starts with a purpose and its members with a role", () => {
  assert.match(groupPurpose("Household"), /live/);
  assert.match(groupPurpose("Organization"), /work/);
  assert.equal(suggestRole("Household"), "Resident");
  assert.equal(suggestRole(undefined), "");
});
