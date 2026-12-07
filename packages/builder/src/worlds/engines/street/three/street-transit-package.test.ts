import assert from "node:assert/strict";
import { test } from "vitest";
import { stringify } from "yaml";
import { parseWorldSource, type PublicTransport, type Society } from "@noopolis/model";
import { verifyClearance } from "../../../../../scripts/verify-clearance.mjs";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import type { SessionInput, LiveStreets } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { installTransitServices } from "../layout/street-transit-service.ts";
import { composeStreetNetwork, streetNetwork } from "../layout/street-network.ts";
import { createStreetRouter } from "../layout/street-paths.ts";
import type { StreetRoute } from "../layout/street-router-types.ts";
import type { RouterCity } from "../layout/street-scene.ts";
import { streetContext } from "../layout/street-paths-context.ts";
import { transitCapacity } from "../layout/street-transit-capacity.ts";
import { metropolisScene } from "../layout/street-models.ts";

type Row = number[];
type Gates = [number, number][];
// The world file as these tests read it back from Simfile YAML.
interface Stop { id: string; path: Row[]; via?: unknown; dwell_ticks: number }
interface Service { mode: string; terminal?: string; stops: Stop[] }
interface Ride { line: string; access?: { via: Gates }; exit?: { via: Gates }; blocked?: boolean }
type Body = { service?: { line?: string; start?: string }; place?: string; at?: Row; size?: number[] };
interface World {
  variables?: Record<string, unknown>;
  services: Record<string, Service>;
  bodies: Record<string, Body>;
  routes: Record<string, { mode: string; ride?: Ride }>;
  navigation: { nodes: Row[]; links: [number, number, string?][]; changes?: unknown };
  spawnfile?: string;
}
interface Vehicle { id: string; mode: string; stop: string; lap: number; layoverUntil?: number; passengers: string[] }
interface Agent { id: string; place?: string; stage?: string; navigation?: string }
interface Frame { tick: number; vehicles: Vehicle[]; agents: Agent[] }
interface Session { scheduleNavigation(changes: unknown[]): void; step(): { frame: Frame; sample: Parameters<typeof verifyClearance>[0] } }
interface NavigationChange { tick: number; section: string; closed: boolean }

const need = <T>(value: T | null | undefined, what = "value"): T => {
  if (value === null || value === undefined) throw new Error("missing " + what);
  return value;
};
const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")) as
  { createSession(input: SessionInput): Session };
// A scene reduced to the street paths and the scale a router reads.
// Partial fixtures stand in for full scenes and sessions; the test names the shape it relies on.
const fixture = <T>(value: unknown): T => value as T;
const partialCity = (value: { streetPaths: ReturnType<typeof streetNetwork>; residentScale: number }) => fixture<RouterCity>(value);
// The installer fills a world file it is handed; these tests read it back through the shape above.
type Installable = Parameters<typeof installTransitServices>[0];
type Streets = ReturnType<Parameters<typeof installTransitServices>[2]>;
const worldOf = (input: SessionInput): World => parseWorldSource(input.world, input.worldFiles) as unknown as World;
const routerOf = (project: Society): StreetRoute => need(streetContext(project)()).router;

function smallCity(publicTransport: PublicTransport): Society {
  const project = amsterdamGrid(1, { layout: "metropolis" });
  project.liveSession = { ...project.liveSession, publicTransport, ticks: 48, streetTraffic: true };
  const home = need(project.teams.find(team => team.id === "home-de-vries")).name;
  const work = need(project.teams.find(team => team.id === "zeedijk-press")).name;
  for (const actor of project.people) actor.trips = [];
  for (const [i, actor] of project.people.slice(0, 2).entries()) actor.trips = [{
    id: "out", from: home, to: work, departure: "08:00", minutes: 30, mode: i ? "Train" : "Bus", channels: [],
  }];
  return project;
}

function runCity(input: SessionInput, ticks: number, changes: NavigationChange[] = []): Frame[] {
  const session = createSession(input), frames: Frame[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    for (const change of changes.filter(change => change.tick === tick)) session.scheduleNavigation([change]);
    const { frame, sample } = session.step();
    verifyClearance(sample, input.bodySizes as Parameters<typeof verifyClearance>[1]);
    frames.push(frame);
  }
  return frames;
}

