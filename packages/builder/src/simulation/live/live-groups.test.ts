// End-to-end verification of Simfile 0.2 linked travel groups through Noopolis lowering and the
// bundled browser engine: validation, determinism, family departures, colleagues leaving work
// together, full-tram split and rejoin, and guided tour herds following their guide.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, test } from "vitest";
import { parse } from "yaml";
import { compileProject, emptySociety, teamFields, validateSociety, type SimWorld, type Society } from "@noopolis/model";
import { amsterdamSociety } from "../catalog/amsterdam-society.ts";
import { berlinSociety } from "../catalog/berlin-society.ts";
import { florenceSociety } from "../catalog/florence-society.ts";
import { parisSociety } from "../catalog/paris-society.ts";
import { tokyoSociety } from "../catalog/tokyo-society.ts";
import { liveSessionFiles } from "./live-design.ts";
import { prepareSession } from "./index.ts";
import { engineModule } from "./live-engine.ts";
import { sessionInput } from "./live-input.ts";
import type { LiveSession } from "./live-runtime.ts";
import type { SessionInput } from "./live-types.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-groups-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

function familySociety(): Society {
  const s = emptySociety("Canal Family");
  s.id = "canal-family";
  s.projectType = "society";
  s.liveSession = { ticks: 600 };
  s.teams.push(
    { ...teamFields("home-vermeer", "Vermeer household"), groupType: "Household" },
    { ...teamFields("school-west", "West School"), groupType: "Organization" },
    { ...teamFields("office-east", "East Office"), groupType: "Organization" },
    { ...teamFields("cafe-pier", "Pier Cafe"), groupType: "Organization" },
  );
  s.people.push(
    {
      id: "anne-vermeer", name: "Anne Vermeer", role: "Parent", householdRole: "adult",
      story: "", goal: "", instructions: "", teamIds: ["home-vermeer", "school-west"], tools: [],
      trips: [
        { id: "out", from: "home-vermeer", to: "school-west", departure: "08:00", minutes: 10, mode: "Walk", channels: [], party: "vermeer-school" },
        { id: "back", from: "school-west", to: "home-vermeer", departure: "08:25", minutes: 10, mode: "Walk", channels: [], party: "vermeer-school" },
      ],
    },
    {
      id: "bram-vermeer", name: "Bram Vermeer", role: "Pupil", householdRole: "child",
      story: "", goal: "", instructions: "", teamIds: ["home-vermeer", "school-west"], tools: [],
      trips: [
        { id: "out", from: "home-vermeer", to: "school-west", departure: "08:00", minutes: 10, mode: "Walk", channels: [], party: "vermeer-school" },
        { id: "back", from: "school-west", to: "home-vermeer", departure: "08:25", minutes: 10, mode: "Walk", channels: [], party: "vermeer-school" },
      ],
    },
    {
      id: "claire-vermeer", name: "Claire Vermeer", role: "Pupil", householdRole: "child",
      story: "", goal: "", instructions: "", teamIds: ["home-vermeer", "school-west"], tools: [],
      trips: [
        { id: "out", from: "home-vermeer", to: "school-west", departure: "08:00", minutes: 10, mode: "Walk", channels: [], party: "vermeer-school" },
        { id: "back", from: "school-west", to: "home-vermeer", departure: "08:25", minutes: 10, mode: "Walk", channels: [], party: "vermeer-school" },
      ],
    },
    // Two colleagues starting at office-east and leaving work together for cafe-pier.
    {
      id: "daan-bakker", name: "Daan Bakker", role: "Editor", householdRole: "adult",
      story: "", goal: "", instructions: "", teamIds: ["office-east"], tools: [],
      trips: [
        { id: "after-work", from: "office-east", to: "cafe-pier", departure: "08:10", minutes: 10, mode: "Walk", channels: [] },
      ],
    },
    {
      id: "eva-koster", name: "Eva Koster", role: "Designer", householdRole: "adult",
      story: "", goal: "", instructions: "", teamIds: ["office-east"], tools: [],
      trips: [
        { id: "after-work", from: "office-east", to: "cafe-pier", departure: "08:15", minutes: 10, mode: "Walk", channels: [] },
      ],
    },
    {
      id: "finn-host", name: "Finn Host", role: "Barista", householdRole: "adult",
      story: "", goal: "", instructions: "", teamIds: ["cafe-pier"], tools: [],
      trips: [],
    },
  );
  return validateSociety(s);
}

