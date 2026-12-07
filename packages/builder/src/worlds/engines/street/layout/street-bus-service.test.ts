import assert from "node:assert/strict";
import { test } from "vitest";
import { stringify } from "yaml";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { liveChecks, projectFiles } from "../../../../simulation/export/index.ts";
import { sessionInput, liveSessionFiles } from "../../../../simulation/live/index.ts";
import { emptySociety, parseProjectWorld, parseWorldSource, teamFields } from "@noopolis/model";
import { normalizeLiveFrame } from "../../../contract/live-frame.ts";
import { streetPose } from "../three/street-movement.ts";
import type { StreetLocate } from "../three/street-movement.ts";
import type { StreetRoute, TransitRequest } from "./street-router-types.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";
import { createStreetRouter } from "./street-paths.ts";
import { streetContext } from "./street-paths-context.ts";
import { curbQueue } from "./street-paths-curb.ts";
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";

type Row = number[];
// x, y, z and heading, as the live frame records a vehicle or agent.
type Pose = [number, number, number, number];
// The world file as the tests read it back from Simfile YAML.
interface World {
  services: Record<string, { stops: { id: string; path: Row[] }[] }>;
  bodies: Record<string, { service?: { line: string } }>;
  routes: Record<string, { from: string; to: string; mode?: string; ride?: TransitRequest & { blocked?: boolean } }>;
  spawnfile?: string;
}
interface Vehicle { id: string; passengers: string[]; stop: string; at: Pose; lap: number }
interface Frame { agents: { id: string; stage?: string; place?: string; at?: Pose }[]; vehicles: Vehicle[] }
interface SimEvent { kind: string; actor?: string; target?: string; payload: { at: Row; stop: string } }
const need = <T>(value: T | null | undefined, what = "value"): T => {
  if (value === null || value === undefined) throw new Error("missing " + what);
  return value;
};
// Partial fixtures stand in for full scenes and sessions; the test names the shape it relies on.
const fixture = <T>(value: unknown): T => value as T;
const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.slice(0, 3).map((x, i) => x - (b[i] ?? NaN)));
const yaw = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test("each section joins the next lane at its marked stop, including the lap seam", () => {
  for (const [skin, scene] of [["metropolis", metropolisScene], ["city", neighborhoodScene]] as const) {
    const project = amsterdamGrid(1, { layout: "metropolis" });
    project.sceneRenderer = skin;
    project.worldLayout = skin;
    const city = scene(project), router = createStreetRouter(city);
    const input = sessionInput(projectFiles(project)), world = parseWorldSource(input.world, input.worldFiles) as unknown as World;
    const loop = need(router.busLines[0]), line = need(world.services[loop.id]);
    const trip = need(router("home-de-vries", "zeedijk-press", "Bus"));
    assert.ok(trip.legs.filter(l => l.mode === "bus").every(l => l.rideId === loop.id));
    assert.equal(line.stops.length, need(city.streetPaths.stops.bus).length);
    assert.ok(Object.values(world.bodies).some(b => b.service?.line === loop.id));
    assert.ok(Object.values(world.routes).every(r => r.mode !== "bus"), "an empty service still exists");
    for (const [i, station] of line.stops.entries()) {
      const current = need(loop.stops[i]), next = need(loop.stops[(i + 1) % loop.stops.length]);
      const last = need(station.path.at(-1)).slice(1), firstOfNext = need(need(line.stops[(i + 1) % line.stops.length]).path[0]).slice(1);
      assert.ok(distance(need(station.path[0]).slice(1), current.ride) < .001);
      assert.ok(distance(last, next.ride) < .001);
      assert.ok(distance(last, firstOfNext) < .001 && yaw(need(last[3]), need(firstOfNext[3])) < .001);
      assert.ok(current.path.legs.every(l => ["lane", "junction"].includes(need(l.surface))));
      assert.ok(current.path.legs.some(l => l.curve));
      for (let k = 0; k < 101; k++) {
        const u = k / 100, actual = current.path.at(u);
        const j = Math.max(1, station.path.findIndex(row => need(row[0]) >= u));
        const a = need(station.path[j - 1]), b = need(station.path[j]), t = (u - need(a[0])) / (need(b[0]) - need(a[0]));
        assert.ok(distance(a.slice(1, 4).map((x, n) => x + (need(b[n + 1]) - x) * t), actual.at) < .025);
      }
    }
    project.worldFiles = { Simfile: stringify({ ...world, spawnfile: "./Spawnfile" }) };
    const reopenedInput = sessionInput(projectFiles(project));
    const reopened = parseWorldSource(reopenedInput.world, reopenedInput.worldFiles) as unknown as World;
    assert.deepEqual(reopened.services, world.services);
    assert.deepEqual(reopened.bodies, world.bodies);
  }
});

