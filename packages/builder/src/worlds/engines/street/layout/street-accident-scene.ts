// Decode the session's accident at a particular instant. All times are seconds since the driver made the mistake.
// No camera, frame counter or playback rate enters the tracks, the queue or the clearing operation.
import { CITY_UNIT } from "@noopolis/model";
import type { RoadAccident, ThroughFlow } from "../../../core/index.ts";
import { crashPose, debrisSweepPlan, metres, roadVehicleSize, VEHICLE_SIZES, type CrashAppearance } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { driversOnFoot } from "./street-accident-bystanders.ts";
export { bystanders } from "./street-accident-bystanders.ts";
import { lateralAt, passingLane, rearTransitLimit, terrainDebrisY, terrainRoadY, type TransitBox } from "./street-accident-clearance.ts";
import {
  advanceAccidentDepart, collectDepartReserved, emitAccidentDepart, enterAccidentDepart, hasActiveDepart, isDepartOwned,
  resetAccidentDepart, stepAccidentDepart,
  type DepartUnitSpec, type QueueHandoffSpec,
} from "./street-accident-depart.ts";
import { roadCarBody } from "./street-accident-body.ts";
import { readMotion } from "./street-accident-record.ts";
import type { RoadDrivers } from "./street-car-following.ts";
import { flowSlot, routeEndFade } from "./street-flow-slots.ts";
import { flowPace, hashString, sampleRoadRoute } from "./street-traffic-routes.ts";
import type { RoadTrafficPose, ViewRoadTraffic } from "./street-traffic-types.ts";