test("family party and colleagues leaving work together map onto Simfile groups without duplicate with, validate, and depart deterministically", () => {
  const firstFiles = compileProject(familySociety(), liveSessionFiles);
  const secondFiles = compileProject(familySociety(), liveSessionFiles);
  assert.equal(firstFiles["preview/Simfile"], secondFiles["preview/Simfile"], "deterministic compiled Simfile");

  const world = parse(String(firstFiles["preview/Simfile"])) as SimWorld;
  assert.equal(world.simfile_version, "0.2");
  assert.ok(world.groups?.["vermeer-school"], "trip.party maps onto Simfile group");
  assert.deepEqual(world.groups?.["vermeer-school"]?.members, ["anne-vermeer", "bram-vermeer", "claire-vermeer"]);
  assert.equal(world.groups?.["vermeer-school"]?.leader ?? world.groups?.["vermeer-school"]?.members[0], "anne-vermeer");
  assert.ok(world.groups?.["office-east-colleagues"], "colleagues leaving work together map onto Simfile group");
  assert.deepEqual(world.groups?.["office-east-colleagues"]?.members, ["daan-bakker", "eva-koster"]);

  // No duplicate `with:` on rules owned by linked Simfile groups.
  for (const rule of Object.values(world.rules ?? {})) {
    for (const action of rule.do ?? []) {
      assert.equal(action["with"], undefined, "linked group moves omit duplicate `with`");
    }
  }

  const input = sessionInput(firstFiles);
  const runOnce = () => {
    const session = createSession(input);
    assert.deepEqual(session.warnings, []);
    const familyLeftTicks: number[] = [];
    const colleagueLeftTicks: number[] = [];
    let sawGroupOnFrame = false;
    while (!session.done) {
      const step = session.step();
      for (const ev of step.events) {
        if (ev.kind === "presence.left" && (ev.payload as { group?: string }).group === "vermeer-school" && ev.target === "home-vermeer") {
          familyLeftTicks.push(step.sample.tick);
        }
        if (ev.kind === "presence.left" && (ev.payload as { group?: string }).group === "office-east-colleagues") {
          colleagueLeftTicks.push(step.sample.tick);
        }
      }
      if (step.frame.agents.some((a) => a.group === "vermeer-school" && a.from === "home-vermeer")) {
        sawGroupOnFrame = true;
      }
    }
    return { familyLeftTicks, colleagueLeftTicks, sawGroupOnFrame };
  };

  const runA = runOnce();
  const runB = runOnce();
  assert.deepEqual(runA, runB, "group departures are deterministic across runs");
  assert.equal(runA.familyLeftTicks.length, 3, "all three family members depart");
  assert.equal(new Set(runA.familyLeftTicks).size, 1, "family departs together on the exact same tick");
  assert.equal(runA.colleagueLeftTicks.length, 2, "both colleagues depart");
  assert.equal(new Set(runA.colleagueLeftTicks).size, 1, "colleagues depart work together on the exact same tick");
  assert.equal(runA.sawGroupOnFrame, true, "live frame carries linked group id");
});

