// Decode the session's accident at a particular instant. All times are seconds since the driver made the mistake.
// No camera, frame counter or playback rate enters the tracks, the queue or the clearing operation.
import { driversOnFoot } from "./street-accident-bystanders.ts";
import type { RoadDrivers } from "./street-car-following.ts";
import type { CityMap } from "./city-map-data.ts";
export { bystanders } from "./street-accident-bystanders.ts";
import { CITY_UNIT } from "@noopolis/model";
import type { RoadAccident, ThroughFlow } from "../../../core/index.ts";
import { crashPose, metres, roadVehicleSize, VEHICLE_SIZES, type CrashAppearance } from "../../../shared/layout/index.ts";
import { readMotion } from "./street-accident-record.ts";
import { roadCarBody } from "./street-accident-body.ts";
import { sampleRoadRoute } from "./street-traffic-routes.ts";
import type { RoadTrafficPose, ViewRoadTraffic } from "./street-traffic-types.ts";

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
  if (Math.abs(x) > 14 || Math.abs(z) > 14 || Math.abs(a.at![1]! - b.at![1]!) > 1.6) return Infinity;
  const axis = (p: RoadTrafficPose) => {
    if (p.mode === "walk") {
      // The path check expands the passing vehicle along its own axes, including its corners.
      const h = (p === a ? b : a).heading ?? 0;
      return { c: Math.cos(h), s: Math.sin(h), l: .8 / U, w: .8 / U };
    }
    const { length, width } = p.tow?.kind === "flatbed" ? { length: 9, width: 2.3 }
      : p.tow ? { length: .45, width: .65 }
      : p.mode === "bus" || p.mode === "tram" ? VEHICLE_SIZES[p.mode] : roadVehicleSize(p.mode);
    const unit = metres(.5) * (p.scale ?? scale), body = p.damage?.body;
    // The undented stand-in can be narrower than the deformed body. Keep passing cars clear of both.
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
    drivers.block(p.at![0]!, p.at![2]!, p.heading!, length * unit, width * unit, false, false, 0, true);
  }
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
      const dents = made.cars[i]!.wreck, elapsed = t - made.rest - 4 - i * 1.2;
      const damage: CrashAppearance = { pose: p, body: bodies[i]!, dents, right: view.driveSide === "left",
        ...(elapsed >= 0 && t < LEAVE - 2 && { driver: { id: "driver/" + dents.seed, elapsed, ...(i && { returningIn: LEAVE - 2 - t }) } }),
        ...(!i && t >= LEAVE - 2 && { driver: "gone" as const }),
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
    let last = stop(first, 0);
    for (const [i, car] of a.queue.entries()) {
      reserved.add(car.id);
      const away = t - RELEASE - i * 1.3, drive = queue[i]!;
      const distance = t < 0 ? approach(car) : first.distance + (drive(t) + run(away, 8)) / U;
      onLane(car.id, car.mode, first.route, distance, t < 0 || away > 0 || drive(t + .2) - drive(t) > .02);
      last = distance;
    }
    if (t >= 14 && t < POLICE)
      onLane("response/triangle/" + a.seed, "signal", first.route, Math.max(0, last - 9 / U), false, { tow: { kind: "triangle" } });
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
      const gap = bodies[0]!.nose + 5.2, d = stop(first, 0) + (gap + run(HOOK - t, 5) + run(t - TOW, 4.5)) / U;
      if (d > view.routes[first.route]!.length) {
        if (t >= TOW) {
          const index = poses.findIndex(p => p.id === first.id);
          if (index >= 0) poses.splice(index, 1);
        }
        continue;
      }
      const [x, y, z, h] = place(first.route, d), wreck = poses.find(p => p.id === first.id);
      // A low pair of wheel skates lifts the car before it slides over the deck. It settles
      // between the rails before the truck pulls away. Both then follow one rigid frame.
      const lift = ease((t - HOOK) / 4), slide = ease((t - HOOK - 4) / 11);
      const height = 1.06 * lift - .1 * ease((t - HOOK - 15) / 3), bed = 1.25;
      const reach = (gap - bed) * ease((t - HOOK + 3) / 3) * (1 - slide);
      if (wreck?.at && t >= HOOK) {
        const [px, , pz] = wreck.at;
        wreck.at = [px! + (x - Math.cos(h) * bed / U - px!) * slide, y + height / U,
          pz! + (z - Math.sin(h) * bed / U - pz!) * slide];
        wreck.heading = turn(wreck.heading!, h, slide);
        wreck.moving = t < HOOK + 18 || t > TOW;
        wreck.waiting = !wreck.moving;
      }
      onLane("response/tow/" + a.seed, "van", first.route, d, t < HOOK || t > TOW, {
        tow: { kind: "flatbed", amber: t % .82 < .38, loaded: slide === 1, reach, height },
      });
    }
  }
  return { poses, reserved };
}