test("curb queues stop before a crossing and do not crowd another sign", () => {
  const walk = new StreetGraph(), point = (x: number): [number, number, number] => [x, 0, 0];
  const links: [number, number, string][] = [[-10,-2,"crossing"],[-2,0,"sidewalk"],[0,2,"sidewalk"],[2,5,"sidewalk"],
    [5,10,"sidewalk"],[10,17,"sidewalk"]];
  for (const [a, b, type] of links) walk.link(point(a), point(b), type);
  const signed = new Set([need(walk.nodeAt(point(0))), need(walk.nodeAt(point(10)))]);
  const spots = curbQueue({ id: "stop", walk: point(0), ride: [0,0,-1] }, walk, signed, 1);
  assert.deepEqual(need(spots[0]).at, point(0));
  assert.ok(spots.some(s => need(s.at[0]) > 3) && spots.some(s => need(s.at[0]) < -1));
  assert.ok(spots.every(s => need(s.at[0]) > -2 && need(s.at[0]) < 5 && s.at[2] === 0));
});

test("disconnected street circuits and Roman streets do not share a bus", () => {
  const region = streetNetwork();
  for (const [i, layout] of ["city", "city", "roman-empire"].entries()) {
    const project = { ...emptySociety("part" + i), worldLayout: layout };
    project.teams.push({ ...teamFields("home-" + i, "House"), groupType: "Household" });
    const city = neighborhoodScene(project);
    composeStreetNetwork(region, city.streetPaths, "part" + i, ([x,y,z]) => [x + i * 140,y,z]);
    if (i === 2) {
      project.sceneRenderer = "city";
      const generated = liveSessionFiles(project, {});
      const world = parseProjectWorld(generated, "Simfile").world;
      assert.equal(world.services, undefined);
      assert.deepEqual(createStreetRouter(city).busLines, []);
    }
  }
  // Put both disconnected modern street systems inside one service area.
  for (const stop of need(region.stops.bus)) stop.city = "valley";
  // Only the street paths matter to a router here, so the scene is left out.
  const router = createStreetRouter(fixture<Parameters<typeof createStreetRouter>[0]>({ streetPaths: region }));
  assert.equal(router.busLines.length, 2);
  assert.ok(router.busLines.every(l => new Set(l.stops.map(s => s.id.split("/")[0])).size === 1));
  assert.equal(router.busJourney("home-0", "home-1"), null);
  assert.equal(router.busJourney("home-0", "home-2"), null);
});

test("an authored service name retains its bodies and binds only to matching physical stop endpoints", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  need(need(project.people[0]).trips?.[0]).mode = "Bus";
  delete need(project.liveSession).publicTransport;
  const input = sessionInput(projectFiles(project)), world = parseWorldSource(input.world, input.worldFiles) as unknown as World;
  const [generated, line] = need(Object.entries(world.services)[0]), id = "Local 12";
  world.spawnfile = "./Spawnfile";
  world.services = { [id]: line };
  for (const body of Object.values(world.bodies)) if (body.service) body.service.line = id;
  for (const route of Object.values(world.routes)) delete route.ride;
  const compile = (): World => {
    const out = liveSessionFiles(project, { Simfile: stringify(world) });
    return parseProjectWorld(out, "Simfile").world as unknown as World;
  };
  const rebound = compile(), rides = Object.values(rebound.routes).filter(r => r.mode === "bus");
  assert.deepEqual(rebound.bodies, world.bodies);
  assert.deepEqual(rebound.services, world.services);
  assert.ok(rides.every(r => r.ride?.line === id));
  const router = createStreetRouter(metropolisScene(project)), ride = need(rides[0]);
  assert.equal(router.busJourney(ride.from, ride.to, ride.ride)?.line.id, generated);
  for (const stop of line.stops) { const pose = need(stop.path[0]); pose[1] = need(pose[1]) + 2; }
  assert.ok(Object.values(compile().routes).filter(r => r.mode === "bus").every(r => r.ride?.blocked));
});

