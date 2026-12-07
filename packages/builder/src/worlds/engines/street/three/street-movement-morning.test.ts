import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { amsterdamJordaan } from "../../../../simulation/catalog/index.ts";
import { designFiles } from "../../../../simulation/export/index.ts";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { engineSource, frameTransition } from "../../../../simulation/live/index.ts";
import type { FleetCar } from "../layout/street-vehicles.ts";
import type { LiveFrame, SessionInput, SimEvent, SimSample } from "../../../../simulation/live/index.ts";
import { normalizeLiveFrame } from "../../../contract/live-frame.ts";
import { metropolisScene } from "../layout/street-models.ts";
import { streetPose } from "./street-movement.ts";
import type { StreetPose } from "./street-movement.ts";
import { createStreetRouter } from "../layout/street-paths.ts";
import { streetFleet } from "../layout/street-vehicles.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import { trafficInstances } from "../../../shared/three/traffic-models.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";

// One step of the downloaded engine.
interface Tick { frame: LiveFrame; sample: SimSample; events: SimEvent[] }
interface Session {
  organization: { agentIds: string[] };
  warnings: string[];
  step(): Tick;
}
// The exported Simfile, as far as this morning reads it.
interface World {
  routes: Record<string, {
    from: string; to: string; mode: string; travel_ticks: number;
    ride?: { line: string; board: string; alight: string; access_ticks: number; exit_ticks: number };
  }>;
  rules: Record<string, { do: { route?: string; agent?: string; with?: string[] }[] }>;
  groups?: Record<string, { members: string[]; leader?: string }>;
  services: Record<string, { stops: { id: string; travel_ticks: number; dwell_ticks: number }[] }>;
  places: Record<string, { kind: string }>;
  navigation: { foot_spacing: number };
}

const need = <T>(value: T | null | undefined, what = "value"): T => {
  if (value === null || value === undefined) throw new Error("missing " + what);
  return value;
};
// Partial fixtures stand in for full scenes and sessions; the test names the shape it relies on.
const fixture = <T>(value: unknown): T => value as T;
const minutes = (clock: string): number => {
  const [hour, minute] = clock.split(":").map(Number);
  return need(hour) * 60 + need(minute);
};
const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((n, i) => n - (b[i] ?? NaN)));
let morning: { input: SessionInput; ticks: Tick[] } | undefined;

