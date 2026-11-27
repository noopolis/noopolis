import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { stringify } from "yaml";
import { pressShift } from "./press-shift.js";
import { projectFiles } from "./spawnfile.js";
import { sessionInput } from "./live-input.js";
import { frameTransition } from "./live-motion.js";
import { vehicleDeclarations } from "./live-fleet.js";
import { engineModule, engineSource } from "./live-engine.js";
import { liveChecks } from "./export-checks.js";

const compiled = "data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64");
const { createSession, recordedTick } = await import(compiled);

function privateCarDay(missed = false) {
  const project = pressShift();
  const route = (from, to, mode, travel_ticks) => ({ from, to, mode, travel_ticks, direction: "one_way" });
  const depart = (tick, agent, to, route, withRiders) => ({
    fire: "once", when: { variable: "minute", above: tick + 0.5 },
    do: [{ action: "move", agent, to, route, ...(withRiders && { with: withRiders }) }],
  });
  project.worldFiles.Simfile = stringify({
    simfile_version: "0.1", name: "car-day", spawnfile: "./Spawnfile", clock: { tick: "1m", seed: "car-day" },
    places: { home: {}, school: {}, park: {} }, presence: { mara: "home", kit: "home" },
    routes: { outbound: route("home", "school", "car", 3), lunch: route("school", "park", "walk", 2),
      back: route("park", "school", "walk", 2), homeward: route("school", "home", "car", 2) },
    variables: { minute: { scope: "global", initial: 0, range: "0..100" } },
    generators: { minute: { kind: "deterministic", variable: "minute", delta: 1 } },
    rules: { school: depart(2, "mara", "school", "outbound", ["kit"]), lunch: depart(6, "mara", "park", "lunch"),
      ...(missed ? {} : { walk_back: depart(9, "mara", "school", "back") }), return: depart(12, "mara", "home", "homeward") },
  });
  project.liveDecisions = [];
  project.liveSession = { ticks: 16, anchors: { home: "desk", school: "press", park: "desk" } };
  // Fixtures from previous Noopolis exports have route modes but no bodies or parking map.
  const files = projectFiles(project), settings = JSON.parse(files["live-session.json"]);
  files[settings.world] = project.worldFiles.Simfile;
  delete settings.parking;
  files["live-session.json"] = JSON.stringify(settings);
  return sessionInput(files);
}

test("one driver owns the family car before school, at lunch, on the return and after restart", () => {
  const input = privateCarDay(), session = createSession(input);
  const ticks = Array.from({ length: input.settings.ticks }, () => session.step());
  const car = at => ticks[at].frame.vehicles[0];
  assert.deepEqual(car(0), { id: "car:mara", driver: "mara", mode: "car", place: "desk" });
  assert.ok(ticks.every(t => t.frame.vehicles.length === 1));
  for (const a of ticks[3].frame.agents) {
    assert.equal(a.vehicleId, "car:mara");
    assert.equal(a.driver, "mara");
  }
  assert.equal(car(3).from, "desk");
  assert.equal(car(3).route, "outbound");
  assert.deepEqual(car(6), { id: "car:mara", driver: "mara", mode: "car", place: "press" });
  assert.equal(ticks[6].frame.agents.find(a => a.id === "mara").mode, "walk");
  assert.equal(ticks[6].frame.agents.find(a => a.id === "mara").vehicleId, undefined);
  assert.equal(car(12).route, "homeward");
  assert.equal(car(12).id, car(3).id);
  assert.deepEqual(car(15), car(0));
  assert.equal(JSON.parse(recordedTick(ticks[6])).vehicles[0].place, "press");
  assert.deepEqual(createSession(input).step(1).frame.vehicles, ticks[0].frame.vehicles);
  const oldInput = { ...input };
  delete oldInput.privateVehicles;
  assert.deepEqual(createSession(oldInput).step().frame.vehicles, ticks[0].frame.vehicles);
});

test("parking survives an unsuccessful return while the driver stays at the park", () => {
  const input = privateCarDay(true), session = createSession(input);
  let result;
  while (!result?.done) result = session.step();
  assert.deepEqual(result.sample.occupancy.park, ["mara"]);
  assert.deepEqual(result.frame.vehicles, [{ id: "car:mara", driver: "mara", mode: "car", place: "press" }]);
  assert.equal(result.frame.agents.some(a => a.vehicleId), false);
});

