import assert from "node:assert/strict";
import { test } from "vitest";
import { parseWorldSource } from "@noopolis/model";
import { gridSociety } from "../../../../simulation/catalog/index.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import type { FrameVehicle, LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { verifyClearance } from "../../../../../scripts/verify-clearance.mjs";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { HUB_STOP, plottedLandGrounded } from "./street-transit-hub.ts";
import { transitSize } from "./street-transit-fleet.ts";

interface StepResult {
  frame: LiveFrame;
  sample: Parameters<typeof verifyClearance>[0];
  events: { kind: string; payload?: { stop?: string } }[];
}
interface Engine {
  createSession(input: SessionInput): { step(): StepResult };
}
interface BusVehicle extends FrameVehicle {
  outOfService?: boolean;
}
interface WorldService {
  mode?: string;
  terminal?: string;
  hours?: { depot?: string };
  stops: { id: string; path: number[][] }[];
}
interface WorldBody {
  service?: { line?: string };
  stall?: number[];
}
interface WorldData {
  services: Record<string, WorldService>;
  bodies: Record<string, WorldBody>;
}

const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

const angle = (a: number, b: number) => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
};
function corners([x = 0, , z = 0, h = 0]: number[], [length = 0, width = 0]: number[]): [number, number][] {
  const c = Math.cos(h), s = Math.sin(h);
  return ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([a, b]) => [
    x + (a * length / 2) * c - (b * width / 2) * s,
    z + (a * length / 2) * s + (b * width / 2) * c,
  ]);
}
function overlap(A: [number, number][], B: [number, number][]): boolean {
  for (const poly of [A, B]) for (let i = 0; i < 4; i++) {
    const [x1, z1] = poly[i]!, [x2, z2] = poly[(i + 1) % 4]!, nx = z2 - z1, nz = x1 - x2;
    const pa = A.map(([x, z]) => x * nx + z * nz), pb = B.map(([x, z]) => x * nx + z * nz);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}

test("every bus can move straight between the bay and its own stall without touching another parked bus", () => {
  for (const [scene, project] of [[metropolisScene, gridSociety(12, { layout: "metropolis" })], [neighborhoodScene, gridSociety(12)]] as const) {
    const city = scene(project), hub = city.hub!;
    assert.ok(hub, "the scene installs a transit hub");
    const size = transitSize("bus", hub.scale);
    assert.ok(hub.stalls.length >= 4, "the terminal parks a working fleet");
    for (const stall of hub.stalls) {
      assert.ok(stall[0] < hub.x - hub.roadHalf, "stalls stand on the apron, clear of the driveway");
      assert.ok(stall[0] - size[0]! / 2 > city.bounds[0], "the widened ground holds every stall");
    }
    for (const [k, stall] of hub.stalls.entries()) for (const [j, other] of hub.stalls.entries()) {
      if (j === k) continue;
      for (let i = 0; i <= 48; i++) {
        const t = i / 48, pose = hub.bay.map((v, n) => n === 3 ? v + angle(v, stall[3]) * t : v + (stall[n]! - v) * t);
        assert.equal(overlap(corners(pose, size), corners(other, size)), false, "stall " + k + " sweeps through stall " + j);
      }
    }
  }
});

test("the terminal joins the bus circuit as a one-way loop, and its driveway keeps the city's street names", () => {
  const project = gridSociety(12, { layout: "metropolis" }), city = metropolisScene(project), input = sessionInput(projectFiles(project)), world = parseWorldSource(input.world, input.worldFiles) as unknown as WorldData;
  const roads = city.streetPaths.roads.map(r => r.id).filter(id => !id.startsWith("walk/"));
  assert.deepEqual(roads.filter(id => id.startsWith("terminal/")), ["terminal/1", "terminal/2", "terminal/3"]);
  const plain = metropolisScene({ ...project, liveSession: { ...project.liveSession, publicTransport: { rail: { mode: "train" } } } });
  assert.deepEqual(roads.filter(id => !id.startsWith("terminal/")), plain.streetPaths.roads.map(r => r.id).filter(id => !id.startsWith("walk/")));
  const line = Object.values(world.services).find(s => s.mode === "bus")!;
  assert.equal(line.stops[0]!.id, HUB_STOP);
  assert.equal(line.terminal, HUB_STOP);
  assert.equal(line.hours?.depot, HUB_STOP);
  // The bay faces north on the east lane, so every bus enters from the south and leaves north.
  const arrive = line.stops.at(-1)!.path, leave = line.stops[0]!.path, bay = city.hub!.bay;
  assert.ok(arrive.at(-2)![3]! > bay[2], "a bus reaches the bay from the south");
  assert.ok(leave[1]![3]! < bay[2], "and pulls away to the north");
  for (const body of Object.values(world.bodies).filter(b => b.service?.line?.startsWith("bus")))
    assert.ok(city.hub!.stalls.some(stall => stall.every((v, i) => Math.abs(v - body.stall![i]!) < 1e-6)));
});

test("outside service hours every bus parks in its own stall, and riders use the terminal bay", () => {
  const near = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) < 0.05;

  // Outside service hours (23:30), every bus sits parked in its own depot stall.
  const night = gridSociety(12, { layout: "metropolis" });
  night.liveSession = { ...night.liveSession, startMinute: 23 * 60 + 30 };
  const nightInput = sessionInput(projectFiles(night)), nightWorld = parseWorldSource(nightInput.world, nightInput.worldFiles) as unknown as WorldData;
  const nightBuses = Object.entries(nightWorld.bodies).filter(([, b]) => b.service?.line?.startsWith("bus"));
  assert.ok(nightBuses.length >= 2, "the fleet has depot buses");
  const nightRun = createSession(nightInput);
  let parkedAll = 0;
  for (let tick = 0; tick < 12; tick++) {
    const { frame, sample } = nightRun.step();
    verifyClearance(sample, nightInput.bodySizes as Parameters<typeof verifyClearance>[1]);
    const fleet = (frame.vehicles || []).filter(v => v.mode === "bus") as BusVehicle[];
    if (fleet.every(v => v.outOfService) && nightBuses.every(([id, b]) => near(fleet.find(v => v.id === id)!.at!, b.stall!))) parkedAll++;
  }
  assert.equal(parkedAll, 12, "the whole fleet sits in its stalls outside service hours");

  // During the 18:00 evening commute, riders board and alight in the terminal bay.
  const day = gridSociety(20, { layout: "metropolis" });
  day.liveSession = { ...day.liveSession, startMinute: 18 * 60 - 1 };
  const dayScene = metropolisScene(day);
  const router = dayScene.streetRouter!;
  const teamIds = new Set(day.teams.map((t) => t.id));
  const places = [...dayScene.places.keys()];
  const boardPair = places.flatMap((a) => places.map((b) => [a, b] as const)).find(([a, b]) => {
    const out = a !== b && teamIds.has(a) ? router.busJourney(a, b) : null;
    return out?.board.id === HUB_STOP && out.alight.id !== HUB_STOP;
  })!;
  const alightPair = places.flatMap((a) => places.map((b) => [a, b] as const)).find(([a, b]) => {
    const back = a !== b && teamIds.has(b) ? router.busJourney(a, b) : null;
    return back?.board.id !== HUB_STOP && back?.alight.id === HUB_STOP;
  })!;
  const [boardFrom, boardTo] = boardPair;
  const [alightFrom, alightTo] = alightPair;
  for (const person of day.people) person.trips = [];
  const boarder = day.people.find((p) => p.teamIds.includes(boardFrom)) ?? day.people[0]!;
  const alighter = day.people.find((p) => p.id !== boarder.id && p.teamIds.includes(alightTo)) ?? day.people[1]!;
  boarder.teamIds = [boardFrom, teamIds.has(boardTo) ? boardTo : boarder.teamIds[1]!];
  alighter.teamIds = [alightTo, alighter.teamIds[1] ?? boardFrom];
  boarder.trips = [{ id: "board-hub", from: boardFrom, to: boardTo, departure: "18:00", minutes: 20, mode: "Bus", channels: [] }];
  alighter.trips = [
    { id: "to-stop", from: alightTo, to: alightFrom, departure: "17:00", minutes: 10, mode: "Walk", channels: [] },
    { id: "alight-hub", from: alightFrom, to: alightTo, departure: "18:00", minutes: 20, mode: "Bus", channels: [] },
  ];
  const dayInput = sessionInput(projectFiles(day));
  const dayRun = createSession(dayInput);
  let boarded = 0, alighted = 0;
  for (let tick = 0; tick < 120; tick++) {
    const { sample, events } = dayRun.step();
    verifyClearance(sample, dayInput.bodySizes as Parameters<typeof verifyClearance>[1]);
    for (const event of events) {
      if (event.payload?.stop !== HUB_STOP) continue;
      if (event.kind === "service.boarded") boarded++;
      if (event.kind === "service.alighted") alighted++;
    }
    if (boarded > 0 && alighted > 0) break;
  }
  assert.ok(boarded > 0 && alighted > 0, `riders board (${boarded}) and alight (${alighted}) in the terminal bay`);
});

