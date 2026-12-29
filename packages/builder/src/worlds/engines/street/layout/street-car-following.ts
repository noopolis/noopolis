// How the cars in view drive to their places. Where a car's place is follows from the clock alone
// (street-signal-queue.ts); a place may run through another car's, or step back by a car length. The car itself goes
// there as a driver does: it keeps its distance to whoever is in its way, stops at a red light, and is a little faster
// than its pace until it is at its place again. One that lost a good part of its road waits out of sight at the end of it.
import { VEHICLE_SIZES } from "../../../shared/layout/index.ts";

/** A car on its road this moment, in world units and the road's ticks. */
export interface DrivenCar {
  /** Where it is on its road, and how far it has come in all. */
  dist: number; travel: number; speed: number; accel: number;
  /** Out of sight at the end of its road until its place starts again. */
  hidden: boolean;
}
interface Seen extends DrivenCar { at: number; place: number; x: number; z: number; cos: number; sin: number; long: number; wide: number; turn: number; stuck: number }
export type RoadSpot = readonly [x: number, y: number, z: number, heading: number];
export interface Drive {
  readonly id: string;
  /** Where its place is on its road of `length`, and the units a tick it covers at its pace. */
  readonly place: number; readonly length: number; readonly pace: number;
  /** Its drawn length, and world units per metre. */
  readonly long: number; readonly metre: number;
  /** The seconds of its drive in a tick. */
  readonly tickSeconds: number;
  readonly at: (dist: number) => RoadSpot;
  /** The way left to a stop line that holds cars now. */
  readonly red: (dist: number) => number;
}
export interface RoadDrivers {
  /** Drives a car on to this moment; nothing for one that was not in view. */
  drive(car: Drive): DrivenCar | undefined;
  /** Whether nobody stands there, so that a car may come into view. */
  free(x: number, z: number, long: number): boolean;
  enter(car: Drive, dist: number, hidden: boolean): DrivenCar;
}

/** A step of the clock longer than this (ticks) is a jump to another moment. */
export const JUMP = 3;
const CELL = 9, AHEAD = 10, CATCH_UP = 1.25, FOLLOW = .5;
const BRAKE_MPS2 = 3.4, PULL_AWAY_MPS2 = 2.4, GAP_M = 1.4, SIDE_M = .15, PATIENCE = 8;

