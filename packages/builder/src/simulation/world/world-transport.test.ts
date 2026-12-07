import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person, Society } from "@noopolis/model";
import { amsterdamGrid, blankProject, registryWorld } from "../catalog/index.ts";
import { sessionInput, type SimSample } from "../live/index.ts";
import { projectFiles } from "../export/index.ts";
import { expandStreetLayoutForBuses, sizeWorldDraft } from "./world-builder.ts";
import { populationInfo } from "./world-population.ts";
import { applyWorldTransport, createWorldTripModes, readWorldTransport, worldTripModes } from "./world-transport.ts";
import { plottedLandGrounded, streetContext } from "../../worlds/contract/index.ts";
import { at, find, loadEngine, must, readWorld, tripsOf } from "./world-test-support.ts";

const { createSession } = await loadEngine();
// The modes a person may take between their first two memberships.
const tripModes = (project: Society, person: Person) => createWorldTripModes(project)(at(person.teamIds, 0), at(person.teamIds, 1), person.id);
function smallCity(): Society {
  const project = amsterdamGrid(2, { layout: "metropolis" }), actors = project.people.slice(0, 3);
  for (const person of project.people) person.trips = [];
  for (const [i, person] of actors.entries()) person.trips = [{ id: "work", from: "home-de-vries", to: "warmoesstraat-care",
    departure: "07:00", minutes: 30, mode: at(["Bus", "Train", "Car"], i), channels: ["Town news"] }];
  return project;
}

test("composed travel settings create real paths, bays, transit vehicles and stations on the exported day", () => {
  const project = smallCity(), original = structuredClone(project);
  const next = applyWorldTransport(project, { modes: ["walk", "bicycle", "car"],
    buses: { enabled: true, count: 2 }, rail: { mode: "tram" } });
  assert.deepEqual(project, original);
  assert.deepEqual(next.people.slice(0, 3).map(p => tripsOf(p)[0].mode), ["Bus", "Tram", "Car"]);
  assert.deepEqual(worldTripModes(next), ["Walk", "Bicycle", "Car", "Bus", "Tram"]);
  const { buses, rail } = readWorldTransport(next, { capacity: true });
  assert.equal(buses.max, 2); assert.equal(buses.count, 2); assert.equal(rail.mode, "tram");
  for (const settings of [{ enabled: true }, { enabled: true, count: null }]) {
    const automatic = readWorldTransport(applyWorldTransport(next, { buses: settings }), { capacity: true });
    assert.equal(automatic.buses.count, null); assert.equal(automatic.buses.automatic, 1);
  }
  assert.throws(() => applyWorldTransport(next, { buses: { enabled: true, count: 3 } }), /space for up to 2/);
  const input = sessionInput(projectFiles(next)), world = readWorld(input.world);
  const bodies = Object.values(must(world.bodies)), services = must(world.services);
  const publicFleet = bodies.flatMap(b => b.service ? [must(services[b.service.line]).mode] : []);
  assert.deepEqual(publicFleet.sort(), ["bus", "bus", "tram"]);
  assert.ok(Object.keys(must(input.settings.parking)).length);
  assert.ok(Object.values(must(input.settings.transitStopLabels)).some(s => Object.values(s).includes("Tram station")));
  const routes = Object.values(world.routes), drive = find(routes, r => r.mode === "car");
  assert.ok(Object.values(must(drive.clearance)).some(car => car.body && must(world.bodies)[car.body] && car.access.via.length && car.exit.via.length));
  const run = createSession(input), frames: SimSample[] = [];
  for (let i = 0; i < 40; i++) frames.push(run.step().sample);
  assert.ok(next.people.slice(0, 3).every(person => must(at(frames, -1).occupancy["warmoesstraat-care"]).includes(person.id)));
  assert.deepEqual(new Set(frames.flatMap(sample => sample.transit.filter(t => t.stage === "riding").map(t => t.mode))), new Set(["bus", "tram"]));
  const walking = applyWorldTransport(next, { modes: ["walk"], buses: { enabled: false }, rail: { mode: null } });
  assert.deepEqual(tripsOf(at(walking.people, 2))[0], { ...tripsOf(at(project.people, 2))[0], mode: "Walk" });
  assert.deepEqual(walking.people.slice(0, 3).map(p => tripsOf(p)[0].mode), ["Walk", "Walk", "Walk"]);
  assert.equal(applyWorldTransport(walking, { modes: ["walk"], rail: { mode: null } }), walking);
  // A pasted older agent may still request a car after cars have been removed.
  const pasted = tripsOf(at(walking.people, 2));
  pasted[0] = { ...pasted[0], mode: "Car" };
  const after = readWorld(sessionInput(projectFiles(walking)).world);
  assert.ok(Object.values(after.routes).every(r => r.mode === "walk" && (r.walk?.via.length ?? 0) > 1));
  assert.equal(Object.keys(after.bodies || {}).length, 0);
});

