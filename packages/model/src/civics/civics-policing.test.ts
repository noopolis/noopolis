import { test } from "vitest";
import assert from "node:assert/strict";
import { validateSociety } from "../project/validation.ts";
import type { Person, Society } from "../project/schema.ts";
import { defaultCivicRoles } from "./civics-schema.ts";
import { civicRoleDoc } from "./civics-spawnfile.ts";
import {
  assignedCameraIds,
  camerasAtPlace,
  generateCameraReports,
  readAssignedCameraReports,
  runOfficerDispatch,
  verifyCameraReport,
  type SimulatedWorldActivity,
  type WorldTickSnapshot,
} from "./civics-policing.ts";

const person = (id: string, name: string, role: string, teamIds: string[], civicRole?: string): Person => ({
  id, name, role, story: "", goal: "", instructions: "", teamIds, tools: [], ...(civicRole ? { civicRole } : {}),
});

function samplePolicingWard(): Society {
  const team = (id: string, name: string, buildingUse: string) => ({
    id, name, parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "", groupType: "Organization", buildingUse,
  });
  return validateSociety({
    id: "policing-ward",
    name: "Policing Ward",
    description: "Fictional ward for deterministic simulated policing tests.",
    relations: [],
    follows: [{ viewer: "default", target: "cy" }],
    teams: [
      team("hall", "City Hall", "city-hall"),
      team("post", "Central Station", "police-station"),
      team("market", "East Market", "office"),
    ],
    outdoorPlaces: [
      { id: "plaza", kind: "park", name: "Civic Plaza", district: "hall" },
    ],
    people: [
      person("ada", "Ada", "Mayor", ["hall"], "mayor"),
      person("bo", "Bo", "Officer", ["post"], "police"),
      person("lin", "Lin", "Officer", ["post"], "police"),
      person("cy", "Cy", "Baker", ["market"], "civilian"),
      person("dara", "Dara", "Florist", ["market"], "civilian"),
    ],
    civics: {
      roles: structuredClone([...defaultCivicRoles]),
      government: { name: "Ward Council", seat: "hall" },
      rulebook: {
        name: "Ward Code",
        rules: [
          {
            id: "no-plaza-cannabis",
            title: "Plaza cannabis restriction",
            attributes: ["civilian"],
            deontic: "must-not",
            aim: "use cannabis in Civic Plaza",
            conditions: "inside the plaza boundary",
            orElse: "an officer may check in person",
            version: 1,
          },
          {
            id: "no-aggression",
            title: "Public peace rule",
            attributes: ["civilian"],
            deontic: "must-not",
            aim: "engage in an aggressive incident",
            conditions: "in public spaces",
            orElse: "nonviolent escort to Central Station",
            version: 1,
          },
          {
            id: "no-robbery",
            title: "Property protection rule",
            attributes: ["civilian"],
            deontic: "must-not",
            aim: "commit a robbery",
            conditions: "anywhere in the ward",
            orElse: "nonviolent escort to Central Station",
            version: 1,
          },
        ],
      },
      agenda: [],
      policing: {
        station: "post",
        cameras: [
          { id: "plaza-north-cam", place: "plaza", label: "Civic Plaza North" },
          { id: "plaza-south-cam", place: "plaza", label: "Civic Plaza South" },
          { id: "market-east-cam", place: "market", label: "East Market Entrance" },
        ],
        assignments: [
          { officer: "bo", cameraIds: ["plaza-north-cam"] },
          { officer: "lin", cameraIds: ["plaza-south-cam", "market-east-cam"] },
        ],
        incidentRules: [
          { activity: "peaceful-cannabis-use", ruleId: "no-plaza-cannabis", places: ["plaza"], escortAuthorized: false },
          { activity: "aggressive-incident", ruleId: "no-aggression", escortAuthorized: true },
          { activity: "reported-robbery", ruleId: "no-robbery", escortAuthorized: true },
        ],
      },
    },
  });
}