test("three households follow their exported school, work and park routines in Amsterdam Metropolis", async t => {
  const project = amsterdamJordaan({ layout: "metropolis" });
  const keepHomes = new Set(["home-van-dijk", "home-mulder", "home-kaya"]);
  const parent = "maarten-van-dijk", child = "femke-van-dijk", driver = "ruud-mulder", passenger = "emre-kaya";
  const school = "prinsengracht-school", office = "herengracht-bank", park = "karthuizer-hofje";
  project.people = project.people.filter(p => keepHomes.has(p.teamIds[0] ?? ""));
  const keptTeams = new Set(["negen-straatjes", ...keepHomes, school, office]);
  for (const person of project.people) {
    person.teamIds = person.teamIds.filter(id => keptTeams.has(id));
    if (person.teamIds.length < 2) person.teamIds.push(person.householdRole === "child" ? school : office);
    person.trips = [];
  }
  project.teams = project.teams.filter(team => keptTeams.has(team.id));
  for (const team of project.teams) if (team.networks?.[0]?.rooms) team.networks[0].rooms = team.networks[0].rooms.filter(r => r.id !== undefined && keptTeams.has(r.id));
  project.outdoorPlaces = (project.outdoorPlaces ?? []).filter(p => p.id === park).map(p => ({ ...p, district: "negen-straatjes" }));
  const ids = new Set(project.people.map(p => p.id));
  project.relations = project.relations.filter(r => ids.has(r.from) && ids.has(r.to));
  need(project.people.find(p => p.id === parent)).trips = [
    { id: "escort", from: "home-van-dijk", to: school, departure: "07:30", minutes: 10, mode: "Walk", party: "escort", channels: [] },
    { id: "to-work", from: school, to: office, departure: "08:00", minutes: 10, mode: "Walk", channels: [] },
    { id: "lunch-out", from: office, to: park, departure: "12:00", minutes: 11, mode: "Walk", channels: [] },
    { id: "lunch-back", from: park, to: office, departure: "12:35", minutes: 11, mode: "Walk", channels: [] },
  ];
  need(project.people.find(p => p.id === child)).trips = [
    { id: "escort", from: "home-van-dijk", to: school, departure: "07:30", minutes: 10, mode: "Walk", party: "escort", channels: [] },
  ];
  need(project.people.find(p => p.id === driver)).trips = [
    { id: "drive-work", from: "home-mulder", to: office, departure: "07:30", minutes: 5, mode: "Car", channels: [] },
    { id: "lunch-out", from: office, to: park, departure: "12:10", minutes: 11, mode: "Walk", channels: [] },
    { id: "lunch-back", from: park, to: office, departure: "12:45", minutes: 11, mode: "Walk", channels: [] },
  ];
  need(project.people.find(p => p.id === passenger)).trips = [
    { id: "bus-work", from: "home-kaya", to: office, departure: "07:30", minutes: 20, mode: "Bus", channels: [] },
  ];
  project.liveSession = { startMinute: 449.75, ticks: 3964, publicTransport: { buses: {} } };
  const files = designFiles(project);
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-street-movement-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const engine = path.join(dir, "engine.mjs");
  await writeFile(engine, need(files["preview/engine.mjs"]));
  const { createSession, sessionInput } = await import(pathToFileURL(engine).href) as
    { createSession(input: SessionInput): Session; sessionInput(files: ReturnType<typeof designFiles>): SessionInput };
  const input = sessionInput(files), world: World = parse(input.world), session = createSession(input);
  const cast = project.people.map(p => p.id).sort();
  assert.equal(cast.length, 10);
  assert.deepEqual([...session.organization.agentIds].sort(), cast);
  assert.deepEqual(session.warnings, []);

  const ticks = Array.from({ length: 3964 }, () => session.step());
  const byMinute = new Map(ticks.flatMap(tick => {
    const m = tick.sample.variables["local_minute"];
    return m !== undefined && Math.abs(m - Math.round(m)) < 1e-4 ? [[Math.round(m), tick] as const] : [];
  }));
  const at = (clock: string): Tick => need(byMinute.get(minutes(clock)), clock);
  const resident = <T extends { id: string }>(frame: { agents: T[] }, id: string): T => need(frame.agents.find(person => person.id === id), id);
  for (const { frame } of ticks) assert.deepEqual(frame.agents.map(a => a.id).sort(), cast);
  assert.equal(ticks[0]?.sample.variables["local_minute"], 449.75);
  assert.equal(at("13:00"), ticks.at(-1));

  function journey(id: string, from: string, to: string, mode: string, depart: string) {
    const start = at(depart).frame.tick, first = resident(need(ticks[start]).frame, id);
    const route = world.routes[need(first.route)];
    assert.ok(route, id + " departed on a route defined in the exported Simfile");
    assert.deepEqual([route.from, route.to, route.mode], [from, to, mode]);
    assert.ok(route.travel_ticks > 0, id + " has positive travel ticks");
    const end = ticks.findIndex((step, tick) => tick > start && step.events.some(e =>
      e.kind === "presence.arrived" && e.actor === id && e.target === to));
    assert.ok(end >= start + route.travel_ticks, id + " must arrive at " + to + " after the authored travel time");
    let previous = 0;
    for (let i = start; i < end; i++) {
      const tick = need(ticks[i]), observed = resident(tick.frame, id);
      const native = need(tick.sample.transit.find(trip => trip.agent === id));
      assert.deepEqual([native.from, native.to, native.mode, native.route], [from, to, mode, first.route]);
      assert.deepEqual([observed.from, observed.to, observed.mode, observed.route, observed.departedAt],
        [from, to, mode, first.route, start]);
      assert.equal(observed.progress, native.progress);
      assert.ok(need(observed.progress) >= previous);
      previous = need(observed.progress);
    }
    return { route: first.route, end };
  }
  function stay(id: string, place: string, start: number, until: string) {
    const end = at(until).frame.tick;
    assert.ok(start < end, id + " must spend time at " + place);
    for (const tick of ticks.slice(start, end)) {
      assert.ok(need(tick.sample.occupancy[place]).includes(id));
      assert.equal(resident(tick.frame, id).place, place);
    }
  }

  const escort = journey(parent, "home-van-dijk", school, "walk", "07:30");
  const toSchool = journey(child, "home-van-dijk", school, "walk", "07:30");
  assert.equal(toSchool.route, escort.route);
  const shared = need(Object.values(world.rules).flatMap(rule => rule.do).find(action => action.route === escort.route));
  assert.equal(shared.agent, parent);
  assert.equal(shared.with, undefined);
  const escortGroup = need(Object.values(world.groups ?? {}).find(group => group.members.includes(parent) && group.members.includes(child)));
  assert.deepEqual(escortGroup.members, [parent, child]);
  stay(child, school, toSchool.end, "12:55");
  stay(parent, school, escort.end, "08:00");
  journey(parent, school, office, "walk", "08:00");
  const drive = journey(driver, "home-mulder", office, "car", "07:30");
  const busDeparture = at("07:30").frame.tick;
  const busArrival = need(ticks.find(tick => tick.frame.tick > busDeparture && resident(tick.frame, passenger).place === office)?.frame.tick);
  const busRoute = need(world.routes[need(resident(need(ticks[busDeparture]).frame, passenger).route)]);
  const binding = need(busRoute.ride), line = need(world.services[binding.line]);
  assert.deepEqual([busRoute.mode, busRoute.from, busRoute.to], ["bus", "home-kaya", office]);
  assert.ok(line.stops.some(stop => stop.id === binding.board) && line.stops.some(stop => stop.id === binding.alight));
  const lapTicks = line.stops.reduce((sum, stop) => sum + stop.travel_ticks + stop.dwell_ticks, 0);
  assert.ok(busArrival > busDeparture && busArrival - busDeparture <= 2 * lapTicks + binding.access_ticks + binding.exit_ticks);
  assert.equal(world.places[park]?.kind, "square");
  for (const [id, lunch, leave] of [
    [parent, "12:00", "12:35"], [driver, "12:10", "12:45"],
  ] as const) {
    const visit = journey(id, office, park, "walk", lunch);
    stay(id, park, visit.end, leave);
    journey(id, park, office, "walk", leave);
  }

  const city = metropolisScene(project), route = createStreetRouter(city);
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const people = new Map(project.people.map(p => [p.id, p]));
  const pose = (frame: LiveFrame, id: string): StreetPose => {
    const person = resident(need(normalizeLiveFrame(frame)), id);
    const vehicle = frame.vehicles?.find(item => item.id === person.vehicleId);
    return streetPose({ ...person, vehicleAt: vehicle?.at }, locate, route, people.get(id), 1);
  };
  const fleet = streetFleet(route, fixture<Parameters<typeof streetFleet>[1]>(locate), need(city.residentScale));
  const driverCar = need(need(ticks[0]).frame.vehicles?.find(v => v.driver === driver));
  assert.equal(fleet.prepare([fixture<FleetCar>({ ...driverCar, place: "outside-this-city" })]).size, 0);
  function renderedCar(frame: LiveFrame) {
    const vehicles = (need(normalizeLiveFrame(frame)).vehicles as FleetCar[]).filter(v => v.mode === "car");
    const cars = fleet.prepare(vehicles);
    // The fleet reads the driver's pose for the car's bay.
    const drivers = fixture<Parameters<typeof fleet.poses>[1]>(new Map([[driver, pose(frame, driver)]]));
    const instances = trafficInstances(fleet.poses(cars, drivers));
    assert.equal(instances.length, 1);
    const [car] = instances, native = need(frame.vehicles?.find(v => v.driver === driver));
    assert.equal(need(car).driver, driver);
    assert.deepEqual([...need(car).at, need(car).heading], native.at);
    return need(car);
  }
  const homeCar = renderedCar(need(ticks[0]).frame), workCar = renderedCar(need(ticks[drive.end]).frame);
  assert.ok(homeCar.parked && workCar.parked);
  assert.deepEqual([homeCar.parkingPlace, workCar.parkingPlace], ["home-mulder", office]);
  assert.notDeepEqual(homeCar.at, workCar.at);
  assert.equal(homeCar.id, workCar.id);
  assert.deepEqual(homeCar.ink, workCar.ink);
  for (const tick of ticks.slice(at("12:10").frame.tick)) {
    assert.deepEqual(renderedCar(tick.frame), workCar, "the driver's lunch walk leaves the same car in its work bay");
  }
  const outside: number[] = [];
  for (let i = at("07:30").frame.tick; i < Math.min(escort.end, toSchool.end); i++) {
    const blend = need(frameTransition(need(ticks[i]).frame, need(ticks[i + 1]).frame));
    for (let j = 0; j < 32; j++) {
      const frame = blend(j / 32);
      const pair = [parent, child].map(id => pose(frame, id));
      if (!pair.every(p => !p.inside)) continue;
      const bodies = trafficInstances(pair);
      assert.equal(bodies.length, 2);
      assert.ok(need(bodies[1]).scale < need(bodies[0]).scale);
      const separation = distance(need(pair[0]?.at), need(pair[1]?.at));
      assert.ok(separation >= world.navigation.foot_spacing - .002);
      outside.push(separation);
    }
  }
  assert.ok(outside.length > 0, "the parent and child both use the public walkway");
  assert.ok(Math.min(...outside) < 5, "the family travels close together on the way to school");

  for (const [id, riding, home, arrived] of [
    [driver, "drive", "home-mulder", drive.end], [passenger, "bus", "home-kaya", busArrival],
  ] as const) {
    const stages: StreetPose[] = [];
    for (let i = at("07:30").frame.tick; i < arrived; i++) {
      const between = need(frameTransition(need(ticks[i]).frame, need(ticks[i + 1]).frame));
      for (let j = 0; j < 16; j++) stages.push(pose(between(j / 16), id));
    }
    const modes = stages.map(step => step.mode).filter((mode, i) => !i || mode !== stages[i - 1]?.mode);
    assert.deepEqual(modes, ["walk", riding, "walk"]);
    const inside = (step: StreetPose | undefined) => (step?.inside as { id: string } | undefined)?.id;
    assert.equal(inside(stages[0]), locate(home, id).siteId);
    assert.equal(inside(stages.at(-1)), locate(office, id).siteId);
    const road = stages.filter(step => step.mode === riding), first = need(road[0]);
    assert.notDeepEqual(first.at, road.at(-1)?.at);
    assert.ok(first.rideId && road.every(step => step.rideId === first.rideId));
    assert.deepEqual(trafficInstances([first]).map(model => model.mode), [riding]);
    if (riding === "drive") {
      assert.ok(road.every(step => ["lane", "junction", "parking"].includes(String(step.surface))));
      const mid = need(ticks.findIndex((t, idx) => idx >= at("07:30").frame.tick && idx < drive.end &&
        t.frame.vehicles?.some(v => v.driver === driver && !v.place)));
      const between = need(frameTransition(need(ticks[mid - 1]).frame, need(ticks[mid]).frame));
      const driving = Array.from({ length: 49 }, (_, i) => renderedCar(between(i / 48)));
      assert.ok(driving.some(car => !car.parked));
      assert.ok(driving.every(car => car.id === homeCar.id && car.model === homeCar.model));
      assert.ok(road.some(step => step.surface === "parking"));
    }
    if (riding === "bus") {
      assert.ok(road.every(step => step.onboard && step.vehicleId));
      for (const { frame } of ticks.slice(busDeparture, busArrival)) {
        const rider = resident(frame, passenger);
        const body = frame.vehicles?.find(v => v.passengers?.includes(passenger));
        assert.equal(!!body, rider.stage === "riding");
        if (body) assert.deepEqual(pose(frame, passenger).at, body.at?.slice(0, 3));
      }
      assert.ok(ticks.slice(busArrival).some(({ frame }) =>
        frame.vehicles?.some(v => v.id === first.vehicleId && !v.passengers?.includes(passenger) && need(v.lap) > 0)));
    }
  }
  const lunchtime = pose(at("12:25").frame, parent);
  assert.deepEqual(lunchtime.at, locate(park, parent).at);
  assert.notDeepEqual(lunchtime.at, locate(park, driver).at);

  morning = { input, ticks };
});

