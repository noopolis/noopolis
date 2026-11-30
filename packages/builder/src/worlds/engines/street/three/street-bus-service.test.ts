// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { liveChecks, projectFiles } from "../../../../simulation/export/index.ts";
import { sessionInput, liveSessionFiles } from "../../../../simulation/live/index.ts";
import { emptySociety, teamFields } from "@noopolis/model";
import { normalizeLiveFrame } from "../../../contract/live-frame.ts";
import { streetPose } from "./street-movement.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { composeStreetNetwork, streetNetwork } from "../layout/street-network.ts";
import { createStreetRouter } from "./street-paths.ts";
import { streetContext } from "../view/street-paths-context.ts";
import { curbQueue } from "../layout/street-paths-curb.ts";
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";

const distance = (a, b) => Math.hypot(...a.slice(0, 3).map((x, i) => x - b[i]));
const yaw = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test("each section joins the next lane at its marked stop, including the lap seam", () => {
  for (const [skin, scene] of [["metropolis", metropolisScene], ["city", neighborhoodScene]]) {
    const project = canalMetropolis(1);
    project.sceneRenderer = skin;
    const city = scene(project), router = createStreetRouter(city);
    const input = sessionInput(projectFiles(project)), world = parse(input.world);
    const [loop] = router.busLines, line = world.services[loop.id];
    const trip = router("home-alder", "lockside-works", "Bus");
    assert.ok(trip.legs.filter(l => l.mode === "bus").every(l => l.rideId === loop.id));
    assert.equal(line.stops.length, city.streetPaths.stops.bus.length);
    assert.ok(Object.values(world.bodies).some(b => b.service?.line === loop.id));
    assert.ok(Object.values(world.routes).every(r => r.mode !== "bus"), "an empty service still exists");
    for (const [i, station] of line.stops.entries()) {
      const current = loop.stops[i], next = loop.stops[(i + 1) % loop.stops.length];
      const last = station.path.at(-1).slice(1), firstOfNext = line.stops[(i + 1) % line.stops.length].path[0].slice(1);
      assert.ok(distance(station.path[0].slice(1), current.ride) < .001);
      assert.ok(distance(last, next.ride) < .001);
      assert.ok(distance(last, firstOfNext) < .001 && yaw(last[3], firstOfNext[3]) < .001);
      assert.ok(current.path.legs.every(l => ["lane", "junction"].includes(l.surface)));
      assert.ok(current.path.legs.some(l => l.curve));
      for (let k = 0; k < 101; k++) {
        const u = k / 100, actual = current.path.at(u);
        const j = Math.max(1, station.path.findIndex(row => row[0] >= u));
        const a = station.path[j - 1], b = station.path[j], t = (u - a[0]) / (b[0] - a[0]);
        assert.ok(distance(a.slice(1, 4).map((x, n) => x + (b[n + 1] - x) * t), actual.at) < .025);
      }
    }
    project.worldFiles = { Simfile: stringify({ ...world, spawnfile: "./Spawnfile" }) };
    const reopened = parse(sessionInput(projectFiles(project)).world);
    assert.deepEqual(reopened.services, world.services);
    assert.deepEqual(reopened.bodies, world.bodies);
  }
});

test("curb queues stop before a crossing and do not crowd another sign", () => {
  const walk = new StreetGraph(), point = x => [x, 0, 0];
  for (const [a, b, type] of [[-10,-2,"crossing"],[-2,0,"sidewalk"],[0,2,"sidewalk"],[2,5,"sidewalk"],
    [5,10,"sidewalk"],[10,17,"sidewalk"]]) walk.link(point(a), point(b), type);
  const signed = new Set([walk.nodeAt(point(0)), walk.nodeAt(point(10))]);
  const spots = curbQueue({ walk: point(0), ride: [0,0,-1] }, walk, signed, 1);
  assert.deepEqual(spots[0].at, point(0));
  assert.ok(spots.some(s => s.at[0] > 3) && spots.some(s => s.at[0] < -1));
  assert.ok(spots.every(s => s.at[0] > -2 && s.at[0] < 5 && s.at[2] === 0));
});

test("disconnected street circuits and Roman streets do not share a bus", () => {
  const region = streetNetwork();
  for (const [i, architecture] of ["modern", "modern", "roman"].entries()) {
    const project = { ...emptySociety("part" + i), cityArchitecture: architecture };
    project.teams.push({ ...teamFields("home-" + i, "House"), groupType: "Household" });
    const city = neighborhoodScene(project);
    composeStreetNetwork(region, city.streetPaths, "part" + i, ([x,y,z]) => [x + i * 140,y,z]);
    if (i === 2) {
      project.sceneRenderer = "city";
      const world = parse(liveSessionFiles(project, {}).Simfile);
      assert.equal(world.services, undefined);
      assert.deepEqual(createStreetRouter(city).busLines, []);
    }
  }
  // Put both disconnected modern street systems inside one service area.
  for (const stop of region.stops.bus) stop.city = "valley";
  const router = createStreetRouter({ streetPaths: region });
  assert.equal(router.busLines.length, 2);
  assert.ok(router.busLines.every(l => new Set(l.stops.map(s => s.id.split("/")[0])).size === 1));
  assert.equal(router.busJourney("home-0", "home-1"), null);
  assert.equal(router.busJourney("home-0", "home-2"), null);
});