test("the driver, passengers and parked car name the same physical bays", () => {
  const input = privateCarDay();
  input.settings.parking = { "car:mara": { desk: "driveway-two", press: "school-four" } };
  const session = createSession(input);
  const frames = Array.from({ length: 7 }, () => session.step().frame);
  assert.equal(frames[0].vehicles[0].parking, "driveway-two");
  for (const traveller of [...frames[3].agents, ...frames[3].vehicles]) {
    assert.equal(traveller.fromParking, "driveway-two");
    assert.equal(traveller.toParking, "school-four");
  }
  assert.equal(frames[6].vehicles[0].parking, "school-four");
});

test("a conditional pickup at two different places has no invented initial garage", () => {
  const lane = (from, to, mode) => ({ from, to, mode, direction: "one_way" });
  const move = (to, route) => ({ action: "move", agent: "driver", route, to });
  const world = { routes: { foot: lane("home", "depot", "walk"), one: lane("home", "office", "car"),
    two: lane("depot", "office", "car") }, presence: { driver: "home" },
    rules: { route: { do: [move("depot", "foot"), move("office", "one"), move("office", "two")] } } };
  assert.deepEqual(vehicleDeclarations(world).parked, []);
  delete world.routes.one;
  assert.deepEqual(vehicleDeclarations(world).parked, [{ id: "car:driver", driver: "driver", mode: "car", place: "depot" }]);
});

test("a queued vehicle and its occupants wait for the same native substep and finish the actual arrival", () => {
  const driver = { id: "mara", from: "home", to: "school", route: "morning", departedAt: 2, progress: 0.5, vehicleId: "car:mara", driver: "mara" };
  const vehicle = { ...driver, id: "car:mara", mode: "car", at: [1, 0, 2, 3.13] };
  const before = { tick: 3, loop: 0, agents: [driver], vehicles: [vehicle] };
  const motion = [0.5, 0.5, 0.75, 1];
  const trail = [vehicle.at, vehicle.at, [2, 0, 2, -3.13], [3, 0, 2, -3.10]];
  const after = { tick: 4, loop: 0, agents: [{ id: "mara", place: "school", arrivalMotion: motion }],
    vehicles: [{ id: "car:mara", driver: "mara", mode: "car", place: "school", arrivalMotion: motion, at: trail.at(-1), trail }] };
  const sample = frameTransition(before, after);
  assert.deepEqual(sample(-.01), sample(0));
  assert.equal(sample(0.2).agents[0].progress, 0.5);
  assert.equal(sample(0.2).vehicles[0].waiting, true);
  assert.equal(sample(0.5).agents[0].progress, 0.625);
  assert.equal(sample(0.5).vehicles[0].waiting, false);
  assert.equal(sample(0.5).vehicles[0].progress, 0.625);
  assert.equal(sample(0.5).vehicles[0].at[0], 1.5);
  assert.ok(Math.abs(Math.abs(sample(0.5).vehicles[0].at[3]) - Math.PI) < 1e-6);
  assert.equal(sample(1), after);
});

function crossingFiles(blocked = false) {
  const project = pressShift();
  const trip = (id, origin, target, driver, start, finish) => ({
    from: origin, to: target, mode: "car", direction: "one_way", travel_ticks: 2,
    clearance: { [driver]: blocked && driver === "mara" ? { blocked: true } : {
      body: id, path: [[0, ...start], [1, ...finish]],
    } },
  });
  const east = [0, 0, 4, 0], north = [4, 0, 0, 0];
  project.worldFiles.Simfile = stringify({
    simfile_version: "0.1", name: "crossing-cars", spawnfile: "./Spawnfile", clock: { seed: "cars", tick: "1m" },
    places: { origin: {}, garage: {}, work: {}, station: {} }, presence: { mara: "origin", kit: "garage" },
    bodies: { "car:mara": { place: "origin", at: east, size: [1, 1, 1] },
      "car:kit": { place: "garage", at: north, size: [1, 1, 1] } },
    routes: { east: trip("car:mara", "origin", "work", "mara", east, [8, 0, 4, 0]),
      north: trip("car:kit", "garage", "station", "kit", north, [4, 0, 8, 0]) },
    rules: { drive: { fire: "once", when: { event: "clock.sync" }, do: [
      { action: "move", agent: "mara", to: "work", route: "east" },
      { action: "move", agent: "kit", to: "station", route: "north" },
    ] } },
  });
  project.liveDecisions = [];
  project.liveSession = { ticks: 6, anchors: { origin: "desk", garage: "desk", work: "press", station: "press" } };
  return projectFiles(project);
}

