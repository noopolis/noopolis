// Service-vehicle approach and passing corridor planning built on the single shared obstacle list
// (street-accident-field.ts): out-of-sight entry (>=155 m straight-line or route start),
// collision-free lateral corridors around crashes, queues, drivers on foot, buses, trams, parked cars,
// and parked police, plus live dynamic hold behind moving transit.
import { CITY_UNIT } from "@noopolis/model";
import { roadVehicleSize } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { lateralAt, rearTransitLimit, terrainRoadY, type PassingCorridor } from "./street-accident-clearance.ts";
import { driversOnFoot } from "./street-accident-bystanders.ts";
import {
  collectAccidentObstacles, extendObstacles, obstacleSignature, parkedClearNudge, UNIT,
  type AccidentObstacles, type ObstacleBox, type ObstacleVehicle, type TransitLike,
} from "./street-accident-field.ts";
import { POLICE_BODY, serviceLane, TOW_BODY, type ServiceLane } from "./street-accident-drive.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import type { RoadDriveSide } from "./street-route-loops.ts";
import { sampleRoadRoute, type ViewRoadRoute } from "./street-traffic-routes.ts";
import type { RoadTrafficPose } from "./street-traffic-types.ts";

/** Walks back along `route` from `targetD` until straight-line distance from `impact` >= `minLineM` or `d === 0`. */
export function approachStartDist(
  route: ViewRoadRoute, targetD: number, impact: readonly [number, number],
  driveSide: RoadDriveSide, scale: number, minRouteM = 160, minLineM = 155,
): number {
  let d = Math.max(0, targetD - minRouteM * UNIT);
  while (d > 0) {
    const [x, , z] = sampleRoadRoute(route, d, driveSide, scale);
    if (Math.hypot(x - impact[0], z - impact[1]) * CITY_UNIT >= minLineM) break;
    d = Math.max(0, d - 12 * UNIT);
  }
  return d;
}

/** Extends `qTail` rearward past any bus or tram queued in the same lane within 85 m behind it, and past the cars that joined. */
export function queuedTransitTail(
  route: ViewRoadRoute, qTail: number, driveSide: RoadDriveSide, scale: number, transit: readonly TransitLike[] | undefined,
): number {
  if (!transit?.length) return qTail;
  let rear = qTail;
  const hi = Math.min(route.length, qTail + 6 * UNIT);
  for (let pass = 0; pass < transit.length + 2; pass++) {
    let changed = false;
    for (const tb of transit) {
      let bestD = -1, bestDist = Infinity;
      const lo = Math.max(0, qTail - (tb.waits ? 190 : 85) * UNIT);
      for (let s = Math.max(lo, rear - (tb.waits ? 14 : 32) * UNIT); s <= hi; s += 1.5 * UNIT) {
        const [sx, , sz] = sampleRoadRoute(route, s, driveSide, scale);
        const dist = Math.hypot(tb.x - sx, tb.z - sz);
        if (dist < bestDist) { bestDist = dist; bestD = s; }
      }
      if (bestD >= 0 && bestD <= rear + 3 * UNIT && bestDist < tb.wide + 1.15 * UNIT) {
        const nextRear = Math.max(0, bestD - tb.long - 2.0 * UNIT);
        if (nextRear < rear - .5 * UNIT) { rear = nextRear; changed = true; }
      }
    }
    if (!changed) break;
  }
  return rear;
}