test("multiple cameras per location and differing camera assignments restrict officer visibility", () => {
  const world = samplePolicingWard();
  const rules = world.civics?.rulebook.rules ?? [];

  assert.deepEqual(camerasAtPlace(world, "plaza").map((c) => c.id), ["plaza-north-cam", "plaza-south-cam"]);
  assert.deepEqual(camerasAtPlace(world, "market").map((c) => c.id), ["market-east-cam"]);
  assert.deepEqual(assignedCameraIds(world, "bo"), ["plaza-north-cam"]);
  assert.deepEqual(assignedCameraIds(world, "lin"), ["plaza-south-cam", "market-east-cam"]);
  assert.deepEqual(assignedCameraIds(world, "cy"), []);

  const activities: SimulatedWorldActivity[] = [
    { id: "evt-plaza", tick: 10, place: "plaza", actor: "cy", activity: "aggressive-incident" },
    { id: "evt-market", tick: 11, place: "market", actor: "dara", activity: "reported-robbery" },
  ];
  const allReports = generateCameraReports(world, rules, activities);
  assert.deepEqual(allReports.map((r) => r.cameraId), ["plaza-north-cam", "plaza-south-cam", "market-east-cam"]);

  const boReports = readAssignedCameraReports(world, "bo", allReports);
  const linReports = readAssignedCameraReports(world, "lin", allReports);
  const cyReports = readAssignedCameraReports(world, "cy", allReports);

  assert.deepEqual(boReports.map((r) => r.cameraId), ["plaza-north-cam"]);
  assert.deepEqual(linReports.map((r) => r.cameraId), ["plaza-south-cam", "market-east-cam"]);
  assert.deepEqual(cyReports, []);

  // Officer Bo cannot verify or act on a report from Lin's unassigned market camera.
  const marketReport = allReports.find((r) => r.cameraId === "market-east-cam");
  assert.ok(marketReport);
  const unauthorized = verifyCameraReport(world, rules, "bo", marketReport, {
    tick: 13,
    present: [{ actor: "dara", place: "market", activity: "reported-robbery" }],
  });
  assert.equal(unauthorized.outcome, "unauthorized");
  assert.equal(unauthorized.evidence, "none");
  assert.equal(unauthorized.punishment, "none");
  assert.equal(unauthorized.escortOffer, undefined);

  // Spawnfile role doc reflects only assigned simulated cameras.
  const boPerson = world.people.find((p) => p.id === "bo");
  assert.ok(boPerson);
  assert.match(civicRoleDoc(world, boPerson), /Assigned simulated cameras: `plaza-north-cam`\./);
});

test("nonviolating activity under the sample law is a negative control and never assigns a permanent criminal identity", () => {
  const world = samplePolicingWard();
  const rules = world.civics?.rulebook.rules ?? [];

  const activities: SimulatedWorldActivity[] = [
    // Everyday nonviolating activities at monitored locations.
    { id: "ctrl-errand", tick: 5, place: "plaza", actor: "cy", activity: "everyday-errand" },
    { id: "ctrl-chat", tick: 6, place: "market", actor: "dara", activity: "quiet-conversation" },
    // Peaceful cannabis use at East Market is outside the plaza-only restriction under the sample law.
    { id: "ctrl-market-cannabis", tick: 7, place: "market", actor: "cy", activity: "peaceful-cannabis-use" },
  ];

  const reports = generateCameraReports(world, rules, activities);
  assert.deepEqual(reports, []);
  // Person records stay free of any permanent criminal identity field.
  for (const resident of world.people) {
    assert.equal("criminal" in resident, false);
    assert.equal("isCriminal" in resident, false);
  }
});

test("changed plan before officer arrives yields no evidence, no hidden ground truth and no punishment", () => {
  const world = samplePolicingWard();
  const rules = world.civics?.rulebook.rules ?? [];

  // At tick 10, Cy is at Civic Plaza with peaceful cannabis use; camera reports it.
  // Before Officer Bo arrives at tick 12, Cy changes their plan and walks to East Market for an errand.
  const activities: SimulatedWorldActivity[] = [
    { id: "evt-changed-plan", tick: 10, place: "plaza", actor: "cy", activity: "peaceful-cannabis-use" },
  ];
  const snapshots: WorldTickSnapshot[] = [
    { tick: 10, present: [{ actor: "cy", place: "plaza", activity: "peaceful-cannabis-use" }] },
    { tick: 12, present: [{ actor: "cy", place: "market", activity: "everyday-errand" }] },
  ];

  const dispatch = runOfficerDispatch(world, rules, "bo", activities, snapshots, 2);
  assert.equal(dispatch.reports.length, 1);
  const report = dispatch.reports[0];
  assert.ok(report);
  // Camera report carries no hidden ground truth or resident plan.
  assert.deepEqual(Object.keys(report).sort(), ["cameraId", "id", "place", "reportedActivity", "ruleId", "subject", "tick"]);

  assert.equal(dispatch.visits.length, 1);
  const visit = dispatch.visits[0];
  assert.ok(visit);
  assert.equal(visit.outcome, "no-evidence");
  assert.equal(visit.evidence, "none");
  assert.equal(visit.punishment, "none");
  assert.equal(visit.escortOffer, undefined);
  assert.equal(visit.arrivalTick, 12);
});