const source = (project: Society): SessionInput => sessionInput(projectFiles(project));
const lineOf = (world: World, body: Body): string => need(need(body.service).line);
const serviceOf = (world: World, id: string): Service => need(world.services[id]);

test("the maximum small fleet takes riders to work and every bus and train leaves its terminal twice", () => {
  for (const mode of ["train", "tram"]) {
    const city = smallCity({ buses: { count: 2 }, rail: { mode } });
    if (mode === "tram") city.sceneRenderer = "city";
    const input = source(city), world = worldOf(input);
    assert.equal(transitCapacity(city).maxBuses, 2);
    assert.equal(world.variables?.street_traffic_distance, undefined);
    assert.deepEqual(Object.values(world.bodies).map(b => serviceOf(world, lineOf(world, b)).mode).sort(), ["bus", "bus", mode]);
    const line = need(routerOf(city).railLines[0]), native = serviceOf(world, line.id);
    for (const [i, stop] of native.stops.entries()) {
      const next = need(native.stops[(i + 1) % native.stops.length]);
      assert.deepEqual(need(stop.path.at(-1)).slice(1), need(next.path[0]).slice(1));
      assert.ok(need(line.stops[i]).path.legs.every(edge => edge.surface === "track"));
      assert.equal(stop.via, undefined);
    }
    for (const route of Object.values(world.routes)) {
      const ride = need(route.ride);
      assert.ok(need(ride.access).via.length > 1 && need(ride.exit).via.length > 1);
      assert.equal(serviceOf(world, ride.line).mode, route.mode);
    }
    const day = runCity(input, 30);
    for (const [id, body] of Object.entries(world.bodies)) {
      const service = serviceOf(world, lineOf(world, body)), visits = day.map(frame => need(frame.vehicles.find(v => v.id === id)));
      const terminal = need(service.stops.find(stop => stop.id === service.terminal));
      assert.ok(terminal.dwell_ticks > Math.max(...service.stops.filter(s => s !== terminal).map(s => s.dwell_ticks)));
      const arrived = visits.findIndex(v => v.stop === terminal.id && v.lap >= 1);
      assert.ok(arrived >= 0 && arrived + terminal.dwell_ticks + 1 < visits.length);
      const until = need(visits[arrived]).layoverUntil;
      assert.equal(until, need(day[arrived]).tick + terminal.dwell_ticks);
      assert.ok(visits.slice(arrived, arrived + terminal.dwell_ticks).every(v => v.stop === terminal.id && v.layoverUntil === until));
      assert.ok(visits.slice(arrived + terminal.dwell_ticks).some(v => v.stop !== terminal.id));
      assert.equal(need(input.settings.transitStopLabels?.[lineOf(world, body)])[terminal.id], service.mode.charAt(0).toUpperCase() + service.mode.slice(1) + " station");
    }
    for (const [i, actor] of city.people.slice(0, 2).entries()) {
      const body = day.flatMap(frame => frame.vehicles).find(v => v.passengers.includes(actor.id));
      assert.equal(body?.mode, i ? mode : "bus");
      assert.equal(day.at(-1)?.agents.find(a => a.id === actor.id)?.place, "zeedijk-press");
    }
  }
});

test("a closed platform approach holds the rail passenger while the train completes a circuit", () => {
  const city = smallCity({ rail: { mode: "train" } }), input = source(city), world = worldOf(input);
  const { ride } = need(Object.values(world.routes).find(r => r.mode === "train"));
  const via = need(need(ride).access).via;
  const approach = via.slice(1).map(([, b], i) => world.navigation.links.find(edge => edge[0] === need(via[i])[1] && edge[1] === b)?.[2]);
  const section = approach.findLast(label => label?.startsWith("walk/sidewalk/"));
  assert.ok(section, "the platform has a signed approach before the passenger waiting spaces");
  const frames = runCity(input, 38, [{ tick: 0, section, closed: true }, { tick: 12, section, closed: false }]);
  const rider = (frame: Frame) => frame.agents.find(a => a.id === need(city.people[1]).id);
  assert.ok(frames.slice(0, 12).some(f => rider(f)?.navigation === "blocked" && rider(f)?.stage === "access"));
  assert.ok(frames.slice(0, 12).every(f => need(f.vehicles[0]).passengers.length === 0));
  assert.ok(need(need(frames[11]).vehicles[0]).lap >= 1);
  assert.equal(rider(need(frames.at(-1)))?.place, "zeedijk-press");
});