/** Finds a collision-free lateral passing corridor around `[blockStart, blockEnd]` using the unified obstacle field. */
export function passingCorridor(
  route: ViewRoadRoute, blockStart: number, blockEnd: number, outEnd: number,
  wreckHalfM: number, vehicleHalfM: number, vehicleHalfLenM: number,
  driveSide: RoadDriveSide, scale: number, obstacles: AccidentObstacles, atTime: number,
  ignoreIds?: ReadonlySet<string>,
): PassingCorridor {
  const passSign = driveSide === "left" ? 1 : -1;
  const out0 = Math.min(outEnd - 3 * UNIT, blockEnd);
  if (!obstacles.ground && !obstacles.boxes.length && !obstacles.circles.length) {
    const in1 = Math.max(0, blockStart - (vehicleHalfLenM + 1.5) * UNIT), in0 = Math.max(0, in1 - 10 * UNIT);
    return { shift: passSign * (Math.max(wreckHalfM, 1.32) + vehicleHalfM + .45) * UNIT, in0, in1, out0, out1: outEnd };
  }
  const step = .8 * UNIT;
  const halfList = wreckHalfM < 1.32 ? [1.32, Math.max(wreckHalfM, .86)] : [wreckHalfM];
  const shifts: number[] = [];
  for (const halfM of halfList) {
    const baseM = halfM + vehicleHalfM + .06;
    for (const sign of [passSign, -passSign]) {
      for (const extra of [.60, .38, .22, .12, .04, .0, .90, 1.25, 1.65]) shifts.push(sign * (baseM + extra) * UNIT);
    }
  }
  const clearAt = (d: number, lat: number, slope: number): boolean => {
    const [x0, , z0, bh] = sampleRoadRoute(route, d, driveSide, scale);
    const cx = x0 - Math.sin(bh) * lat, cz = z0 + Math.cos(bh) * lat;
    return obstacles.vehicleClear(cx, cz, bh + Math.atan2(slope, 1), vehicleHalfLenM, vehicleHalfM, .14, undefined, ignoreIds, atTime);
  };
  let tight = -1;
  for (const rampM of [10, 16, 26]) {
    const in1 = Math.max(0, blockStart - (vehicleHalfLenM + 1.2) * UNIT), in0 = Math.max(0, in1 - rampM * UNIT);
    const start = Math.max(0, in0), end = Math.min(route.length, outEnd);
    for (const shift of shifts) {
      const open = (d: number): boolean => {
        const { lat, slope } = lateralAt(d, in0, in1, out0, outEnd, shift);
        if (Math.abs(lat) <= .05 || clearAt(d, lat, slope)) return true;
        tight = d;
        return false;
      };
      // Where the last try got stuck, the next one most likely does too.
      if (tight > start && tight < end && !open(start + Math.round((tight - start) / step) * step)) continue;
      let ok = true;
      for (let d = start; ok && d <= end; d += step) ok = open(d);
      if (ok && open(end)) return { shift, in0, in1, out0, out1: outEnd };
    }
  }
  return { shift: 0, in0: blockStart, in1: blockStart, out0, out1: outEnd };
}

/** Slight lateral nudge when a wide service or queued vehicle glides past a kerb-parked car on the straight lane. */
export function approachParkedNudge(
  route: ViewRoadRoute, d: number, lat: number, slope: number, hlM: number, hwM: number,
  driveSide: RoadDriveSide, scale: number, map: CityMap | undefined, parked: readonly RoadTrafficPose[] | undefined,
): number {
  if (Math.abs(lat) > .05) return lat;
  const [x0, , z0, bh] = sampleRoadRoute(route, d, driveSide, scale);
  return parkedClearNudge(x0, z0, bh + Math.atan2(slope, 1), hlM, hwM, driveSide === "left" ? 1 : -1, map, parked);
}

/** The same for a car that drives by: it steers out over the 6 m before a parked car and back over the 6 m after it. */
export function passingNudge(
  route: ViewRoadRoute, d: number, hlM: number, hwM: number, driveSide: RoadDriveSide, scale: number, map: CityMap | undefined, parked: readonly RoadTrafficPose[] | undefined,
): number {
  let most = 0;
  for (let m = Math.ceil(d / UNIT - 6); m <= d / UNIT + 6; m++) {
    if (m < 0 || m * UNIT > route.length) continue;
    const w = 1 - Math.abs(m - d / UNIT) / 6, lat = approachParkedNudge(route, m * UNIT, 0, 0, hlM, hwM, driveSide, scale, map, parked) * w * w * (3 - 2 * w);
    if (Math.abs(lat) > Math.abs(most)) most = lat;
  }
  return most;
}

export interface ServicePlan {
  readonly baseObs: AccidentObstacles;
  readonly towObs: AccidentObstacles;
  readonly effQTail: number;
  readonly policeCor: PassingCorridor;
  readonly policeBehind: boolean;
  readonly policeStop: number;
  readonly policeIn: number;
  readonly policeLane: ServiceLane;
  readonly towCor: PassingCorridor;
  readonly towMode: "pass" | "rear-load" | "hold-rear";
  readonly towTarget: number;
  readonly towIn: number;
  readonly towLane: ServiceLane;
}

export interface ServicePlanInput {
  readonly seed: string;
  readonly at: readonly [number, number];
  readonly impact: readonly [number, number];
  readonly route: ViewRoadRoute;
  readonly driveSide: RoadDriveSide;
  readonly scale: number;
  readonly map: CityMap | undefined;
  readonly restCars: readonly ObstacleVehicle[];
  readonly queueBoxes: readonly ObstacleBox[];
  readonly driver0Id: string;
  readonly policeId: string;
  readonly d0: number;
  readonly ahead: number;
  readonly qTail: number;
  readonly dLoad: number;
  readonly dLoadRear: number;
  readonly dPull: number;
  readonly queueCount: number;
  readonly wreckHalf: number;
  readonly car0Half: number;
  readonly policeT: number;
  readonly policeLeaveAhead: number;
  readonly policeLeaveBehind: number;
  readonly leaveT: number;
  readonly towPullT: number;
  readonly transit: readonly TransitLike[] | undefined;
  readonly parked: readonly RoadTrafficPose[] | undefined;
}

