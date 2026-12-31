import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { frameTransition, prepareSession } from "../../../../simulation/live/index.ts";
import type { ThroughFlow } from "../../../core/index.ts";
import { PEOPLE_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { boxOverlap, isCrashTouch } from "./street-box-overlap.ts";
import { streetAccidents } from "./street-accidents.ts";
import { sampleRoadRoute } from "./street-traffic-routes.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, prepareAccidentView, roadClock, type RoadTrafficPose } from "./street-traffic-placement.ts";

const everywhere = [-1e6, 1e6, -1e6, 1e6] as const;
const scale = PEOPLE_SCALE, dm = 1 / CITY_UNIT;

const flowAt = (tick: number, count: number): ThroughFlow => {
  const quarter = Math.floor(tick / 60);
  return { from: quarter * 60, every: 60, counts: { car: Array(16).fill(count) } };
};

// One 500-unit avenue eastbound along z=0 with a signal at x=250.
const straightNodes: number[] = [], straightLinks: number[] = [];
for (let i = 0; i <= 10; i++) {
  straightNodes.push(i * 50, 0);
  if (i) straightLinks.push(i - 1, i);
}
const redLight = { id: "sig-0", node: 5, at: [250, 0, 0] as const, poleAt: [252, 0, 2] as const, heading: 0, cycleTicks: 16, openTicks: 8, offsetTicks: 0 };

const overlapM = (a: RoadTrafficPose, al: number, aw: number, b: RoadTrafficPose, bl: number, bw: number): number => {
  const ha = a.heading ?? 0, hb = b.heading ?? 0;
  return boxOverlap(
    a.at![0]!, a.at![2]!, Math.cos(ha), Math.sin(ha), al * dm / 2, aw * dm / 2,
    b.at![0]!, b.at![2]!, Math.cos(hb), Math.sin(hb), bl * dm / 2, bw * dm / 2, 0,
  ) * CITY_UNIT;
};

const busFrames = (id: string, x0: number, speedUnitsPerTick: number, z: number, heading = 0, ticks = 4) => {
  const frames = Array.from({ length: ticks + 1 }, (_, tick) => {
    const start = x0 + tick * speedUnitsPerTick, end = start + speedUnitsPerTick;
    const trail = Array.from({ length: 16 }, (_, k) => [start + (end - start) * k / 15, ROAD_Y, z, heading] as [number, number, number, number]);
    return { tick, loop: 0, agents: [], vehicles: [{ id, mode: "bus", service: "line-bus", at: [end, ROAD_Y, z, heading] as [number, number, number, number], trail }] };
  });
  return Array.from({ length: ticks }, (_, i) => frameTransition(frames[i]!, frames[i + 1]!, true)!);
};

it("bus waits behind a car queued at a red light and resumes once clear without overlapping", () => {
  const laneZ = 0.56 * scale;
  const view = buildSessionRoadTraffic({
    signals: [redLight] as never,
    road: { nodes: straightNodes.join(","), links: straightLinks.join(","), signalNodes: { 5: 0 } },
  })!;
  // Red from tick 8..16; flow cars stop behind x=248 while bus drives from x=210 across x=250 at 35 units/tick.
  const samplers = busFrames("line-bus/1", 210, 35, laneZ, 0, 3);
  const clock = roadClock(), flow = flowAt(0, 28);
  let worst = 0, busXMax = -Infinity, sawClose = false;
  for (let j = 0; j < 600; j++) {
    const t = j / 30 / 15, idx = Math.min(samplers.length - 1, Math.floor(t)), frac = t - idx;
    const drawn = samplers[idx]!(frac).vehicles![0]!;
    const bus: RoadTrafficPose = { ...drawn, at: drawn.at!.slice(0, 3), heading: drawn.at![3]!, scale };
    const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    const poses = appendRoadTrafficPoses(view, [bus], { seed: "bus-queue", ...road }, everywhere, road.tick, scale, "city");
    const outBus = poses.find((p) => p.id === "line-bus/1")!;
    busXMax = Math.max(busXMax, outBus.at![0]!);
    for (const car of poses) {
      if (!car.id?.startsWith("flow/") || ((car as { alpha?: number }).alpha ?? 1) < 1) continue;
      if (Math.abs(car.at![0]! - outBus.at![0]!) < 8) sawClose = true;
      const d = overlapM(car, 4.7, 1.83, outBus, 12, 2.55);
      if (d > worst) worst = d;
    }
  }
  assert.ok(sawClose, "bus must interact with cars on the same avenue");
  assert.ok(busXMax > 255, `bus should resume past the light once clear (max x ${busXMax.toFixed(1)})`);
  assert.equal(worst, 0, `bus overlapped a car by ${worst.toFixed(2)} m`);
});

it("car waits behind a bus stopped in its lane and passes a bus parked in a side bay", () => {
  const laneZ = 0.56 * scale;
  const view = buildSessionRoadTraffic({
    signals: [] as never,
    road: { nodes: straightNodes.join(","), links: straightLinks.join(",") },
  })!;
  // 1) In-lane bus at x=250: cars starting behind x=230 must wait behind it, never driving through or passing it.
  {
    const clock = roadClock(), flow = flowAt(0, 24);
    const inLaneBus: RoadTrafficPose = { id: "line-bus/stop", mode: "bus", at: [250, ROAD_Y, laneZ], heading: 0, scale, waiting: true };
    const behindInitial = new Set<string>();
    let worst = 0, passedInLane = 0;
    for (let j = 0; j < 240; j++) {
      const t = j / 30 / 15;
      const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
      const poses = appendRoadTrafficPoses(view, [inLaneBus], { seed: "in-lane", ...road }, everywhere, road.tick, scale, "city");
      const outBus = poses.find((p) => p.id === "line-bus/stop")!;
      for (const car of poses) {
        if (!car.id?.startsWith("flow/")) continue;
        if (j === 0 && car.at![0]! > 150 && car.at![0]! < 242) behindInitial.add(car.id);
        if (behindInitial.has(car.id) && car.at![0]! > 254) passedInLane++;
        worst = Math.max(worst, overlapM(car, 4.7, 1.83, outBus, 12, 2.55));
      }
    }
    assert.ok(behindInitial.size >= 2, `expected >= 2 cars behind in-lane bus, got ${behindInitial.size}`);
    assert.equal(passedInLane, 0, "cars behind an in-lane bus at a stop must wait behind it");
    assert.equal(worst, 0, `overlap with in-lane bus ${worst.toFixed(2)} m`);
  }
  // 2) Bus standing in a curb bay offset +2.2 units laterally: cars pass smoothly beside it.
  {
    const clock = roadClock(), flow = flowAt(0, 24);
    const bayBus: RoadTrafficPose = { id: "line-bus/bay", mode: "bus", at: [250, ROAD_Y, laneZ + 2.2], heading: 0, scale, waiting: true };
    let worst = 0, passedBay = false;
    for (let j = 0; j < 240; j++) {
      const t = j / 30 / 15;
      const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
      const poses = appendRoadTrafficPoses(view, [bayBus], { seed: "bay-bus", ...road }, everywhere, road.tick, scale, "city");
      const outBus = poses.find((p) => p.id === "line-bus/bay")!;
      for (const car of poses) {
        if (!car.id?.startsWith("flow/")) continue;
        if (Math.abs(car.at![0]! - 250) < 3) passedBay = true;
        worst = Math.max(worst, overlapM(car, 4.7, 1.83, outBus, 12, 2.55));
      }
    }
    assert.ok(passedBay, "cars must pass cleanly beside a bus in a side bay");
    assert.equal(worst, 0, `overlap with bay bus ${worst.toFixed(2)} m`);
  }
});

it("bus yields to a perpendicular car occupying a crossing without overlapping", () => {
  // North-south street along x=200 (cars travel +Z) with a red light at z=206 so cars queue across z=200 while an eastbound bus crosses z=200.
  const nsNodes: number[] = [], nsLinks: number[] = [];
  for (let i = 0; i <= 10; i++) {
    nsNodes.push(200, i * 40);
    if (i) nsLinks.push(i - 1, i);
  }
  const nsLight = { id: "ns-0", node: 5, at: [200, 0, 200] as const, poleAt: [198, 0, 202] as const, heading: Math.PI / 2, cycleTicks: 16, openTicks: 8, offsetTicks: 0 };
  const view = buildSessionRoadTraffic({ signals: [nsLight] as never, road: { nodes: nsNodes.join(","), links: nsLinks.join(","), signalNodes: { 5: 0 } } })!;
  const samplers = busFrames("line-bus/cross", 160, 45, 198, 0, 3);
  const clock = roadClock(), flow = flowAt(0, 32);
  let worst = 0, nearCross = 0, busXMax = -Infinity;
  for (let j = 0; j < 600; j++) {
    const t = j / 30 / 15, idx = Math.min(samplers.length - 1, Math.floor(t)), frac = t - idx;
    const drawn = samplers[idx]!(frac).vehicles![0]!;
    const bus: RoadTrafficPose = { ...drawn, at: drawn.at!.slice(0, 3), heading: drawn.at![3]!, scale };
    const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    const poses = appendRoadTrafficPoses(view, [bus], { seed: "cross-bus", ...road }, everywhere, road.tick, scale, "city");
    const outBus = poses.find((p) => p.id === "line-bus/cross")!;
    busXMax = Math.max(busXMax, outBus.at![0]!);
    for (const car of poses) {
      if (!car.id?.startsWith("flow/") || ((car as { alpha?: number }).alpha ?? 1) < 1) continue;
      if (Math.hypot(car.at![0]! - outBus.at![0]!, car.at![2]! - outBus.at![2]!) < 8) nearCross++;
      worst = Math.max(worst, overlapM(car, 4.7, 1.83, outBus, 12, 2.55));
    }
  }
  assert.ok(nearCross > 0, "bus must encounter perpendicular crossing cars");
  assert.ok(busXMax > 215, `bus must cross after clearing junction (max x ${busXMax.toFixed(1)})`);
  assert.equal(worst, 0, `crossing bus overlapped a car by ${worst.toFixed(2)} m`);
});

it("two buses sharing a lane and a bus passing parked vans keep clear without overlapping", () => {
  const laneZ = 0.56 * scale;
  const view = buildSessionRoadTraffic({
    signals: [] as never,
    places: {
      depot: {
        id: "depot-1", label: "Depot", kind: "depot", at: [240, ROAD_Y, laneZ], capacity: 6,
        spots: [
          [232, ROAD_Y, laneZ, 0],
          [236, ROAD_Y, laneZ, 0],
          [240, ROAD_Y, laneZ, 0],
          [244, ROAD_Y, laneZ, 0],
        ],
      },
    },
    road: { nodes: straightNodes.join(","), links: straightLinks.join(",") },
  })!;
  // Bus A drives past the parked vans; Bus B follows closely behind Bus A (overlapping in raw schedule).
  const sA = busFrames("line-bus/a", 200, 40, laneZ, 0, 3);
  const sB = busFrames("line-bus/b", 198, 40, laneZ, 0, 3);
  const clock = roadClock(), flow = flowAt(0, 6);
  let worstBusBus = 0, worstBusParked = 0, busAMaxX = -Infinity;
  for (let j = 0; j < 600; j++) {
    const t = j / 30 / 15, idx = Math.min(sA.length - 1, Math.floor(t)), frac = t - idx;
    const dA = sA[idx]!(frac).vehicles![0]!, dB = sB[idx]!(frac).vehicles![0]!;
    const bA: RoadTrafficPose = { ...dA, at: dA.at!.slice(0, 3), heading: dA.at![3]!, scale };
    const bB: RoadTrafficPose = { ...dB, at: dB.at!.slice(0, 3), heading: dB.at![3]!, scale };
    const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    const poses = appendRoadTrafficPoses(view, [bA, bB], { parkedAt: { "depot-1": { van: 4 } }, seed: "depot-bus", ...road }, everywhere, road.tick, scale, "city");
    const outA = poses.find((p) => p.id === "line-bus/a")!;
    const outB = poses.find((p) => p.id === "line-bus/b")!;
    const parked = poses.filter((p) => p.parked);
    assert.equal(parked.length, 4);
    busAMaxX = Math.max(busAMaxX, outA.at![0]!);
    worstBusBus = Math.max(worstBusBus, overlapM(outA, 12, 2.55, outB, 12, 2.55));
    for (const pk of parked) {
      worstBusParked = Math.max(worstBusParked, overlapM(outA, 12, 2.55, pk, 5.93, 2.02));
      worstBusParked = Math.max(worstBusParked, overlapM(outB, 12, 2.55, pk, 5.93, 2.02));
    }
  }
  assert.ok(busAMaxX > 255, `bus must steer past parked depot vans (max x ${busAMaxX.toFixed(1)})`);
  assert.equal(worstBusBus, 0, `two buses overlapped by ${worstBusBus.toFixed(2)} m`);
  assert.equal(worstBusParked, 0, `bus overlapped a parked van by ${worstBusParked.toFixed(2)} m`);
});

it("real-city open road routes link into connecting streets with zero in-view fades at busy crossings", () => {
  for (const city of ["paris", "berlin", "new-york", "amsterdam"] as const) {
    const prep = prepareSession(validateSociety(registryDocument(`society/${city}`)));
    const s = prep.input!.settings;
    const view = buildSessionRoadTraffic({ driveSide: s.trafficDriveSide, signals: s.trafficSignals, places: s.trafficPlaces, road: s.trafficRoad })!;
    const unlinked = view.routes.filter((r) => r.open && !r.next);
    assert.equal(unlinked.length, 0, `${city}: expected 0 unlinked open routes, found ${unlinked.length}/${view.routes.length}`);
  }
  // Verify cars on an open street drive smoothly onto the connecting street at the junction without fading out.
  const prep = prepareSession(validateSociety(registryDocument("society/paris")));
  const s = prep.input!.settings;
  const view = buildSessionRoadTraffic({ driveSide: s.trafficDriveSide, signals: s.trafficSignals, places: s.trafficPlaces, road: s.trafficRoad })!;
  const clock = roadClock(), byHour = prep.input!.settings.vehiclesByHour!;
  const throughFlow: ThroughFlow = { from: 0, every: 60, counts: { car: Array(16).fill(byHour.car?.[13] ?? 900) } };
  const crossX = -112, crossZ = -528, bounds: [number, number, number, number] = [crossX - 80, crossX + 80, crossZ - 80, crossZ + 80];
  let fades = 0, seenCars = 0;
  for (let j = 0; j < 180; j++) {
    const t = 120 + j / 6 / 15;
    const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: throughFlow } });
    const poses = appendRoadTrafficPoses(view, [], { seed: "paris", ...road }, bounds, road.tick, scale, "city");
    for (const p of poses) {
      if (!p.id?.startsWith("flow/") || !p.at) continue;
      if (Math.hypot(p.at[0]! - crossX, p.at[2]! - crossZ) > 65) continue;
      seenCars++;
      if (((p as { alpha?: number }).alpha ?? 1) < 1) fades++;
    }
  }
  assert.ok(seenCars > 50, `expected cars passing Paris (-112,-528), saw ${seenCars}`);
  assert.equal(fades, 0, `expected 0 in-view fades at Paris (-112,-528), found ${fades}`);
}, 60_000);

