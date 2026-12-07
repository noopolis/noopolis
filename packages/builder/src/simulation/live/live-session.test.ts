import { test, afterAll } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parse, stringify } from "yaml";
import { amsterdamGrid, amsterdamJordaan, blankProject, registryWorld } from "../catalog/index.ts";
import { projectFiles, liveChecks } from "../export/index.ts";
import { sessionInput } from "./live-input.ts";
import { configureWeather } from "../world/index.ts";
import { frameTransition } from "./live-motion.ts";
import { validateSociety } from "@noopolis/model";
import type { Person, Society, Trip } from "@noopolis/model";
import { openLiveSession, type LiveSession, type LiveStep } from "./live-runtime.ts";
import type { BrowserOrganization, FrameAgent, LiveFrame, SessionInput } from "./live-types.ts";

interface RoomReader { read(agent: string, room: { network: string; room: string }): { messages: { from: string }[] } }
interface EngineSession extends Omit<LiveSession, "organization"> { organization: (BrowserOrganization & RoomReader) | null }
interface Engine { createSession(input: SessionInput): EngineSession }
interface TestWorld {
  clock: { seed?: string };
  routes: Record<string, { from?: string; to?: string; travel_ticks?: number; mode?: string }>;
  variables: Record<string, { scope?: string; fed_by?: string }>;
  rules: Record<string, { do: { route?: string; with?: string[] }[] }>;
  groups?: Record<string, { members: string[]; leader?: string }>;
  places: Record<string, unknown>;
  spawnfile?: string;
}

function at<T>(items: readonly T[], index: number): T {
  const item = items.at(index);
  assert.ok(item !== undefined, "nothing at " + index);
  return item;
}
function found<T>(item: T | undefined): T {
  assert.ok(item !== undefined, "not found");
  return item;
}
const simfile = (project: Society): TestWorld => parse(String(project.worldFiles?.Simfile)) as TestWorld;
function setSimfile(project: Society, world: TestWorld): void {
  found(project.worldFiles).Simfile = stringify(world);
}

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-live-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
const checked = liveChecks('{"ticks":30,"world":"Simfile"}');
const engineFile = found(checked["preview/engine.mjs"]);
assert.equal(createHash("sha256").update(engineFile).digest("hex"), (JSON.parse(found(checked["preview/engine-versions.json"])) as { sha256: string }).sha256);
await writeFile(moduleFile, engineFile);
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;
function run(p: Society): { ticks: LiveStep[]; session: EngineSession } {
  const input = sessionInput(projectFiles(p)), session = createSession(input);
  return { ticks: Array.from({ length: input.settings.ticks }, () => session.step()), session };
}
const agent = (frame: LiveFrame, id: string): FrameAgent => found(frame.agents.find(a => a.id === id));

test("the exported newsroom uses the same cast, weather, room transport and place-bound press on every loop", () => {
  const project = validateSociety(registryWorld("organization/press-shift"));
  const { ticks, session } = run(project);
  assert.deepEqual(ticks, run(project).ticks);
  const crossing = agent(at(ticks, 4).frame, "kit");
  assert.deepEqual([crossing.from, crossing.to, crossing.progress], ["desk", "press", 0.5]);
  assert.ok(Number(crossing.trail?.length) > 1, "the press operator crosses on the native footway");
  assert.deepEqual(at(ticks, 6).sample.occupancy.press, ["kit"]);
  assert.equal(at(ticks, 8).sample.variables.printed, 1);
  assert.deepEqual(session.organization?.read("kit", { network: "daily", room: "newsroom" }).messages.map(m => m.from), ["mara", "kit", "mara"]);
  assert.equal(at(ticks, 11).frame.weather?.wet, 1);
  const fourteenth = found(at(ticks, 14).frame.weather);
  assert.ok(fourteenth.rain < 0.05 && fourteenth.wet > 0.6);
  assert.equal(at(ticks, 23).frame.weather?.wet, 0);
  const edit = simfile(project);
  found(edit.routes.crossing).travel_ticks = 11;
  setSimfile(project, edit);
  const late = run(project).ticks;
  assert.deepEqual(at(late, 13).sample.occupancy.press, ["kit"]);
  assert.equal(at(late, -1).sample.variables.printed, 0);
  project.liveDecisions = found(project.liveDecisions).filter(d => d.id !== "leave-desk");
  assert.equal(at(run(project).ticks, -1).sample.variables.printed, 0);
});