const POLICE_IN = 14, POLICE = 36, POLICE_LEAVE = 82, LEAVE = 88;
const TOW_IN = 94, TOW_PULL = 115, TOW_REV0 = 116.5, TOW_REV1 = 122.5, HOOK = 123, TOW = 144, RELEASE = 166;
const U = CITY_UNIT;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const run = (s: number, speed: number) => Math.max(0, s) * speed * Math.min(.5, Math.max(0, s) / 8) + Math.max(0, s - 4) * speed / 2;
const approachDist = (remSec: number, cruise: number) => {
  const r = Math.max(0, remSec), decel = Math.min(r, 4);
  return (decel * decel / 8 + Math.max(0, r - 4)) * cruise;
};
const turn = (a: number, b: number, f: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
const wrap = (v: number, mod: number) => ((v % mod) + mod) % mod;
type Car = RoadAccident["cars"][number];

function tracks(a: RoadAccident) {
  return { ...readMotion(a.motion), bodies: a.cars.map(car => roadCarBody(car.mode)) };
}

const recent = new Map<string, ReturnType<typeof tracks>>();
function replay(a: RoadAccident) {
  const key = a.motion;
  let value = recent.get(key);
  if (!value) {
    value = tracks(a);
    recent.set(key, value);
    if (recent.size > 6) recent.delete(recent.keys().next().value!);
  }
  return value;
}

function separation(a: RoadTrafficPose, b: RoadTrafficPose, scale: number) {
  const x = b.at![0]! - a.at![0]!, z = b.at![2]! - a.at![2]!;
  if (Math.abs(x) > 14 || Math.abs(z) > 14 || Math.abs(a.at![1]! - b.at![1]!) > 1.6) return Infinity;
  const axis = (p: RoadTrafficPose) => {
    if (p.mode === "walk") {
      const h = (p === a ? b : a).heading ?? 0;
      return { c: Math.cos(h), s: Math.sin(h), l: .8 / U, w: .8 / U };
    }
    const { length, width } = p.tow?.kind === "flatbed" ? { length: 9, width: 2.3 }
      : p.tow ? { length: .45, width: .65 }
      : p.mode === "bus" || p.mode === "tram" ? VEHICLE_SIZES[p.mode] : roadVehicleSize(p.mode);
    const unit = metres(.5) * (p.scale ?? scale), body = p.damage?.body;
    const real = body && !(a.damage && b.damage);
    const l = real ? Math.max(length * unit, Math.max(body.nose, -body.tail) / U) : length * unit;
    const w = real ? Math.max(width * unit, body.half / U) : width * unit;
    return { c: Math.cos(p.heading ?? 0), s: Math.sin(p.heading ?? 0), l, w };
  };
  const u = axis(a), v = axis(b);
  const c = Math.abs(u.c * v.c + u.s * v.s), s = Math.abs(u.s * v.c - u.c * v.s);
  const along = (i: typeof u, j: typeof u) => Math.max(
    Math.abs(x * i.c + z * i.s) / (i.l + j.l * c + j.w * s),
    Math.abs(x * i.s - z * i.c) / (i.w + j.l * s + j.w * c));
  return Math.max(along(u, v), along(v, u));
}

export function clearOfAccident(car: RoadTrafficPose, scene: readonly RoadTrafficPose[], scale: number) {
  return !car.at || scene.every(p => separation(car, p, scale) >= 1);
}

/** On a bend two neighbouring roads can project onto the same ground. Admit only clear
 * slots beside an incident. Reserve the recorded movements first, regardless of camera order. */
export function passingTraffic(scene: readonly RoadTrafficPose[], scale: number, map?: CityMap) {
  const drivers = driversOnFoot(scene, map);
  const cells = new Map<number, RoadTrafficPose[]>();
  const key = (x: number, z: number) => x * 65536 + z;
  return (car: RoadTrafficPose) => {
    if (!car.at || car.offstage) return true;
    if (!clearOfAccident(car, scene, scale) || !clearOfAccident(car, drivers, scale)) return false;
    const x = Math.floor(car.at[0]! / 14), z = Math.floor(car.at[2]! / 14);
    for (let i = x - 1; i <= x + 1; i++) for (let j = z - 1; j <= z + 1; j++) {
      const row = cells.get(key(i, j));
      if (row && !clearOfAccident(car, row, scale)) return false;
    }
    const k = key(x, z), row = cells.get(k);
    if (row) row.push(car); else cells.set(k, [car]);
    return true;
  };
}

/** Reserve the recorded bodies at every driving step, including warm-up after a jump. */
export function blockAccident(drivers: RoadDrivers, poses: readonly RoadTrafficPose[], scale: number) {
  const unit = metres(1) * scale;
  for (const p of poses) {
    const { length, width } = p.tow?.kind === "flatbed" ? { length: 9, width: 2.3 }
      : p.tow ? { length: .45, width: .65 } : roadVehicleSize(p.mode);
    const body = p.damage?.body;
    const l = body ? Math.max(length * unit, Math.max(body.nose, -body.tail) * 2 / U) : length * unit;
    const w = body ? Math.max(width * unit, body.half * 2 / U) : width * unit;
    drivers.block(p.at![0]!, p.at![2]!, p.heading!, l, w, false, false, 0, undefined, true);
  }
}

export interface AccidentScene {
  readonly poses: RoadTrafficPose[];
  readonly reserved: Set<string>;
  readonly departUnits: DepartUnitSpec[];
  readonly queueHandoffs: QueueHandoffSpec[];
}

const rearCaps = new WeakMap<RoadDrivers, Map<number, number>>();
export function accidentScene(
  view: ViewRoadTraffic, road: NonNullable<ThroughFlow["road"]>, tick: number, seconds: number, scale: number,
  map?: CityMap, drivers?: RoadDrivers, roadTick?: number, transit?: readonly TransitBox[],
): AccidentScene {
  const poses: RoadTrafficPose[] = [], reserved = new Set<string>();
  const departUnits: DepartUnitSpec[] = [], queueHandoffs: QueueHandoffSpec[] = [];
  const seedHash = hashString(road.seed || "noopolis");
  const kerbSign = view.driveSide === "left" ? -1 : 1;
  const city = road.city.replace(/-(ndsm|zehlendorf|almagro)$/, "");

  for (const a of road.accidents) {
    const t = (tick - road.start - a.tick) * seconds;
    if (tick - road.start >= a.clear) continue;
    const { made, bodies, queue } = replay(a), first = a.cars[0]!, route = view.routes[first.route]!;
    const place = (routeIdx: number, distance: number, lat = 0, slope = 0) => {
      const [bx, , bz, bh] = sampleRoadRoute(view.routes[routeIdx]!, distance, view.driveSide, scale);
      const x = bx - Math.sin(bh) * lat, z = bz + Math.cos(bh) * lat;
      return [x, terrainRoadY(map, x, z), z, bh + Math.atan2(slope, 1)] as const;
    };
    const onLane = (id: string, mode: string, routeIdx: number, distance: number, moving: boolean, lat = 0, slope = 0, extra?: Partial<RoadTrafficPose>) => {
      if (distance < 0 || distance > view.routes[routeIdx]!.length) return;
      const [x, y, z, heading] = place(routeIdx, distance, lat, slope);
      const alpha = routeEndFade(view.routes[routeIdx]!, distance, 6 * metres(1) * scale);
      if (alpha <= 0) return;
      poses.push({ id, vehicleId: id, mode, at: [x, y, z], heading, scale, moving, waiting: !moving, ...(alpha < 1 && { alpha }), ...extra });
    };
    const approach = (car: { distance: number; speed: number }) =>
      car.distance + (first.speed * t + (car.speed - first.speed) * Math.max(-.25, t)) / U;
    const stop = (car: Car, i: number) => {
      const p = crashPose(made, i, made.rest), dx = p.x - car.at[0], dz = p.z - car.at[1];
      return car.distance + (dx * Math.sin(car.heading) + dz * Math.cos(car.heading)) / U;
    };

    const d0 = stop(first, 0);
    const ahead = Math.max(...a.cars.map((_car, i) => {
      const p = crashPose(made, i, made.rest);
      return first.distance + (p.x * Math.sin(first.heading) + p.z * Math.cos(first.heading)) / U;
    }));
    const qTail = a.queue.length ? first.distance + queue[a.queue.length - 1]!(POLICE) / U : d0;
    const gap = bodies[0]!.nose + 5.2, dLoad = d0 + gap / U;
    const dPull = Math.min(route.length - 5 / U, dLoad + 9.0 / U);
    const [txLoad, , tzLoad, thLoad] = place(first.route, Math.min(route.length, Math.max(0, dLoad)));
    const cabDoor: readonly [number, number] = [
      txLoad + Math.cos(thLoad) * 2.95 / U - Math.sin(thLoad) * kerbSign * 1.45 / U,
      tzLoad + Math.sin(thLoad) * 2.95 / U + Math.cos(thLoad) * kerbSign * 1.45 / U,
    ];
    const driver0Id = "driver/" + made.cars[0]!.wreck.seed;
    const car0Boarded = t >= TOW - 0.8;

    const start = poses.length;
    for (const [i, car] of a.cars.entries()) {
      reserved.add(car.id);
      const leave = i ? LEAVE : TOW;
      const owned = isDepartOwned(drivers, car.id);
      const p = crashPose(made, i, t);
      const dents = made.cars[i]!.wreck, elapsed = t - made.rest - 4 - i * 1.2;
      const debrisY = terrainDebrisY(map, a.at[0], a.at[1]);
      const sweep = !i && t >= HOOK && t < TOW ? debrisSweepPlan(made, bodies, thLoad, kerbSign, HOOK + 7, HOOK + 12.5, (txLoad - a.at[0]) * U - Math.cos(thLoad) * 5, (tzLoad - a.at[1]) * U - Math.sin(thLoad) * 5) : undefined;
      const damage: CrashAppearance = {
        crashId: a.seed, pose: p, body: bodies[i]!, dents, right: view.driveSide === "left",
        ...(i && elapsed >= 0 && t < LEAVE - 2 && { driver: { id: "driver/" + dents.seed, elapsed, returningIn: LEAVE - 2 - t } }),
        ...(!i && elapsed >= 0 && !car0Boarded && {
          driver: { id: driver0Id, elapsed, ...(t >= HOOK + 10 && { board: { at: cabDoor, in: TOW - 0.8 - t } }) },
        }),
        ...(!i && car0Boarded && { driver: "gone" as const }),
        ...(!i && t >= made.contact && t < TOW && { debris: { crash: made, bodies, at: a.at, y: debrisY, time: t, ...(sweep && { sweep }) } }),
      };
      if (i === 1 && t >= LEAVE && drivers) {
        const restPose = { ...crashPose(made, 1, made.rest), blink: false };
        const sz = roadVehicleSize(car.mode);
        departUnits.push({
          id: car.id, kind: "car1", routeIndex: car.route, startDist: stop(car, 1),
          mode: car.mode, scale: scale * (damage.body.nose - damage.body.tail) / sz.length,
          paceMps: 7.2, lengthM: sz.length, widthM: sz.width,
          damage: { crashId: a.seed, pose: restPose, body: bodies[1]!, dents, right: view.driveSide === "left" },
        });
        if (owned) continue;
      }
      if (owned) continue;
      const roll = drivers ? 0 : run(t - leave, i ? 7 : 5.5);
      const distance = t < 0 ? approach(car) : stop(car, i) + roll / U;
      if (distance < 0 || distance > view.routes[car.route]!.length || (!drivers && t > RELEASE)) continue;
      const [x, , z, h] = place(car.route, distance);
      const f = t < 0 ? 1 : ease(roll / 6), from = Math.PI / 2 - p.heading;
      const heading = t < 0 ? turn(h, from, ease(1 + t / .7)) : turn(from, h, f);
      const x0 = a.at[0] + p.x / U, z0 = a.at[1] + p.z / U;
      const px = x0 + (x - x0) * f, pz = z0 + (z - z0) * f;
      const moving = t < made.rest || roll > 0;
      poses.push({
        id: car.id, vehicleId: car.id, mode: car.mode, heading,
        at: [px, terrainRoadY(map, px, pz), pz],
        scale: scale * (damage.body.nose - damage.body.tail) / roadVehicleSize(car.mode).length,
        moving, waiting: !moving, damage,
      });
    }
    if (poses.length === start + 2) {
      const a0 = poses[start]!, a1 = poses[start + 1]!, fit = separation(a0, a1, scale);
      if (fit < 1) { a0.scale = a0.scale! * fit; a1.scale = a1.scale! * fit; }
    }

    let last = d0;
    for (const [i, car] of a.queue.entries()) {
      const driveFn = queue[i]!;
      const stoppedDist = first.distance + driveFn(RELEASE) / U;
      if (drivers && t >= RELEASE) {
        const mode = (car.mode === "van" || car.mode === "taxi" ? car.mode : "car") as "car" | "van" | "taxi";
        const { basePhase, speed } = flowPace(seedHash, route, mode, scale, true);
        const k = Number(car.id.split("/")[3] ?? 0);
        const slotPlace = roadTick !== undefined ? wrap(flowSlot(basePhase, k) * route.length + roadTick * speed, route.length) : stoppedDist;
        queueHandoffs.push({ id: car.id, routeIndex: first.route, dist: stoppedDist, place: slotPlace, mode, pace: speed, scale });
        if (isDepartOwned(drivers, car.id)) { last = stoppedDist; continue; }
      }
      reserved.add(car.id);
      const away = drivers ? 0 : t - RELEASE - i * 1.3;
      const distance = t < 0 ? approach(car) : first.distance + (driveFn(Math.min(t, RELEASE)) + run(away, 8)) / U;
      onLane(car.id, car.mode, first.route, distance, t < 0 || away > 0 || driveFn(t + .2) - driveFn(t) > .02);
      last = distance;
    }

    const wreckHalf = Math.max(...bodies.map(b => b.half), 0.95);
    const policeStopAhead = Math.min(route.length - 5 / U, ahead + 13.0 / U);
    const pIn0 = qTail - 52 / U, pIn1 = qTail - 40 / U, pOut0 = ahead + 5.2 / U, pOut1 = policeStopAhead;
    const policePass = passingLane(route, pIn0, pIn1, pOut0, pOut1, wreckHalf, 0.95, 2.35, view.driveSide, scale, map, a.seed + "|p");
    const policeBehind = policePass === 0;
    let policeStop = policeBehind ? Math.max(2 / U, qTail - 7.5 / U) : policeStopAhead;
    if (policeBehind && t >= POLICE_IN) {
      const caps = drivers ? (rearCaps.get(drivers) ?? (rearCaps.set(drivers, new Map()), rearCaps.get(drivers)!)) : undefined;
      const baseStop = caps?.get(a.seed) ?? policeStop;
      const rawD = t < POLICE ? baseStop - approachDist(POLICE - t, 8.0) / U : baseStop;
      policeStop = rearTransitLimit(route, qTail, baseStop, rawD, t < POLICE, view.driveSide, scale, transit);
      caps?.set(a.seed, policeStop);
    }
    const policeLeave = policeBehind ? RELEASE + a.queue.length * 1.5 + 2 : POLICE_LEAVE;
    const policeId = "response/police/" + a.seed;
    const policeCrew = { driver: policeId + "/driver", riderCount: 2, railSeats: [policeId + "/driver", null, policeId + "/officer", null] as const };

    if (t >= 14 && t < (policeBehind ? POLICE - 4 : POLICE))
      onLane("response/triangle/" + a.seed, "signal", first.route, Math.max(0, last - 9 / U), false, 0, 0, { tow: { kind: "triangle" } });

    if (t >= POLICE_IN) {
      if (t >= policeLeave && drivers) {
        departUnits.push({
          id: policeId, kind: "police", routeIndex: first.route, startDist: policeStop,
          mode: "drive", scale, paceMps: 8.2, lengthM: 4.7, widthM: 1.9,
          ...policeCrew, response: { model: city + "-police", siren: false, flash: null },
        });
      }
      if (!isDepartOwned(drivers, policeId) && (t < policeLeave || !drivers)) {
        const d = t < POLICE ? policeStop - approachDist(POLICE - t, 8.0) / U
          : t < policeLeave ? policeStop : policeStop + run(t - policeLeave, 8.0) / U;
        const { lat, slope } = !policeBehind && t < POLICE ? lateralAt(d, pIn0, pIn1, pOut0, pOut1, policePass) : { lat: 0, slope: 0 };
        const moving = t < POLICE || t >= policeLeave;
        onLane(policeId, "drive", first.route, d, moving, lat, slope, {
          ...policeCrew,
          response: { model: city + "-police", siren: t < POLICE, flash: t < policeLeave && t % .64 < .32 ? "port" : t < policeLeave ? "starboard" : null },
        });
      }
    }

    const towId = "response/tow/" + a.seed;
    const towGearBase = { kind: "flatbed" as const, right: view.driveSide === "left", ...(car0Boarded && { passenger: driver0Id }), ...(t >= HOOK + .5 && t < HOOK + 19 && { sweeping: true }) };
    if (t >= TOW_IN && dLoad <= route.length) {
      if (t >= TOW && drivers) {
        const car0Size = roadVehicleSize(first.mode);
        const restCar0: CrashAppearance = {
          pose: { ...crashPose(made, 0, made.rest), blink: false },
          body: bodies[0]!, dents: made.cars[0]!.wreck, right: view.driveSide === "left", driver: "gone",
        };
        departUnits.push({
          id: towId, kind: "tow", routeIndex: first.route, startDist: dLoad,
          mode: "van", scale, paceMps: 6.2, lengthM: 9.0, widthM: 2.3,
          tow: { ...towGearBase, amber: true, loaded: true, reach: 0, height: 0.96 },
          cargo: { id: first.id, mode: first.mode, scale: scale * (bodies[0]!.nose - bodies[0]!.tail) / car0Size.length, damage: restCar0 },
        });
      }
      if (!isDepartOwned(drivers, towId) && (t < TOW || !drivers)) {
        const tRear = policeBehind ? policeStop : qTail;
        const tIn0 = tRear - 52 / U, tIn1 = tRear - 40 / U, tOut0 = dLoad - 0.3 / U, tOut1 = dPull;
        const towPass = passingLane(route, tIn0, tIn1, tOut0, tOut1, Math.max(bodies[0]!.half, 0.95), 1.15, 4.5, view.driveSide, scale, map, a.seed + "|t");
        let d = dLoad, lat = 0, slope = 0, moving = false;
        if (towPass === 0 && t < TOW_REV1) {
          d = t < 108 ? -1 : dLoad + approachDist(TOW_REV1 - t, 10.0) / U;
          moving = d >= 0;
        } else if (t < TOW_PULL) {
          d = dPull - approachDist(TOW_PULL - t, 8.0) / U;
          ({ lat, slope } = lateralAt(d, tIn0, tIn1, tOut0, tOut1, towPass));
          moving = true;
        } else if (t < TOW_REV0) {
          d = dPull; moving = false;
        } else if (t < TOW_REV1) {
          d = dPull + (dLoad - dPull) * ease((t - TOW_REV0) / (TOW_REV1 - TOW_REV0));
          moving = true;
        } else if (t < TOW) {
          d = dLoad; moving = false;
        } else {
          d = dLoad + run(t - TOW, 5.5) / U;
          moving = true;
        }
        if (d >= 0 && d <= route.length) {
          const [x, y, z, h] = place(first.route, d, lat, slope), wreck = poses.find(p => p.id === first.id);
          const lift = ease((t - HOOK) / 4), slide = ease((t - HOOK - 4) / 11);
          const height = 1.06 * lift - .1 * ease((t - HOOK - 15) / 3), bed = 1.25;
          const reach = (gap - bed) * ease((t - HOOK + 3) / 3) * (1 - slide);
          if (wreck?.at && t >= HOOK) {
            const [px, , pz] = wreck.at;
            const wx = px! + (x - Math.cos(h) * bed / U - px!) * slide;
            const wz = pz! + (z - Math.sin(h) * bed / U - pz!) * slide;
            wreck.at = [wx, y + height / U, wz];
            wreck.heading = turn(wreck.heading!, h, slide);
            wreck.moving = t < HOOK + 18 || t > TOW;
            wreck.waiting = !wreck.moving;
          }
          onLane(towId, "van", first.route, d, moving, lat, slope, {
            tow: { ...towGearBase, amber: t % .82 < .38, loaded: slide === 1, reach, height },
          });
        } else if (t >= TOW) {
          const index = poses.findIndex(p => p.id === first.id);
          if (index >= 0) poses.splice(index, 1);
        }
      }
    }
  }
  return { poses, reserved, departUnits, queueHandoffs };
}

export function syncReserved(reserved: Set<string>, drivers: RoadDrivers, sceneReserved?: ReadonlySet<string>): void {
  reserved.clear();
  if (sceneReserved) for (const id of sceneReserved) if (!isDepartOwned(drivers, id)) reserved.add(id);
  collectDepartReserved(drivers, reserved);
}

export function prepareAccidents(
  view: ViewRoadTraffic, road: NonNullable<ThroughFlow["road"]> | undefined,
  drive: { readonly tick: number; readonly pace: number; readonly seconds?: number } | undefined,
  renderTick: number, tickSeconds: number, scale: number, map: CityMap | undefined,
  drivers: RoadDrivers | undefined, jumped: boolean | undefined, targetTick: number,
) {
  const dtSec = drive ? drive.seconds ?? drive.pace * tickSeconds : 1, hasAcc = Boolean(drive && road?.accidents.length), reserved = new Set<string>();
  if (drivers) {
    const sim = drivers.atTick();
    if (jumped || sim === undefined || targetTick < sim - 1e-9 || targetTick - sim > 3) { resetAccidentDepart(drivers); rearCaps.delete(drivers); }
  }
  const initial = hasAcc ? accidentScene(view, road!, drive!.tick, dtSec, scale, map, drivers, renderTick) : undefined;
  if (initial) for (const id of initial.reserved) reserved.add(id);
  if (drivers) collectDepartReserved(drivers, reserved);
  let lastScene: AccidentScene | undefined;
  return {
    reserved, initialReserved: initial?.reserved,
    block(roadTick: number, firstStep: boolean, transit?: readonly TransitBox[]) {
      lastScene = undefined;
      if (!drivers || (!hasAcc && !hasActiveDepart(drivers))) return;
      const stepTick = drive ? drive.tick - (renderTick - roadTick) / drive.pace : roadTick;
      lastScene = hasAcc ? accidentScene(view, road!, stepTick, dtSec, scale, map, drivers, roadTick, transit) : undefined;
      if (lastScene) {
        const handoff = new Set([...lastScene.departUnits.map(u => u.id), ...lastScene.queueHandoffs.map(q => q.id)]);
        blockAccident(drivers, handoff.size ? lastScene.poses.filter(p => !p.id || !handoff.has(p.id)) : lastScene.poses, scale);
      }
      enterAccidentDepart(drivers, view, view.signals, roadTick, tickSeconds, scale, lastScene?.departUnits ?? [], lastScene?.queueHandoffs ?? [], reserved, firstStep);
    },
    depart(roadTick: number) {
      if (!drivers || (!hasAcc && !hasActiveDepart(drivers))) return;
      advanceAccidentDepart(drivers, view, view.signals, roadTick, tickSeconds, scale);
      syncReserved(reserved, drivers, lastScene?.reserved);
    },
    finish(bounds: readonly [number, number, number, number], flows: readonly { at: [number, number, number] }[], transit?: readonly TransitBox[]) {
      if (road && map?.hasTerrain) for (const f of flows) f.at[1] = terrainRoadY(map, f.at[0], f.at[2]);
      const live = hasAcc ? accidentScene(view, road!, drive!.tick, dtSec, scale, map, drivers, renderTick, transit) : undefined;
      const departed = emitAccidentDepart(drivers, bounds, map, drive ? (drive.tick - (road?.start ?? 0)) * dtSec : renderTick * tickSeconds);
      const depIds = departed.length ? new Set(departed.map(p => p.id)) : undefined;
      const all = live ? [...(depIds ? live.poses.filter(p => !p.id || !depIds.has(p.id)) : live.poses), ...departed] : departed;
      return { all, active: all.length > 0 || Boolean(live?.reserved.size) };
    },
  };
}

export { collectDepartReserved, emitAccidentDepart, hasActiveDepart, isDepartOwned, resetAccidentDepart, stepAccidentDepart, terrainRoadY };
