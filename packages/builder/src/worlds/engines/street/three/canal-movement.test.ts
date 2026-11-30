// @ts-nocheck
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { designFiles } from "../../../../simulation/export/index.ts";
import { streetLocator } from "../../../shared/three/live-anchors.ts";
import { engineSource, frameTransition } from "../../../../simulation/live/index.ts";
import { normalizeLiveFrame } from "../../../contract/live-frame.ts";
import { metropolisScene } from "./street-models.ts";
import { streetPose } from "./street-movement.ts";
import { createStreetRouter } from "./street-paths.ts";
import { streetFleet } from "../layout/street-vehicles.ts";
import { streetNavigation } from "../../../shared/view/street-world-navigation.ts";
import { trafficInstances } from "../../../shared/three/traffic-models.ts";

const minutes = clock => {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
};
const distance = (a, b) => Math.hypot(...a.map((n, i) => n - b[i]));
let morning;

test("three households follow their exported school, work and park routines in Canal Metropolis", async t => {
  const project = canalMetropolis(3), files = designFiles(project);
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-canal-movement-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const engine = path.join(dir, "engine.mjs");
  await writeFile(engine, files["preview/engine.mjs"]);
  const { createSession, sessionInput } = await import(pathToFileURL(engine));
  const input = sessionInput(files), world = parse(input.world), session = createSession(input);
  const cast = project.people.map(p => p.id).sort();
  assert.equal(cast.length, 9);
  assert.deepEqual([...session.organization.agentIds].sort(), cast);
  assert.deepEqual(session.warnings, []);

  const ticks = Array.from({ length: 80 }, () => session.step());
  const byMinute = new Map(ticks.map(tick => [tick.sample.variables.local_minute, tick]));
  const at = clock => byMinute.get(minutes(clock));
  const resident = (frame, id) => frame.agents.find(person => person.id === id);
  for (const { frame } of ticks) assert.deepEqual(frame.agents.map(a => a.id).sort(), cast);
  assert.equal(at("07:20"), ticks[0]);
  assert.equal(at("13:55"), ticks.at(-1));

  const parent = "relay-001", child = "echo-002", driver = "spindle-003", passenger = "orbit-006";
  const school = "lockside-school", office = "lockside-works", park = "lockside-park";
  function journey(id, from, to, mode, depart, duration) {
    const start = at(depart).frame.tick, first = resident(ticks[start].frame, id);
    const route = world.routes[first.route];
    assert.ok(route, id + " departed on a route defined in the exported Simfile");
    assert.deepEqual([route.from, route.to, route.mode, route.travel_ticks], [from, to, mode, duration]);
    const end = ticks.findIndex((step, tick) => tick > start && step.events.some(e =>
      e.kind === "presence.arrived" && e.actor === id && e.target === to));
    assert.ok(end >= start + duration, id + " must arrive at " + to + " after the authored travel time");
    let previous = 0;
    for (let i = start; i < end; i++) {
      const observed = resident(ticks[i].frame, id);
      const native = ticks[i].sample.transit.find(trip => trip.agent === id);
      assert.deepEqual([native.from, native.to, native.mode, native.route], [from, to, mode, first.route]);
      assert.deepEqual([observed.from, observed.to, observed.mode, observed.route, observed.departedAt],
        [from, to, mode, first.route, start]);
      assert.equal(observed.progress, native.progress);
      assert.ok(observed.progress >= previous);
      previous = observed.progress;
    }
    return { route: first.route, end };
  }
  function stay(id, place, start, until) {
    const end = at(until).frame.tick;
    assert.ok(start < end, id + " must spend time at " + place);
    for (const tick of ticks.slice(start, end)) {
      assert.ok(tick.sample.occupancy[place].includes(id));
      assert.equal(resident(tick.frame, id).place, place);
    }
  }

  const escort = journey(parent, "home-alder", school, "walk", "07:30", 2);
  const toSchool = journey(child, "home-alder", school, "walk", "07:30", 2);
  assert.equal(toSchool.route, escort.route);
  const shared = Object.values(world.rules).flatMap(rule => rule.do).find(action => action.route === escort.route);
  assert.deepEqual([shared.agent, shared.with], [parent, [child]]);
  stay(child, school, toSchool.end, "12:55");
  stay(parent, school, escort.end, "08:00");
  journey(parent, school, office, "walk", "08:00", 3);
  const drive = journey(driver, "home-amber", office, "car", "07:30", 4);
  const busDeparture = at("07:30").frame.tick;
  const busArrival = ticks.find(tick => tick.frame.tick > busDeparture && resident(tick.frame, passenger).place === office)?.frame.tick;
  const busRoute = world.routes[resident(ticks[busDeparture].frame, passenger).route];
  const binding = busRoute.ride, line = world.services[binding.line];
  assert.deepEqual([busRoute.mode, busRoute.from, busRoute.to], ["bus", "home-anvil", office]);
  assert.ok(line.stops.some(stop => stop.id === binding.board) && line.stops.some(stop => stop.id === binding.alight));
  const lapTicks = line.stops.reduce((sum, stop) => sum + stop.travel_ticks + stop.dwell_ticks, 0);
  assert.ok(busArrival > busDeparture && busArrival - busDeparture <= 2 * lapTicks + binding.access_ticks + binding.exit_ticks);
  assert.equal(world.places[park].kind, "square");
  for (const [id, lunch, leave] of [
    [parent, "12:00", "12:35"], [driver, "12:10", "12:45"],
  ]) {
    const visit = journey(id, office, park, "walk", lunch, 2);
    stay(id, park, visit.end, leave);
    journey(id, park, office, "walk", leave, 2);
  }

  const city = metropolisScene(project), route = createStreetRouter(city);
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const people = new Map(project.people.map(p => [p.id, p]));
  const pose = (frame, id) => {
    const person = resident(normalizeLiveFrame(frame), id);
    const vehicle = frame.vehicles?.find(item => item.id === person.vehicleId);
    return streetPose({ ...person, vehicleAt: vehicle?.at }, locate, route, people.get(id), 1);
  };
  const fleet = streetFleet(route, locate, city.residentScale);
  assert.equal(fleet.prepare([{ ...ticks[0].frame.vehicles.find(v => v.driver === driver), place: "outside-this-city" }]).size, 0);
  function renderedCar(frame) {
    const cars = fleet.prepare(normalizeLiveFrame(frame).vehicles);
    const instances = trafficInstances(fleet.poses(cars, new Map([[driver, pose(frame, driver)]])));
    assert.equal(instances.length, 1);
    const [car] = instances, native = frame.vehicles.find(v => v.driver === driver);
    assert.equal(car.driver, driver);
    assert.deepEqual([...car.at, car.heading], native.at);
    return car;
  }
  const homeCar = renderedCar(ticks[0].frame), workCar = renderedCar(ticks[drive.end].frame);
  assert.ok(homeCar.parked && workCar.parked);
  assert.deepEqual([homeCar.parkingPlace, workCar.parkingPlace], ["home-amber", office]);
  assert.notDeepEqual(homeCar.at, workCar.at);
  assert.equal(homeCar.id, workCar.id);
  assert.deepEqual(homeCar.ink, workCar.ink);
  for (const tick of ticks.slice(at("12:10").frame.tick)) {
    assert.deepEqual(renderedCar(tick.frame), workCar, "the driver's lunch walk leaves the same car in its work bay");
  }
  const outside = [];
  for (let i = at("07:30").frame.tick; i < Math.min(escort.end, toSchool.end); i++) {
    const blend = frameTransition(ticks[i].frame, ticks[i + 1].frame);
    for (let j = 0; j < 32; j++) {
      const frame = blend(j / 32);
      const pair = [parent, child].map(id => pose(frame, id));
      if (!pair.every(p => !p.inside)) continue;
      const bodies = trafficInstances(pair);
      assert.equal(bodies.length, 2);
      assert.ok(bodies[1].scale < bodies[0].scale);
      const separation = distance(pair[0].at, pair[1].at);
      assert.ok(separation >= world.navigation.foot_spacing - .002);
      outside.push(separation);
    }
  }
  assert.ok(outside.length > 0, "the parent and child both use the public walkway");
  assert.ok(Math.min(...outside) < 5, "the family travels close together on the way to school");

  for (const [id, riding, home, arrived] of [
    [driver, "drive", "home-amber", drive.end], [passenger, "bus", "home-anvil", busArrival],
  ]) {
    const stages = [];
    for (let i = at("07:30").frame.tick; i < arrived; i++) {
      const between = frameTransition(ticks[i].frame, ticks[i + 1].frame);
      for (let j = 0; j < 16; j++) stages.push(pose(between(j / 16), id));
    }
    const modes = stages.map(step => step.mode).filter((mode, i) => !i || mode !== stages[i - 1].mode);
    assert.deepEqual(modes, ["walk", riding, "walk"]);
    assert.equal(stages[0].inside.id, locate(home, id).siteId);
    assert.equal(stages.at(-1).inside.id, locate(office, id).siteId);
    const road = stages.filter(step => step.mode === riding);
    assert.notDeepEqual(road[0].at, road.at(-1).at);
    assert.ok(road[0].rideId && road.every(step => step.rideId === road[0].rideId));
    assert.deepEqual(trafficInstances([road[0]]).map(model => model.mode), [riding]);
    if (riding === "drive") {
      assert.ok(road.every(step => ["lane", "junction", "parking"].includes(step.surface)));
      const between = frameTransition(at("07:35").frame, at("07:40").frame);
      const driving = Array.from({ length: 49 }, (_, i) => renderedCar(between(i / 48)));
      assert.ok(driving.some(car => !car.parked));
      assert.ok(driving.every(car => car.id === homeCar.id && car.mesh === homeCar.mesh));
      assert.ok(road.some(step => step.surface === "parking"));
    }
    if (riding === "bus") {
      assert.ok(road.every(step => step.onboard && step.vehicleId));
      for (const { frame } of ticks.slice(busDeparture, busArrival)) {
        const rider = resident(frame, passenger);
        const body = frame.vehicles.find(v => v.passengers?.includes(passenger));
        assert.equal(!!body, rider.stage === "riding");
        if (body) assert.deepEqual(pose(frame, passenger).at, body.at.slice(0, 3));
      }
      assert.ok(ticks.slice(busArrival).some(({ frame }) =>
        frame.vehicles.some(v => v.id === road[0].vehicleId && !v.passengers.includes(passenger) && v.lap > 0)));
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
      assert.ok(morning, "the Canal Metropolis morning was recorded");
      const { input, ticks } = morning;
      const { chromium } = await import(playwright);
      const browser = await chromium.launch({ channel: "chrome", headless: true });
      browserTest.onTestFinished(() => browser.close());
      const page = await browser.newPage();
      await page.route("http://127.0.0.1/**", route => route.fulfill({ contentType: "text/html", body: "<title>Canal</title>" }));
      await page.goto("http://127.0.0.1/canal");
      await page.context().setOffline(true);
      const frames = await page.evaluate(({ script, input, count }) => new Promise((resolve, reject) => {
        const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
        const worker = new Worker(url);
        URL.revokeObjectURL(url);
        const frames = [];
        worker.onerror = event => reject(Error(event.message));
        worker.onmessage = ({ data }) => {
          if (data.type === "error") { worker.terminate(); reject(Error(data.message)); return; }
          if (data.type !== "frame") return;
          frames.push(data.frame);
          if (frames.length < count) worker.postMessage({ type: "step" });
          else { worker.terminate(); resolve(frames); }
        };
        worker.postMessage({ type: "open", input });
      }), { script: engineSource(), input, count: ticks.length });
      assert.deepEqual(frames, ticks.map(tick => tick.frame));
    });