test("the downloaded session follows the native queue through each crossing and arrival", () => {
  const input = sessionInput(crossingFiles()), session = createSession(input);
  const results = Array.from({ length: input.settings.ticks }, () => session.step());
  const parked = [];
  let waits = 0;
  for (const step of results) {
    const { frame, sample } = step;
    assert.equal(frame.vehicles.length, 2);
    for (const body of sample.bodies) {
      const car = frame.vehicles.find(v => v.id === body.id);
      assert.equal(car.driver, body.id.slice(4));
      assert.deepEqual(car.at, body.at);
      assert.deepEqual(car.trail, body.trail);
      assert.equal(car.waiting, body.waiting);
      const rider = sample.transit.find(a => a.body === car.id);
      if (rider) {
        const pose = frame.agents.find(a => a.id === car.driver);
        assert.equal(pose.vehicleId, car.id);
        assert.equal(pose.departedAt, rider.departedAt);
        assert.equal(pose.progress, rider.progress);
        assert.deepEqual(pose.motion, rider.motion);
        if (rider.motion?.some((p, i) => i && p === rider.motion[i - 1])) waits++;
      }
      if (car.place && !parked.some(p => p.id === car.id)) parked.push({ id: car.id, tick: frame.tick });
    }
    if (!frame.tick) continue;
    const interpolated = frameTransition(results[frame.tick - 1].frame, frame);
    if (!interpolated) continue;
    for (let fraction = 0; fraction < 1; fraction += 1 / 48) {
      const [a, b] = interpolated(fraction).vehicles;
      assert.ok(Math.abs(a.at[0] - b.at[0]) >= 1 - 1e-7 || Math.abs(a.at[2] - b.at[2]) >= 1 - 1e-7);
    }
  }
  assert.ok(waits > 0);
  assert.deepEqual(parked.map(p => p.tick).sort(), [2, 3]);
  assert.ok(results.at(-1).frame.vehicles.every(car => car.place === "press"));
  assert.deepEqual(JSON.parse(recordedTick(results[2])).sample.bodies, results[2].sample.bodies);
});

test("an unavailable private route does not create even a parked car for its blocked driver", () => {
  const session = createSession(sessionInput(crossingFiles(true)));
  let observation;
  do {
    observation = session.step();
    assert.deepEqual(observation.frame.vehicles.map(car => car.driver), ["kit"]);
    assert.equal(observation.sample.occupancy.origin.includes("mara"), true);
  } while (!observation.done);
});

test("an offline browser worker queues the same cars as its downloaded session", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 40000,
}, async t => {
  const { chromium } = await import(process.env.NOOPOLIS_PLAYWRIGHT);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  const files = crossingFiles(), input = sessionInput(files);
  const rows = await page.evaluate(({ input, source }) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const worker = new Worker(url);
    let recording = "";
    worker.onmessage = ({ data }) => {
      if (data.type === "chunk") recording += data.chunk;
      else if (data.type === "complete" || data.type === "error") {
        worker.terminate(); URL.revokeObjectURL(url);
        if (data.type === "error") reject(Error(data.message)); else resolve(recording);
      }
    };
    worker.onerror = event => { worker.terminate(); URL.revokeObjectURL(url); reject(Error(event.message)); };
    worker.postMessage({ type: "record", input });
  }), { input, source: engineSource() });
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-driving-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries({ ...files, ...liveChecks(files["live-session.json"]) })) {
    const dest = path.join(dir, file);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, contents);
  }
  const run = (...args) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.equal(await readFile(path.join(dir, "session.jsonl"), "utf8"), rows);
  const observations = rows.trim().split("\n").map(line => JSON.parse(line));
  assert.ok(observations.some(row => row.vehicles.some(car => car.waiting)));
  if (process.env.NOOPOLIS_LIVE_SPAWNFILE && process.env.NOOPOLIS_LIVE_SIMFILE) {
    await run(process.env.NOOPOLIS_LIVE_SPAWNFILE, "compile", ".", "--out", "cast");
    await run(process.env.NOOPOLIS_LIVE_SIMFILE, "run", input.settings.world, "--local", "--ticks", String(input.settings.ticks),
      "--run-id", "noopolis-live", "--acts", "session-acts.json", "--spawnfile-report", "cast/spawnfile-report.json", "--out", "native");
    const native = JSON.parse(await readFile(path.join(dir, "native", "telemetry.json"), "utf8"));
    assert.deepEqual(native.samples, observations.map(row => row.sample));
  }
});