export function roadDrivers(): RoadDrivers & { begin(road: number): void; clear(): void } {
  const seen = new Map<string, Seen>();
  let road = 0, turns = 0, grid = new Map<number, Seen[]>();
  const cell = (v: number): number => Math.floor(v / CELL), key = (x: number, z: number): number => x * 0x100000 + z;
  const hold = (car: Seen): void => {
    const k = key(cell(car.x), cell(car.z)), list = grid.get(k);
    if (list) list.push(car); else grid.set(k, [car]);
  };
  const stand = (car: Seen, [x, , z, heading]: RoadSpot): void => { car.x = x; car.z = z; car.cos = Math.cos(heading); car.sin = Math.sin(heading); };
  // The cars within half a cell of a place and some more, in one list that is used again each time.
  const found: Seen[] = [];
  const near = (x: number, z: number): readonly Seen[] => {
    found.length = 0;
    const cx = cell(x - CELL / 2), cz = cell(z - CELL / 2);
    for (let i = cx; i <= cx + 1; i++) for (let j = cz; j <= cz + 1; j++) {
      const list = grid.get(key(i, j));
      if (list) for (let n = 0; n < list.length; n++) found.push(list[n]!);
    }
    return found;
  };
  /** The way between the nose of a car and another one in its lane, if it has that before it. */
  const gapTo = (car: Seen, other: Seen, side: number): number => {
    const dx = other.x - car.x, dz = other.z - car.z, along = dx * car.cos + dz * car.sin;
    if (along <= 0 || Math.abs(dz * car.cos - dx * car.sin) > car.wide + other.long + side) return Infinity;
    const cos = Math.abs(car.cos * other.cos + car.sin * other.sin), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    if (Math.abs(dz * car.cos - dx * car.sin) > car.wide + other.long * sin + other.wide * cos + side) return Infinity;
    return along - car.long - other.long * cos - other.wide * sin;
  };
  const roomAt = ([x, , z]: RoadSpot, half: number): boolean => {
    for (const car of near(x, z)) if (!car.hidden && Math.hypot(car.x - x, car.z - z) < car.long + half + SIDE_M) return false;
    return true;
  };
  return {
    begin(now) {
      if (now === road) return;
      const before = road;
      road = now;
      grid = new Map();
      for (const [id, car] of seen) if (road - car.at > JUMP) seen.delete(id); else if (car.at === before && !car.hidden) hold(car);
    },
    clear() { seen.clear(); grid.clear(); },
    free: (x, z, long) => roomAt([x, 0, z, 0], long / 2),
    enter({ id, place, long, metre, pace, at }, dist, hidden) {
      const car: Seen = { dist, travel: dist, speed: pace, accel: 0, hidden, at: road, place, x: 0, z: 0, cos: 1, sin: 0, long: long / 2, wide: VEHICLE_SIZES.sedan.width * metre / 2, turn: turns++, stuck: 0 };
      stand(car, at(dist));
      seen.set(id, car);
      if (!hidden) hold(car);
      return car;
    },
    drive({ id, place, length, pace, metre, tickSeconds, at, red }) {
      const car = seen.get(id);
      if (!car || road < car.at) return undefined;
      const step = road - car.at;
      if (step === 0) return car;
      const moved = place - car.place - Math.round((place - car.place) / length) * length;
      car.at = road; car.place = place;
      // How far its place is before it: up to a whole round, or a little behind it.
      const lead = place - car.dist + AHEAD, off = lead - Math.floor(lead / length) * length - AHEAD;
      if (car.hidden) {
        if (place > length / 5 || !roomAt(at(0), car.long)) return car;
        Object.assign(car, { hidden: false, dist: 0, speed: pace, accel: 0 });
        stand(car, at(0));
        hold(car);
      }
      const perTick = metre * tickSeconds * tickSeconds, brake = BRAKE_MPS2 * perTick, gapLeft = GAP_M * metre;
      let speed = Math.max(0, Math.min(CATCH_UP * pace, moved / step + FOLLOW * off, car.speed + PULL_AWAY_MPS2 * perTick * step)), most = Infinity, held = false;
      const light = red(car.dist);
      if (car.speed < .4 * pace ? light < Infinity : light > car.speed * car.speed / (2 * brake) * .7) { speed = Math.min(speed, Math.sqrt(2 * brake * light)); most = light; held = light < 2 * metre; }
      for (const other of near(car.x + car.cos * CELL / 2, car.z + car.sin * CELL / 2)) {
        if (other === car || other.hidden) continue;
        const facing = car.cos * other.cos + car.sin * other.sin;
        if (facing < -.7) continue;
        const gap = gapTo(car, other, SIDE_M * metre);
        if (gap > CELL) continue;
        // Across each other's way the one that came first goes first, and nobody waits there for ever.
        if (facing < .7 && (gap < -.5 * metre || car.stuck > PATIENCE || (car.turn < other.turn && gapTo(other, car, SIDE_M * metre) < CELL))) continue;
        const room = Math.max(0, gap - gapLeft), theirs = Math.max(0, other.speed * facing);
        speed = Math.min(speed, Math.sqrt(theirs * theirs + 2 * brake * room));
        most = Math.min(most, Math.max(0, gap - gapLeft / 2));
      }
      const way = Math.min(most, speed * step);
      speed = way / step;
      car.stuck = speed < .1 * pace && !held ? car.stuck + step : 0;
      car.accel = (speed - car.speed) / step; car.speed = speed;
      car.dist += way; car.travel += way;
      if (car.dist >= length) {
        car.dist -= length;
        const start = at(0), end = at(length);
        car.hidden = Math.hypot(start[0] - end[0], start[2] - end[2]) > .5 && (off > length / 5 || !roomAt(start, car.long));
        if (car.hidden) car.dist = 0;
      }
      stand(car, at(car.dist));
      return car;
    },
  };
}
