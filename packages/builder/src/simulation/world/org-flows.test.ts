import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety, teamFields, type Person, type Society } from "@noopolis/model";
import { blankProject, canalWard } from "../catalog/index.ts";
import { projectFiles } from "../export/index.ts";
import { sessionInput } from "../live/index.ts";
import { applyOrgFlows, findOrganizations, planOrgFlows } from "./org-flows.ts";
import { applyWorldActivities, readWorldActivities } from "./world-activities.ts";
import { loadEngine } from "./world-test-support.ts";

function makeWorker(id: string, name: string, teamId: string): Person {
  return {
    id,
    name,
    role: "Specialist",
    story: "",
    goal: "",
    instructions: "",
    teamIds: [teamId],
    tools: [],
    traits: [],
    householdRole: "adult",
  };
}

function twoOrgNewsroom(): Society {
  const project = blankProject("Two-org Newsroom", "society", "city");
  project.teams.push(
    { ...teamFields("desk", "Copy desk", project.rootGroupId), groupType: "Organization", mapSymbol: "office", buildingUse: "office" },
    { ...teamFields("press", "Print works", project.rootGroupId), groupType: "Organization", mapSymbol: "office", buildingUse: "press" },
  );
  project.people.push(
    makeWorker("editor-1", "Pica-4", "desk"),
    makeWorker("editor-2", "Lead-7", "desk"),
    makeWorker("press-1", "Spool-8", "press"),
    makeWorker("press-2", "Ink-3", "press"),
  );
  return project;
}

test("single-organization societies produce no inter-organization flows", () => {
  const oneOrg = canalWard(1);
  assert.equal(findOrganizations(oneOrg).length, 1);
  assert.deepEqual(planOrgFlows(oneOrg), []);
  const applied = applyOrgFlows(structuredClone(oneOrg));
  assert.deepEqual(applied, []);
});

test("multi-organization societies plan meetings, client visits and deliveries across distinct orgs", () => {
  const ward = canalWard();
  const orgs = findOrganizations(ward);
  assert.equal(orgs.length, 5);

  const flows = planOrgFlows(ward);
  assert.ok(flows.length >= 10, "plans multiple inter-org flows across 5 organizations");
  const kinds = new Set(flows.map((flow) => flow.kind));
  assert.ok(kinds.has("meeting"), "includes cross-org meetings");
  assert.ok(kinds.has("client-visit"), "includes client visits");
  assert.ok(kinds.has("delivery"), "includes scheduled deliveries");
  for (const flow of flows) {
    assert.notEqual(flow.fromOrgId, flow.toOrgId, "every flow targets a different organization");
  }
  assert.ok(flows.some((flow) => flow.kind === "meeting" && !!flow.party), "multi-member orgs send paired meeting parties");
});

test("world activities orgVisits toggle adds cross-org trips and cleanly restores when disabled", () => {
  const ward = canalWard();
  const withFlows = applyWorldActivities(ward, { orgVisits: true });
  validateSociety(withFlows);
  assert.equal(readWorldActivities(withFlows).orgVisits, true);

  const tripIds = new Set(withFlows.people.flatMap((p) => p.trips || []).map((t) => t.id));
  assert.ok(tripIds.has("org-meeting"));
  assert.ok(tripIds.has("org-client-visit"));
  assert.ok(tripIds.has("org-delivery"));
  assert.ok(tripIds.has("return-to-org"));

  const restored = applyWorldActivities(withFlows, { orgVisits: false });
  assert.equal(readWorldActivities(restored).orgVisits, false);
  assert.deepEqual(restored.people, ward.people);
});

test("cross-org visits execute end-to-end in the live Simfile engine and emit arrival events", async () => {
  const { createSession } = await loadEngine();
  const newsroom = twoOrgNewsroom();
  const flows = applyOrgFlows(newsroom);
  assert.ok(flows.length >= 2, "both newsroom orgs schedule cross-org visits");
  validateSociety(newsroom);

  const run = createSession(sessionInput(projectFiles(newsroom)));
  const arrivals = new Map<string, Set<string>>();
  for (let tick = 0; tick < 3600; tick++) {
    const out = run.step();
    for (const event of out.events) {
      if (event.kind === "presence.arrived" && event.actor && event.target) {
        const seen = arrivals.get(event.actor) ?? new Set<string>();
        seen.add(event.target);
        arrivals.set(event.actor, seen);
      }
    }
    if (out.done) break;
  }

  for (const flow of flows) {
    const seen = arrivals.get(flow.agentId);
    assert.ok(seen?.has(flow.toOrgId), `${flow.agentId} arrives at ${flow.toOrgId}`);
    assert.ok(seen?.has(flow.fromOrgId), `${flow.agentId} returns to ${flow.fromOrgId}`);
  }
});
