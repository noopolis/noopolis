// How the police and the tow truck drive to an accident: along one planned lane with a speed for each metre of it, and
// by sight for whatever moves there. They keep their place between steps, so no plan and no bus ever makes them jump.
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap } from "./city-map-data.ts";
import { lateralAt, type PassingCorridor } from "./street-accident-clearance.ts";
import { parkedClearNudge, UNIT, vehicleHalfExtents, type ObstacleBox } from "./street-accident-field.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import type { RoadDrivers } from "./street-car-following.ts";
import type { RoadDriveSide } from "./street-route-loops.ts";
import { sampleRoadRoute, type ViewRoadRoute } from "./street-traffic-routes.ts";
import type { RoadTrafficPose } from "./street-traffic-types.ts";

export interface ServiceBody { readonly halfLength: number; readonly halfWidth: number; readonly cruise: number; readonly pull: number; readonly brake: number }
export const POLICE_BODY: ServiceBody = { halfLength: 2.35, halfWidth: .95, cruise: 13, pull: 2.8, brake: 3 };
export const TOW_BODY: ServiceBody = { halfLength: 4.5, halfWidth: 1.15, cruise: 10.5, pull: 1.8, brake: 2.2 };

/** Steps of a metre from where the vehicle comes into being to where it stops. */
export interface ServiceLane {
  readonly route: ViewRoadRoute; readonly side: RoadDriveSide; readonly scale: number; readonly body: ServiceBody;
  readonly start: number; readonly stop: number; readonly corridor: PassingCorridor | undefined;
  readonly lateral: Float32Array; readonly speed: Float32Array;
  /** Metres driven at each quarter second on an empty road. */
  readonly timetable: Float32Array;
  readonly seconds: number;
}

const TURN = .55, TICK = .25, SIGHT = 34, GAP = 1.4, SWING = 12, ROOM = .35;
const lerp = (row: Float32Array, m: number): number => {
  const i = Math.max(0, Math.min(row.length - 1, m)), k = Math.floor(i);
  return row[k]! + ((row[k + 1] ?? row[k]!) - row[k]!) * (i - k);
};

export function lanePose(lane: ServiceLane, distance: number): { x: number; z: number; heading: number; lat: number; slope: number } {
  const m = (distance - lane.start) * CITY_UNIT, lat = lerp(lane.lateral, m);
  const slope = (lerp(lane.lateral, m + .5) - lerp(lane.lateral, m - .5)) * CITY_UNIT;
  const [x, , z, h] = sampleRoadRoute(lane.route, distance, lane.side, lane.scale);
  return { x: x - Math.sin(h) * lat, z: z + Math.cos(h) * lat, heading: h + Math.atan(slope), lat, slope };
}

