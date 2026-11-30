// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { verifyClearance } from "../../../../../scripts/verify-clearance.mjs";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { installTransitServices } from "../layout/street-transit-service.ts";
import { composeStreetNetwork, streetNetwork } from "../layout/street-network.ts";
import { createStreetRouter } from "./street-paths.ts";
import { streetContext } from "../view/street-paths-context.ts";
import { transitCapacity } from "../view/street-transit-capacity.ts";
import { metropolisScene } from "./street-models.ts";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));

function smallCity(publicTransport) {
  const project = canalMetropolis(2);
  project.liveSession = { ...project.liveSession, publicTransport, ticks: 48, streetTraffic: true };
  const home = project.teams.find(team => team.id === "home-alder").name;
  const work = project.teams.find(team => team.id === "lockside-works").name;
  for (const actor of project.people) actor.trips = [];
  for (const [i, actor] of project.people.slice(0, 2).entries()) actor.trips = [{
    id: "out", from: home, to: work, departure: "08:00", minutes: 30, mode: i ? "Train" : "Bus", channels: [],
  }];
  return project;
}

function runCity(input, ticks, changes = []) {
  const session = createSession(input), frames = [];
  for (let tick = 0; tick < ticks; tick++) {
    for (const change of changes.filter(change => change.tick === tick)) session.scheduleNavigation([change]);
    const { frame, sample } = session.step();
    verifyClearance(sample, input.bodySizes);
    frames.push(frame);
  }
  return frames;
}

const source = project => sessionInput(projectFiles(project));

test("the maximum small fleet takes riders to work and every bus and train leaves its terminal twice", () => {
  for (const mode of ["train", "tram"]) {
    const city = smallCity({ buses: { count: 2 }, rail: { mode } });
    if (mode === "tram") city.sceneRenderer = "city";
    const input = source(city), world = parse(input.world);
    assert.equal(transitCapacity(city).maxBuses, 2);
    assert.equal(world.variables?.street_traffic_distance, undefined);
    assert.deepEqual(Object.values(world.bodies).map(b => world.services[b.service.line].mode).sort(), ["bus", "bus", mode]);
    const { router } = streetContext(city)(), line = router.railLines[0], native = world.services[line.id];
    for (const [i, stop] of native.stops.entries()) {
      const next = native.stops[(i + 1) % native.stops.length];
      assert.deepEqual(stop.path.at(-1).slice(1), next.path[0].slice(1));
      assert.ok(line.stops[i].path.legs.every(edge => edge.surface === "track"));
      assert.equal(stop.via, undefined);
    }
    for (const route of Object.values(world.routes)) {
      assert.ok(route.ride?.access?.via.length > 1 && route.ride.exit.via.length > 1);
      assert.equal(world.services[route.ride.line].mode, route.mode);
    }
    const day = runCity(input, 30);
    for (const [id, body] of Object.entries(world.bodies)) {
      const service = world.services[body.service.line], visits = day.map(frame => frame.vehicles.find(v => v.id === id));
      const terminal = service.stops.find(stop => stop.id === service.terminal);
      assert.ok(terminal.dwell_ticks > Math.max(...service.stops.filter(s => s !== terminal).map(s => s.dwell_ticks)));
      const arrived = visits.findIndex(v => v.stop === terminal.id && v.lap >= 1);
      assert.ok(arrived >= 0 && arrived + terminal.dwell_ticks + 1 < visits.length);
      const until = visits[arrived].layoverUntil;
      assert.equal(until, day[arrived].tick + terminal.dwell_ticks);
      assert.ok(visits.slice(arrived, arrived + terminal.dwell_ticks).every(v => v.stop === terminal.id && v.layoverUntil === until));
      assert.ok(visits.slice(arrived + terminal.dwell_ticks).some(v => v.stop !== terminal.id));
      assert.equal(input.settings.transitStopLabels[body.service.line][terminal.id], service.mode[0].toUpperCase() + service.mode.slice(1) + " station");
    }
    for (const [i, actor] of city.people.slice(0, 2).entries()) {
      const body = day.flatMap(frame => frame.vehicles).find(v => v.passengers.includes(actor.id));
      assert.equal(body?.mode, i ? mode : "bus");
      assert.equal(day.at(-1).agents.find(a => a.id === actor.id).place, "lockside-works");
    }
  }
});