test("an authored service name retains its bodies and binds only to matching physical stop endpoints", () => {
  const project = canalMetropolis(3);
  delete project.liveSession.publicTransport;
  const world = parse(sessionInput(projectFiles(project)).world);
  const [generated, line] = Object.entries(world.services)[0], id = "Local 12";
  world.spawnfile = "./Spawnfile";
  world.services = { [id]: line };
  for (const body of Object.values(world.bodies)) if (body.service) body.service.line = id;
  for (const route of Object.values(world.routes)) delete route.ride;
  const compile = () => parse(liveSessionFiles(project, { Simfile: stringify(world) }).Simfile);
  const rebound = compile(), rides = Object.values(rebound.routes).filter(r => r.mode === "bus");
  assert.deepEqual(rebound.bodies, world.bodies);
  assert.deepEqual(rebound.services, world.services);
  assert.ok(rides.every(r => r.ride.line === id));
  const router = createStreetRouter(metropolisScene(project)), ride = rides[0];
  assert.equal(router.busJourney(ride.from, ride.to, ride.ride).line.id, generated);
  for (const stop of line.stops) stop.path[0][1] += 2;
  assert.ok(Object.values(compile().routes).filter(r => r.mode === "bus").every(r => r.ride.blocked));
});

test("two downloaded agents walk to a real curb, wait, share the physical bus and leave it circulating", async () => {
  const project = canalMetropolis(2), riders = project.people.slice(0, 2);
  delete project.liveSession.publicTransport;
  const home = project.teams.find(g => g.id === "home-alder").name, work = project.teams.find(g => g.id === "lockside-works").name;
  for (const agent of project.people) agent.trips = [];
  const trip = { id: "out", from: home, to: work, departure: "08:00", minutes: 30, mode: "Bus", channels: [] };
  for (const agent of riders) agent.trips = [trip];
  project.people[2].trips = [{ ...trip, mode: "Walk", departure: "07:50" }];
  project.liveSession.ticks = 32;
  const files = projectFiles(project), input = sessionInput(files);
  const engine = liveChecks(files["live-session.json"])["preview/engine.mjs"];
  const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engine).toString("base64"));
  const run = createSession(input), { router, locate } = streetContext(project)();
  const steps = Array.from({ length: input.settings.ticks }, () => run.step());
  const frames = steps.map(step => step.frame), events = steps.flatMap(step => step.events);
  const bus = frames[0].vehicles[0].id, person = riders[0];
  const journey = router.busJourney("home-alder", "lockside-works");
  const queue = events.filter(e => e.kind === "service.boarded").map(e => e.payload.at);
  assert.equal(queue.length, 2);
  assert.ok(queue.every(at => distance(at, journey.board.walk) < 10));
  assert.ok(distance(queue[0], queue[1]) > .65);
  const waits = frames.flatMap(frame => normalizeLiveFrame(frame).agents.filter(a => a.stage === "waiting"));
  assert.ok(waits.length, "an early rider waits on the pavement");
  for (const agent of waits) {
    const rider = riders.find(r => r.id === agent.id);
    const pose = streetPose(agent, locate, router, rider);
    assert.deepEqual(pose.at, agent.at.slice(0, 3));
    assert.ok(queue.some(at => distance(at, pose.at) < .001));
  }
  assert.ok(riders.every(r => frames.some(f => f.agents.some(a => a.id === r.id && a.stage === "access"))));
  const aboard = frames.find(f => f.vehicles[0].passengers.length === 2);
  assert.deepEqual([...aboard.vehicles[0].passengers].sort(), riders.map(a => a.id).sort());
  assert.equal(aboard.vehicles[0].stop, journey.board.id);
  const pose = streetPose({ ...aboard.agents.find(a => a.id === person.id), moving: true,
    vehicleAt: aboard.vehicles[0].at }, locate, router, person);
  assert.equal(pose.vehicleId, bus);
  assert.deepEqual(pose.at, aboard.vehicles[0].at.slice(0, 3));
  for (const rider of riders) {
    const transfers = events.filter(e => e.actor === rider.id && e.kind.startsWith("service."));
    assert.deepEqual(transfers.map(e => [e.kind, e.target, e.payload.stop]), [
      ["service.boarded", bus, journey.board.id], ["service.alighted", bus, journey.alight.id],
    ]);
    assert.equal(frames.at(-1).agents.find(a => a.id === rider.id).place, "lockside-works");
  }
  const leaving = frames.find(f => f.agents.some(a => a.id === person.id && a.stage === "egress"));
  assert.ok(!leaving.vehicles[0].passengers.includes(person.id));
  assert.ok(frames.at(-1).vehicles[0].lap > leaving.vehicles[0].lap);
  assert.ok(frames.every(f => f.vehicles.length === 1 && f.vehicles[0].id === bus));
});