it("bus reversing 180 degrees at a terminus stays on its road axis without clipping adjacent cars", () => {
  const laneZ = 0.56 * scale;
  const view = buildSessionRoadTraffic({
    signals: [] as never,
    road: { nodes: straightNodes.join(","), links: straightLinks.join(",") },
  })!;
  const clock = roadClock(), flow = flowAt(0, 20);
  let worst = 0;
  for (let j = 0; j < 120; j++) {
    const t = j / 30 / 15;
    const reversed = j >= 45;
    const bus: RoadTrafficPose = { id: "line-bus/rev", mode: "bus", at: [220, ROAD_Y, laneZ + 1.9], heading: reversed ? Math.PI : 0, scale };
    const road = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow } });
    const poses = appendRoadTrafficPoses(view, [bus], { seed: "rev-bus", ...road }, everywhere, road.tick, scale, "city");
    const outBus = poses.find((p) => p.id === "line-bus/rev")!;
    // Body must stay aligned to the E-W road axis (|sin(heading)| < 0.25), never spinning sideways into the adjacent lane.
    assert.ok(Math.abs(Math.sin(outBus.heading ?? 0)) < 0.25, `bus spun sideways to heading ${outBus.heading} at frame ${j}`);
    for (const car of poses) {
      if (!car.id?.startsWith("flow/")) continue;
      worst = Math.max(worst, overlapM(car, 4.7, 1.83, outBus, 12, 2.55));
    }
  }
  assert.equal(worst, 0, `reversing bus clipped adjacent car by ${worst.toFixed(2)} m`);
});