test("a closed platform approach holds the rail passenger while the train completes a circuit", () => {
  const city = smallCity({ rail: { mode: "train" } }), input = source(city), world = parse(input.world);
  const { ride } = Object.values(world.routes).find(r => r.mode === "train");
  const via = ride.access.via;
  const approach = via.slice(1).map(([, b], i) => world.navigation.links.find(edge => edge[0] === via[i][1] && edge[1] === b)?.[2]);
  const section = approach.findLast(label => label?.startsWith("walk/sidewalk/"));
  assert.ok(section, "the platform has a signed approach before the passenger waiting spaces");
  const frames = runCity(input, 28, [{ tick: 0, section, closed: true }, { tick: 12, section, closed: false }]);
  const rider = frame => frame.agents.find(a => a.id === city.people[1].id);
  assert.ok(frames.slice(0, 12).some(f => rider(f).navigation === "blocked" && rider(f).stage === "access"));
  assert.ok(frames.slice(0, 12).every(f => f.vehicles[0].passengers.length === 0));
  assert.ok(frames[11].vehicles[0].lap >= 1);
  assert.equal(rider(frames.at(-1)).place, "lockside-works");
});

test("removing a package blocks its trips; a bare legacy design retains its unnamed bus timetable", () => {
  const city = smallCity({});
  for (const config of [{}, { buses: { count: 1 } }, { rail: { mode: "tram" } }]) {
    city.liveSession.publicTransport = config;
    const input = source(city), world = parse(input.world), modes = Object.values(world.services || {}).map(s => s.mode);
    assert.deepEqual(modes.sort(), [...(config.buses ? ["bus"] : []), ...(config.rail ? ["tram"] : [])].sort());
    for (const route of Object.values(world.routes)) {
      if (modes.includes(route.mode)) assert.ok(route.ride.line);
      else assert.deepEqual(route.ride, { blocked: true });
    }
    assert.equal(world.variables?.street_traffic_distance, undefined);
    const frames = runCity(input, 14);
    for (const [i, actor] of city.people.slice(0, 2).entries())
      if (i ? !config.rail : !config.buses) assert.ok(frames.every(f => f.agents.find(a => a.id === actor.id).place === "home-alder"));
  }
  delete city.liveSession.publicTransport;
  const legacy = parse(source(city).world);
  assert.ok(legacy.variables.street_traffic_distance);
  assert.deepEqual(Object.values(legacy.services).map(s => [s.mode, s.terminal]), [["bus", undefined]]);
  assert.equal(Object.values(legacy.routes).find(r => r.mode === "train").ride, undefined);
});

test("a region allocates the total bus fleet across its towns and one consist to each connected rail corridor", () => {
  const paths = streetNetwork();
  for (const [i, type] of ["modern", "modern", "roman"].entries()) {
    const project = smallCity({ rail: { mode: "tram" } });
    project.cityArchitecture = type;
    const city = metropolisScene(project, false);
    composeStreetNetwork(paths, city.streetPaths, "town-" + i, ([x, y, z]) => [x + i * 160, y, z]);
  }
  const city = { streetPaths: paths, residentScale: 1 }, router = createStreetRouter(city);
  assert.equal(router.busLines.length, 2);
  assert.equal(router.railLines.length, 2);
  for (const count of [1, 2, 3]) {
    const world = {}, session = { publicTransport: { buses: { count }, rail: { mode: "tram" } } };
    installTransitServices(world, session, () => ({ city, router }), () => 5, false);
    assert.equal(Object.values(world.bodies).filter(b => world.services[b.service.line].mode === "bus").length, count);
    assert.equal(Object.values(world.bodies).filter(b => world.services[b.service.line].mode === "tram").length, 2);
    assert.equal(Object.values(world.services).filter(s => s.mode === "bus").length, Math.min(count, 2));
    assert.ok(!Object.keys(world.services).some(id => id.includes("town-2")));
  }
  const west = paths.stops.rail.filter(stop => stop.city === "town-0").at(-1);
  const east = paths.stops.rail.find(stop => stop.city === "town-1");
  paths.track.link(west.ride, east.ride, "track");
  const joined = createStreetRouter(city);
  assert.equal(joined.railLines.length, 1);
  assert.deepEqual(new Set(joined.railLines[0].stops.map(s => s.city)), new Set(["town-0", "town-1"]));
  assert.equal(joined.busLines.length, 2);
});