test("false positive sighting is cleared on in-person verification without hidden ground truth or punishment", () => {
  const world = samplePolicingWard();
  const rules = world.civics?.rulebook.rules ?? [];

  // Cy is simply carrying a parcel in Civic Plaza, but the simulated camera misreads it as a reported robbery.
  const activities: SimulatedWorldActivity[] = [
    {
      id: "evt-false-pos",
      tick: 20,
      place: "plaza",
      actor: "cy",
      activity: "carrying-parcel",
      misreadAs: "reported-robbery",
    },
  ];
  const snapshots: WorldTickSnapshot[] = [
    { tick: 20, present: [{ actor: "cy", place: "plaza", activity: "carrying-parcel" }] },
    { tick: 22, present: [{ actor: "cy", place: "plaza", activity: "carrying-parcel" }] },
  ];

  const dispatch = runOfficerDispatch(world, rules, "bo", activities, snapshots, 2);
  assert.equal(dispatch.reports.length, 1);
  assert.equal(dispatch.reports[0]?.reportedActivity, "reported-robbery");
  assert.equal(dispatch.visits.length, 1);
  const visit = dispatch.visits[0];
  assert.ok(visit);
  assert.equal(visit.outcome, "false-positive-cleared");
  assert.equal(visit.evidence, "cleared-in-person");
  assert.equal(visit.punishment, "none");
  assert.equal(visit.escortOffer, undefined);
});

test("confirmed incidents offer nonviolent escort only when authorized and keep viewer Follow independent", () => {
  const world = samplePolicingWard();
  const followBefore = structuredClone(world.follows);
  const rules = world.civics?.rulebook.rules ?? [];

  const activities: SimulatedWorldActivity[] = [
    { id: "evt-cannabis", tick: 30, place: "plaza", actor: "cy", activity: "peaceful-cannabis-use" },
    { id: "evt-aggressive", tick: 40, place: "plaza", actor: "dara", activity: "aggressive-incident" },
    { id: "evt-robbery", tick: 50, place: "market", actor: "cy", activity: "reported-robbery" },
  ];
  const snapshots: WorldTickSnapshot[] = [
    { tick: 32, present: [{ actor: "cy", place: "plaza", activity: "peaceful-cannabis-use" }] },
    { tick: 42, present: [{ actor: "dara", place: "plaza", activity: "aggressive-incident" }] },
    { tick: 52, present: [{ actor: "cy", place: "market", activity: "reported-robbery" }] },
  ];

  // Officer Bo handles plaza-north-cam: cannabis rule does not authorize escort; aggression rule does.
  const boDispatch = runOfficerDispatch(world, rules, "bo", activities, snapshots, 2);
  assert.equal(boDispatch.visits.length, 2);
  assert.equal(boDispatch.visits[0]?.outcome, "confirmed-no-escort");
  assert.equal(boDispatch.visits[0]?.evidence, "confirmed-in-person");
  assert.equal(boDispatch.visits[0]?.escortOffer, undefined);

  assert.equal(boDispatch.visits[1]?.outcome, "escort-offered");
  assert.deepEqual(boDispatch.visits[1]?.escortOffer, {
    officer: "bo",
    subject: "dara",
    fromPlace: "plaza",
    station: "post",
    ruleId: "no-aggression",
    nonviolent: true,
    forceUsed: false,
  });

  // Officer Lin handles market-east-cam: confirmed reported robbery offers nonviolent escort to Central Station.
  const linDispatch = runOfficerDispatch(world, rules, "lin", activities, snapshots, 2);
  const marketVisit = linDispatch.visits.find((v) => v.cameraId === "market-east-cam");
  assert.ok(marketVisit);
  assert.equal(marketVisit.outcome, "escort-offered");
  assert.deepEqual(marketVisit.escortOffer, {
    officer: "lin",
    subject: "cy",
    fromPlace: "market",
    station: "post",
    ruleId: "no-robbery",
    nonviolent: true,
    forceUsed: false,
  });

  // Viewer Follow state remains completely independent and unchanged.
  assert.deepEqual(world.follows, followBefore);
});

test("checkCivics rejects invalid policing camera, assignment, station and rule references", () => {
  const broken = (edit: (world: Society) => void, pattern: RegExp) => {
    const world = samplePolicingWard();
    edit(world);
    assert.throws(() => validateSociety(world), pattern);
  };
  broken((w) => { w.civics?.policing?.cameras.push({ id: "plaza-north-cam", place: "plaza", label: "Dup" }); }, /Two cameras share the id/);
  broken((w) => { w.civics?.policing?.cameras.push({ id: "bad-cam", place: "nowhere", label: "Bad" }); }, /not a place in this project/);
  broken((w) => { w.civics?.policing?.assignments.push({ officer: "cy", cameraIds: ["plaza-north-cam"] }); }, /no role that may read police camera reports/);
  broken((w) => { w.civics?.policing?.assignments[0]?.cameraIds.push("ghost-cam"); }, /which is not configured/);
  broken((w) => { if (w.civics?.policing) w.civics.policing.station = "hall"; }, /must be a police-station building/);
  broken((w) => { w.civics?.policing?.incidentRules?.push({ activity: "reported-robbery", ruleId: "missing-rule", escortAuthorized: true }); }, /not in the rulebook/);
});
