import { test } from "vitest";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { parse, stringify } from "yaml";
import type { ProjectFiles, Society } from "@noopolis/model";
import { registryWorld } from "../catalog/index.ts";
import { projectFiles, liveChecks } from "../export/index.ts";
import { sessionInput } from "../live/live-input.ts";
import { frameTransition } from "../live/live-motion.ts";
import { vehicleDeclarations } from "../live/live-fleet.ts";
import type { FleetWorld } from "../live/live-fleet.ts";
import { engineModule, engineSource } from "../live/live-engine.ts";
import type { LiveSession, LiveStep } from "../live/live-runtime.ts";
import type { FrameVehicle, LiveFrame, SessionInput, SimEvent, SimSample } from "../live/live-types.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";

interface Engine { createSession(input: SessionInput): LiveSession; recordedTick(step: LiveStep): string }
interface Observation { sample: SimSample; events: SimEvent[]; vehicles?: FrameVehicle[] }

function at<T>(items: readonly T[] | undefined, index: number): T {
  const item = items?.at(index);
  assert.ok(item !== undefined, "nothing at " + index);
  return item;
}
function found<T>(item: T | null | undefined): T {
  assert.ok(item !== undefined && item !== null, "not found");
  return item;
}
const text = (files: Readonly<ProjectFiles>, name: string): string => String(found(files[name]));
const sampler = (before: LiveFrame | undefined, after: LiveFrame | undefined) => found(frameTransition(before, found(after)));

const compiled = "data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64");
const { createSession, recordedTick } = (await import(compiled)) as Engine;

function privateCarDay(missed = false) {
  const project: Society = registryWorld("organization/press-shift");
  const route = (from: string, to: string, mode: string, travel_ticks: number) => ({ from, to, mode, travel_ticks, direction: "one_way" });
  const depart = (tick: number, agent: string, to: string, route: string, withRiders?: string[]) => ({
    fire: "once", when: { variable: "minute", above: tick + 0.5 },
    do: [{ action: "move", agent, to, route, ...(withRiders && { with: withRiders }) }],
  });
  const simfile = stringify({
    simfile_version: "0.2", name: "car-day", spawnfile: "./Spawnfile", clock: { tick: "1m", seed: "car-day" },
    places: { home: {}, school: {}, park: {} }, presence: { mara: "home", kit: "home" },
    routes: { outbound: route("home", "school", "car", 3), lunch: route("school", "park", "walk", 2),
      back: route("park", "school", "walk", 2), homeward: route("school", "home", "car", 2) },
    variables: { minute: { scope: "global", initial: 0, range: "0..100" } },
    generators: { minute: { kind: "deterministic", variable: "minute", delta: 1 } },
    rules: { school: depart(2, "mara", "school", "outbound", ["kit"]), lunch: depart(6, "mara", "park", "lunch"),
      ...(missed ? {} : { walk_back: depart(9, "mara", "school", "back") }), return: depart(12, "mara", "home", "homeward") },
  });
  found(project.worldFiles).Simfile = simfile;
  project.liveDecisions = [];
  project.liveSession = { ticks: 16, anchors: { home: "desk", school: "press", park: "desk" } };
  // Fixtures from previous Noopolis exports have route modes but no bodies or parking map.
  const files = projectFiles(project), settings = JSON.parse(text(files, "live-session.json")) as { world: string; parking?: unknown };
  files[settings.world] = simfile;
  delete settings.parking;
  files["live-session.json"] = JSON.stringify(settings);
  return sessionInput(files);
}

test("one driver owns the family car before school, at lunch, on the return and after restart", () => {
  const input = privateCarDay(), session = createSession(input);
  const ticks = Array.from({ length: input.settings.ticks }, () => session.step());
  const car = (index: number) => at(at(ticks, index).frame.vehicles, 0);
  assert.deepEqual(car(0), { id: "car:mara", driver: "mara", mode: "car", place: "desk" });
  assert.ok(ticks.every(t => t.frame.vehicles?.length === 1));
  for (const a of at(ticks, 3).frame.agents) {
    assert.equal(a.vehicleId, "car:mara");
    assert.equal(a.driver, "mara");
  }
  assert.equal(car(3).from, "desk");
  assert.equal(car(3).route, "outbound");
  assert.deepEqual(car(6), { id: "car:mara", driver: "mara", mode: "car", place: "press" });
  assert.equal(at(ticks, 6).frame.agents.find(a => a.id === "mara")?.mode, "walk");
  assert.equal(found(at(ticks, 6).frame.agents.find(a => a.id === "mara")).vehicleId, undefined);
  assert.equal(car(12).route, "homeward");
  assert.equal(car(12).id, car(3).id);
  assert.deepEqual(car(15), car(0));
  assert.equal(at((JSON.parse(recordedTick(at(ticks, 6))) as Observation).vehicles, 0).place, "press");
  assert.deepEqual(createSession(input).step(1).frame.vehicles, at(ticks, 0).frame.vehicles);
  const oldInput = { ...input };
  delete oldInput.privateVehicles;
  assert.deepEqual(createSession(oldInput).step().frame.vehicles, at(ticks, 0).frame.vehicles);
});