test("probability endpoints and seed changes affect native draws and preserve replay", () => {
  const project: Society = registryWorld("organization/press-shift");
  configureWeather(project, { mode: "weighted", chance: 0, interval: 2 });
  project.liveSession = { ...project.liveSession, mode: "weighted", chance: 0 };
  const dry = run(project).ticks;
  assert.ok(dry.every(t => t.frame.weather?.rain === 0 && t.messages.length === 0 && t.frame.agents.every(a => a.place === "desk")));
  configureWeather(project, { mode: "weighted", chance: 100, interval: 2 });
  project.liveSession.chance = 100;
  assert.ok(run(project).ticks.every(t => Number(t.frame.weather?.rain) > 0.7));
  configureWeather(project, { mode: "weighted", chance: 50, interval: 2 });
  project.liveSession.chance = 55;
  const mixed = run(project).ticks;
  assert.deepEqual(mixed, run(project).ticks);
  const world = simfile(project);
  world.clock.seed = "another-edition";
  setSimfile(project, world);
  assert.notDeepEqual(mixed.map(t => t.frame.weather?.rain), run(project).ticks.map(t => t.frame.weather?.rain));
  configureWeather(project, null);
  const clear = run(project).ticks;
  assert.equal(at(clear, 3).frame.weather, undefined);
  assert.deepEqual(at(clear, 9).messages, []);
  const settings = projectFiles(project)["live-session.json"];
  assert.equal(liveChecks(typeof settings === "string" ? settings : undefined)["preview/weather.mcp.cjs"], undefined);
});

test("agent decisions see only public readings and messages in their room", () => {
  const project: Society = registryWorld("organization/press-shift"), world = simfile(project);
  found(world.variables.weather_rain).scope = "agent:kit";
  setSimfile(project, world);
  project.liveDecisions = found(project.liveDecisions).filter(d => d.id !== "editor-brief");
  const { ticks } = run(project);
  assert.ok(Number(at(ticks, 8).sample.variables.weather_rain) > 0.5);
  assert.deepEqual(at(ticks, 1).messages, []);
  assert.deepEqual(at(ticks, 9).messages, []);
});

test("an empty world can play and export weather before it has a cast", () => {
  const project: Society = blankProject("Rain garden");
  configureWeather(project, { mode: "scripted", pattern: ["rain"], interval: 1 });
  const files = projectFiles(project), { ticks, session } = run(project);
  assert.equal((parse(String(files.Simfile)) as TestWorld).spawnfile, undefined);
  assert.equal(files.Spawnfile, undefined);
  assert.equal(session.organization, null);
  assert.ok(Number(at(ticks, -1).frame.weather?.wet) > 0.9);
  assert.deepEqual(at(ticks, 0).frame.agents, []);
});

test("a household shares its real members with the workplace and the authored commute keeps its duration", () => {
  const town: Society = amsterdamGrid(1);
  const input = sessionInput(projectFiles(town)), session = createSession(input);
  assert.equal(input.settings.world, "preview/Simfile");
  const actor = at(town.people, 0), target = actor.teamIds[1];
  const world = parse(input.world) as TestWorld;
  const duration = found(Object.values(world.routes).find(r => r.from === actor.teamIds[0] && r.to === target && r.mode === "walk")).travel_ticks;
  let departure: number | undefined, arrival: number | undefined;
  for (let i = 0; i < 60; i++) {
    const { frame } = session.step();
    const a = agent(frame, actor.id);
    if (a.from && departure === undefined) departure = i;
    if (a.place === target && arrival === undefined) arrival = i;
    assert.equal(frame.agents.filter(a => a.id === actor.id).length, 1);
  }
  assert.equal(found(arrival) - found(departure), duration);
  assert.equal(input.settings.warnings.length, 0);
});

test("motion interpolates confirmed transit and never interpolates between loops", () => {
  const frame = (tick: number, agent: Partial<FrameAgent>, loop = 0): LiveFrame => ({ tick, loop, agents: [{ id: "a", ...agent }] });
  const midway = frame(2, { from: "home", to: "work", progress: 0.5 });
  const arrival = frame(3, { place: "work" });
  assert.equal(found(frameTransition(midway, arrival) ?? undefined)(0.5).agents[0]?.progress, 0.75);
  assert.equal(found(frameTransition(midway, arrival) ?? undefined)(1), arrival);
  assert.equal(frameTransition(arrival, frame(0, { place: "home" }, 1)), null);
});