export function serviceLane(
  route: ViewRoadRoute, start: number, stop: number, corridor: PassingCorridor | undefined, body: ServiceBody,
  side: RoadDriveSide, scale: number, map: CityMap | undefined, parked: readonly RoadTrafficPose[] | undefined,
): ServiceLane {
  const n = Math.max(1, Math.ceil((stop - start) * CITY_UNIT)), raw = new Float32Array(n + 1), lateral = new Float32Array(n + 1), speed = new Float32Array(n + 1);
  const passes = corridor?.shift ? corridor : undefined, kerb = side === "left" ? 1 : -1;
  if (map || parked?.length) for (let i = 0; i <= n; i += 2) {
    const d = start + i * UNIT;
    if (passes && Math.abs(lateralAt(d, passes.in0, passes.in1, passes.out0, passes.out1, passes.shift).lat) > .05) continue;
    const [x, , z, h] = sampleRoadRoute(route, d, side, scale);
    raw[i] = parkedClearNudge(x, z, h, body.halfLength, body.halfWidth, kerb, map, parked);
    if (i < n) raw[i + 1] = raw[i]!;
  }
  // It makes room for a parked car before it gets there and comes back after it, a metre aside in six along the road.
  for (let i = 1; i <= n; i++) if (Math.abs(raw[i - 1]!) - UNIT / 6 > Math.abs(raw[i]!)) raw[i] = raw[i - 1]! - Math.sign(raw[i - 1]!) * UNIT / 6;
  for (let i = n - 1; i >= 0; i--) if (Math.abs(raw[i + 1]!) - UNIT / 6 > Math.abs(raw[i]!)) raw[i] = raw[i + 1]! - Math.sign(raw[i + 1]!) * UNIT / 6;
  for (let i = 0; i <= n; i++) {
    let sum = 0, count = 0;
    for (let k = -2; k <= 2; k++) if (i + k >= 0 && i + k <= n) { sum += raw[i + k]!; count++; }
    lateral[i] = sum / count + (passes ? lateralAt(start + i * UNIT, passes.in0, passes.in1, passes.out0, passes.out1, passes.shift).lat : 0);
  }
  const lane = { route, side, scale, body, start, stop, corridor: passes, lateral, speed };
  // Slow enough for each bend, and able to stop at the end.
  let after = lanePose(lane as ServiceLane, stop).heading;
  for (let i = n - 1; i >= 0; i--) {
    const h = lanePose(lane as ServiceLane, start + i * UNIT).heading, bend = Math.abs(Math.atan2(Math.sin(after - h), Math.cos(after - h)));
    speed[i] = Math.min(body.cruise, Math.max(1.6, TURN / Math.max(1e-4, bend)), Math.sqrt(speed[i + 1]! ** 2 + 2 * body.brake));
    after = h;
  }
  const table = [0];
  let m = 0;
  while (m < n - .05 && table.length < 400) { m += Math.max(.6, lerp(speed, m)) * TICK; table.push(Math.min(n, m)); }
  return { ...lane, timetable: Float32Array.from(table), seconds: (table.length - 1) * TICK };
}

export interface ServiceMoment { readonly d: number; readonly lane: ServiceLane; readonly moving: boolean; readonly arrived: boolean }
interface Run { lane: ServiceLane; t: number; m: number; v: number; beforeT: number; beforeM: number; arrived: boolean; settled?: string }
const runs = new WeakMap<RoadDrivers, Map<string, Run>>();
export const resetServices = (drivers: RoadDrivers): void => { runs.delete(drivers); };

/** What the truck does: as planned, or stay behind when it does not stand at `place` as it is needed there. That is settled once,
 * as soon as it stands ready there and at the latest when it is needed, whatever passes by afterwards. */
export function settleService<Plan extends string>(drivers: RoadDrivers | undefined, id: string, needed: boolean, place: number, plan: Plan): Plan | "hold-rear" {
  const run = drivers && runs.get(drivers)?.get(id);
  if (run?.arrived && Math.abs(run.lane.stop - place) <= UNIT && (needed || plan !== "hold-rear")) run.settled ??= plan;
  else if (run && needed) run.settled ??= "hold-rear";
  return (run?.settled ?? plan) as Plan | "hold-rear";
}

const metresIn = (lane: ServiceLane, t: number): number => lerp(lane.timetable, t / TICK);
const end = (lane: ServiceLane): number => (lane.stop - lane.start) * CITY_UNIT;

/** A place in the lane it borrows, `at` along its route, as wide as the vehicle needs it. */
const borrowed = (lane: ServiceLane, corridor: PassingCorridor, at: number): ObstacleBox => {
  const [x, , z, h] = sampleRoadRoute(lane.route, Math.min(lane.route.length, at), lane.side, lane.scale), cos = Math.cos(h), sin = Math.sin(h);
  return { kind: "flow", x: x - sin * corridor.shift, z: z + cos * corridor.shift, fx: cos, fz: sin, hl: .3 * UNIT, hw: (lane.body.halfWidth + ROOM) * UNIT };
};
/** Whether somebody drives in the lane it borrows, also with only the nose or tail in it: its own way (1) or towards it (-1). */
const uses = (lane: ServiceLane, corridor: PassingCorridor, from: number, to: number, boxes: readonly ObstacleBox[], way: 1 | -1): boolean => {
  for (let at = from; at <= to; at += 3 * UNIT) {
    const b = borrowed(lane, corridor, at);
    if (boxes.some(o => {
      const dx = o.x - b.x, dz = o.z - b.z;
      return way * (o.fx * b.fx + o.fz * b.fz) > .7 && Math.abs(dx * b.fx + dz * b.fz) < Math.max(2 * UNIT, o.hl) && Math.abs(dz * b.fx - dx * b.fz) < b.hw + o.hw;
    })) return true;
  }
  return false;
};
/** Holds the oncoming lane beyond the wreck from shortly before a vehicle needs it until it is back in its own. What
 * already drives there leaves it first, and a second lane the same way needs no bar. */
