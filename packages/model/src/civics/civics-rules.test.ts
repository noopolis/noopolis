import { test } from "vitest";
import assert from "node:assert/strict";
import { validateSociety } from "../project/validation.ts";
import { checkCivics, civicRoles, dressOf, titleOf, lawHistory, mayAct, ruleSentence, rulesInForce } from "./civics-rules.ts";
import { startingCivics } from "./civic-edits.ts";
import { defaultCivicRoles, workplaceRoles } from "./civics-schema.ts";
import { ward } from "./civics-test-support.ts";

const broken = (edit: (s: ReturnType<typeof ward>) => void, message: RegExp) => {
  const s = ward();
  edit(s);
  assert.throws(() => validateSociety(s), message);
};

test("a ward with a council, police and a civilian validates", () => {
  assert.equal(validateSociety(ward()).civics?.government?.seat, "hall");
});

test("without a catalog the starting roles apply, and old costume ids still dress without permissions", () => {
  const s = ward();
  delete s.civics;
  assert.deepEqual(civicRoles(s).map((r) => r.id), [...defaultCivicRoles, ...workplaceRoles].map((r) => r.id));
  assert.deepEqual(civicRoles({ ...s, projectType: "organization" }).map((r) => r.name), ["CEO", "Manager", "Team lead", "Team member"]);
  assert.deepEqual(startingCivics({ ...s, projectType: "team" }).roles.map((r) => r.id), workplaceRoles.map((r) => r.id));
  const officer = { civicRole: "police" };
  assert.equal(mayAct(s, officer, "enforce"), true);
  assert.equal(dressOf(s, { civicRole: "government" }), "government", "a costume id saved before the catalog still dresses");
  assert.equal(mayAct(s, { civicRole: "government" }, "enact"), false);
  validateSociety(s);
});

test("a custom role dresses in its costume and grants its permissions", () => {
  const s = ward();
  s.civics?.roles.push({ id: "aedile", name: "Aedile", rank: 4, reportsTo: "mayor", dress: "police", permissions: ["enforce"] });
  const p = s.people[2];
  if (p) p.civicRole = "aedile";
  validateSociety(s);
  assert.equal(dressOf(s, { civicRole: "aedile" }), "police");
});

test("the checks name dangling roles, reporting lines, the seat and permissions", () => {
  broken((s) => { const p = s.people[0]; if (p) p.civicRole = "emperor"; }, /emperor, which is not in the role catalog/);
  broken((s) => { const r = s.civics?.roles[1]; if (r) r.reportsTo = "consul"; }, /reports to consul, which is not in the role catalog/);
  broken((s) => { const r = s.civics?.roles[0]; if (r) { r.reportsTo = "police"; } }, /higher rank/);
  broken((s) => { if (s.civics?.government) s.civics.government.seat = "post"; }, /must sit in a city hall; Police Post/);
  broken((s) => { if (s.civics?.government) s.civics.government.seat = "nowhere"; }, /not a group in this project/);
  broken((s) => { const r = s.civics?.rulebook.rules[0]; if (r) r.attributes = ["senator"]; }, /applies to senator/);
  broken((s) => { const a = s.civics?.agenda[0]; if (a) a.by = "cy"; }, /Cy has no role that may enact rules/);
  broken((s) => { const a = s.civics?.agenda[1]; if (a) a.by = "ada"; }, /Ada has no role that may report violations/);
  broken((s) => { s.civics?.agenda.push({ kind: "repeal", id: "gone", day: 0, time: "00:01", by: "ada", ruleId: "bike-lanes" }); }, /On Monday 00:01, rule bike-lanes is not in force/);
  broken((s) => { const r = s.civics?.rulebook.rules[0]; if (r) r.id = "Quiet"; }, /civic order is invalid at rulebook.rules.0.id/);
  broken((s) => { s.civics?.roles.push({ id: "mayor", name: "Mayor", rank: 1, reportsTo: null, dress: "government", permissions: [] }); }, /Two roles share the id mayor/);
});

test("a rule reads as one ADICO sentence", () => {
  const s = ward(), roles = civicRoles(s);
  const [rule] = s.civics?.rulebook.rules ?? [];
  assert.ok(rule);
  assert.equal(ruleSentence(rule, roles), "Everyone must not play loud music after 22:00 in residential streets, or else a fine of 20 credits.");
  assert.equal(ruleSentence({ ...rule, attributes: ["police", "judge", "mayor"], deontic: "may", orElse: "", conditions: "" }, roles),
    "Police officer, Judge and Mayor may play loud music.");
});

test("the agenda plays in time order and versions each rule", () => {
  const civics = ward().civics;
  assert.ok(civics);
  const history = lawHistory(civics);
  assert.deepEqual(history.map(({ change, version }) => [change.id, version]), [["bike-lanes", 1], ["noise-report", 1], ["quiet-later", 2]]);
  assert.deepEqual(rulesInForce(civics, history.slice(0, 1)).map((r) => r.id + "@" + r.version), ["quiet-hours@1", "bike-lanes@1"]);
  assert.deepEqual(rulesInForce(civics, history).map((r) => r.id + "@" + r.version), ["quiet-hours@2", "bike-lanes@1"]);
  civics.agenda.push({ kind: "repeal", id: "end-lanes", day: 0, time: "00:09", by: "ada", ruleId: "bike-lanes" },
    { kind: "enact", id: "lanes-again", day: 0, time: "00:10", by: "ada", rule: { id: "bike-lanes", title: "Lanes", attributes: [], deontic: "must", aim: "ride", conditions: "", orElse: "" } });
  assert.deepEqual(lawHistory(civics).slice(3).map(({ version }) => version), [0, 2], "a re-enacted rule takes the next version");
  checkCivics({ teams: [], people: [], civics: undefined });
});

test("a person's title is their job and the role they hold, without saying the same twice", () => {
  const s = ward();
  assert.equal(titleOf(s, { role: "Editor", civicRole: "mayor" }), "Editor · Mayor");
  assert.equal(titleOf(s, { role: "", civicRole: "mayor" }), "Mayor");
  assert.equal(titleOf(s, { role: "mayor", civicRole: "mayor" }), "mayor");
  assert.equal(titleOf(s, { role: "Baker" }), "Baker");
  assert.equal(titleOf({ projectType: "organization" }, { role: "", civicRole: "ceo" }), "CEO");
});