test("a school carpool, a connecting bus and a park visit follow the selected native routes", () => {
  const town: Society = amsterdamJordaan({ districts: ["jordaan"], households: 1, layout: "city" });
  const parent = found(town.people.find((p) => p.householdRole === "adult" && p.teamIds[1] !== "jordaan-school"));
  const child = found(town.people.find((p) => p.householdRole === "child"));
  const home = at(parent.teamIds, 0), office = at(parent.teamIds, 1), school = at(child.teamIds, 1);
  const park = "riverside-park";
  town.outdoorPlaces = [{ id: park, name: "Riverside Park", kind: "park", district: "jordaan" }];
  const trip = (id: string, from: string, to: string, departure: string, minutes: number, mode: string, party?: string): Trip =>
    ({ id, from, to, departure, minutes, mode, channels: [], ...(party ? { party } : {}) });
  const schoolRun = trip("school", home, school, "07:30", 10, "Car", "school run");
  const commute = trip("bus", school, office, "07:31", 15, "Bus");
  for (const p of town.people) p.trips = [];
  parent.trips = [schoolRun, commute, trip("lunch", office, "Riverside Park", "07:35", 5, "Walk"), trip("back", park, office, "07:38", 5, "Walk")];
  child.trips = [{ ...schoolRun }];
  const neighbour: Person = { ...parent, id: "neighbour", name: "Neighbour", trips: [
    trip("car", home, school, "07:30", 10, "Car"), commute,
  ] };
  town.people.push(neighbour);
  town.liveSession = { ticks: 150 };
  const files = projectFiles(town), input = sessionInput(files), native = parse(input.world) as TestWorld;
  assert.equal(input.settings.unmapped, undefined);
  assert.deepEqual(native.places[park], { label: "Riverside Park", kind: "square" });
  const { ticks } = run(town);
  const rider = (index: number, person: Person) => agent(at(ticks, index).frame, person.id);
  const first = ticks.findIndex(t => t.sample.transit.some(p => p.agent === parent.id && p.mode === "car"));
  const car = rider(first, parent);
  assert.equal(car.departedAt, rider(first, child).departedAt);
  assert.equal(car.route, rider(first, child).route);
  assert.equal(car.vehicleId, rider(first, child).vehicleId);
  assert.notEqual(rider(first, neighbour).vehicleId, car.vehicleId);
  const partyGroup = found(Object.values(native.groups ?? {}).find((group) => group.members.includes(parent.id) && group.members.includes(child.id)));
  assert.equal(partyGroup.leader ?? partyGroup.members[0], parent.id, "the adult leads the shared departure");
  const shared = found(Object.entries(native.rules).find(([, rule]) => rule.do[0]?.route === car.route));
  assert.equal(shared[1].do[0]?.with, undefined, "shared departure uses Simfile groups instead of legacy with");
  assert.equal(native.variables[shared[0]]?.fed_by, parent.id, "the adult owns the shared departure");
  const arrival = (person: Person, place: string) => ticks.findIndex((row, i) => i > 0 && row.events.some(e =>
    e.kind === "presence.arrived" && e.actor === person.id && e.target === place));
  const reachedSchool = arrival(parent, school), toPark = arrival(parent, park);
  assert.ok(reachedSchool > first && reachedSchool < 20 && arrival(child, school) >= first && arrival(neighbour, school) > first);
  assert.ok(ticks.slice(reachedSchool + 1).every(row => found(row.sample.occupancy[school]).includes(child.id)));
  const trips = ticks.flatMap(row => row.events).filter(e => e.kind === "service.boarded");
  const boarded = (person: Person) => trips.find(e => e.actor === person.id);
  assert.ok(boarded(parent) && boarded(neighbour));
  assert.equal(boarded(parent)?.target, boarded(neighbour)?.target, "both commuters use the same physical bus");
  assert.ok(ticks.some(row => row.sample.transit.some(p =>
    (p.agent === parent.id || p.agent === neighbour.id) && p.stage === "waiting")));
  assert.ok(arrival(parent, office) > reachedSchool && arrival(neighbour, office) > reachedSchool);
  assert.ok(toPark > arrival(parent, office));
  assert.equal(rider(ticks.length - 1, parent).place, office);

  const approaching: FrameAgent[] = [];
  for (let i = first; i < reachedSchool; i++) {
    const blend = found(frameTransition(at(ticks, i).frame, at(ticks, i + 1).frame) ?? undefined);
    for (let j = 1; j < 16; j++) {
      const actor = agent(blend(j / 16), parent.id);
      if (actor.footStage === "egress" && actor.at && Number(actor.footProgress) > 0 && Number(actor.footProgress) < 1)
        approaching.push(actor);
    }
  }
  assert.ok(approaching.length > 1);
  assert.ok(approaching.every(a => a.route === car.route && a.driver === parent.id && a.vehicleId === car.vehicleId));
  assert.notDeepEqual(at(approaching, 0).at, at(approaching, -1).at);
  assert.deepEqual(ticks, run(town).ticks);
  town.liveSession = { ...town.liveSession, mode: "weighted", chance: 50 };
  const weighted = run(town).ticks;
  for (let i = 0; i < 4; i++) {
    const party = at(weighted, i).frame.agents.filter(a => a.id === parent.id || a.id === child.id);
    assert.equal(party[0]?.place, party[1]?.place);
    assert.equal(party[0]?.route, party[1]?.route);
  }
});