test("parking survives an unsuccessful return while the driver stays at the park", () => {
  const input = privateCarDay(true), session = createSession(input);
  let result: LiveStep | undefined;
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
  assert.equal(at(at(frames, 0).vehicles, 0).parking, "driveway-two");
  for (const traveller of [...at(frames, 3).agents, ...found(at(frames, 3).vehicles)]) {
    assert.equal(traveller.fromParking, "driveway-two");
    assert.equal(traveller.toParking, "school-four");
  }
  assert.equal(at(at(frames, 6).vehicles, 0).parking, "school-four");
});

test("a conditional pickup at two different places has no invented initial garage", () => {
  const lane = (from: string, to: string, mode: string) => ({ from, to, mode, direction: "one_way" });
  const move = (to: string, route: string) => ({ action: "move", agent: "driver", route, to });
  const world: FleetWorld = { routes: { foot: lane("home", "depot", "walk"), one: lane("home", "office", "car"),
    two: lane("depot", "office", "car") }, presence: { driver: "home" },
    rules: { route: { do: [move("depot", "foot"), move("office", "one"), move("office", "two")] } } };
  assert.deepEqual(vehicleDeclarations(world)?.parked, []);
  delete world.routes?.one;
  assert.deepEqual(vehicleDeclarations(world)?.parked, [{ id: "car:driver", driver: "driver", mode: "car", place: "depot" }]);
});

test("a bicycle commuter parks at home before riding, parks at destination, and yields at a crossing", () => {
  const project: Society = registryWorld("organization/press-shift");
  const east = [0, 0, 4, 0], north = [4, 0, 0, Math.PI / 2];
  found(project.worldFiles).Simfile = stringify({
    simfile_version: "0.2", name: "crossing-bike", spawnfile: "./Spawnfile", clock: { seed: "bike", tick: "1m" },
    places: { origin: {}, garage: {}, work: {}, station: {} }, presence: { mara: "origin", kit: "garage" },
    bodies: {
      "car:mara": { place: "origin", at: east, size: [2.44, 1.19, 0.96] },
      "bicycle:kit": { place: "garage", at: north, size: [1.72, 0.62, 1.32] },
    },
    routes: {
      east: { from: "origin", to: "work", mode: "car", direction: "one_way", travel_ticks: 2,
        clearance: { mara: { body: "car:mara", path: [[0, ...east], [1, 8, 0, 4, 0]] } } },
      south: { from: "garage", to: "station", mode: "bicycle", direction: "one_way", travel_ticks: 2,
        clearance: { kit: { body: "bicycle:kit", path: [[0, ...north], [1, 4, 0, 8, Math.PI / 2]] } } },
    },
    variables: { minute: { scope: "global", initial: 0, range: "0..10" } },
    generators: { minute: { kind: "deterministic", variable: "minute", delta: 1 } },
    rules: {
      go_car: { fire: "once", when: { variable: "minute", above: 1.5 }, do: [{ action: "move", agent: "mara", to: "work", route: "east" }] },
      go_bike: { fire: "once", when: { variable: "minute", above: 1.5 }, do: [{ action: "move", agent: "kit", to: "station", route: "south" }] },
    },
  });
  project.liveDecisions = [];
  project.liveSession = { ticks: 8, anchors: { origin: "desk", garage: "press", work: "press", station: "desk" } };
  const input = sessionInput(projectFiles(project)), session = createSession(input);
  const ticks = Array.from({ length: input.settings.ticks }, () => session.step());
  const bikeAt = (i: number) => at(ticks, i).frame.vehicles?.find(v => v.id === "bicycle:kit");
  assert.equal(bikeAt(0)?.place, "press", "bicycle starts parked at its owner's origin");
  assert.equal(bikeAt(0)?.mode, "bicycle");
  assert.ok(ticks.some(t => t.frame.vehicles?.some(v => v.waiting)),
    "crossing bicycle and car yield cleanly at the intersection");
  assert.equal(bikeAt(ticks.length - 1)?.place, "desk", "bicycle parks at its destination upon arrival");
});

