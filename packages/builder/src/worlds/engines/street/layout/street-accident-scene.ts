// Decode the session's accident at a particular instant. All times are seconds since the driver made the mistake.
// No camera, frame counter or playback rate enters the tracks, the queue or the clearing operation.
export { bystanders } from "./street-accident-bystanders.ts";
import { CITY_UNIT } from "@noopolis/model";
import type { RoadAccident, ThroughFlow } from "../../../core/index.ts";
import { crashPose, metres, roadVehicleSize, type CrashAppearance } from "../../../shared/layout/index.ts";
import { readMotion } from "./street-accident-record.ts";
import { roadCarBody } from "./street-accident-body.ts";
import { sampleRoadRoute } from "./street-traffic-routes.ts";
import type { RoadTrafficPose, ViewRoadTraffic } from "./street-traffic-placement.ts";

const POLICE = 36, LEAVE = 88, HOOK = 123, TOW = 144, RELEASE = 166;
const U = CITY_UNIT;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const run = (s: number, speed: number) => Math.max(0, s) * speed * Math.min(.5, Math.max(0, s) / 8) + Math.max(0, s - 4) * speed / 2;
const turn = (a: number, b: number, f: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
type Car = RoadAccident["cars"][number];

function tracks(a: RoadAccident) {
  return { ...readMotion(a.motion), bodies: a.cars.map(car => roadCarBody(car.mode)) };
}

// The same accident travels with many contiguous frames, including a seek through the recording.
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

// A bumper can touch without the two bodies sharing any space. Test the projections on both
// cars' axes, so an oncoming car in the other lane stays visible when it passes a wreck.
function separation(a: RoadTrafficPose, b: RoadTrafficPose, scale: number) {
  const x = b.at![0]! - a.at![0]!, z = b.at![2]! - a.at![2]!;
  if (Math.abs(x) > 4 || Math.abs(z) > 4) return Infinity;
  const axis = (p: RoadTrafficPose) => {
    const { length, width } = roadVehicleSize(p.mode);
    const unit = metres(.5) * (p.scale ?? scale);
    return { c: Math.cos(p.heading ?? 0), s: Math.sin(p.heading ?? 0), l: length * unit, w: width * unit };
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

export interface AccidentScene { readonly poses: RoadTrafficPose[]; readonly reserved: Set<string> }
export function accidentScene(view: ViewRoadTraffic, road: NonNullable<ThroughFlow["road"]>, tick: number, seconds: number, scale: number): AccidentScene {
  const poses: RoadTrafficPose[] = [], reserved = new Set<string>();
  for (const a of road.accidents) {
    const t = (tick - road.start - a.tick) * seconds;
    if (tick - road.start >= a.clear) continue;
    const { made, bodies, queue } = replay(a), first = a.cars[0]!;
    const place = (route: number, distance: number) => sampleRoadRoute(view.routes[route]!, distance, view.driveSide, scale);
    const onLane = (id: string, mode: string, route: number, distance: number, moving: boolean, extra?: Partial<RoadTrafficPose>) => {
      if (distance < 0 || distance > view.routes[route]!.length) return;
      const [x, y, z, heading] = place(route, distance);
      poses.push({ id, vehicleId: id, mode, at: [x, y, z], heading, scale, moving, waiting: !moving, ...extra });
    };
    // Approach speeds converge into the last second of braking. Faster trailing traffic cannot
    // be extrapolated backwards through the car ahead, even when the approach spans a long tick.
    const approach = (car: { distance: number; speed: number }) =>
      car.distance + (first.speed * t + (car.speed - first.speed) * Math.max(-.25, t)) / U;
    const stop = (car: Car, i: number) => {
      const p = crashPose(made, i, made.rest), dx = p.x - car.at[0], dz = p.z - car.at[1];
      return car.distance + (dx * Math.sin(car.heading) + dz * Math.cos(car.heading)) / U;
    };
    const start = poses.length;
    for (const [i, car] of a.cars.entries()) {
      reserved.add(car.id);
      const leave = i ? LEAVE : TOW, roll = run(t - leave, i ? 7 : 4.5);
      const p = crashPose(made, i, t);
      const damage: CrashAppearance = { pose: p, body: bodies[i]!, dents: made.cars[i]!.wreck, right: view.driveSide === "left",
        ...(!i && t >= made.contact && t < TOW && { debris: { crash: made, bodies, at: a.at, time: t } }) };
      const distance = t < 0 ? approach(car) : stop(car, i) + roll / U;
      if (distance < 0 || distance > view.routes[car.route]!.length || t > RELEASE) continue;
      const [x, y, z, h] = place(car.route, distance);
      const f = t < 0 ? 1 : ease(roll / 6), from = Math.PI / 2 - p.heading;
      const heading = t < 0 ? turn(h, from, ease(1 + t / .7)) : turn(from, h, f);
      const x0 = a.at[0] + p.x / U, z0 = a.at[1] + p.z / U;
      const moving = t < made.rest || roll > 0;
      poses.push({ id: car.id, vehicleId: car.id, mode: car.mode, heading, at: [x0 + (x - x0) * f, y, z0 + (z - z0) * f],
        scale: scale * (damage.body.nose - damage.body.tail) / roadVehicleSize(car.mode).length, moving, waiting: !moving, damage });
    }
    // The undamaged silhouettes in the other looks share the same centres. Fit them between
    // the two bumpers as the metal gives way. The detailed meshes deform at their actual size.
    if (poses.length === start + 2) {
      const first = poses[start]!, second = poses[start + 1]!, fit = separation(first, second, scale);
      if (fit < 1) { first.scale = first.scale! * fit; second.scale = second.scale! * fit; }
    }
    for (const [i, car] of a.queue.entries()) {
      reserved.add(car.id);
      const away = t - RELEASE - i * 1.3, drive = queue[i]!;
      const distance = t < 0 ? approach(car) : first.distance + (drive(t) + run(away, 8)) / U;
      onLane(car.id, car.mode, first.route, distance, t < 0 || away > 0 || drive(t + .2) - drive(t) > .02);
    }
    const ahead = Math.max(...a.cars.map((car, i) => {
      const p = crashPose(made, i, made.rest);
      return first.distance + (p.x * Math.sin(first.heading) + p.z * Math.cos(first.heading)) / U;
    }));
    if (t > POLICE - 12 && t < LEAVE - 2) {
      const city = road.city.replace(/-(ndsm|zehlendorf|almagro)$/, "");
      const d = ahead + (6.6 + run(POLICE - t, 7) + run(t - LEAVE + 14, 8)) / U;
      const moving = t < POLICE || t > LEAVE - 14;
      // The patrol approaches nose first, then backs clear with the light bar on.
      onLane("response/police/" + a.seed, "drive", first.route, d, moving,
        { heading: place(first.route, d)[3] + Math.PI, response: { model: city + "-police", siren: moving, flash: t % .64 < .32 ? "port" : "starboard" } });
    }
    if (t > HOOK - 18 && t < RELEASE) {
      const d = stop(first, 0) + (bodies[0]!.nose + 4.7 + run(HOOK - t, 5) + run(t - TOW, 4.5)) / U;
      const wreck = t >= HOOK && poses.find(p => p.id === first.id);
      // The recovery vehicle reverses in and couples to the front axle before pulling away.
      const axle = bodies[0]!.axles[0] / U;
      onLane("response/tow/" + a.seed, "van", first.route, d, t < HOOK || t > TOW, wreck ? {
        tow: [wreck.at![0]! + Math.cos(wreck.heading!) * axle, wreck.at![2]! + Math.sin(wreck.heading!) * axle],
      } : undefined);
    }
  }
  return { poses, reserved };
}