// Runs after the test above and reuses the morning it recorded.
const playwright = process.env.NOOPOLIS_PLAYWRIGHT;
test("the offline browser worker returns every frame of the same morning as the download",
    { skip: !playwright, timeout: 15000 }, async browserTest => {
      assert.ok(morning, "the Amsterdam Metropolis morning was recorded");
      const { input, ticks } = morning;
      const browser = await launchChrome();
      browserTest.onTestFinished(() => browser.close());
      const page = await browser.newPage();
      await page.route("http://127.0.0.1/**", route => route.fulfill({ contentType: "text/html", body: "<title>Street</title>" }));
      await page.goto("http://127.0.0.1/street");
      await page.context().setOffline(true);
      interface WorkerMessage { type: string; message?: string; frame?: LiveFrame }
      const frames = await page.evaluate(({ script, input, count }: { script: string; input: SessionInput; count: number }) =>
        new Promise<LiveFrame[]>((resolve, reject) => {
          const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
          const worker = new Worker(url);
          URL.revokeObjectURL(url);
          const frames: LiveFrame[] = [];
          worker.onerror = event => reject(Error(event.message));
          worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
            if (data.type === "error") { worker.terminate(); reject(Error(data.message)); return; }
            if (data.type !== "frame" || !data.frame) return;
            frames.push(data.frame);
            if (frames.length < count) worker.postMessage({ type: "step" });
            else { worker.terminate(); resolve(frames); }
          };
          worker.postMessage({ type: "open", input });
        }), { script: engineSource(), input, count: ticks.length });
      assert.deepEqual(frames, ticks.map(tick => tick.frame));
    });