test("an added rail package respects an authored bus, its road closures and shared navigation indices", () => {
  const city = smallCity({ buses: { count: 1 } }), world = parse(source(city).world);
  const bus = Object.values(world.services)[0], originalBus = structuredClone(bus);
  const [id, body] = Object.entries(world.bodies)[0], road = world.navigation.links.find(e => e[2] && !e[2].startsWith("walk/"))[2];
  world.navigation.changes = [{ tick: 8, section: road, closed: true }];
  const originalNodes = structuredClone(world.navigation.nodes);
  const rail = Object.values(world.routes).find(r => r.mode === "train");
  delete rail.ride;
  world.spawnfile = "./Spawnfile";
  city.worldFiles = { Simfile: stringify(world) };
  city.liveSession.publicTransport = { rail: { mode: "tram" } };
  const input = source(city), updated = parse(input.world);
  assert.deepEqual(Object.values(updated.services).find(s => s.mode === "bus"), originalBus);
  assert.deepEqual(updated.bodies[id], body);
  assert.deepEqual(updated.navigation.nodes.slice(0, originalNodes.length), originalNodes);
  assert.deepEqual(updated.navigation.changes, world.navigation.changes);
  const { ride } = Object.values(updated.routes).find(r => r.mode === "train");
  assert.ok(ride.access.via.length > 1 && ride.exit.via.length > 1);
  assert.equal(updated.services[ride.line].mode, "tram");
  runCity(input, 3);
});

test("reopening a native managed rail source places the track under its actual platform poses", () => {
  const city = smallCity({ rail: { mode: "train" } }), first = source(city), world = parse(first.world);
  const [id, line] = Object.entries(world.services)[0], pose = line.stops[0].path[0];
  world.spawnfile = "./Spawnfile";
  city.worldFiles = { Simfile: stringify(world) };
  delete city.liveSession.publicTransport;
  const router = streetContext(city)().router, reopened = source(city);
  assert.ok(router.railLines[0].stops[0].ride.every((value, i) => Math.abs(value - pose[i + 1]) < .0001));
  assert.deepEqual(parse(reopened.world).services[id], line);
  assert.equal(reopened.settings.transitStopLabels[id][line.terminal], "Train station");
});

test("the available fleet respects parked source bodies and a rail terminal dispatches from a free platform", () => {
  const city = smallCity({ rail: { mode: "train" } }), context = streetContext(city)(), router = context.router;
  const [busStop] = router.busLines[0].stops, [terminal, far] = router.railLines[0].stops;
  const busPose = busStop.path.at(0), bay = [...busPose.at, busPose.heading];
  const bodies = {
    atBusStop: { place: "home-alder", at: bay, size: [2.4, 1.16, 1.3] },
    atTerminal: { place: "home-alder", at: terminal.stations[0].slice(1), size: [2.4, 1.16, 1.3] },
  };
  city.worldFiles = { Simfile: stringify({ bodies }) };
  assert.deepEqual(transitCapacity(city), { rail: true, maxBuses: 1, defaultBuses: 1 });
  const world = { bodies: structuredClone(bodies) };
  installTransitServices(world, { publicTransport: { buses: { count: 1 }, rail: { mode: "train" } } }, () => context, () => 5, true);
  assert.equal(Object.values(world.bodies).find(body => body.service?.line === router.railLines[0].id).service.start, far.id);
  assert.equal(world.services[router.railLines[0].id].terminal, terminal.id);
  assert.throws(() => installTransitServices({ bodies }, { publicTransport: { buses: { count: 2 } } }, () => context, () => 5, true), /space for up to 1/);
  bodies.atBusStop.at[1] += 8;
  city.worldFiles.Simfile = stringify({ bodies });
  assert.equal(transitCapacity(city).maxBuses, 2);
});

test("the 200-resident neighborhood with physical rail and all passenger approaches fits the offline browser", () => {
  const city = canalMetropolis();
  city.sceneRenderer = "city";
  const input = source(city), world = parse(input.world);
  assert.ok(Buffer.byteLength(input.world) <= 1024 * 1024);
  const rail = Object.values(world.routes).filter(route => route.mode === "train");
  assert.ok(rail.length > 50 && rail.every(route => route.ride?.access?.via?.length > 1));
  assert.match(input.world, /dwell_ticks"?:/);
  assert.match(input.world, /travel_ticks"?:/);
  assert.equal(runCity(input, 1)[0].agents.length, 200);
});