test("the historical period, actual waterways, and connected parking determine which commutes residents can take", () => {
  const rome: Society = registryWorld("society/roman-empire"), traveler = at(rome.people, 0), read = readWorldTransport(rome, { capacity: true });
  // Rome is large enough for the Tiber: a city of more than one column of blocks has its river and boat stops.
  assert.equal(find(read.modes, m => m.id === "boat").available, true);
  assert.deepEqual(tripModes(rome, traveler), ["Walk", "Horse", "Cart", "Boat"]);
  assert.throws(() => applyWorldTransport(rome, { buses: { enabled: true } }), /contemporary/);
  const port: Society = amsterdamGrid(9, { layout: "metropolis" }); port.behavior = "behavior/historical-rome"; delete must(port.liveSession).publicTransport;
  const rider = at(port.people, 0), options = tripModes(port, rider);
  assert.ok(options.includes("Boat"));
  port.cityLandscape = "park";
  assert.ok(!tripModes(port, rider).includes("Boat"));
  assert.deepEqual(worldTripModes(blankProject("Press office", "organization")), ["Walk"]);
});

test("reading, applying unchanged values and rejecting edits preserve authored timetables and their source text", () => {
  const project = smallCity();
  delete must(project.liveSession).publicTransport;
  assert.equal(readWorldTransport(project).buses.max, null);
  assert.equal(applyWorldTransport(project, {}), project);
  assert.equal(project.liveSession?.publicTransport, undefined);
  project.worldFiles = { Simfile: "# local timetable\n" + sessionInput(projectFiles(smallCity())).world };
  const before = structuredClone(project), settings = readWorldTransport(project);
  assert.equal(settings.editableTrips, false);
  assert.ok(settings.buses.locked && settings.rail.locked);
  assert.throws(() => applyWorldTransport(project, { buses: { enabled: false } }), /defined in your Simfile/);
  assert.throws(() => applyWorldTransport(project, { modes: ["walk"] }), /defined in your Simfile/);
  assert.deepEqual(project, before);
});

test("applying a historical world's travel choices maps a bicycle to a horse and a car to a parked cart", () => {
  const city = smallCity(), cyclist = at(city.people, 3);
  cyclist.trips = [{ ...tripsOf(at(city.people, 0))[0], mode: "Bicycle" }];
  city.behavior = "behavior/historical-rome";
  const converted = applyWorldTransport(city, { modes: ["walk", "horse", "cart", "boat"],
    buses: { enabled: false }, rail: { mode: null } });
  const modes = converted.people.slice(0, 4).map(p => tripsOf(p)[0].mode);
  assert.deepEqual(modes, ["Walk", "Walk", "Cart", "Horse"]);
  assert.deepEqual(city.people.slice(0, 4).map(p => tripsOf(p)[0].mode), ["Bus", "Train", "Car", "Bicycle"]);
  const input = sessionInput(projectFiles(converted)), world = readWorld(input.world);
  assert.deepEqual(new Set(Object.values(world.routes).map(r => r.mode)), new Set(["walk", "cart", "horse"]));
  assert.ok(Object.keys(must(input.settings.parking)).some(id => id.startsWith("cart:")));
  const run = createSession(input);
  let sample: SimSample | undefined;
  for (let i = 0; i < 40; i++) sample = run.step().sample;
  const arrived = must(must(sample).occupancy["warmoesstraat-care"]);
  assert.ok(converted.people.slice(0, 4).every(p => arrived.includes(p.id)));
});

test("expanding the street layout increases bus bay capacity cleanly", () => {
  const project = amsterdamGrid(4, { layout: "metropolis" });
  const info = populationInfo(project);
  const before = readWorldTransport(project, { capacity: true });
  assert.equal(before.buses.max, 2);
  const expanded = expandStreetLayoutForBuses(project, info, { houses: info.houses, agents: info.agents }, 3);
  assert.ok(expanded && expanded.maxBuses >= 3);
  const draft = sizeWorldDraft(project, { houses: expanded.houses, agents: expanded.agents }, info);
  const configured = applyWorldTransport(draft, { buses: { enabled: true, count: 3 } });
  const after = readWorldTransport(configured, { capacity: true });
  assert.ok((after.buses.max ?? 0) >= 3);
  assert.equal(after.buses.count, 3);
  const streets = streetContext(configured)();
  assert.ok(streets && plottedLandGrounded(streets.city), "expanded layout stays grounded on plotted land");
  const org = blankProject("Press office", "organization");
  const orgInfo = populationInfo(org);
  assert.equal(expandStreetLayoutForBuses(org, orgInfo, { houses: orgInfo.houses, agents: orgInfo.agents }, 2), null);
});