interface StaticPlan {
  readonly sig: string;
  readonly staticField: AccidentObstacles;
  readonly staticTowField: AccidentObstacles;
  readonly policeBox: ObstacleBox;
  readonly plan: ServicePlan;
  transitSig?: string;
  transitPlan?: ServicePlan;
}
const planCache = new Map<string, StaticPlan>();

function corridorHitsTransit(
  route: ViewRoadRoute, cor: PassingCorridor, hlM: number, hwM: number,
  driveSide: RoadDriveSide, scale: number, transit: readonly TransitLike[],
): boolean {
  if (!cor.shift || !transit.length) return false;
  const hl = hlM * UNIT, hw = hwM * UNIT, pad = .10 * UNIT;
  const start = Math.max(0, cor.in0), end = Math.min(route.length, cor.out1);
  for (let d = start; d <= end; d += 2.0 * UNIT) {
    const { lat, slope } = lateralAt(d, cor.in0, cor.in1, cor.out0, cor.out1, cor.shift);
    if (Math.abs(lat) <= .05) continue;
    const [x0, , z0, bh] = sampleRoadRoute(route, d, driveSide, scale);
    const cx = x0 - Math.sin(bh) * lat, cz = z0 + Math.cos(bh) * lat, h = bh + Math.atan2(slope, 1), c = Math.cos(h), s = Math.sin(h);
    for (const tb of transit) {
      if (Math.abs(tb.x - cx) > hl + tb.long + hw + tb.wide + 1 || Math.abs(tb.z - cz) > hl + tb.long + hw + tb.wide + 1) continue;
      const fx = tb.cos ?? (tb.h !== undefined ? Math.cos(tb.h) : 1), fz = tb.sin ?? (tb.h !== undefined ? Math.sin(tb.h) : 0);
      if (boxOverlap(cx, cz, c, s, hl, hw, tb.x, tb.z, fx, fz, tb.long, tb.wide, pad) > 0) return true;
    }
  }
  return false;
}

function buildPlan(
  inp: ServicePlanInput, baseObs: AccidentObstacles, towBaseObs: AccidentObstacles,
  effQTail: number, transit: readonly TransitLike[] | undefined,
): { plan: ServicePlan; policeBox: ObstacleBox } {
  const { route, driveSide, scale, map, parked, impact, policeId, d0, ahead, dLoad, dLoadRear, dPull, queueCount, wreckHalf, car0Half, policeT, policeLeaveAhead, policeLeaveBehind, towPullT } = inp;
  const policeStopAhead = Math.min(route.length - 5 * UNIT, ahead + 13 * UNIT);
  const policeCor = passingCorridor(route, Math.min(effQTail, d0 - 2.5 * UNIT), ahead + 5.2 * UNIT, policeStopAhead, wreckHalf, .95, 2.35, driveSide, scale, baseObs, policeT - 4);
  const policeBehind = policeCor.shift === 0;
  const policeStop = policeBehind ? rearTransitLimit(route, effQTail, Math.max(2 * UNIT, effQTail - 7.5 * UNIT), 0, true, driveSide, scale, transit) : policeStopAhead;
  // Both set out early enough to lose some seconds behind a bus.
  const policeLane = serviceLane(route, approachStartDist(route, policeStop, impact, driveSide, scale), policeStop, policeCor, POLICE_BODY, driveSide, scale, map, parked);
  const policeIn = Math.max(.5, policeT - 5 - policeLane.seconds);
  const [pxP, , pzP, phP] = sampleRoadRoute(route, policeStop, driveSide, scale);
  const policeBox: ObstacleBox = { id: policeId, kind: "police", x: pxP, z: pzP, fx: Math.cos(phP), fz: Math.sin(phP), hl: 2.35 * UNIT, hw: .95 * UNIT, t0: policeIn, t1: policeBehind ? policeLeaveBehind : policeLeaveAhead };
  const towObs = extendObstacles(towBaseObs, [policeBox]);
  const tRear = policeBehind ? Math.min(effQTail, policeStop - 3 * UNIT) : effQTail;
  const towCor = passingCorridor(route, Math.min(tRear, d0 - 2.5 * UNIT), dLoad, dPull, Math.max(car0Half, .86), 1.15, 4.5, driveSide, scale, towObs, towPullT - 5);
  let towMode: ServicePlan["towMode"] = towCor.shift ? "pass" : "hold-rear";
  let towTarget = towCor.shift ? dPull : Math.max(2 * UNIT, tRear - 8 * UNIT);
  if (!towCor.shift && queueCount === 0 && !policeBehind && dLoadRear >= 2 * UNIT) {
    const [rx, , rz, rh] = sampleRoadRoute(route, dLoadRear, driveSide, scale);
    if (towObs.vehicleClear(rx, rz, rh, 4.5, 1.15, .06, undefined, undefined, towPullT - 1)) {
      towMode = "rear-load";
      towTarget = dLoadRear;
    }
  }
  const towLane = serviceLane(route, approachStartDist(route, towTarget, impact, driveSide, scale), towTarget, towCor, TOW_BODY, driveSide, scale, map, parked);
  // The longer the way beside a queue, the longer the oncoming lane takes to empty.
  const towIn = Math.max(50, towPullT - 7 - towLane.seconds - (towCor.shift ? (towCor.out1 - Math.max(towLane.start, towCor.in0)) * CITY_UNIT / 15 : 0));
  return { plan: { baseObs, towObs, effQTail, policeCor, policeBehind, policeStop, policeIn, policeLane, towCor, towMode, towTarget, towIn, towLane }, policeBox };
}

