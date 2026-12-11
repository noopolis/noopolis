import assert from "node:assert/strict";
import { test } from "vitest";
import { blankProject, projectFromTemplate, societyPresets, presets, placeTemplate } from "../catalog/index.ts";
import { amsterdamAssembly, gridSociety } from "../cities/index.ts";
import { teamFields, commonArea, tripSites, type Person, type Society } from "@noopolis/model";
import { applyDailyRoutines, routineCandidates } from "../world/daily-routines.ts";
import { projectFiles } from "../export/index.ts";
import { sessionInput, type LiveStep } from "../live/index.ts";
import { at, find, loadEngine, must, tripsOf } from "../world/world-test-support.ts";
import { pressShiftWorld } from "../catalog/press-shift-test-support.ts";

const { createSession } = await loadEngine();
const staff = (id: string, teamIds: string[]): Person => ({ id, name: id, teamIds, role: "Editor", tools: [], story: "", goal: "", instructions: "" });
const preset = (id: string): Society => projectFromTemplate(find([...presets(), ...societyPresets()], t => t.id === id, id));

test("an office member can walk from a desk to a separate shared area in the same room", () => {
  const project: Society = blankProject("Small desk", "team", "building"), team = must(project.rootGroupId);
  const brass = staff("brass", [team]), coil = staff("coil", [team]);
  project.people.push(brass, coil);
  assert.equal(applyDailyRoutines(project, [brass]), 1);
  assert.equal(tripsOf(brass)[0].to, commonArea(team));
  assert.equal(coil.trips, undefined);
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  const ticks: LiveStep[] = Array.from({ length: 12 }, () => session.step());
  const trip = ticks.flatMap(s => s.sample.transit).find(a => a.agent === "brass" && (a.trail?.length ?? 0) > 1);
  assert.ok(trip, "Simfile records the walk from the assigned desk");
  assert.deepEqual(input.settings.warnings, []);
  const arrival = ticks.flatMap(s => s.events).find(e => e.kind === "presence.arrived" && e.actor === "brass" && e.payload.place !== team);
  assert.ok(arrival, "the visitor reaches the actual common area");
  assert.ok(must(at(ticks, -1).sample.occupancy[team]).includes("coil"));
});

test("a stationary member stays at its post and gets no daily trips", () => {
  const project: Society = blankProject("Counter", "team", "building"), team = must(project.rootGroupId);
  const rig: Person = { ...staff("rig", [team]), stationary: true }, coil = staff("coil", [team]);
  project.people.push(rig, coil);
  assert.equal(applyDailyRoutines(project), 1);
  assert.equal(rig.trips, undefined);
  assert.equal(tripsOf(coil)[0].to, commonArea(team));
});

