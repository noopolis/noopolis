import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { loadVehicleFile, noteLandmark, type TrafficPose } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { BIR_HAKEIM_PLAN, onBirHakeimPlatform } from "../layout/paris-bir-hakeim-plan.ts";
import { birHakeimLocalToWorld, resolveBirHakeimTrackFrame, worldToBirHakeimLocal } from "../layout/paris-bir-hakeim-track.ts";
import { BIR_HAKEIM_HALL } from "../three/station-place-paris.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { stationPlaceCrowdPoses } from "./station-place-crowd.ts";
import { platformRides } from "./street-platform-flows.ts";
import { platformRidePose } from "./street-platform-path.ts";
import { mergeStationPlatformWalkers } from "./street-platform-waiters.ts";
import { stationHallTrains } from "./street-transit-consists.ts";

const map = cityMap("paris"), hall = resolveBirHakeimTrackFrame(map)!, platforms = map.cover.filter((c) => c.kind === "platform");
const names = (kind: string): string[] => Array.from({ length: 24 }, (_, i) => `${kind}.${i}`);

beforeAll(() => loadVehicleFile("ratp-line6-near"));
beforeEach(() => { pinLook("detailed"); noteLandmark(BIR_HAKEIM_HALL, "ready"); });
afterEach(() => { pinLook(null); noteLandmark(BIR_HAKEIM_HALL, "loading"); });

function stopped(along: 1 | -1): TrafficPose {
  const [x, z] = birHakeimLocalToWorld(hall, hall.stopM, along * 1.6);
  const pose = { id: "line-m6/1", vehicleId: "line-m6/1", service: "line-m6", mode: "subway", vehicleModel: "ratp-metro", scale: PEOPLE_SCALE,
    at: [x, hall.trackY, z], heading: Math.atan2(hall.uz * along, hall.ux * along), stop: "bir-hakeim", waiting: true, dwellSince: 100, dwellUntil: 106,
    railSeats: names("on"), passengers: names("on"), priorRailSeats: names("off"), priorPassengers: names("off") };
  return stationHallTrains([pose], map)[0]!;
}
const walker = (id: string, s: number, t: number, h: number): StreetPose => {
  const [x, z] = birHakeimLocalToWorld(hall, s, t);
  return { id, mode: "walk", at: [x, hall.platY + h / CITY_UNIT, z], heading: 0, scale: PEOPLE_SCALE };
};
const merged = (walkers: readonly StreetPose[]): Set<string> =>
  new Set(mergeStationPlatformWalkers("paris", map, undefined, undefined, [], walkers, 100, 5, PEOPLE_SCALE).map((w) => w.id));

it("lets riders of both directions step in and out over the platform floor and leave by the stairs to the street", () => {
  for (const along of [1, -1] as const) {
    const rides = platformRides(stopped(along), "paris", map, platforms, 5);
    const on = rides.filter((r) => r.boarding), off = rides.filter((r) => !r.boarding);
    expect(on.length, `boarders, direction ${along}`).toBeGreaterThan(2);
    expect(off.length, `alighters, direction ${along}`).toBeGreaterThan(2);
    let downstairs = 0;
    for (const ride of rides) for (let clock = -5; clock < 60; clock += .2) {
      const pose = platformRidePose(ride, clock, PEOPLE_SCALE);
      if (!pose?.at) continue;
      expect(merged([pose]).has(ride.id), `${ride.id} is taken away`).toBe(true);
      const [s, t] = worldToBirHakeimLocal(hall, pose.at[0]!, pose.at[2]!), h = (pose.at[1]! - hall.platY) * CITY_UNIT;
      if (pose.posture === "seated" || Math.abs(t) < 3.1) continue;
      expect(t * along, `${ride.id} on the wrong platform`).toBeGreaterThan(0);
      if (h > -.05) expect(onBirHakeimPlatform(s, t, .05) || Math.abs(s - BIR_HAKEIM_PLAN.well.s0) < 1.3, `${ride.id} off the floor at ${s.toFixed(2)}, ${t.toFixed(2)}`).toBe(true);
      else {
        const { flight, well } = BIR_HAKEIM_PLAN, tread = (flight.top - s) / (flight.foot - flight.top) * -flight.street;
        expect(Math.abs(h - tread), `${ride.id} beside the treads`).toBeLessThan(.4);
        expect(Math.abs(t) > well.t0 && Math.abs(t) < well.t1).toBe(true);
        if (h < flight.street + .4) downstairs++;
      }
    }
    expect(downstairs, `nobody reaches the street, direction ${along}`).toBeGreaterThan(0);
  }
});

it("replaces only those who stand on the platforms: riders, the street below and the pavement beside keep their walkers", () => {
  const rider = { ...walker("rider", 4, 4, 0), platformFlow: true };
  const kept = merged([rider, walker("waits", 4, 5, 0), walker("below", 4, 5, BIR_HAKEIM_PLAN.flight.street), walker("pavement", 4, 12, BIR_HAKEIM_PLAN.flight.street),
    walker("viaduct", 60, 4, 0)]);
  expect([...kept].filter((id) => !id.startsWith("hub-"))).toEqual(["rider", "below", "pavement", "viaduct"]);
});

it("fills both platforms with commuters who sit on the benches and keep clear of riders, stairs, walls and each other", () => {
  for (const tick of [0, 6, 18, 42, 96, 180]) {
    const crowd = stationPlaceCrowdPoses(map, tick, 5, PEOPLE_SCALE);
    expect(crowd.length).toBeGreaterThanOrEqual(40);
    expect(new Set(crowd.map((w) => w.id)).size).toBe(crowd.length);
    expect(crowd.filter((w) => w.posture === "seated").length).toBeGreaterThan(10);
    const at = crowd.map((w) => worldToBirHakeimLocal(hall, w.at![0]!, w.at![2]!));
    for (const [i, [s, t]] of at.entries()) {
      const { benches, strip } = BIR_HAKEIM_PLAN;
      if (crowd[i]!.posture === "seated") expect(benches.at.some((b) => Math.abs(s - b) < benches.row) && Math.abs(Math.abs(t) - benches.seat) < .01).toBe(true);
      else expect(onBirHakeimPlatform(s, t, .25) && Math.abs(t) > strip + .3, `${crowd[i]!.id} at ${s.toFixed(1)}, ${t.toFixed(1)}`).toBe(true);
      for (let j = 0; j < i; j++) expect(Math.hypot(s - at[j]![0], t - at[j]![1]), `${crowd[i]!.id} and ${crowd[j]!.id} at ${tick}`).toBeGreaterThan(.7);
    }
  }
});

it("draws no commuters before the hall is in, when its file failed, or in another look", () => {
  for (const state of ["loading", "failed"] as const) {
    noteLandmark(BIR_HAKEIM_HALL, state);
    expect(stationPlaceCrowdPoses(map, 10, 5, PEOPLE_SCALE)).toHaveLength(0);
  }
  noteLandmark(BIR_HAKEIM_HALL, "ready");
  for (const look of ["current", "pixel"] as const) {
    pinLook(look);
    expect(stationPlaceCrowdPoses(map, 10, 5, PEOPLE_SCALE)).toHaveLength(0);
    expect(merged([walker("waits", 4, 5, 0)]).has("waits")).toBe(true);
  }
});
