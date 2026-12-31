// Keep the fixed-step simulation samples in the visit. A seek can land at impact without running any physics in the view.
import { CITY_UNIT } from "@noopolis/model";
import type { RoadAccident } from "../../../core/index.ts";
import { crashPose, followCar, roadVehicleSize, type Crash, type CarBreak } from "../../../shared/layout/index.ts";
import { roadCarBody } from "./street-accident-body.ts";

type Drivers = Pick<RoadAccident, "cars" | "queue">;

/** Preserve each float exactly in JSON recording lines as well as messages between workers. */
function pack(values: Float32Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(values.buffer, values.byteOffset, values.byteLength)));
}
function read(s: string): Float32Array {
  return new Float32Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
}

interface RecordCar {
  track: string; hit: number; hazards: number; growth: readonly number[]; jerk: string;
  wreck: { crush: string; high: string; way: string; broken: readonly CarBreak[]; seed: number };
}
interface Motion { step: number; samples: number; contact: number; rest: number; cars: RecordCar[]; follows: string[] }

export function recordMotion(made: Crash, { cars, queue }: Drivers): string {
  const first = cars[0]!, h = first.heading;
  let end = (s: number) => {
    const p = crashPose(made, 0, s);
    return p.x * Math.sin(h) + p.z * Math.cos(h) + roadCarBody(first.mode).tail;
  };
  const follows = queue.map(car => {
    const nose = roadVehicleSize(car.mode).length / 2, before = end;
    const track = followCar({ at: (car.distance - first.distance) * CITY_UNIT, speed: car.speed, nose }, before, s => (before(s + .05) - before(s)) * 20, 40);
    end = s => track[Math.min(track.length - 1, Math.round(s * 60))]! - nose;
    // A tenth of a second between points resolves even hard braking to a centimetre.
    return pack(track.filter((_, n) => n % 6 === 0));
  });
  const result: Motion = { ...made, follows, cars: made.cars.map(({ track, jerk, wreck, ...rest }) => ({
    // Dent growth uses the same precision as the tracks so workers agree on the last bit.
    ...rest, growth: rest.growth.map(Math.fround), track: pack(track), jerk: pack(jerk),
    wreck: { ...wreck, crush: pack(wreck.crush), high: pack(wreck.high), way: pack(wreck.way) },
  })) };
  return JSON.stringify(result);
}

export function readMotion(data: string) {
  const { follows, cars, ...rest } = JSON.parse(data) as Motion;
  const made: Crash = { ...rest, cars: cars.map(({ track, jerk, wreck, ...times }) => ({
    ...times, track: read(track), jerk: read(jerk),
    wreck: { ...wreck, crush: read(wreck.crush), high: read(wreck.high), way: read(wreck.way) },
  })) };
  const queue = follows.map(value => {
    const track = read(value);
    return (s: number) => {
      const t = Math.max(0, Math.min(track.length - 1, s * 10)), n = Math.floor(t);
      return track[n]! + ((track[n + 1] ?? track[n]!) - track[n]!) * (t - n);
    };
  });
  return { made, queue };
}

/** Until the mistake all of them drive as fast as the first car. So many seconds before it each one starts to change to
 * its own speed, as gently as the car in front leaves room for. */
export function settling(a: RoadAccident): Map<string, number> {
  const first = a.cars[0]!, times = new Map<string, number>();
  const row = [...a.cars, ...a.queue].sort((p, q) => q.distance - p.distance);
  let front = Infinity;
  for (const car of row) {
    const slower = first.speed - car.speed, half = roadVehicleSize(car.mode).length / 2, sameRoad = !("route" in car) || car.route === first.route;
    const room = sameRoad ? (front - car.distance) * CITY_UNIT - half - 1.2 : Infinity;
    const wish = Math.min(5, Math.abs(slower) / 3.4), T = Math.max(.25, slower > 0 ? Math.min(wish, 2 * Math.max(0, room) / slower) : wish);
    times.set(car.id, T);
    if (sameRoad) front = car.distance + (slower * T / 2 - half) / CITY_UNIT;
  }
  return times;
}
