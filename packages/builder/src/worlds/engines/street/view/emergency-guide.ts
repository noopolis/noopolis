// A patrol or an ambulance keeps to its timetable until an accident lies on its way. From there it drives by sight: it
// brakes for what stands ahead, waits, and catches up afterwards. Without an accident in the city nothing here applies.
import { smooth } from "../../../core/index.ts";
import { metres, roadVehicleSize, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import type { PatrolRoute } from "../layout/emergency-routes.ts";
import { boxOverlap } from "../layout/street-box-overlap.ts";
import { sampleSmoothedLaneCurve } from "../layout/street-road-curves.ts";

/** A vehicle on call, the road it drives and how far along it its timetable says it is. */
export interface PlannedPatrol { readonly pose: TrafficPose; readonly route: PatrolRoute; readonly travel: number }
/** How far behind and beside its timetable a vehicle was drawn, and where that timetable had it. */
interface Drawn { readonly along: number; readonly aside: number; readonly x: number; readonly z: number }
interface Guided { plan: PlannedPatrol; travel: number; speed: number; aside: number; tick: number; shown?: TrafficPose }

const NEAR = 140, LOOK = 32, GAP = 1.6, STEP = 1, CROSSING = 7;
const PULL = 2.4, BRAKE = 4, TURN = .9;
const wrap = (v: number, m: number): number => ((v % m) + m) % m;
const solid = (p: TrafficPose): boolean => Boolean(p.at) && !p.parked && !p.offstage && p.mode !== "signal" && p.mode !== "walk" && p.mode !== "cycle";

export function patrolSize(p: TrafficPose): readonly [length: number, width: number] {
  if (p.tow?.kind === "flatbed") return [9, 2.3];
  const size = p.mode === "bus" || p.mode === "tram" ? VEHICLE_SIZES[p.mode] : roadVehicleSize(p.mode);
  return [size.length, size.width];
}

export function patrolGuide(scale: number) {
  const unit = metres(1) * scale, active = new Map<string, Guided>(), last = new Map<string, Drawn>();
  let due = new Map<string, PlannedPatrol>();
  const at = (r: PatrolRoute, travel: number) => sampleSmoothedLaneCurve(r.curve.points, r.curve.cumLen, r.curve.headings,
    r.start + (r.open ? Math.max(0, Math.min(r.length, travel)) : wrap(travel, r.length)));

  /** Metres of free road ahead of a vehicle, at most LOOK, and the speed its bends allow. */
  const ahead = (plan: PlannedPatrol, travel: number, others: readonly TrafficPose[]) => {
    const [length, width] = patrolSize(plan.pose), l = length / 2 * unit, w = width / 2 * unit, y = plan.pose.at![1]!;
    const [x0, , z0, h0] = at(plan.route, travel), c0 = Math.cos(h0!), s0 = Math.sin(h0!), near = others.flatMap(o => {
      if (o.id === plan.pose.id || !solid(o) || Math.abs(o.at![1]! - y) > 1.5 * unit || Math.hypot(o.at![0]! - x0!, o.at![2]! - z0!) > (LOOK + 16) * unit) return [];
      // What drives across its way is met where it will be in a moment.
      const [ol, ow] = patrolSize(o), h = o.heading ?? 0, c = Math.cos(h), s = Math.sin(h), on = o.moving && Math.abs(c * c0 + s * s0) < .7 ? CROSSING * unit : 0;
      return [{ x: o.at![0]! + c * on / 2, z: o.at![2]! + s * on / 2, c, s, l: (ol / 2) * unit + on / 2, w: ow / 2 * unit }];
    });
    const hits = (m: number, pad: number) => {
      const [x, , z, h] = at(plan.route, travel + m * unit), c = Math.cos(h!), s = Math.sin(h!);
      return near.filter(o => boxOverlap(x!, z!, c, s, l, w, o.x, o.z, o.c, o.s, o.l, o.w, pad * unit) > 0);
    };
    // Whatever already touches from behind or beside does not hold it back.
    const beside = new Set(hits(0, .1).filter(o => (o.x - x0!) * c0 + (o.z - z0!) * s0 < l * .5));
    let free = LOOK, bend = Infinity, before = h0!;
    for (let m = 0; m <= LOOK; m += STEP) {
      if (free === LOOK && hits(m, .1).some(o => !beside.has(o))) free = m;
      const [, , , h] = at(plan.route, travel + (m + 2) * unit), change = Math.abs(Math.atan2(Math.sin(h! - before), Math.cos(h! - before)));
      const fits = change > 1e-3 ? TURN * (m ? STEP : 2) / change : Infinity;
      bend = Math.min(bend, Math.sqrt(Math.max(1.5, fits) ** 2 + 2 * BRAKE * m));
      before = h!;
    }
    return { free, bend, touches: hits(0, .1).length > 0 };
  };

  const guide = (planned: readonly PlannedPatrol[], base: readonly TrafficPose[], tick: number, step: number, map: CityMap) => {
    const hazards = base.filter(p => p.at && (p.damage || p.tow));
    due = new Map(planned.map(p => [p.pose.id!, p]));
    if (!hazards.length && !active.size) return { units: planned.map(p => p.pose), guided: [] as TrafficPose[], calm: undefined };
    const away = (p: TrafficPose) => hazards.reduce((d, hz) => Math.min(d, Math.hypot(p.at![0]! - hz.at![0]!, p.at![2]! - hz.at![2]!)), Infinity) / unit;
    for (const [id, g] of active) {
      const now = due.get(id);
      if (now) g.plan = now;
      if (tick < g.tick || (tick - g.tick) * step > 30) active.delete(id);
    }
    for (const p of planned) {
      if (active.has(p.pose.id!) || away(p.pose) > NEAR) continue;
      const [x, , z] = p.pose.at!, seen = last.get(p.pose.id!), shown = seen && Math.hypot(seen.x - x!, seen.z - z!) < 20 * unit ? seen : undefined;
      const lag = Math.max(-3 * unit, Math.min(0, shown?.along ?? 0));
      const g: Guided = { plan: p, travel: p.travel + lag, speed: p.pose.moving ? p.pose.response?.siren ? 11 : 7 : 0, aside: shown?.aside ?? 0, tick };
      // Coming into an accident that is already there, it stands behind the last car.
      if (!shown) for (let back = 0; back <= 150; back += 1.5) {
        const { free, touches } = ahead(g.plan, g.travel, base);
        if (free >= GAP && !touches) break;
        g.travel -= 1.5 * unit;
      }
      active.set(p.pose.id!, g);
    }
    const guided: TrafficPose[] = [], others = [...base, ...planned.filter(p => !active.has(p.pose.id!)).map(p => p.pose), ...[...active.values()].map(g => g.shown ?? g.plan.pose)];
    for (const [id, g] of active) {
      const { route, pose } = g.plan, seconds = (tick - g.tick) * step, n = Math.ceil(seconds / .1), dt = n ? seconds / n : 0;
      const cruise = pose.response?.siren ? 11.5 : 8.5;
      let late = 0;
      for (let k = 0; k < Math.max(1, n); k++) {
        const { free, bend } = ahead(g.plan, g.travel, others);
        late = (g.plan.travel - g.travel) / unit;
        if (!route.open) { const lap = route.length / unit; late = wrap(late + lap / 2, lap) - lap / 2; }
        if (Math.abs(late) < .6 && free > 10 && Math.abs(g.aside) < .02 * unit && away(pose) > NEAR && due.has(id)) { active.delete(id); break; }
        const stop = Math.sqrt(2 * BRAKE * Math.max(0, free - GAP));
        const want = Math.min(stop, bend, late > 0 ? cruise + Math.min(3, late * .2) : Math.max(2, cruise + late * .5));
        g.speed = Math.max(0, Math.min(want, g.speed + PULL * dt), g.speed - 2 * BRAKE * dt);
        const way = free < .2 ? 0 : Math.min(g.speed * dt, Math.max(0, free - .5));
        if (!way && dt) g.speed = 0;
        g.travel += way * unit;
        g.aside -= Math.sign(g.aside) * Math.min(Math.abs(g.aside), .25 * way * unit);
      }
      if (!active.has(id)) continue;
      g.tick = tick;
      if (!due.has(id) && g.travel >= route.length - .1) { active.delete(id); continue; }
      const [x, y, z, heading] = at(route, g.travel), px = x! - Math.sin(heading!) * g.aside, pz = z! + Math.cos(heading!) * g.aside;
      const body: TrafficPose = { ...pose }, moving = g.speed > .05;
      delete body.motion;
      g.shown = { ...body, at: [px, y! + map.groundOffset(px, pz), pz], heading, moving, waiting: !moving };
      guided.push(g.shown); others[others.findIndex(o => o.id === id)] = g.shown;
    }
    return { units: planned.filter(p => !active.has(p.pose.id!)).map(p => p.pose), guided, calm: (p: TrafficPose) => smooth(100, NEAR, away(p)) };
  };
  return Object.assign(guide, {
    /** Where the timetable's own vehicles were drawn, so the first metres by sight start from there. */
    drawn(poses: readonly TrafficPose[]) {
      last.clear();
      for (const { id, at: spot } of poses) {
        const plan = id && due.get(id)?.pose;
        if (!plan || !spot) continue;
        const [x, , z] = plan.at!, h = plan.heading!, dx = spot[0]! - x!, dz = spot[2]! - z!;
        last.set(id, { along: dx * Math.cos(h) + dz * Math.sin(h), aside: dz * Math.cos(h) - dx * Math.sin(h), x: x!, z: z! });
      }
    },
    held: (): readonly TrafficPose[] => [...active.values()].flatMap(g => g.shown ? [g.shown] : []),
  });
}
