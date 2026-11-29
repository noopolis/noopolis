import assert from "node:assert/strict";
import test from "node:test";
import { parse } from "yaml";
import { canalMetropolis } from "./canal-ward.js";
import { engineModule } from "./live-engine.js";
import { sessionInput } from "./live-input.js";
import { blankProject } from "./projects.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { projectFiles } from "./spawnfile.js";
import { applyWorldTransport, createWorldTripModes, readWorldTransport, worldTripModes } from "./world-transport.js";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
function smallCity() {
  const project = canalMetropolis(2), actors = project.people.slice(0, 3);
  for (const person of project.people) person.trips = [];
  for (const [i, person] of actors.entries()) person.trips = [{ id: "work", from: "home-alder", to: "lockside-works",
    departure: "08:00", minutes: 30, mode: ["Bus", "Train", "Car"][i], channels: ["Town news"] }];
  return project;
}

test("composed travel settings create real paths, bays, transit vehicles and stations on the exported day", () => {
  const project = smallCity(), original = structuredClone(project);
  const next = applyWorldTransport(project, { modes: ["walk", "bicycle", "car"],
    buses: { enabled: true, count: 2 }, rail: { mode: "tram" } });
  assert.deepEqual(project, original);
  assert.deepEqual(next.people.slice(0, 3).map(p => p.trips[0].mode), ["Bus", "Tram", "Car"]);
  assert.deepEqual(worldTripModes(next), ["Walk", "Bicycle", "Car", "Bus", "Tram"]);
  const { buses, rail } = readWorldTransport(next, { capacity: true });
  assert.equal(buses.max, 2); assert.equal(buses.count, 2); assert.equal(rail.mode, "tram");
  for (const settings of [{ enabled: true }, { enabled: true, count: null }]) {
    const automatic = readWorldTransport(applyWorldTransport(next, { buses: settings }), { capacity: true });
    assert.equal(automatic.buses.count, null); assert.equal(automatic.buses.automatic, 1);
  }
  assert.throws(() => applyWorldTransport(next, { buses: { enabled: true, count: 3 } }), /space for up to 2/);
  const input = sessionInput(projectFiles(next)), world = parse(input.world);
  const bodies = Object.values(world.bodies), publicFleet = bodies.filter(b => b.service).map(b => world.services[b.service.line].mode);
  assert.deepEqual(publicFleet.sort(), ["bus", "bus", "tram"]);
  assert.ok(Object.keys(input.settings.parking).length);
  assert.ok(Object.values(input.settings.transitStopLabels).some(s => Object.values(s).includes("Tram station")));
  const routes = Object.values(world.routes), drive = routes.find(r => r.mode === "car");
  assert.ok(Object.values(drive.clearance).some(car => car.body && world.bodies[car.body] && car.access.via.length && car.exit.via.length));
  const run = createSession(input), frames = [];
  for (let i = 0; i < 40; i++) frames.push(run.step().sample);
  assert.ok(next.people.slice(0, 3).every(person => frames.at(-1).occupancy["lockside-works"].includes(person.id)));
  assert.deepEqual(new Set(frames.flatMap(sample => sample.transit.filter(t => t.stage === "riding").map(t => t.mode))), new Set(["bus", "tram"]));
  const walking = applyWorldTransport(next, { modes: ["walk"], buses: { enabled: false }, rail: { mode: null } });
  assert.deepEqual(walking.people[2].trips[0], { ...project.people[2].trips[0], mode: "Walk" });
  assert.deepEqual(walking.people.slice(0, 3).map(p => p.trips[0].mode), ["Walk", "Walk", "Walk"]);
  assert.equal(applyWorldTransport(walking, { modes: ["walk"], rail: { mode: null } }), walking);
  // A pasted older agent may still request a car after cars have been removed.
  walking.people[2].trips[0] = { ...walking.people[2].trips[0], mode: "Car" };
  const after = parse(sessionInput(projectFiles(walking)).world);
  assert.ok(Object.values(after.routes).every(r => r.mode === "walk" && r.walk?.via.length > 1));
  assert.equal(Object.keys(after.bodies || {}).length, 0);
});

test("the historical period, actual waterways, and connected parking determine which commutes residents can take", () => {
  const rome = romanEmpire(), traveler = rome.people[0], read = readWorldTransport(rome, { capacity: true });
  assert.equal(read.modes.find(m => m.id === "boat").available, false);
  assert.deepEqual(createWorldTripModes(rome)(...traveler.teamIds, traveler.id), ["Walk", "Horse", "Cart"]);
  assert.throws(() => applyWorldTransport(rome, { buses: { enabled: true } }), /contemporary/);
  const port = canalMetropolis(9); port.cityArchitecture = "roman"; delete port.liveSession.publicTransport;
  const [rider] = port.people, options = createWorldTripModes(port)(...rider.teamIds, rider.id);
  assert.ok(options.includes("Boat"));
  port.cityLandscape = "park";
  assert.ok(!createWorldTripModes(port)(...rider.teamIds, rider.id).includes("Boat"));
  assert.deepEqual(worldTripModes(blankProject("Press office", "organization")), ["Walk"]);
});

test("reading, applying unchanged values and rejecting edits preserve authored timetables and their source text", () => {
  const project = smallCity();
  delete project.liveSession.publicTransport;
  assert.equal(readWorldTransport(project).buses.max, null);
  assert.equal(applyWorldTransport(project, {}), project);
  assert.equal(project.liveSession.publicTransport, undefined);
  project.worldFiles = { Simfile: "# local timetable\n" + sessionInput(projectFiles(smallCity())).world };
  const before = structuredClone(project), settings = readWorldTransport(project);
  assert.equal(settings.editableTrips, false);
  assert.ok(settings.buses.locked && settings.rail.locked);
  assert.throws(() => applyWorldTransport(project, { buses: { enabled: false } }), /defined in your Simfile/);
  assert.throws(() => applyWorldTransport(project, { modes: ["walk"] }), /defined in your Simfile/);
  assert.deepEqual(project, before);
});

test("applying a historical world's travel choices maps a bicycle to a horse and a car to a parked cart", () => {
  const city = smallCity(), cyclist = city.people[3];
  cyclist.trips = [{ ...city.people[0].trips[0], mode: "Bicycle" }];
  city.cityArchitecture = "roman";
  const converted = applyWorldTransport(city, { modes: ["walk", "horse", "cart", "boat"],
    buses: { enabled: false }, rail: { mode: null } });
  const modes = converted.people.slice(0, 4).map(p => p.trips[0].mode);
  assert.deepEqual(modes, ["Walk", "Walk", "Cart", "Horse"]);
  assert.deepEqual(city.people.slice(0, 4).map(p => p.trips[0].mode), ["Bus", "Train", "Car", "Bicycle"]);
  const input = sessionInput(projectFiles(converted)), world = parse(input.world);
  assert.deepEqual(new Set(Object.values(world.routes).map(r => r.mode)), new Set(["walk", "cart", "horse"]));
  assert.ok(Object.keys(input.settings.parking).some(id => id.startsWith("cart:")));
  const run = createSession(input);
  let sample;
  for (let i = 0; i < 40; i++) sample = run.step().sample;
  assert.ok(converted.people.slice(0, 4).every(p => sample.occupancy["lockside-works"].includes(p.id)));
});