export function serviceGate({ lane, d, arrived }: ServiceMoment, others: readonly ObstacleBox[]): ObstacleBox[] {
  const { corridor: c } = lane;
  if (!c || arrived || d < c.in0 - 60 * UNIT || d > c.out1 - 4 * UNIT) return [];
  const last = c.out1 + 4 * UNIT;
  return uses(lane, c, Math.max(c.in0, d), last, others, 1) ? [] : [borrowed(lane, c, last)];
}

/** Free metres ahead, up to SIGHT. It looks over the whole stretch beside the wreck before it leaves its own lane. */
function freeAhead(lane: ServiceLane, m: number, boxes: readonly ObstacleBox[]): number {
  const { body, corridor } = lane, hl = body.halfLength * UNIT, hw = body.halfWidth * UNIT;
  const hit = (at: number): ObstacleBox | undefined => {
    const p = lanePose(lane, lane.start + at * UNIT), c = Math.cos(p.heading), s = Math.sin(p.heading);
    return boxes.find(b => Math.abs(b.x - p.x) < 9 && Math.abs(b.z - p.z) < 9 && boxOverlap(p.x, p.z, c, s, hl, hw, b.x, b.z, b.fx, b.fz, b.hl, b.hw, .06 * UNIT) > 0);
  };
  const here = lanePose(lane, lane.start + m * UNIT), c = Math.cos(here.heading), s = Math.sin(here.heading), last = end(lane);
  const inFront = (b: ObstacleBox) => (b.x - here.x) * c + (b.z - here.z) * s > hl * .5;
  let free = SIGHT;
  for (let k = 0; k <= SIGHT && m + k <= last; k++) { const b = hit(m + k); if (b && (k > 0 || inFront(b))) { free = k; break; } }
  // Behind a waiting car it keeps the room it needs to swing out, until its plan leads past that car.
  if (free < SIGHT && m + free < last - 1 && (!corridor || lane.start + m * UNIT < corridor.in0)) free = Math.max(Math.min(free, GAP), free - SWING);
  if (corridor) {
    const from = (corridor.in0 - lane.start) * CITY_UNIT, to = Math.min(last, (corridor.out1 - lane.start) * CITY_UNIT);
    if (m < from && from - m < SIGHT) {
      let shut = uses(lane, corridor, corridor.in0, corridor.out1 + 3 * UNIT, boxes, -1);
      for (let k = from; !shut && k <= to; k += 1.5) shut = Boolean(hit(k));
      if (shut) free = Math.min(free, Math.max(0, from - m - .5) + GAP);
    }
  }
  return free;
}