test("a family splits when the tram is full and rejoins at the destination", () => {
  const simfile = `simfile_version: "0.2"
name: family-tram-capacity
clock: { seed: tram-cap-1, tick: 1s, sim_per_tick: 1s }
places:
  home: { at: p0 }
  centrum: { at: p1 }
map:
  points:
    p0: [0, 0]
    p1: [20, 0]
  ways:
    - "p0 - p1"
services:
  tram-2:
    mode: tram
    capacity: 2
    stops:
      - { id: stop-home, at: p0, dwell_ticks: 1, travel_ticks: 2 }
      - { id: stop-centrum, at: p1, dwell_ticks: 1, travel_ticks: 2 }
bodies:
  tram-a: { at: p0, size: [4, 2, 2], service: { line: tram-2, start: stop-home } }
  tram-b: { at: p1, size: [4, 2, 2], service: { line: tram-2, start: stop-centrum } }
routes:
  tram-ride:
    from: home
    to: centrum
    direction: one_way
    travel_ticks: 3
    mode: tram
    ride: { line: tram-2, board: stop-home, alight: stop-centrum, access_ticks: 0, exit_ticks: 0 }
access:
  rider: { senses: [sense:agenda, sense:here], affordances: [affordance:go] }
policies:
  tram-goer: { kind: goal_seeker, margin: 0s, modes: { walk: 0, tram: 1 } }
presence: { parent: home, kid-a: home, kid-b: home }
actors:
  parent: { policy: tram-goer, access: rider, goals: [{ at: centrum, by: "00:00" }] }
  kid-a: { policy: tram-goer, access: rider, goals: [{ at: centrum, by: "00:00" }] }
  kid-b: { policy: tram-goer, access: rider, goals: [{ at: centrum, by: "00:00" }] }
groups:
  family:
    members: [parent, kid-a, kid-b]
    leader: parent
    split: on_capacity
    rejoin: at_destination
`;
  const tramSociety = emptySociety("Tram Cap");
  tramSociety.projectType = "society";
  tramSociety.teams.push({ ...teamFields("home", "Home"), groupType: "Household" });
  for (const [id, name, householdRole] of [["parent", "Parent", "adult"], ["kid-a", "Kid A", "child"], ["kid-b", "Kid B", "child"]] as const) {
    tramSociety.people.push({ id, name, role: name, householdRole, story: "", goal: "", instructions: "", teamIds: ["home"], tools: [] });
  }
  const compiled = compileProject(validateSociety(tramSociety), () => ({}));
  const files = {
    ...compiled,
    Simfile: simfile,
    "live-session.json": JSON.stringify({ version: 1, world: "Simfile", ticks: 40, startMinute: 0, warnings: [], worldOnly: false }),
    "browser-agents.json": JSON.stringify({ version: 1, decisions: [] }),
  };
  const session = createSession(sessionInput(files));
  assert.deepEqual(session.warnings, []);
  const splits: { reason?: string; members?: string[] }[] = [];
  const rejoins: { members?: string[] }[] = [];
  const boarded: { actor?: string | undefined; body?: string | undefined }[] = [];
  while (!session.done) {
    const step = session.step();
    for (const ev of step.events) {
      if (ev.kind === "group.split") splits.push(ev.payload as { reason?: string; members?: string[] });
      if (ev.kind === "group.rejoined") rejoins.push(ev.payload as { members?: string[] });
      if (ev.kind === "service.boarded") boarded.push({ actor: ev.actor, body: ev.payload.body });
    }
  }
  assert.equal(splits.length, 1, "overflow member splits off when tram reaches capacity 2");
  assert.equal(splits[0]?.reason, "capacity");
  assert.deepEqual(splits[0]?.members, ["kid-b"]);
  assert.equal(boarded.length, 3, "all three family members eventually board a tram");
  assert.equal(new Set(boarded.map((b) => b.body)).size, 2, "family rides two different trams across the split");
  assert.equal(rejoins.length, 1, "split member rejoins family at destination");
  assert.deepEqual(rejoins[0]?.members, ["kid-b"]);
});