it("bus stops behind a crash with passengers inside and resumes once the road opens, with zero non-crash overlap", async () => {
  await prepareAccidentView(1, null);
  const pts = Array.from({ length: 60 }, (_, i) => [i * 50, i % 2]);
  const lnks = pts.slice(1).flatMap((_, i) => [i, i + 1]);
  const meta = { road: { nodes: pts.flat().join(","), links: lnks.join(",") } };
  const streets = { city: "paris", sections: pts.map(() => "river"), names: { river: "River Street" } };
  const view = buildSessionRoadTraffic(meta)!;
  const baseFlow: ThroughFlow = { from: 2760, every: 60, counts: { car: Array(16).fill(320), taxi: Array(16).fill(80) } };
  const accidents = streetAccidents(meta, streets, "town", 0, 15)!(baseFlow, {});
  const hit = accidents[0]!;
  assert.ok(hit, "expected a planned accident");
  const roadMeta = { city: "paris", start: 0, seed: "town", accidents };
  const route = view.routes[hit.cars[0]!.route]!;
  const crashDist = hit.cars[0]!.distance, busStartDist = Math.max(2, crashDist - 45), busSpeedU = 2.5;
  const clock = roadClock(), riders = ["rider/1", "rider/2", "rider/3"];
  let stoppedBehind = false, resumedPast = false, worstNonCrash = 0, maxLatShiftM = 0;
  for (let s = 10; s <= 220; s += 0.5) {
    const t = hit.tick + s / 15;
    const schedD = Math.min(route.length - 2, busStartDist + (s - 10) * busSpeedU);
    const [bx, , bz, bh] = sampleRoadRoute(route, schedD, view.driveSide, scale);
    const bus: RoadTrafficPose & { passengers?: readonly string[]; stop?: unknown } = {
      id: "line-bus/crash-wait", mode: "bus", at: [bx, ROAD_Y, bz], heading: bh, scale,
      passengers: riders, riderCount: riders.length, ...(s >= 40 && s <= 55 ? { stop: "mid-stop" } : {}),
    };
    const moment = clock({ renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: { ...baseFlow, road: roadMeta } } });
    const poses = appendRoadTrafficPoses(view, [bus], { seed: "town", ...moment }, everywhere, moment.tick, scale, "city");
    const outBus = poses.find((p) => p.id === "line-bus/crash-wait") as (RoadTrafficPose & { passengers?: readonly string[]; stop?: unknown }) | undefined;
    assert.ok(outBus, `bus disappeared at t=${s}`);
    assert.deepEqual(outBus.passengers, riders, "passengers stay inside the bus");
    if (s >= 35 && s <= 155 && outBus.at![0]! < hit.impact[0]) {
      if (outBus.waiting) stoppedBehind = true;
      assert.equal(outBus.stop, undefined, `bus must not open doors behind a crash at t=${s}`);
      const [rx, , rz, rh] = sampleRoadRoute(route, Math.max(0, Math.min(route.length, outBus.at![0]!)), view.driveSide, scale);
      maxLatShiftM = Math.max(maxLatShiftM, Math.abs(-(outBus.at![0]! - rx) * Math.sin(rh) + (outBus.at![2]! - rz) * Math.cos(rh)) * CITY_UNIT);
    }
    if (s > 175 && outBus.at![0]! > hit.impact[0] + 12) resumedPast = true;
    const vehicles = poses.filter((p) => p.at && !p.offstage && !p.parked && p.mode && p.mode !== "signal" && (p.alpha ?? 1) >= 1);
    for (let i = 0; i < vehicles.length; i++) for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i]!, b = vehicles[j]!;
      if (isCrashTouch(a, b)) continue;
      const box = (p: RoadTrafficPose): [number, number] => p.tow?.kind === "flatbed" ? [9, 2.3] : p.mode === "bus" ? [12, 2.55] : p.mode === "van" ? [5.93, 2.02] : [4.7, 1.83];
      const [al, aw] = box(a), [bl, bw] = box(b);
      if (a.id === outBus.id || b.id === outBus.id) worstNonCrash = Math.max(worstNonCrash, overlapM(a, al, aw, b, bl, bw));
    }
  }
  assert.ok(stoppedBehind, "bus must stop behind the crash");
  assert.ok(maxLatShiftM < 0.6, `bus must stay in lane behind crash, shifted ${maxLatShiftM.toFixed(2)} m`);
  assert.ok(resumedPast, "bus must drive on once the road opens");
  assert.equal(worstNonCrash, 0, `bus overlapped another vehicle by ${worstNonCrash.toFixed(2)} m`);
}, 30_000);
