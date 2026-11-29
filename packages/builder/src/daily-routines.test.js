import assert from "node:assert/strict";
import test from "node:test";
import { blankProject, projectFromTemplate, societyPresets } from "./projects.js";
import { presets } from "./presets.js";
import { placeTemplate } from "./templates.js";
import { teamFields } from "./model.js";
import { applyDailyRoutines, routineCandidates } from "./daily-routines.js";
import { pressShift } from "./press-shift.js";
import { wardAssembly } from "./ward-assembly.js";
import { commonArea, tripSites } from "./routine-places.js";
import { projectFiles } from "./spawnfile.js";
import { sessionInput } from "./live-input.js";
import { engineModule } from "./live-engine.js";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
const staff = (id, teamIds) => ({ id, name: id, teamIds, role: "Editor", tools: [], story: "", goal: "", instructions: "" });
const preset = id => projectFromTemplate([...presets, ...societyPresets].find(t => t.id === id));

test("an office member can walk from a desk to a separate shared area in the same room", () => {
  const project = blankProject("Small desk", "team", "building"), team = project.rootGroupId;
  const [brass, coil] = ["brass", "coil"].map(id => staff(id, [team]));
  project.people.push(brass, coil);
  assert.equal(applyDailyRoutines(project, [brass]), 1);
  assert.equal(brass.trips[0].to, commonArea(team));
  assert.equal(coil.trips, undefined);
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  const ticks = Array.from({ length: 12 }, () => session.step());
  const trip = ticks.flatMap(s => s.sample.transit).find(a => a.agent === "brass" && a.trail?.length > 1);
  assert.ok(trip, "Simfile records the walk from the assigned desk");
  assert.deepEqual(input.settings.warnings, []);
  const arrival = ticks.flatMap(s => s.events).find(e => e.kind === "presence.arrived" && e.actor === "brass" && e.payload.place !== team);
  assert.ok(arrival, "the visitor reaches the actual common area");
  assert.ok(ticks.at(-1).sample.occupancy[team].includes("coil"));
});

