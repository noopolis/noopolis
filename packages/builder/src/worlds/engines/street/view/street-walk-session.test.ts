import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { amsterdamGrid, amsterdamJordaan } from "../../../../simulation/catalog/index.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import type { FrameAgent, FrameVehicle, LiveFrame, LiveSession, SessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

// The parts of the world file these tests read: its walking links and each route's walk.
interface WorldFile {
  navigation: { links: [string, string, string | undefined][] };
  routes: Record<string, { from: string; to: string; walk: { via: [string, string][] } }>;
}
function at<T>(items: readonly (T | undefined)[], index: number): T {
  const item = items.at(index);
  assert.ok(item !== undefined, "nothing at " + index);
  return item;
}

function walkSections(input: SessionInput, from: string, to: string): string[] {
  const { navigation, routes }: WorldFile = parse(input.world);
  const route = Object.values(routes).find(r => r.from === from && r.to === to);
  assert.ok(route, `route ${from} -> ${to} exists`);
  const { via } = route.walk;
  const sections = new Map(navigation.links.map(([a, b, section]) => [a + "/" + b, section]));
  return via.slice(1).map(([, b], i) => sections.get(at(via, i)[1] + "/" + b)).filter((s): s is string => !!s);
}

function homeEntrance(input: SessionInput, from: string, to: string): string {
  const door = walkSections(input, from, to).find(s => s.startsWith("walk/entrance/"));
  assert.ok(door, "the walk passes through the street entrance of the family home");
  return door;
}

function morning(input: SessionInput, section: string | null, reopen: number | null, ticks: number): LiveFrame[] {
  const run = createSession(input), frames: LiveFrame[] = [];
  if (section) run.scheduleNavigation([{ tick: 0, section, closed: true }]);
  for (let tick = 0; tick < ticks; tick++) {
    if (section && tick === reopen) run.scheduleNavigation([{ tick, section, closed: false }]);
    frames.push(run.step().frame);
  }
  return frames;
}

const agentOf = (frame: LiveFrame, id: string): FrameAgent => {
  const agent = frame.agents.find(a => a.id === id);
  assert.ok(agent, "no agent " + id);
  return agent;
};
const carOf = (frame: LiveFrame, id: string): FrameVehicle => {
  const car = frame.vehicles?.find(v => v.id === id);
  assert.ok(car, "no vehicle " + id);
  return car;
};
const pose = (body: { at?: number[] | undefined }): number[] => {
  assert.ok(body.at, "the body has no pose");
  return body.at;
};

test("a school run can detour around a blocked sidewalk and waits for its only closed door", () => {
  const project = amsterdamJordaan({ layout: "metropolis" });
  const keepHomes = new Set(["home-van-dijk"]);
  project.people = project.people.filter(p => keepHomes.has(p.teamIds[0] ?? ""));
  const keptTeams = new Set(["negen-straatjes", "home-van-dijk", "prinsengracht-school", "herengracht-bank"]);
  project.teams = project.teams.filter(t => keptTeams.has(t.id));
  for (const t of project.teams) if (t.networks?.[0]?.rooms) t.networks[0].rooms = t.networks[0].rooms.filter(r => r.id !== undefined && keptTeams.has(r.id));
  project.relations = project.relations.filter(r => project.people.some(p => p.id === r.from) && project.people.some(p => p.id === r.to));
  for (const person of project.people) {
    person.trips = [];
    if (person.id === "maarten-van-dijk" || person.id === "femke-van-dijk") {
      person.trips = [{ id: "escort", from: "home-van-dijk", to: "prinsengracht-school", departure: "08:00", minutes: 10, mode: "Walk", party: "escort", channels: [] }];
    }
  }
  project.liveSession = { ...project.liveSession, startMinute: 479.75 };
  const input = sessionInput(projectFiles(project));
  const open = morning(input, null, null, 32);
  const sidewalks = [...new Set(walkSections(input, "home-van-dijk", "prinsengracht-school").filter(s => s.startsWith("walk/sidewalk/")))];
  const sidewalk = sidewalks[Math.floor(sidewalks.length / 2)];
  assert.ok(sidewalk, "the school run uses a mid-route sidewalk section");
  const detour = morning(input, sidewalk, null, 32);
  const stopped = morning(input, homeEntrance(input, "home-van-dijk", "prinsengracht-school"), 6, 32);
  for (const id of ["maarten-van-dijk", "femke-van-dijk"]) {
    const direct = open.map(frame => agentOf(frame, id)), alternate = detour.map(frame => agentOf(frame, id)), waiting = stopped.map(frame => agentOf(frame, id));
    const firstArrival = (route: FrameAgent[]): number => route.findIndex(a => a.place === "prinsengracht-school" || a.from === "prinsengracht-school");
    assert.ok(firstArrival(direct) >= 0);
    assert.ok(alternate.some(frame => frame.navigation === "detour"));
    assert.ok(alternate.some((frame, tick) => {
      const a = frame.at, b = direct[tick]?.at;
      return a && b && Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0)) > 6;
    }));
    assert.ok(firstArrival(alternate) >= firstArrival(direct));
    const firstBlocked = waiting.findIndex(frame => frame.navigation === "blocked");
    assert.ok(firstBlocked >= 0 && firstBlocked < 6);
    for (const frame of waiting.slice(firstBlocked, 6)) {
      assert.equal(frame.navigation, "blocked");
      assert.deepEqual(frame.at, at(waiting, firstBlocked).at);
    }
    assert.ok(firstArrival(waiting) > 6 && firstArrival(waiting) > firstArrival(direct));
  }
});

