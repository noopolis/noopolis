// What a user builds lives a normal day as soon as it plays: a household goes to work and school and back, a team
// member with no home of their own gets one and commutes, and an empty group never stops the run.
import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseProjectWorld, settleWhereabouts, teamFields, validateSociety, type Person, type Society } from "@noopolis/model";
import { blankProject, registryWorld } from "../catalog/index.ts";
import { amsterdamSociety } from "../cities/index.ts";
import { projectFiles } from "../export/index.ts";
import { liveSessionFiles, sessionInput } from "../live/index.ts";
import { loadEngine } from "../world/world-test-support.ts";

const { createSession } = await loadEngine();
const person = (id: string, teamIds: string[], extra: Partial<Person> = {}): Person =>
  ({ id, name: id, teamIds, role: "", tools: [], story: "", goal: "", instructions: "", ...extra });

// A blank city with an office, a cafe and a school the user placed, then a family and a cafe's staff added to it.
function village(): Society {
  const project: Society = blankProject("Normal day", "society", "city");
  project.teams.push(
    { ...teamFields("moreno", "Moreno family"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("office", "Canal office"), groupType: "Organization", mapSymbol: "office" },
    { ...teamFields("cafe", "Jordaan Cafe"), groupType: "Organization", mapSymbol: "office", buildingUse: "cafe" },
    { ...teamFields("school", "Westerpark School"), groupType: "Organization", mapSymbol: "school", buildingUse: "school" },
  );
  project.people.push(person("ana", ["moreno"]), person("mia", ["moreno"], { householdRole: "child" }), person("femke", ["cafe"]));
  settleWhereabouts(project, project.people);
  return project;
}

/** Plays the session until every expected arrival happened, or the day is over. */
function play(project: Society, expected: [string, string][], limit = 20000): Set<string> {
  const session = createSession(sessionInput(projectFiles(project)));
  const arrived = new Set<string>(), wanted = new Set(expected.map(([who, where]) => who + "@" + where));
  for (let tick = 0; tick < limit && [...wanted].some((key) => !arrived.has(key)); tick++)
    for (const event of session.step().events)
      if (event.kind === "presence.arrived") arrived.add(event.actor + "@" + String(event.payload.place));
  return arrived;
}

test("a household goes to work and school and comes home; a cafe's staff member commutes from a home near work", () => {
  const project = village();
  const ana = project.people.find((p) => p.id === "ana"), femke = project.people.find((p) => p.id === "femke");
  assert.ok(ana?.work && ana.work !== "school", "the adult got a job");
  const staffHome = project.teams.find((team) => team.name === "Jordaan Cafe homes");
  assert.ok(staffHome && femke?.teamIds.includes(staffHome.id), "the staff member got a home");
  const expected: [string, string][] = [
    ["ana", ana.work], ["ana", "moreno"], ["mia", "school"], ["mia", "moreno"], ["femke", "cafe"], ["femke", staffHome.id],
  ];
  const arrived = play(project, expected);
  for (const [who, where] of expected) assert.ok(arrived.has(who + "@" + where), who + " reached " + where);
});

test("a session restarted by an edit catches up in full, so departures before the edit still happen", () => {
  const project = village();
  project.liveSession = { ...project.liveSession, startMinute: 7 * 60 };
  const ana = project.people.find((p) => p.id === "ana");
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  const target = Math.round((11 - 7) * 60 / (input.minutesPerTick ?? 1));
  // What the worker does for a "full" seek: step every tick (live-runtime.ts), as a session catching up after an edit
  // asks (live-handover.ts).
  let frame = session.step().frame;
  while (frame.tick < target) frame = session.step().frame;
  assert.equal(frame.agents.find((agent) => agent.id === "ana")?.place, ana?.work);
  assert.equal(frame.agents.find((agent) => agent.id === "femke")?.place, "cafe");
});

test("an empty group, a one-click cafe and a removed household never stop the run", () => {
  const project = village();
  project.teams.push({ ...teamFields("empty", "New group"), groupType: "Team" },
    { ...teamFields("pop-cafe", "Prinsengracht Cafe"), groupType: "Organization", mapSymbol: "office", buildingUse: "cafe" });
  const input = sessionInput(projectFiles(project));
  assert.deepEqual(input.settings.warnings, []);
  const session = createSession(input);
  for (let tick = 0; tick < 50; tick++) session.step();
  project.teams = project.teams.filter((team) => team.id !== "moreno");
  for (const p of project.people) p.teamIds = p.teamIds.filter((id) => id !== "moreno");
  assert.doesNotThrow(() => createSession(sessionInput(projectFiles(project))).step());
});

test("in Amsterdam a family added to the Jordaan plans its way home, also to a flat up the stairs", () => {
  const project = validateSociety(amsterdamSociety());
  project.teams.push({ ...teamFields("moreno", "Moreno family"), groupType: "Household", mapSymbol: "house", parentId: "jordaan" });
  const family = ["m1", "m2", "m3"].map((id) => person(id, ["moreno"]));
  project.people.push(...family);
  settleWhereabouts(project, family);
  const world = parseProjectWorld(compileProject(project, liveSessionFiles), "preview/Simfile").world;
  for (const { id } of family) {
    const goals = world.actors?.[id]?.goals ?? [];
    assert.ok(goals.some((goal) => goal.at !== "moreno"), id + " goes out");
    assert.equal(goals.at(-1)?.at, "moreno", id + " ends the day at home");
  }
});

test("a visit up the TV tower to Brewed Awakening comes back down and home at the time it says", () => {
  const project = registryWorld("society/scene-brewed-awakening");
  const home = project.teams.find((team) => team.groupType === "Household");
  assert.ok(home && project.teams.some((team) => team.id === "brewed-awakening"));
  const trip = (id: string, from: string, to: string, departure: string) => ({ id, from, to, departure, minutes: 15, mode: "Walk", channels: [] });
  project.people.push(person("lena", [home.id], { work: null,
    trips: [trip("up", home.id, "brewed-awakening", "08:00"), trip("down", "brewed-awakening", home.id, "10:15")] }));
  const world = parseProjectWorld(compileProject(project, liveSessionFiles), "preview/Simfile").world;
  const goals = world.actors?.["lena"]?.goals ?? [];
  assert.ok(goals.some((goal) => goal.at === home.id && goal.not_before), "the way home is planned: " + JSON.stringify(goals));
});