test("a queued vehicle and its occupants wait for the same native substep and finish the actual arrival", () => {
  const driver = { id: "mara", from: "home", to: "school", route: "morning", departedAt: 2, progress: 0.5, vehicleId: "car:mara", driver: "mara" };
  const vehicle = { ...driver, id: "car:mara", mode: "car", at: [1, 0, 2, 3.13] };
  const before: LiveFrame = { tick: 3, loop: 0, agents: [driver], vehicles: [vehicle] };
  const motion = [0.5, 0.5, 0.75, 1];
  const trail = [vehicle.at, vehicle.at, [2, 0, 2, -3.13], [3, 0, 2, -3.10]];
  const after: LiveFrame = { tick: 4, loop: 0, agents: [{ id: "mara", place: "school", arrivalMotion: motion }],
    vehicles: [{ id: "car:mara", driver: "mara", mode: "car", place: "school", arrivalMotion: motion, at: trail.at(-1), trail }] };
  const sample = sampler(before, after);
  const first = (amount: number) => ({ agent: at(sample(amount).agents, 0), car: at(sample(amount).vehicles, 0) });
  assert.deepEqual(sample(-.01), sample(0));
  assert.equal(first(0.2).agent.progress, 0.5);
  assert.equal(first(0.2).car.waiting, true);
  assert.equal(first(0.5).agent.progress, 0.625);
  assert.equal(first(0.5).car.waiting, false);
  assert.equal(first(0.5).car.progress, 0.625);
  assert.equal(first(0.5).car.at?.[0], 1.5);
  assert.ok(Math.abs(Math.abs(Number(first(0.5).car.at?.[3])) - Math.PI) < 1e-6);
  assert.equal(sample(1), after);
});