test("two downloaded agents walk to a real curb, wait, share the physical bus and leave it circulating", async () => {
  const project = amsterdamGrid(1, { layout: "metropolis" }), riders = project.people.slice(0, 2);
  delete need(project.liveSession).publicTransport;
  const home = need(project.teams.find(g => g.id === "home-de-vries")).name, work = need(project.teams.find(g => g.id === "warmoesstraat-care")).name;
  for (const agent of project.people) agent.trips = [];
  const trip = { id: "out", from: home, to: work, departure: "08:00", minutes: 30, mode: "Bus", channels: [] };
  for (const agent of riders) agent.trips = [trip];
  need(project.people[2]).trips = [{ ...trip, mode: "Walk", departure: "08:00" }];
  need(project.liveSession).startMinute = 479.5;
  need(project.liveSession).ticks = 64;
  const files = projectFiles(project), input = sessionInput(files), manifest = files["live-session.json"];
  const engine = need(liveChecks(typeof manifest === "string" ? manifest : undefined)["preview/engine.mjs"]);
  const { createSession } = await import("data:text/javascript;base64," + Buffer.from(typeof engine === "string" ? engine : new TextDecoder().decode(engine)).toString("base64")) as
    { createSession(input: unknown): { step(): { frame: Frame; events: SimEvent[] } } };
  const run = createSession(input), context = need(streetContext(project)());
  const router: StreetRoute = context.router, locate: StreetLocate = context.locate;
  const steps = Array.from({ length: input.settings.ticks }, () => run.step());
  const frames = steps.map(step => step.frame), events = steps.flatMap(step => step.events);
  const bus = need(frames[0]?.vehicles[0]).id, person = need(riders[0]);
  const journey = need(router.busJourney("home-de-vries", "warmoesstraat-care"));
  const queue = events.filter(e => e.kind === "service.boarded").map(e => e.payload.at);
  assert.equal(queue.length, 2);
  assert.ok(queue.every(at => distance(at, journey.board.walk) < 10));
  assert.ok(distance(need(queue[0]), need(queue[1])) > .65);
  const waits = frames.flatMap(frame => need(normalizeLiveFrame(frame)).agents.filter(a => a.stage === "waiting"));
  assert.ok(waits.length, "an early rider waits on the pavement");
  for (const agent of waits) {
    const rider = riders.find(r => r.id === agent.id);
    const pose = streetPose(agent, locate, router, rider);
    assert.deepEqual(pose.at, agent.at?.slice(0, 3));
    assert.ok(queue.some(at => distance(at, need(pose.at)) < .001));
  }
  assert.ok(riders.every(r => frames.some(f => f.agents.some(a => a.id === r.id && a.stage === "access"))));
  const aboard = need(frames.find(f => f.vehicles[0]?.passengers.length === 2)), vehicle = need(aboard.vehicles[0]);
  assert.deepEqual([...vehicle.passengers].sort(), riders.map(a => a.id).sort());
  assert.equal(vehicle.stop, journey.board.id);
  const seated = need(aboard.agents.find(a => a.id === person.id));
  const pose = streetPose({ ...seated, moving: true, vehicleAt: vehicle.at }, locate, router, person);
  assert.equal(pose.vehicleId, bus);
  assert.deepEqual(pose.at, vehicle.at.slice(0, 3));
  for (const rider of riders) {
    const transfers = events.filter(e => e.actor === rider.id && e.kind.startsWith("service."));
    assert.deepEqual(transfers.map(e => [e.kind, e.target, e.payload.stop]), [
      ["service.boarded", bus, journey.board.id], ["service.alighted", bus, journey.alight.id],
    ]);
    assert.equal(frames.at(-1)?.agents.find(a => a.id === rider.id)?.place, "warmoesstraat-care");
  }
  const leaving = need(frames.find(f => f.agents.some(a => a.id === person.id && a.stage === "egress")));
  assert.ok(!need(leaving.vehicles[0]).passengers.includes(person.id));
  assert.ok(need(frames.at(-1)?.vehicles[0]).lap > need(leaving.vehicles[0]).lap);
  assert.ok(frames.every(f => f.vehicles.length === 1 && f.vehicles[0]?.id === bus));
});