test("a closed entrance delays the bus rider and holds the driver's physical car in its home bay until the walk reopens", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  delete project.liveSession?.publicTransport; // A saved city with the original one-tick bus stop.
  for (const person of project.people) person.trips = [];
  const walker = project.people.find(p => p.id === "pieter-de-vries")!;
  const driverPerson = project.people.find(p => p.id === "marco-bakker")!;
  const riderPerson = project.people.find(p => p.id === "wim-jansen")!;
  walker.trips = [{ id: "walk", from: "home-de-vries", to: "zeedijk-press", departure: "08:00", minutes: 10, mode: "Walk", channels: [] }];
  driverPerson.trips = [{ id: "drive", from: "home-bakker", to: "zeedijk-press", departure: "08:00", minutes: 10, mode: "Car", channels: [] }];
  riderPerson.trips = [{ id: "bus", from: "home-jansen", to: "zeedijk-press", departure: "08:00", minutes: 20, mode: "Bus", channels: [] }];
  project.liveSession = { ...project.liveSession, startMinute: 479.75 };
  const input = sessionInput(projectFiles(project));
  const closed = morning(input, homeEntrance(input, "home-de-vries", "zeedijk-press"), 7, 48);
  const cars = closed.map(frame => carOf(frame, "car:marco-bakker"));
  const rider = closed.map(frame => agentOf(frame, "wim-jansen"));
  const driver = closed.map(frame => agentOf(frame, "marco-bakker"));
  const blockedTick = driver.findIndex(frame => frame.navigation === "blocked");
  assert.ok(blockedTick >= 0 && blockedTick < 7);
  for (let tick = blockedTick; tick < 7; tick++) {
    assert.equal(at(driver, tick).footStage, "access");
    assert.equal(at(driver, tick).navigation, "blocked");
    assert.deepEqual(at(cars, tick).at, at(cars, 0).at);
    assert.equal(at(rider, tick).stage, "access");
    assert.equal(at(rider, tick).navigation, "blocked");
  }
  assert.deepEqual(at(closed, 5).vehicles?.find(v => v.mode === "bus")?.passengers, []);
  const start = pose(at(cars, 0));
  const drove = cars.findIndex(car => pose(car).some((n, i) => n !== start[i]));
  const boarded = rider.findIndex(a => a.stage === "riding");
  assert.ok(drove >= 7 && boarded >= 7);
  assert.equal(cars.at(-1)?.place, "zeedijk-press");
  assert.equal(driver.at(-1)?.place, "zeedijk-press");
  assert.equal(rider.at(-1)?.place, "zeedijk-press");
});