test("a guided tour cohort partitions into linked herds of 10 to 30 following their guide", () => {
  const simfile = `simfile_version: "0.2"
name: guided-tour-test
clock: { seed: tour-1, tick: 1s, sim_per_tick: 1s }
places:
  station: { at: a }
  museum: { at: c }
map:
  points:
    a: [0, 0]
    b: [10, 0]
    c: [20, 0]
  ways:
    - "a - b - c"
movement: { walk_speed: 2 }
navigation:
  trip_detail: everyone
access:
  tour-access: { senses: [sense:agenda, sense:here], affordances: [affordance:go] }
policies:
  tour-policy: { kind: goal_seeker, margin: 0s }
presence: {}
cohorts:
  canal-tour:
    count: 14
    seed: canal-tour
    policy: tour-policy
    start: home
    access: tour-access
    group_size: { uniform: [10, 30] }
    cohesion: 8
    split: on_capacity
    rejoin: at_destination
    anchors:
      home: [station]
    goals:
      - { at: museum, by: "00:00" }
`;
  const files = {
    Simfile: simfile,
    "live-session.json": JSON.stringify({
      version: 1, world: "Simfile", ticks: 25, startMinute: 0, warnings: [], worldOnly: true,
      crowdGroups: [{ cohort: "canal-tour", kind: "tour", count: 14, minSize: 10, maxSize: 30, guide: true }],
    }),
    "browser-agents.json": JSON.stringify({ version: 1, decisions: [] }),
  };
  const session = createSession(sessionInput(files));
  assert.deepEqual(session.warnings, []);
  const departedByGroup = new Map<string, Set<string>>();
  const departureTicks = new Map<string, Set<number>>();
  const guidesSeen = new Set<string>();
  let maxGroupsCount = 0;

  while (!session.done) {
    const step = session.step();
    if (step.frame.crowd?.groups !== undefined) maxGroupsCount = Math.max(maxGroupsCount, step.frame.crowd.groups);
    for (const ev of step.events) {
      if (ev.kind === "presence.left" && ev.actor) {
        const g = (ev.payload as { group?: string }).group;
        if (!g) continue;
        if (!departedByGroup.has(g)) departedByGroup.set(g, new Set());
        departedByGroup.get(g)!.add(ev.actor);
        if (!departureTicks.has(g)) departureTicks.set(g, new Set());
        departureTicks.get(g)!.add(step.sample.tick);
      }
    }
    for (const agent of step.frame.agents) {
      if (agent.guide && agent.group?.startsWith("canal-tour#")) guidesSeen.add(agent.id);
    }
  }

  assert.equal(departedByGroup.size, 1, "14 tour members form one linked tour group");
  assert.equal(departedByGroup.get("canal-tour#0")?.size, 14, "all 14 members depart in canal-tour#0");
  assert.equal(departureTicks.get("canal-tour#0")?.size, 1, "entire tour departs on the guide's exact tick");
  assert.deepEqual([...guidesSeen], ["canal-tour.0"], "live runtime flags member 0 as the tour guide");
  assert.ok(maxGroupsCount >= 1, "crowd counter tracks active tour groups");
});