test("removing a package blocks its trips; a bare legacy design retains its unnamed bus timetable", () => {
  const city = smallCity({});
  for (const config of [{}, { buses: { count: 1 } }, { rail: { mode: "tram" } }] as PublicTransport[]) {
    need(city.liveSession).publicTransport = config;
    const input = source(city), world = worldOf(input), modes = Object.values(world.services || {}).map(s => s.mode);
    assert.deepEqual(modes.sort(), [...(config.buses ? ["bus"] : []), ...(config.rail ? ["tram"] : [])].sort());
    for (const route of Object.values(world.routes)) {
      if (modes.includes(route.mode)) assert.ok(need(route.ride).line);
      else assert.deepEqual(route.ride, { blocked: true });
    }
    assert.equal(world.variables?.street_traffic_distance, undefined);
    const frames = runCity(input, 14);
    for (const [i, actor] of city.people.slice(0, 2).entries())
      if (i ? !config.rail : !config.buses) assert.ok(frames.every(f => f.agents.find(a => a.id === actor.id)?.place === "home-de-vries"));
  }
  delete need(city.liveSession).publicTransport;
  const legacy = worldOf(source(city));
  assert.ok(legacy.variables?.street_traffic_distance);
  assert.deepEqual(Object.values(legacy.services).map(s => [s.mode, s.terminal]), [["bus", undefined]]);
  assert.equal(Object.values(legacy.routes).find(r => r.mode === "train")?.ride, undefined);
});

test("a region allocates the total bus fleet across its towns and one consist to each connected rail corridor", () => {
  const paths = streetNetwork();
  for (const [i, type] of ["modern", "modern", "roman"].entries()) {
    const project = smallCity({ rail: { mode: "tram" } });
    project.layoutFamily = type;
    const city = metropolisScene(project, false);
    composeStreetNetwork(paths, city.streetPaths, "town-" + i, ([x, y, z]) => [x + i * 160, y, z]);
  }
  const city = partialCity({ streetPaths: paths, residentScale: 1 }), router = createStreetRouter(city);
  assert.equal(router.busLines.length, 2);
  assert.equal(router.railLines.length, 2);
  for (const count of [1, 2, 3]) {
    const world: Installable = {}, session = { publicTransport: { buses: { count }, rail: { mode: "tram" as const } } };
    // The installer reads the router and the city scale; the locator is not part of this test.
    installTransitServices(world, session, () => fixture<Streets>({ city, router }), () => 5, false);
    const installed = fixture<World>(world);
    assert.equal(Object.values(installed.bodies).filter(b => serviceOf(installed, lineOf(installed, b)).mode === "bus").length, count);
    assert.equal(Object.values(installed.bodies).filter(b => serviceOf(installed, lineOf(installed, b)).mode === "tram").length, 2);
    assert.equal(Object.values(installed.services).filter(s => s.mode === "bus").length, Math.min(count, 2));
    assert.ok(!Object.keys(installed.services).some(id => id.includes("town-2")));
  }
  const west = need(need(paths.stops.rail).filter(stop => stop.city === "town-0").at(-1));
  const east = need(need(paths.stops.rail).find(stop => stop.city === "town-1"));
  paths.track.link(west.ride, east.ride, "track");
  const joined = createStreetRouter(city);
  assert.equal(joined.railLines.length, 1);
  assert.deepEqual(new Set(need(joined.railLines[0]).stops.map(s => s.city)), new Set(["town-0", "town-1"]));
  assert.equal(joined.busLines.length, 2);
});