/** Plans both police and flatbed approaches against ONE unified obstacle list, caching static scans and only re-planning when local transit intrudes. */
export function planAccidentService(inp: ServicePlanInput): ServicePlan {
  const { seed, at, route, driveSide, scale, map, restCars, queueBoxes, driver0Id, qTail, leaveT, transit, parked } = inp;
  const cacheKey = `${seed}|${map?.city ?? ""}|${driveSide}|${Math.round(route.length * 10)}|${Math.round(at[0] * 10)},${Math.round(at[1] * 10)}`;
  const sig = obstacleSignature(at[0], at[1], map, parked ?? []);
  let entry = planCache.get(cacheKey);
  if (!entry || entry.sig !== sig) {
    const restDrivers = driversOnFoot(restCars, map, parked);
    const timedBoxes: ObstacleBox[] = [
      ...restCars.map((rc, i): ObstacleBox => {
        const h = rc.heading ?? 0, b = rc.damage?.body, sz = roadVehicleSize(rc.mode);
        return { id: rc.id, kind: "crash", x: rc.at![0]!, z: rc.at![2]!, fx: Math.cos(h), fz: Math.sin(h), hl: (b ? (b.nose - b.tail) * .5 : sz.length * .5) * UNIT, hw: (b ? b.half : sz.width * .5) * UNIT, t0: 0, t1: i ? leaveT : 123 };
      }),
      ...queueBoxes,
    ];
    const staticRaw = collectAccidentObstacles(at[0], at[1], map, parked ?? [], { radius: 48, boxes: timedBoxes });
    const staticField = extendObstacles(staticRaw, undefined, undefined, restDrivers.map(d => ({ id: d.id, at: d.at, kind: "driver" as const })));
    const staticTowField = extendObstacles(staticRaw, undefined, undefined, restDrivers.filter(d => d.id === driver0Id).map(d => ({ id: d.id, at: d.at, kind: "driver" as const })));
    const built = buildPlan(inp, staticField, staticTowField, qTail, undefined);
    entry = { sig, staticField, staticTowField, policeBox: built.policeBox, plan: built.plan };
    if (planCache.size > 128) planCache.delete(planCache.keys().next().value!);
    planCache.set(cacheKey, entry);
  }
  if (!transit?.length) return entry.plan;
  const close = (tb: TransitLike, reach: number) => Math.abs(tb.x - at[0]) <= reach && Math.abs(tb.z - at[1]) <= reach;
  const allTransit = transit.filter(tb => !tb.waits && close(tb, 130)), near = allTransit.filter(tb => close(tb, 52));
  const effQTail = queuedTransitTail(route, qTail, driveSide, scale, transit.filter(tb => close(tb, tb.waits ? 80 : 52)));
  const needsReplan = Math.abs(effQTail - qTail) > .5 * UNIT
    || corridorHitsTransit(route, entry.plan.policeCor, 2.35, .95, driveSide, scale, near)
    || corridorHitsTransit(route, entry.plan.towCor, 4.5, 1.15, driveSide, scale, near);
  if (!needsReplan) {
    return {
      ...entry.plan,
      baseObs: extendObstacles(entry.staticField, undefined, allTransit),
      towObs: extendObstacles(entry.staticTowField, [entry.policeBox], allTransit),
    };
  }
  const tSig = `${Math.round(effQTail * 2)}${near.map(tb => `|${Math.round(tb.x)},${Math.round(tb.z)}`).join("")}`;
  if (entry.transitSig === tSig && entry.transitPlan) {
    return allTransit.length > near.length
      ? { ...entry.transitPlan, baseObs: extendObstacles(entry.transitPlan.baseObs, undefined, allTransit), towObs: extendObstacles(entry.transitPlan.towObs, undefined, allTransit) }
      : entry.transitPlan;
  }
  const built = buildPlan(inp, extendObstacles(entry.staticField, undefined, allTransit), extendObstacles(entry.staticTowField, undefined, allTransit), effQTail, near);
  entry.transitSig = tSig;
  entry.transitPlan = built.plan;
  return built.plan;
}

export { terrainRoadY };