test("mixed-solo evening couple splits on morning commutes, rejoins at home, and shares the evening outing", () => {
  const s = emptySociety("Evening Couple");
  s.id = "evening-couple";
  s.projectType = "society";
  s.liveSession = { ticks: 960, startMinute: 460 };
  s.teams.push(
    { ...teamFields("home-couple", "Couple House"), groupType: "Household" },
    { ...teamFields("work-a", "Atelier A"), groupType: "Organization" },
    { ...teamFields("work-b", "Atelier B"), groupType: "Organization" },
    { ...teamFields("cinema", "Canal Cinema"), groupType: "Organization" },
  );
  const adult = (id: string, name: string, work: string, trips: Society["people"][number]["trips"]) => ({
    id, name, role: "Adult", householdRole: "adult" as const,
    story: "", goal: "", instructions: "", teamIds: ["home-couple", work], tools: [], trips,
  });
  s.people.push(
    adult("alex", "Alex", "work-a", [
      { id: "work", from: "home-couple", to: "work-a", departure: "08:00", minutes: 5, mode: "Walk", channels: [] },
      { id: "home", from: "work-a", to: "home-couple", departure: "08:25", minutes: 5, mode: "Walk", channels: [] },
      { id: "out", from: "home-couple", to: "cinema", departure: "08:50", minutes: 5, mode: "Walk", channels: [], party: "home-couple-evening" },
    ]),
    adult("blair", "Blair", "work-b", [
      { id: "work", from: "home-couple", to: "work-b", departure: "08:10", minutes: 5, mode: "Walk", channels: [] },
      { id: "home", from: "work-b", to: "home-couple", departure: "08:30", minutes: 5, mode: "Walk", channels: [] },
      { id: "out", from: "home-couple", to: "cinema", departure: "08:50", minutes: 5, mode: "Walk", channels: [], party: "home-couple-evening" },
    ]),
    adult("cora", "Cora", "cinema", []),
  );
  const files = compileProject(validateSociety(s), liveSessionFiles);
  const world = parse(String(files["preview/Simfile"])) as SimWorld;
  assert.deepEqual(world.groups?.["home-couple-evening"]?.members, ["alex", "blair"]);
  for (const rule of Object.values(world.rules ?? {})) {
    for (const action of rule.do ?? []) assert.equal(action["with"], undefined);
  }
  const session = createSession(sessionInput(files));
  let splits = 0, rejoins = 0;
  const reached = new Map<string, Set<string>>();
  const eveningTicks = new Map<string, number>();
  while (!session.done) {
    const step = session.step();
    for (const ev of step.events) {
      if (ev.kind === "group.split") splits++;
      if (ev.kind === "group.rejoined") rejoins++;
      if (ev.kind === "presence.arrived" && ev.actor && ev.target) {
        const set = reached.get(ev.actor) ?? new Set<string>();
        set.add(ev.target);
        reached.set(ev.actor, set);
      }
      if (ev.kind === "presence.left" && ev.actor && (ev.payload as { group?: string }).group === "home-couple-evening" && step.sample.tick > 700) {
        eveningTicks.set(ev.actor, step.sample.tick);
      }
    }
  }
  assert.equal(splits, 1, "morning solo departure splits the partner cleanly");
  assert.equal(rejoins, 1, "couple rejoins automatically when back together at home");
  assert.ok(reached.get("alex")?.has("work-a") && !reached.get("blair")?.has("work-a"), "blair is not dragged to alex's workplace");
  assert.ok(reached.get("blair")?.has("work-b"), "blair still completes her solo commute");
  assert.ok(reached.get("alex")?.has("cinema") && reached.get("blair")?.has("cinema"), "both arrive at the evening venue");
  assert.equal(eveningTicks.get("alex"), eveningTicks.get("blair"), "couple departs together on the evening outing");
});

test("all five cities lower every trip.party to a Simfile group with zero legacy with: moves", () => {
  const cities = [
    ["amsterdam", amsterdamSociety], ["florence", florenceSociety], ["paris", parisSociety],
    ["berlin", berlinSociety], ["tokyo", tokyoSociety],
  ] as const;
  for (const [city, build] of cities) {
    const society = build();
    const partyMembers = new Map<string, Set<string>>();
    let partyTripCount = 0;
    for (const person of society.people) {
      for (const trip of person.trips ?? []) {
        if (!trip.party) continue;
        partyTripCount++;
        partyMembers.set(trip.party, (partyMembers.get(trip.party) ?? new Set<string>()).add(person.id));
      }
    }
    assert.ok(partyMembers.size > 0 && partyTripCount > 0, `${city} declares party trips`);
    const prep = prepareSession(society);
    assert.ok(prep.input, `${city} compiles a live session`);
    const world = parse(prep.input.world) as SimWorld;
    // The browser engine accepts the guarded world: every member may rest where its own goals go.
    assert.doesNotThrow(() => createSession(prep.input!).step(), `${city} starts a live session`);
    for (const [partyId, members] of partyMembers) {
      const group = world.groups?.[partyId];
      assert.ok(group, `${city} lowers party ${partyId} into world.groups`);
      assert.deepEqual([...group.members].sort(), [...members].sort(), `${city} group ${partyId} keeps all party members`);
    }
    for (const [ruleId, rule] of Object.entries(world.rules ?? {})) {
      for (const action of rule.do ?? []) assert.equal(action["with"], undefined, `${city} rule ${ruleId} must not emit legacy with:`);
    }
  }
});