/** Drives a service vehicle on to `t` (seconds since the mistake) and tells where it is. Undefined before it comes into being. */
export function driveService(
  drivers: RoadDrivers | undefined, id: string, plan: ServiceLane, enters: number, t: number, boxes: () => readonly ObstacleBox[], advance: boolean,
): ServiceMoment | undefined {
  const moment = (lane: ServiceLane, m: number, moving: boolean, arrived: boolean): ServiceMoment => ({ d: arrived ? lane.stop : lane.start + m * UNIT, lane, moving, arrived });
  if (!drivers) {
    if (t < enters) return undefined;
    const m = metresIn(plan, t - enters), done = m >= end(plan) - .05;
    return moment(plan, m, !done, done);
  }
  let mine = runs.get(drivers);
  if (!mine) runs.set(drivers, (mine = new Map()));
  let run = mine.get(id);
  if (!run) {
    if (t < enters || !advance) return undefined;
    let m = metresIn(plan, t - enters);
    const around = m > 1 && m < end(plan) - .05 ? boxes() : [];
    while (around.length && m > 0 && freeAhead(plan, m, around) < GAP) m = Math.max(0, m - 1.5);
    const arrived = m >= end(plan) - .05;
    mine.set(id, run = { lane: plan, t, m, v: arrived ? 0 : lerp(plan.speed, m), beforeT: t, beforeM: m, arrived });
  } else if (advance && t > run.t + 1e-6) {
    run.beforeT = run.t; run.beforeM = run.m;
    if (!run.arrived) {
      if (plan !== run.lane && plan.start <= run.lane.start + run.m * UNIT) {
        // A new plan counts only from a place and at a speed that both plans share.
        const m = (run.lane.start + run.m * UNIT - plan.start) * CITY_UNIT;
        if (m < end(plan) && Math.abs(lerp(plan.lateral, m) - lerp(run.lane.lateral, run.m)) < .02 * UNIT && lerp(plan.speed, m) > run.v * .85) {
          run.beforeM += m - run.m; run.m = m; run.lane = plan;
        }
      }
      const { lane } = run, { body } = lane, near = boxes(), n = Math.max(1, Math.min(48, Math.ceil((t - run.t) / .12))), dt = (t - run.t) / n, last = end(lane);
      for (let k = 0; k < n && !run.arrived; k++) {
        const free = freeAhead(lane, run.m, near), stop = Math.sqrt(2 * body.brake * Math.max(0, free - GAP));
        run.v = Math.max(0, run.v - 7 * dt, Math.min(run.v + body.pull * dt, stop, Math.max(.35, lerp(lane.speed, run.m))));
        const way = Math.min(run.v * dt, Math.max(0, free - .4), last - run.m);
        if (way < 1e-4) run.v = 0;
        run.m += way;
        if (run.m >= last - .05) { run.m = last; run.v = 0; run.arrived = true; }
      }
    }
    run.t = t;
  }
  const f = run.t > run.beforeT ? Math.max(0, Math.min(1, (t - run.beforeT) / (run.t - run.beforeT))) : 1;
  if (t < run.beforeT - 1e-6 && run.beforeT === run.t) return undefined;
  const m = run.beforeM + (run.m - run.beforeM) * f;
  return moment(run.lane, m, run.m - run.beforeM > .005, run.arrived && f >= 1 - 1e-9);
}

/** An ordinary drive can take over: it is out of the way beside the wreck, or `past` it, and the step that brought it here is
 * drawn to the end. Else it would hop the rest of that step. */
export const ready = (m: ServiceMoment, past = false): boolean => !m.moving && (past || m.arrived || Math.abs(lanePose(m.lane, m.d).lat) < .5 * UNIT);
/** How far it stands beside its lane. */
export function beside({ lane, d }: ServiceMoment): readonly [number, number, number] {
  const p = lanePose(lane, d), [x, , z, h] = sampleRoadRoute(lane.route, d, lane.side, lane.scale);
  return [p.x - x, p.z - z, p.heading - h];
}
export const boxOf = (p: RoadTrafficPose): ObstacleBox => {
  const [hl, hw] = vehicleHalfExtents(p), h = p.heading ?? 0;
  return { id: p.id, kind: "flow", x: p.at![0]!, z: p.at![2]!, fx: Math.cos(h), fz: Math.sin(h), hl, hw };
};
/** The other vehicles on the road near the accident, patrols on call too, or only those that stand there if asked. */
export function roadBodies(drivers: RoadDrivers | undefined, at: readonly [number, number], standing = false): ObstacleBox[] {
  return (drivers?.near?.(at[0], at[1], 190 * UNIT) ?? []).filter(b => (b.turn >= 0 || (b.turn === -2 && !b.passable && !b.incident)) && !b.hidden && (!standing || b.speed < 1e-3))
    .map(b => ({ kind: "flow", x: b.x, z: b.z, fx: b.cos, fz: b.sin, hl: b.long, hw: b.wide }));
}
