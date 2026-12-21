import { test } from "vitest";
import assert from "node:assert/strict";
import { civicDecisions, civicEventOf, civicRecording, civicSimfile, civicVariables } from "./civics-simfile.ts";
import { ward } from "./civics-test-support.ts";

test("each rule is a global law variable fed by the one agent who changes it, each reporter a counter", () => {
  assert.deepEqual(civicVariables(ward()), {
    law_quiet_hours: { scope: "global", range: "0..999", initial: 1, fed_by: "ada" },
    law_bike_lanes: { scope: "global", range: "0..999", initial: 0, fed_by: "ada" },
    civic_reports_bo: { scope: "global", range: "0..100000", initial: 0, fed_by: "bo" },
  });
  const quiet = ward();
  if (quiet.civics) quiet.civics.agenda = [];
  assert.deepEqual(Object.keys(civicVariables(quiet)), ["law_quiet_hours"], "an unchanged rule is still world state");
  assert.equal(civicVariables(quiet).law_quiet_hours?.fed_by, "ada", "the senior lawmaker may change it");
});

test("two agents changing one law is the Simfile single-writer gap, named in the error", () => {
  const s = ward();
  s.civics?.roles.push({ id: "clerk", name: "Clerk", rank: 2, reportsTo: "mayor", dress: "government", permissions: ["enact"] });
  const cy = s.people[2];
  if (cy) cy.civicRole = "clerk";
  s.civics?.agenda.push({ kind: "repeal", id: "end-quiet", day: 0, time: "00:08", by: "cy", ruleId: "quiet-hours" });
  assert.throws(() => civicVariables(s), /one agent write each law \(fed_by\).*rule quiet-hours/);
});

test("the agenda becomes browser agent decisions that set the variables at the ticks of their clock times", () => {
  assert.deepEqual(civicDecisions(ward(), { startMinute: 0, minutesPerTick: 1 }), [
    { id: "civic.bike-lanes", agent: "ada", tick: 2, choices: [{ weight: 100, action: { type: "set", variable: "law_bike_lanes", value: 1 } }] },
    { id: "civic.noise-report", agent: "bo", tick: 4, choices: [{ weight: 100, action: { type: "set", variable: "civic_reports_bo", value: 1 } }] },
    { id: "civic.quiet-later", agent: "ada", tick: 6, choices: [{ weight: 100, action: { type: "set", variable: "law_quiet_hours", value: 2 } }] },
  ]);
});

test("a Simfile gains the variables once and keeps text without civics", () => {
  const source = 'simfile_version: "0.2"\nname: ward\nclock:\n  seed: ward\n  tick: 1s\n';
  const s = ward();
  const once = civicSimfile(source, s);
  assert.match(once, /law_bike_lanes:\n {4}scope: global\n {4}range: 0..999\n {4}initial: 0\n {4}fed_by: ada/);
  assert.equal(civicSimfile(once, s), once);
  delete s.civics;
  assert.equal(civicSimfile(source, s), source);
});

test("a world.act ledger event with a civic act id is a law change, live or recorded", () => {
  const s = ward();
  const event = { kind: "world.act", actor: "ada", target: "law_bike_lanes", payload: { act_id: "browser-agent:civic.bike-lanes", value: 1 } };
  assert.equal(civicEventOf(s, event)?.change.id, "bike-lanes");
  assert.equal(civicEventOf(s, { ...event, kind: "rule.fired" }), undefined);
  assert.equal(civicEventOf(s, { ...event, payload: { act_id: "browser-agent:commute_1" } }), undefined);
  const recording = [
    JSON.stringify({ sample: { tick: 1 }, events: [] }),
    JSON.stringify({ sample: { tick: 2 }, events: [event, { kind: "presence.left", payload: {} }] }),
    "",
  ].join("\n");
  assert.deepEqual(civicRecording(s, recording).map(({ tick, event: law }) => [tick, law.change.id, law.version]), [[2, "bike-lanes", 1]]);
});