test("an added rail package respects an authored bus, its road closures and shared navigation indices", () => {
  const city = smallCity({ buses: { count: 1 } }), world = worldOf(source(city));
  const bus = need(Object.values(world.services)[0]), originalBus = structuredClone(bus);
  const [id, body] = need(Object.entries(world.bodies)[0]), road = need(need(world.navigation.links.find(e => e[2] && !e[2].startsWith("walk/")))[2]);
  world.navigation.changes = [{ tick: 8, section: road, closed: true }];
  const originalNodes = structuredClone(world.navigation.nodes);
  const rail = need(Object.values(world.routes).find(r => r.mode === "train"));
  delete rail.ride;
  world.spawnfile = "./Spawnfile";
  city.worldFiles = { Simfile: stringify(world) };
  need(city.liveSession).publicTransport = { rail: { mode: "tram" } };
  const input = source(city), updated = worldOf(input);
  assert.deepEqual(Object.values(updated.services).find(s => s.mode === "bus"), originalBus);
  assert.deepEqual(updated.bodies[id], body);
  assert.deepEqual(updated.navigation.nodes.slice(0, originalNodes.length), originalNodes);
  assert.deepEqual(updated.navigation.changes, world.navigation.changes);
  const { ride } = need(Object.values(updated.routes).find(r => r.mode === "train"));
  assert.ok(need(need(ride).access).via.length > 1 && need(need(ride).exit).via.length > 1);
  assert.equal(serviceOf(updated, need(ride).line).mode, "tram");
  runCity(input, 3);
});

test("reopening a native managed rail source places the track under its actual platform poses", () => {
  const city = smallCity({ rail: { mode: "train" } }), first = source(city), world = worldOf(first);
  const [id, line] = need(Object.entries(world.services)[0]), pose = need(need(line.stops[0]).path[0]);
  world.spawnfile = "./Spawnfile";
  city.worldFiles = { Simfile: stringify(world) };
  delete need(city.liveSession).publicTransport;
  const router = routerOf(city), reopened = source(city);
  assert.ok(need(router.railLines[0]).stops[0]?.ride.every((value, i) => Math.abs(value - need(pose[i + 1])) < .0001));
  assert.deepEqual(worldOf(reopened).services[id], line);
  assert.equal(need(reopened.settings.transitStopLabels?.[id])[need(line.terminal)], "Train station");
});

test("the available fleet respects parked source bodies and a rail terminal dispatches from a free platform", () => {
  const city = smallCity({ rail: { mode: "train" } }), context = need(streetContext(city)()) as LiveStreets, router: StreetRoute = context.router;
  const busStop = need(need(router.busLines[0]).stops[0]), [terminal, far] = need(router.railLines[0]).stops;
  const busPose = busStop.path.at(0), bay = [...busPose.at, busPose.heading];
  const bodies: Record<string, Body> = {
    atBusStop: { place: "home-de-vries", at: bay, size: [2.4, 1.16, 1.3] },
    atTerminal: { place: "home-de-vries", at: need(need(terminal).stations?.[0]).slice(1), size: [2.4, 1.16, 1.3] },
  };
  city.worldFiles = { Simfile: stringify({ bodies }) };
  assert.deepEqual(transitCapacity(city), { rail: true, maxBuses: 1, defaultBuses: 1 });
  const world: Installable = { bodies: structuredClone(bodies) };
  const railLine = need(router.railLines[0]);
  installTransitServices(world, { publicTransport: { buses: { count: 1 }, rail: { mode: "train" } } }, () => context, () => 5, true);
  const installed = fixture<World>(world);
  assert.equal(need(Object.values(installed.bodies).find(body => body.service?.line === railLine.id)).service?.start, need(far).id);
  assert.equal(serviceOf(installed, railLine.id).terminal, need(terminal).id);
  assert.throws(() => installTransitServices({ bodies }, { publicTransport: { buses: { count: 2 } } }, () => context, () => 5, true), /space for up to 1/);
  const parked = need(bodies.atBusStop?.at);
  parked[1] = need(parked[1]) + 8;
  city.worldFiles.Simfile = stringify({ bodies });
  assert.equal(transitCapacity(city).maxBuses, 2);
});

test("the full Amsterdam neighborhood with physical rail and all passenger approaches fits the offline browser", () => {
  const city = amsterdamGrid(20);
  for (const person of city.people.slice(0, 20)) if (person.trips?.[0]) person.trips[0].mode = "Train";
  const input = source(city), world = worldOf(input);
  assert.ok(Buffer.byteLength(input.world) <= 1024 * 1024);
  const rail = Object.values(world.routes).filter(route => route.mode === "train");
  assert.ok(rail.length >= 10 && rail.every(route => (route.ride?.access?.via?.length ?? 0) > 1));
  const allWorldText = [input.world, ...Object.values(input.worldFiles ?? {})].join("\n");
  assert.match(allWorldText, /dwell_ticks"?:/);
  assert.match(allWorldText, /travel_ticks"?:/);
  assert.equal(runCity(input, 1)[0]?.agents.length, city.people.length);
});