test("a supplied Simfile controls transport and background traffic even without moving commuters", () => {
  const project: Society = registryWorld("organization/press-shift");
  const world = simfile(project);
  found(world.routes.crossing).mode = "bicycle";
  setSimfile(project, world);
  found(project.liveSession).streetTraffic = true;
  const { ticks } = run(project);
  assert.equal(agent(at(ticks, 4).frame, "kit").route, "crossing");
  assert.equal(agent(at(ticks, 4).frame, "kit").mode, "bicycle");
  assert.equal(at(ticks, 0).frame.trafficDistance, at(ticks, 0).sample.variables.street_traffic_distance);
  const start = { ...at(ticks, 0).frame, weather: undefined }, next = { ...at(ticks, 1).frame, weather: undefined };
  assert.ok(Number(next.trafficDistance) > Number(start.trafficDistance));
  assert.equal(found(frameTransition(start, next) ?? undefined)(0.5).trafficDistance, (Number(start.trafficDistance) + Number(next.trafficDistance)) / 2);
  assert.equal(frameTransition(start, { ...next, trafficDistance: start.trafficDistance }), null,
    "a held street odometer sleeps between ticks");
});

test("an edited school run cannot take a child home without the adult at school", () => {
  const town: Society = amsterdamJordaan({ districts: ["jordaan"], households: 1, layout: "city" });
  const adult = found(town.people.find((p) => p.householdRole === "adult" && p.teamIds[1] !== "jordaan-school"));
  const child = found(town.people.find((p) => p.householdRole === "child"));
  const home = at(adult.teamIds, 0), office = at(adult.teamIds, 1), school = at(child.teamIds, 1);
  const park = "detour";
  town.outdoorPlaces = [{ id: park, name: "Detour Park", kind: "park", district: "jordaan" }];
  const trip = (id: string, from: string, to: string, departure: string): Trip => ({ id, from, to, departure, mode: "Walk", minutes: 5, channels: [] });
  const pickup = { ...trip("pickup", school, home, "08:00"), mode: "Car", party: "school run" };
  for (const p of town.people) p.trips = [];
  adult.trips = [trip("work", home, office, "07:30"), trip("missed", park, school, "07:50"), pickup];
  child.trips = [pickup];
  town.liveSession = { ticks: 13 };
  const input = sessionInput(projectFiles(town));
  assert.deepEqual((parse(input.world) as TestWorld).places[park], { label: "Detour Park", kind: "square" });
  const { ticks } = run(town);
  assert.ok(ticks.every(t => found(t.sample.occupancy[school]).includes(child.id)));
  assert.deepEqual(at(ticks, -1).sample.occupancy[office], [adult.id]);
  assert.equal(ticks.some(t => t.sample.transit.some(a => a.mode === "car")), false);
});


test("a night-shift worker starts at home when the return journey falls after midnight", () => {
  const town: Society = amsterdamGrid(1), worker = at(town.people, 0);
  const home = at(worker.teamIds, 0), work = at(worker.teamIds, 1);
  town.liveSession = { startMinute: 19 * 60 + 29.75, ticks: 24 };
  worker.trips = [
    { id: "homeward", from: work, to: home, departure: "06:00", minutes: 10, mode: "Walk", channels: [] },
    { id: "night-shift", from: home, to: work, departure: "19:30", minutes: 10, mode: "Walk", channels: [] },
  ];
  const session = createSession(sessionInput(projectFiles(town)));
  const frames = Array.from({ length: 24 }, () => session.step().frame);
  const poses = frames.map(f => agent(f, worker.id));
  assert.equal(at(poses, 0).place,home);
  assert.equal(at(frames, 2).daylight?.phase,"night");
  assert.ok(poses.some(a => a.from === home && a.to === work));
  assert.equal(at(poses, -1).place,work);
});

