import assert from "node:assert/strict";
import { test } from "vitest";
import { civicDecisions, defaultCivicRoles, emptySociety, type Person } from "@noopolis/model";
import type { BodyAct } from "./live-acts.ts";
import { openHearing, type HearingInput } from "./live-hearing.ts";
import type { SimEvent } from "./live-types.ts";

function fixture(): HearingInput {
  const person = (id: string, civicRole: string, seed = ""): Person => ({
    id, civicRole, seed, name: id, role: civicRole, instructions: "", story: "", goal: "", tools: [], teamIds: [],
  });
  const project: HearingInput = {
    teams: [], people: [person("a", "mayor", "nuisance"), person("b", "legislator", "rumour"),
      person("c", "civilian", "staff"), person("d", "police")],
    civics: {
      roles: [...defaultCivicRoles], rulebook: { name: "Code", rules: [] },
      agenda: [{ id: "trial", kind: "enact", day: 0, time: "00:04", by: "a", rule: {
        id: "quiet", title: "Quiet", attributes: ["civilian"], aim: "talk", deontic: "must-not", conditions: "in park", orElse: "",
      } }],
      hearing: {
        proposal: "trial", members: [{ actor: "a", minimum: 1 }, { actor: "b", minimum: 2 }],
        evidence: [{ actor: "a", excerpt: "nuisance", kind: "need" }, { actor: "b", excerpt: "rumour", kind: "unverified" },
          { actor: "c", excerpt: "staff", kind: "capacity" }],
        activities: [{ actor: "c", place: "park", activity: "quiet-conversation", leaveAfter: 5, destination: "home" }],
      },
      policing: {
        cameras: ["east", "west"].map(id => ({ id, place: "park", label: id })),
        assignments: [{ officer: "d", cameraIds: ["west"] }],
        incidentRules: [{ activity: "quiet-conversation", ruleId: "quiet", places: ["park"], escortAuthorized: false }],
      },
    },
    decisions: [],
  };
  project.decisions = civicDecisions({ ...emptySociety("Trial"), ...project }, { startMinute: 0, minutesPerTick: 1 });
  return project;
}

function play(project: HearingInput, leaves = false, expires = false) {
  const moves: BodyAct[] = [], events: SimEvent[] = [], actions: unknown[] = [];
  const hearing = openHearing(project, acts => moves.push(...acts));
  for (let tick = 0; tick <= 8; tick++) {
    actions.push(...hearing.before(tick));
    const park = [...(leaves && tick >= 6 ? [] : ["c"]), ...(tick >= 8 ? ["d"] : [])];
    const active = actions.length > 0 && !(expires && tick >= 7);
    hearing.after({ tick, sim_time: tick * 60, variables: { law_quiet: Number(active) }, occupancy: { park }, transit: [] }, events);
  }
  return { moves, actions, events };
}

test("a missing witness statement leaves a tie and no law or dispatch", () => {
  const project = fixture();
  for (const p of project.people) if (p.id === "c") p.seed = "";
  const { actions, events } = play(project);
  assert.deepEqual(events.find(e => e.kind === "civic.ballot")?.payload.value, { yes: 1, total: 2, passed: false });
  assert.deepEqual(actions, []);
  assert.ok(!events.some(e => e.kind === "civic.dispatch"));
});

test("questions release testimony, the majority enables only assigned reports, and arrival decides the outcome", () => {
  const project = fixture(), run = play(project);
  assert.deepEqual(play(project), run);
  assert.equal(run.actions.length, 1);
  assert.deepEqual(run.moves.map(m => m.actor), ["d", "c"]);
  assert.deepEqual(run.events.find(e => e.kind === "civic.dispatch")?.payload.value, {
    id: "sighting-c:west", cameraId: "west", subject: "c", tick: 4, place: "park", reportedActivity: "quiet-conversation", ruleId: "quiet",
  });
  for (const [result, outcome] of [[run, "confirmed-no-escort"], [play(project, true), "no-evidence"],
    [play(project, false, true), "rule-not-in-force"]] as const) {
    const visits = result.events.filter(e => e.kind === "civic.visit");
    assert.deepEqual(visits.map(v => v.payload.tick), [8]);
    assert.match(JSON.stringify(visits[0]?.payload.value), new RegExp('"outcome":"' + outcome + '"'));
    assert.match(JSON.stringify(visits[0]?.payload.value), /"punishment":"none"/);
  }
});

test("a mistaken report cannot prove a violation", () => {
  const project = fixture();
  for (const plan of project.civics.hearing.activities) {
    plan.activity = "everyday-errand";
    plan.misreadAs = "quiet-conversation";
  }
  assert.match(play(project).events.find(e => e.kind === "civic.visit")?.payload.content ?? "", /false-positive-cleared/);
});