test("daily journeys respect household, school, enabled modes and existing itineraries", () => {
  const project = blankProject("Small village", "society", "city");
  project.teams.push({ ...teamFields("house", "House"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("works", "Works"), groupType: "Organization", mapSymbol: "office" },
    { ...teamFields("school", "School"), groupType: "Organization", mapSymbol: "school" });
  const parent = staff("pilot", ["house", "works"]);
  const child = { ...staff("pupil", ["house", "works", "school"]), householdRole: "child" };
  const authored = { ...staff("porter", ["house", "works"]), trips: [
    { id: "night", from: "works", to: "house", mode: "Walk", departure: "21:45", minutes: 12, channels: [] },
  ] };
  project.people.push(parent, child, authored, staff("visitor", []));
  project.liveSession.travelModes = ["walk"];
  const before = structuredClone(authored);
  assert.deepEqual(routineCandidates(project), [parent, child]);
  assert.equal(applyDailyRoutines(project), 2);
  assert.deepEqual(child.trips.map(t => [t.from, t.to, t.mode]), [["house", "school", "Walk"], ["school", "house", "Walk"]]);
  assert.equal(parent.trips[0].to, "works");
  assert.ok(child.trips[1].departure < parent.trips[1].departure);
  assert.deepEqual(authored, before);
  assert.deepEqual(routineCandidates(project), []);
  assert.equal(applyDailyRoutines(project), 0);
  const single = blankProject("Solo desk", "team");
  single.people.push(staff("solo", [single.rootGroupId]));
  assert.deepEqual(routineCandidates(single), []);
  const handWritten = pressShift(), original = structuredClone(handWritten);
  assert.equal(applyDailyRoutines(handWritten), 0);
  assert.deepEqual(handWritten, original);
});

test("dropping two teams makes distinct, editable shared rooms for their members", () => {
  const project = blankProject("Evening desks", "organization"), template = presets.find(t => t.id === "preset-news-desk");
  const first = placeTemplate(project, template), second = placeTemplate(project, template);
  assert.notEqual(first, second);
  for (const person of project.people) {
    const team = person.teamIds[0];
    assert.deepEqual(person.trips.map(t => [t.from, t.to]), [[team, commonArea(team)], [commonArea(team), team]]);
  }
  const sites = tripSites({ ...project, outdoorPlaces: [{ id: "shared_room_" + first, name: "Existing room" }] });
  assert.equal(new Set(sites.map(s => s.id)).size, sites.length);
  const input = sessionInput(projectFiles(project));
  assert.deepEqual(input.settings.warnings, []);
  assert.deepEqual(Object.values(input.settings.anchors).sort(), [commonArea(first), commonArea(second)].sort());
});

test("a summit delegate finds a host in its actual room and returns to the original delegation", () => {
  const project = preset("society-g7-world");
  assert.ok(project.teams.every(g => g.groupType !== "Household"));
  const visitor = project.people.find(p => p.teamIds.includes("canada"));
  const room = visitor.trips[0].to, host = project.people.find(p => p.teamIds.includes(room));
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  let together = false, nativePath = false, back = false;
  for (let t = 0; t < input.settings.ticks; t++) {
    const { sample, events } = session.step();
    const present = sample.occupancy[room];
    together ||= present.includes(visitor.id) && present.includes(host.id);
    nativePath ||= sample.transit.some(a => a.agent === visitor.id && a.trail?.length > 1);
    back ||= events.some(e => e.actor === visitor.id && e.kind === "presence.arrived" && e.payload.place === visitor.teamIds[0]);
  }
  assert.ok(together, "the visitor and host share the delegation room");
  assert.ok(nativePath && back);
});

test("Roman residents commute through their own towns, with a round trip for the cross-town surveyor", () => {
  const project = preset("society-roman-empire");
  const surveyor = project.people.find(p => p.id === "stylus-02");
  assert.deepEqual(surveyor.trips.filter(t => t.id.includes("visit") || t.id === "return-to-work").map(t => [t.from, t.to, t.mode]),
    [["rome-workplace", "ostia-workplace", "Cart"], ["ostia-workplace", "rome-workplace", "Cart"]]);
  assert.ok(project.people.every(p => p.trips.every(t => ["Walk", "Horse", "Cart", "Boat"].includes(t.mode))));
  const input = sessionInput(projectFiles(project)), session = createSession(input), arrivals = [];
  for (let t = 0; t < input.settings.ticks; t++)
    arrivals.push(...session.step().events.filter(e => e.kind === "presence.arrived" && e.actor === surveyor.id).map(e => e.payload.place));
  assert.deepEqual(arrivals, [surveyor.trips[0].from, ...surveyor.trips.map(t => t.to)]);
});

test("an assembly speaker reaches the panel's meeting area past occupied rows, then returns to the seat", () => {
  const project = wardAssembly(4), speaker = project.people.find(p => p.trips.some(t => t.id === "hear-testimony"));
  const testimony = speaker.runtime.options.lines;
  assert.ok(testimony[0].includes(speaker.trips[0].from));
  const input = sessionInput(projectFiles(project)), sim = createSession(input), arrivals = [];
  for (let i = 0; i < 17; i++) arrivals.push(...sim.step().events
    .filter(e => i > 0 && e.actor === speaker.id && e.kind === "presence.arrived").map(e => e.payload.place));
  assert.deepEqual(arrivals, ["shared_room_lockside", "lockside"]);
});

test("an organization embedded in a city keeps distinct team rooms on its physical routes", () => {
  const project = preset("society-evening-edition");
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  assert.ok(project.teams.find(t => t.id === "local-newsroom").sceneRenderer === "building");
  const visits = Array.from({ length: 12 }, () => session.step());
  assert.ok(visits.some(row => row.sample.transit.some(a => a.agent === "mara" && a.trail?.length > 1)));
  assert.ok(visits.some(row => row.events.some(e => e.kind === "presence.arrived" && e.actor === "mara" && e.payload.place === "field-reporting")));
});