test("daily journeys respect household, school, enabled modes and existing itineraries", () => {
  const project: Society = blankProject("Small village", "society", "city");
  project.teams.push({ ...teamFields("house", "House"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("works", "Works"), groupType: "Organization", mapSymbol: "office" },
    { ...teamFields("school", "School"), groupType: "Organization", mapSymbol: "school" });
  const parent = staff("pilot", ["house", "works"]);
  const child: Person = { ...staff("pupil", ["house", "works", "school"]), householdRole: "child" };
  const authored: Person = { ...staff("porter", ["house", "works"]), trips: [
    { id: "night", from: "works", to: "house", mode: "Walk", departure: "21:45", minutes: 12, channels: [] },
  ] };
  project.people.push(parent, child, authored, staff("visitor", []));
  must(project.liveSession).travelModes = ["walk"];
  const before = structuredClone(authored);
  assert.deepEqual(routineCandidates(project), [parent, child]);
  assert.equal(applyDailyRoutines(project), 2);
  assert.deepEqual(tripsOf(child).map(t => [t.from, t.to, t.mode]), [["house", "school", "Walk"], ["school", "house", "Walk"]]);
  assert.equal(tripsOf(parent)[0].to, "works");
  assert.ok(at(tripsOf(child), 1).departure < at(tripsOf(parent), 1).departure);
  assert.deepEqual(authored, before);
  assert.deepEqual(routineCandidates(project), []);
  assert.equal(applyDailyRoutines(project), 0);
  const single: Society = blankProject("Solo desk", "team");
  single.people.push(staff("solo", [must(single.rootGroupId)]));
  assert.deepEqual(routineCandidates(single), []);
  const handWritten: Society = pressShiftWorld(), original = structuredClone(handWritten);
  assert.equal(applyDailyRoutines(handWritten), 0);
  assert.deepEqual(handWritten, original);
});

test("dropping two teams makes distinct, editable shared rooms for their members", () => {
  const project: Society = blankProject("Evening desks", "organization"), template = find(presets(), t => t.id === "preset-news-desk");
  const first: string = placeTemplate(project, template), second: string = placeTemplate(project, template);
  assert.notEqual(first, second);
  for (const person of project.people) {
    const team = at(person.teamIds, 0);
    assert.deepEqual(must(person.trips).map(t => [t.from, t.to]), [[team, commonArea(team)], [commonArea(team), team]]);
  }
  const sites = tripSites({ ...project, outdoorPlaces: [{ id: "shared_room_" + first, name: "Existing room", kind: "room", district: project.id }] });
  assert.equal(new Set(sites.map(s => s.id)).size, sites.length);
  const input = sessionInput(projectFiles(project));
  assert.deepEqual(input.settings.warnings, []);
  assert.deepEqual(Object.values(must(input.settings.anchors)).sort(), [commonArea(first), commonArea(second)].sort());
});

test("paired G7 leaders meet at the Hôtel Ermitage and ride back to their own rooms in the Hôtel Royal", () => {
  const project = preset("society-g7-world");
  assert.ok(project.teams.every(g => g.groupType !== "Household"));
  const visitor = find(project.people, p => p.teamIds.includes("canada")), host = find(project.people, p => p.teamIds.includes("france"));
  const room = tripsOf(visitor)[0].to;
  assert.equal(room, "hotel-ermitage");
  assert.equal(tripsOf(host)[0].to, room);
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  assert.deepEqual(input.settings.warnings, []);
  let together = false, nativePath = false, back = false;
  for (let t = 0; t < input.settings.ticks; t++) {
    const { sample, events } = session.step();
    const present = sample.occupancy[room] ?? [];
    together ||= present.includes(visitor.id) && present.includes(host.id);
    // The leader rides a car on a compiled road route.
    nativePath ||= sample.transit.some(a => a.agent === visitor.id && a.mode === "car" && !!a.route);
    back ||= events.some(e => e.actor === visitor.id && e.kind === "presence.arrived" && e.payload.place === visitor.teamIds[0]);
  }
  assert.ok(together, "the two leaders share the bilateral venue");
  assert.ok(nativePath, "the visitor rides a routed car");
  assert.ok(back, "the visitor returns to its delegation room");
});

test("Roman residents commute through Rome using historical travel modes", () => {
  const project = preset("society-rome");
  const senator = find(project.people, p => p.id === "toga-08");
  assert.ok(tripsOf(senator).length >= 2);
  assert.ok(project.people.every(p => must(p.trips).every(t => ["Walk", "Horse", "Cart", "Boat"].includes(t.mode))));
  const small = gridSociety(2, { layout: "metropolis" });
  small.behavior = "behavior/historical-rome";
  applyDailyRoutines(small);
  const traveler = at(small.people, 0);
  const input = sessionInput(projectFiles(small)), session = createSession(input), arrivals: (string | undefined)[] = [];
  for (let t = 0; t < input.settings.ticks; t++)
    arrivals.push(...session.step().events.filter(e => e.kind === "presence.arrived" && e.actor === traveler.id).map(e => e.payload.place));
  assert.deepEqual(arrivals, [tripsOf(traveler)[0].from, ...tripsOf(traveler).map(t => t.to)]);
});

test("an assembly speaker reaches the panel's meeting area past occupied rows, then returns to the seat", () => {
  const project: Society = amsterdamAssembly(4), speaker = find(project.people, p => must(p.trips).some(t => t.id === "hear-testimony"));
  const runtime = speaker.runtime;
  const testimony = must(typeof runtime === "object" ? runtime.options?.lines : undefined, "scripted lines");
  assert.ok(at(testimony, 0).includes("Magere Brug"));
  const input = sessionInput(projectFiles(project)), sim = createSession(input), arrivals: (string | undefined)[] = [];
  for (let i = 0; i < input.settings.ticks; i++) arrivals.push(...sim.step().events
    .filter(e => i > 0 && e.actor === speaker.id && e.kind === "presence.arrived").map(e => e.payload.place));
  assert.deepEqual(arrivals, ["shared_room_de-wallen", "de-wallen"]);
});

test("an organization embedded in a city keeps distinct team rooms on its physical routes", () => {
  const project = preset("society-new-york-times-square");
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  assert.ok(find(project.teams, t => t.id === "local-newsroom").sceneRenderer === "building");
  // Times Square opens at 08:45; the editor leaves the news desk for the field desk soon after 09:00.
  const visits: ReturnType<typeof session.step>[] = [];
  const arrived = (row: ReturnType<typeof session.step>) =>
    row.events.some(e => e.kind === "presence.arrived" && e.actor === "mara" && e.payload.place === "field-reporting");
  while (visits.length < 600 && !visits.some(arrived)) visits.push(session.step());
  assert.ok(visits.some(row => row.sample.transit.some(a => a.agent === "mara" && (a.trail?.length ?? 0) > 1)));
  assert.ok(visits.some(arrived));
});
