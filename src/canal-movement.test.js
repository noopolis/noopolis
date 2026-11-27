import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { canalMetropolis } from "./canal-ward.js";
import { designFiles } from "./io.js";
import { streetLocator } from "./live-anchors.js";
import { engineSource } from "./live-engine.js";
import { normalizeLiveFrame } from "./live-frame.js";
import { frameTransition } from "./live-motion.js";
import { metropolisScene } from "./street-models.js";
import { streetPose } from "./street-movement.js";
import { createStreetRouter } from "./street-paths.js";
import { streetFleet } from "./street-vehicles.js";
import { streetNavigation } from "./street-world-navigation.js";
import { trafficInstances } from "./traffic-models.js";

const minutes = clock => {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
};
const distance = (a, b) => Math.hypot(...a.map((n, i) => n - b[i]));

test("three households follow their exported school, work and park routines in Canal Metropolis", async t => {
  const project = canalMetropolis(3), files = designFiles(project);
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-canal-movement-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const engine = path.join(dir, "engine.mjs");
  await writeFile(engine, files["preview/engine.mjs"]);
  const { createSession, sessionInput } = await import(pathToFileURL(engine));
  const input = sessionInput(files), world = parse(input.world), session = createSession(input);
  const cast = project.people.map(p => p.id).sort();
  assert.equal(cast.length, 9);
  assert.deepEqual([...session.organization.agentIds].sort(), cast);
  assert.deepEqual(session.warnings, []);

  // Stop at the later worker's return from lunch, well before the end of the day.
  const ticks = Array.from({ length: 68 }, () => session.step());
  const byMinute = new Map(ticks.map(tick => [tick.sample.variables.local_minute, tick]));
  const at = clock => byMinute.get(minutes(clock));
  const resident = (frame, id) => frame.agents.find(person => person.id === id);
  for (const { frame } of ticks) assert.deepEqual(frame.agents.map(a => a.id).sort(), cast);
  assert.equal(at("07:20"), ticks[0]);
  assert.equal(at("12:55"), ticks.at(-1));

  const parent = "relay-001", child = "echo-002", driver = "spindle-003", passenger = "orbit-006";
  const school = "lockside-school", office = "lockside-works", park = "lockside-park";
  function journey(id, from, to, mode, depart, arrive) {
    const start = at(depart).frame.tick, end = at(arrive).frame.tick;
    const first = resident(ticks[start].frame, id);
    const route = world.routes[first.route];
    assert.ok(route, id + " departed on a route defined in the exported Simfile");
    assert.deepEqual([route.from, route.to, route.mode, route.travel_ticks], [from, to, mode, end - start]);
    for (let i = start; i < end; i++) {
      const observed = resident(ticks[i].frame, id);
      const native = ticks[i].sample.transit.find(trip => trip.agent === id);
      assert.deepEqual([native.from, native.to, native.mode, native.route], [from, to, mode, first.route]);
      assert.deepEqual([observed.from, observed.to, observed.mode, observed.route, observed.departedAt],
        [from, to, mode, first.route, start]);
      assert.ok(Math.abs(observed.progress - (i - start) / (end - start)) < 1e-8);
    }
    assert.equal(resident(ticks[end].frame, id).place, to);
    assert.ok(ticks[end].events.some(e => e.kind === "presence.arrived" && e.actor === id && e.target === to));
    return first.route;
  }
  function stay(id, place, start, until) {
    for (const tick of ticks.slice(at(start).frame.tick, at(until).frame.tick)) {
      assert.ok(tick.sample.occupancy[place].includes(id));
      assert.equal(resident(tick.frame, id).place, place);
    }
  }

  const escort = journey(parent, "home-alder", school, "walk", "07:30", "07:40");
  assert.equal(journey(child, "home-alder", school, "walk", "07:30", "07:40"), escort);
  const shared = Object.values(world.rules).flatMap(rule => rule.do).find(action => action.route === escort);
  assert.deepEqual([shared.agent, shared.with], [parent, [child]]);
  stay(child, school, "07:40", "12:55");
  stay(parent, school, "07:40", "08:00");
  journey(parent, school, office, "walk", "08:00", "08:15");
  journey(driver, "home-amber", office, "car", "07:30", "07:50");
  const busDeparture = at("07:30").frame.tick;
  const busArrival = ticks.find(tick => tick.frame.tick > busDeparture && resident(tick.frame, passenger).place === office)?.frame.tick;
  const busRoute = world.routes[resident(ticks[busDeparture].frame, passenger).route];
  const binding = busRoute.ride, line = world.services[binding.line];
  assert.deepEqual([busRoute.mode, busRoute.from, busRoute.to], ["bus", "home-anvil", office]);
  assert.ok(line.stops.some(stop => stop.id === binding.board) && line.stops.some(stop => stop.id === binding.alight));
  const lapTicks = line.stops.reduce((sum, stop) => sum + stop.travel_ticks + stop.dwell_ticks, 0);
  assert.ok(busArrival > busDeparture && busArrival - busDeparture <= 2 * lapTicks + binding.access_ticks + binding.exit_ticks);
  assert.equal(world.places[park].kind, "square");
  for (const [id, lunch, arrive, leave, back] of [
    [parent, "12:00", "12:10", "12:35", "12:45"],
    [driver, "12:10", "12:20", "12:45", "12:55"],
  ]) {
    journey(id, office, park, "walk", lunch, arrive);
    stay(id, park, arrive, leave);
    journey(id, park, office, "walk", leave, back);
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
  const homeCar = renderedCar(ticks[0].frame), workCar = renderedCar(at("07:50").frame);
  assert.ok(homeCar.parked && workCar.parked);
  assert.deepEqual([homeCar.parkingPlace, workCar.parkingPlace], ["home-amber", office]);
  assert.notDeepEqual(homeCar.at, workCar.at);
  assert.equal(homeCar.id, workCar.id);
  assert.deepEqual(homeCar.ink, workCar.ink);
  for (const tick of ticks.slice(at("12:10").frame.tick)) {
    assert.deepEqual(renderedCar(tick.frame), workCar, "the driver's lunch walk leaves the same car in its work bay");
  }
  const pair = trafficInstances([parent, child].map(id => pose(at("07:35").frame, id)));
  assert.equal(pair.length, 2);
  assert.ok(pair[1].scale < pair[0].scale);
  const gap = distance(pair[0].at, pair[1].at);
  assert.ok(gap > .1 && gap < 1, "the child walks alongside the adult on the same sidewalk");
  assert.equal(pose(at("07:35").frame, child).surface, "sidewalk");
  assert.equal(pose(at("07:35").frame, parent).surface, "sidewalk");

  for (const [id, riding, home, arrived] of [
    [driver, "drive", "home-amber", at("07:50").frame.tick], [passenger, "bus", "home-anvil", busArrival],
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
  assert.ok(city.places.get(park).building.rest.some(point => distance(point, lunchtime.at) < .001));

  const playwright = process.env.NOOPOLIS_PLAYWRIGHT;
  await t.test("the offline browser worker returns the same 68 frames as the download",
    { skip: !playwright, timeout: 15000 }, async browserTest => {
      const { chromium } = await import(playwright);
      const browser = await chromium.launch({ channel: "chrome", headless: true });
      browserTest.after(() => browser.close());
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
});