function crossingFiles(blocked = false) {
  const project: Society = registryWorld("organization/press-shift");
  const trip = (id: string, origin: string, target: string, driver: string, start: number[], finish: number[]) => ({
    from: origin, to: target, mode: "car", direction: "one_way", travel_ticks: 2,
    clearance: { [driver]: blocked && driver === "mara" ? { blocked: true } : {
      body: id, path: [[0, ...start], [1, ...finish]],
    } },
  });
  const east = [0, 0, 4, 0], north = [4, 0, 0, 0];
  found(project.worldFiles).Simfile = stringify({
    simfile_version: "0.2", name: "crossing-cars", spawnfile: "./Spawnfile", clock: { seed: "cars", tick: "1m" },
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
  const parked: { id: string; tick: number }[] = [];
  let waits = 0;
  for (const step of results) {
    const { frame, sample } = step;
    assert.equal(frame.vehicles?.length, 2);
    for (const body of found(sample.bodies)) {
      const car: FrameVehicle = found(frame.vehicles?.find(v => v.id === body.id));
      assert.equal(car.driver, body.id.slice(4));
      assert.deepEqual(car.at, body.at);
      assert.deepEqual(car.trail, body.trail);
      assert.equal(car.waiting, body.waiting);
      const rider = sample.transit.find(a => a.body === car.id);
      if (rider) {
        const pose = found(frame.agents.find(a => a.id === car.driver));
        assert.equal(pose.vehicleId, car.id);
        assert.equal(pose.departedAt, rider.departedAt);
        assert.equal(pose.progress, rider.progress);
        assert.deepEqual(pose.motion, rider.motion);
        if (rider.motion?.some((p, i) => i && p === rider.motion?.[i - 1])) waits++;
      }
      if (car.place && !parked.some(p => p.id === car.id)) parked.push({ id: car.id, tick: frame.tick });
    }
    if (!frame.tick) continue;
    const interpolated = frameTransition(at(results, frame.tick - 1).frame, frame);
    if (!interpolated) continue;
    for (let fraction = 0; fraction < 1; fraction += 1 / 48) {
      const vehicles = interpolated(fraction).vehicles, a = at(vehicles, 0).at, b = at(vehicles, 1).at;
      assert.ok(Math.abs(Number(a?.[0]) - Number(b?.[0])) >= 1 - 1e-7 || Math.abs(Number(a?.[2]) - Number(b?.[2])) >= 1 - 1e-7);
    }
  }
  assert.ok(waits > 0);
  assert.deepEqual(parked.map(p => p.tick).sort(), [2, 3]);
  assert.ok(at(results, -1).frame.vehicles?.every(car => car.place === "press"));
  assert.deepEqual((JSON.parse(recordedTick(at(results, 2))) as Observation).sample.bodies, at(results, 2).sample.bodies);
});

test("an unavailable private route does not create even a parked car for its blocked driver", () => {
  const session = createSession(sessionInput(crossingFiles(true)));
  let observation: LiveStep;
  do {
    observation = session.step();
    assert.deepEqual(observation.frame.vehicles?.map(car => car.driver), ["kit"]);
    assert.equal(observation.sample.occupancy.origin?.includes("mara"), true);
  } while (!observation.done);
});

function serviceFiles() {
  const project: Society = registryWorld("organization/press-shift");
  const stops = ["north", "east", "south", "west"].map((id, index) => ({
    id, dwell_ticks: 1, travel_ticks: 2,
    path: [0, .5, 1].map(p => {
      const turn = (index + p) * Math.PI / 2;
      return [p, 6 * Math.cos(turn), 0, 6 * Math.sin(turn), turn + Math.PI / 2];
    }),
  }));
  found(project.worldFiles).Simfile = stringify({
    simfile_version: "0.2", name: "scheduled-commute", spawnfile: "./Spawnfile", clock: { seed: "scheduled", tick: "1m" },
    places: { desk: {}, press: {} }, presence: { mara: "desk", kit: "desk" },
    services: { circle: { mode: "bus", stops } },
    bodies: { "bus:circle": { at: at(at(stops, 0).path, 0).slice(1), size: [2, 1, 1], service: { line: "circle", start: "north" } } },
    routes: { morning: { from: "desk", to: "press", travel_ticks: 1,
      ride: { line: "circle", board: "east", alight: "west", access_ticks: 2, exit_ticks: 2 } } },
    rules: { morning: { when: { event: "clock.sync" }, fire: "once", do: [
      { action: "move", agent: "kit", to: "press", route: "morning", with: ["mara"] },
    ] } },
  });
  project.liveSession = { ticks: 25 };
  project.liveDecisions = [];
  return projectFiles(project);
}

test("a new ride starts only at the observed departure, even when its bus is already waiting", () => {
  const atHome = { id: "mara", place: "home" };
  const boarded = { id: "mara", from: "home", to: "office", route: "work", service: "circle",
    stage: "riding", vehicleId: "town-bus", progress: 0, stageProgress: 0, departedAt: 5, motion: [0, 0] };
  const interpolate = sampler({ tick: 4, loop: 0, agents: [atHome] }, { tick: 5, loop: 0, agents: [boarded] });
  assert.equal(interpolate(.999).agents[0], atHome);
  assert.equal(interpolate(1).agents[0], boarded);
  assert.equal(vehicleDeclarations({ routes: { work: { from: "home", to: "office", mode: "car",
    ride: { line: "shared shuttle", board: "one", alight: "two" } } } }), null);
});

test("one bus persists between rides and the preview follows each physical boarding and alighting", () => {
  const input = sessionInput(serviceFiles()), session = createSession(input);
  const rows = Array.from({ length: input.settings.ticks }, () => session.step());
  for (const { sample, frame } of rows) {
    assert.equal(frame.vehicles?.length, 1);
    // The frame shows the body as the world moves it, plus who stepped off and on at the stop it stands at.
    const { alighting, boarding, dwellSince, ...body } = at(frame.vehicles, 0);
    assert.deepEqual(body, at(sample.bodies, 0));
    if (dwellSince !== undefined) assert.ok((alighting ?? 0) + (boarding ?? 0) > 0 && dwellSince <= sample.tick && body.stop);
    assert.deepEqual(at(frame.vehicles, 0).passengers, frame.agents.filter(a => a.vehicleId === "bus:circle").map(a => a.id));
  }
  const between = (i: number, amount: number) => at(sampler(at(rows, i).frame, rows[i + 1]?.frame)(amount).agents, 0);
  const state = (t: number) => at(at(rows, t).frame.agents, 0);
  assert.equal(state(0).stage, "access");
  assert.equal(between(0, .5).stageProgress, .25);
  assert.equal(between(1, .5).stageProgress, .75);
  assert.equal(state(2).stage, "waiting");
  assert.equal(between(2, .95).vehicleId, undefined);
  assert.equal(state(3).vehicleId, "bus:circle");
  assert.equal(between(8, .95).vehicleId, "bus:circle");
  assert.equal(state(9).stage, "egress");
  assert.equal(between(10, .5).stageProgress, .75);
  assert.equal(state(11).place, "press");
  for (const tick of [0, 12, 24]) {
    const bus = at(at(rows, tick).frame.vehicles, 0);
    assert.equal(bus.stop, "north"); assert.deepEqual(bus.passengers, []); assert.equal(bus.lap, tick / 12);
  }
  assert.deepEqual(createSession(input).step(1).frame.vehicles, at(rows, 0).frame.vehicles);
  assert.equal(frameTransition(at(rows, -1).frame, createSession(input).step(1).frame), null);
  assert.equal(rows.flatMap(row => row.events).filter(event => event.kind === "service.alighted").length, 2);
});

type Verify = (rows: Observation[]) => void;
const agreements: [string, () => ProjectFiles, Verify][] = [
  ["conflicting private cars", crossingFiles, rows => assert.ok(rows.some(row => found(row.vehicles).some(car => car.waiting)))],
  ["a circulating service and its riders", serviceFiles, rows => {
    assert.equal(at(at(rows, -1).vehicles, 0).lap, 2);
    assert.equal(rows.flatMap(row => row.events).filter(e => e.kind === "service.boarded").length, 2);
  }],
];
for (const [name, build, verify] of agreements) test("browser, downloaded and native sessions agree on " + name, {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 40000,
}, async t => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true });
  const files = build(), input = sessionInput(files);
  const rows = await page.evaluate(({ input, source }) => new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const worker = new Worker(url);
    let recording = "";
    worker.onmessage = ({ data }: MessageEvent<{ type: string; chunk?: string; message?: string }>) => {
      if (data.type === "chunk") recording += data.chunk;
      else if (data.type === "complete" || data.type === "error") {
        worker.terminate(); URL.revokeObjectURL(url);
        if (data.type === "error") reject(Error(data.message)); else resolve(recording);
      }
    };
    worker.onerror = event => { worker.terminate(); URL.revokeObjectURL(url); reject(Error(event.message)); };
    worker.postMessage({ type: "record", input });
  }), { input, source: engineSource() });
  const services = (parse(input.world) as { services?: Record<string, { mode?: string }> }).services;
  if (Object.values(services || {}).some(line => line.mode === "bus")) {
    const replay = await page.evaluate(async ({ input, source }) => {
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      const worker = new Worker(url);
      const request = (command: object) => new Promise<{ tick: number; loop: number }>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<{ type: string; frame: { tick: number; loop: number }; message?: string }>) =>
          data.type === "frame" ? resolve(data.frame) : reject(Error(data.message));
        worker.onerror = e => reject(Error(e.message));
        worker.postMessage(command);
      });
      try {
        const first = await request({ type: "open", input });
        let unsolicited = 0;
        worker.onmessage = () => unsolicited++;
        await new Promise(resolve => setTimeout(resolve, 700));
        const next = await request({ type: "step" });
        const restart = await request({ type: "restart" });
        const loop = await request({ type: "loop" });
        return { unsolicited, nextTick: next.tick, first, restart, loop };
      } finally { worker.terminate(); URL.revokeObjectURL(url); }
    }, { input, source: engineSource() });
    assert.equal(replay.unsolicited, 0);
    assert.equal(replay.nextTick, replay.first.tick + 1);
    assert.deepEqual(replay.restart, replay.first);
    assert.deepEqual(replay.loop, { ...replay.first, loop: 1 });
  }
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-driving-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const settings = files["live-session.json"];
  for (const [file, contents] of Object.entries({ ...files, ...liveChecks(typeof settings === "string" ? settings : undefined) })) {
    const dest = path.join(dir, file);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, contents);
  }
  const run = (...args: string[]) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.equal(await readFile(path.join(dir, "session.jsonl"), "utf8"), rows);
  const observations = rows.trim().split("\n").map(line => JSON.parse(line) as Observation);
  verify(observations);
  if (process.env.NOOPOLIS_LIVE_SPAWNFILE && process.env.NOOPOLIS_LIVE_SIMFILE) {
    await run(process.env.NOOPOLIS_LIVE_SPAWNFILE, "compile", ".", "--out", "cast");
    await run(process.env.NOOPOLIS_LIVE_SIMFILE, "run", input.settings.world, "--local", "--ticks", String(input.settings.ticks),
      "--run-id", "noopolis-live", "--acts", "session-acts.json", "--spawnfile-report", "cast/spawnfile-report.json", "--out", "native");
    const native = JSON.parse(await readFile(path.join(dir, "native", "telemetry.json"), "utf8")) as { samples: unknown };
    assert.deepEqual(native.samples, observations.map(row => row.sample));
    const nativeLedger = (await readFile(path.join(dir, "native", "ledger.jsonl"), "utf8")).trim().split("\n").map(row => JSON.parse(row) as SimEvent);
    assert.deepEqual(nativeLedger.filter(e => e.kind.startsWith("service.")), observations.flatMap(row => row.events.filter(e => e.kind.startsWith("service."))));
  }
});