test("the bus terminal sits on plotted city land with flank blocks covering every western row", () => {
  for (const [label, city] of [
    ["Amsterdam grid (20)", neighborhoodScene(gridSociety(20))],
    ["Amsterdam grid (12)", neighborhoodScene(gridSociety(12))],
    ["Amsterdam metropolis (12)", metropolisScene(gridSociety(12, { layout: "metropolis" }))],
    ["Amsterdam metropolis (20)", metropolisScene(gridSociety(20, { layout: "metropolis" }))],
  ] as const) {
    const hub = city.hub!;
    const rowCount = city.zs ? city.zs.length : new Set((city.blocks ?? []).map((b) => Math.round(b.z * 10))).size;
    assert.ok(hub, `${label}: installs a transit hub`);
    assert.equal(plottedLandGrounded(city), true, `${label}: city and hub are grounded on plotted land`);
    assert.equal(hub.flanks.length, rowCount - 1, `${label}: every non-hub western row has a plotted flank parcel`);
    assert.ok(hub.parcel.x - hub.parcel.width / 2 >= city.bounds[0], `${label}: hub parcel west edge stays inside bounds`);
    assert.ok(hub.parcel.x + hub.parcel.width / 2 <= hub.streetX, `${label}: hub parcel east edge borders the avenue`);
    // Removing a flank parcel breaks plotted-land grounding.
    assert.equal(plottedLandGrounded({ ...city, hub: { ...hub, flanks: [] } }), false, `${label}: rejects unplotted western rows`);
  }
});