test("idle close-ups interpolate the observed clock while a still overview stays asleep", () => {
  const before: LiveFrame = { tick: 3, loop: 0, agents: [{ id: "reporter", place: "office" }] };
  const after = { ...before, tick: 4 };
  assert.equal(frameTransition(before, after), null);
  const sample = found(frameTransition(before, after, true) ?? undefined);
  assert.deepEqual(sample(.25), { ...before, renderTick: 3.25 });
  assert.equal(sample(.75).agents, before.agents);
  assert.equal(sample(1), after);
  assert.equal(frameTransition(before, { ...after, loop: 1 }, true), null);
});

test("the bundled browser engine runs Simfile 0.2 actors and access sets and refuses agent actors without a cast", () => {
  const project: Society = registryWorld("organization/press-shift");
  found(project.worldFiles).Simfile = stringify({
    simfile_version: "0.2",
    name: "press-access",
    spawnfile: "./Spawnfile",
    clock: { seed: "press-02", tick: "15s" },
    places: { desk: { label: "Copy desk" }, press: { label: "Print works" } },
    presence: { mara: "desk", kit: "desk" },
    access: { floor: { senses: ["sense:here"], affordances: ["affordance:go"] } },
    actors: {
      kit: { policy: "agent", access: "floor", entity: "entity:kit", senses: ["sense:press-lamp"] },
      mara: { policy: "agent", entity: "entity:mara", senses: ["sense:edition-board"] },
    },
    world: { id: "newsroom" },
  });
  project.liveDecisions = [];
  project.liveSession = { ticks: 3 };
  const { ticks } = run(project);
  assert.equal(ticks.length, 3);
  assert.deepEqual(at(ticks, 0).sample.occupancy.desk?.sort(), ["kit", "mara"]);

  const empty = blankProject("Seated mind");
  empty.worldFiles = {
    Simfile: stringify({
      simfile_version: "0.2",
      name: "seated-mind",
      clock: { seed: "mind", tick: "1s" },
      world: { id: "forum" },
      actors: { dial: { policy: "agent", entity: "entity:dial", senses: ["sense:stop-board"] } },
    }),
  };
  assert.throws(() => projectFiles(empty), /Add the agents named in this simulation/);
});

test("service transit trips keep their transit mode instead of being overwritten by a walk movement profile", () => {
  const input: SessionInput = {
    world: stringify({
      simfile_version: "0.2",
      name: "paris-transit-mode",
      world: { id: "paris-transit-mode" },
      clock: { seed: "1", tick: "5s", sim_per_tick: "5s" },
      places: { "champ-de-mars": { label: "Champ de Mars" }, "home-blanchard": { label: "Blanchard household" } },
      presence: { "jacques-blanchard": "champ-de-mars" },
    }),
    manifests: {},
    seed: "1",
    organizationRoot: "",
    publicVariables: [],
    places: { "champ-de-mars": { label: "Champ de Mars" }, "home-blanchard": { label: "Blanchard household" } },
    minutesPerTick: 5 / 60,
    cohortIds: ["day-commuters-planner", "curb-errands"],
    settings: { version: 1, warnings: [], world: "Simfile", ticks: 2, worldOnly: true, startMinute: 480 },
  };
  const session = openLiveSession(input, {
    createBrowserWorld: () => ({
      tick: 0, done: false, warnings: [], scheduleNavigation: () => [], finish: () => [],
      step: () => ({
        tick: 1, sim_time: 5, events: [], actResults: [],
        sample: {
          tick: 1, sim_time: 5, variables: {}, occupancy: {},
          transit: [
            {
              agent: "day-commuters-planner.127", from: "champ-de-mars", to: "home-blanchard", route: "c80",
              mode: "bus", profile: "walk", service: "bus-line/society-paris", board: "bus/champs-elysees-eiffel",
              alight: "bus/ile-de-la-cite", stage: "access", stageProgress: 0, ticksRemaining: 100, progress: 0,
            },
            {
              agent: "curb-errands.1", from: "champ-de-mars", to: "home-blanchard",
              mode: "walk", profile: "car", ticksRemaining: 50, progress: 0.2,
            },
          ],
        },
      }),
    }),
    createBrowserOrganization: () => { throw Error("unused"); },
  });
  const step = session.step();
  const busRider = step.frame.agents.find((a) => a.id === "day-commuters-planner.127");
  assert.equal(busRider?.mode, "bus");
  const driver = step.frame.agents.find((a) => a.id === "curb-errands.1");
  assert.equal(driver?.mode, "car");
});
