// Which cars of the real traffic have an accident on a day: the table of the city says how many are due, when and of
// which kind (city-accidents.ts). Near that moment the planner looks for two cars that one mistake of one driver brings
// together, and works out the crash itself (car-crash.ts). Moving cars follow the clock alone, so it can look ahead, and
// the same seed always gives the same accidents. Where no cars fit there is none: nothing is ever placed by hand.
import { CITY_UNIT } from "@noopolis/model";
import { crash, crashPose, type Crash, type CrashInput } from "../../../shared/layout/index.ts";
import { accidentDice, accidentsPerDay, accidentWishes, type AccidentKind, type AccidentRates, type AccidentWish } from "./city-accidents.ts";
import { roadCarBody } from "./street-accident-body.ts";
export { roadCarBody } from "./street-accident-body.ts";
import { flowCars, flowPlace, type FlowCar, type FlowPlace } from "./street-flow-cars.ts";
import { sampleRoadRoute, type ThroughDrive } from "./street-traffic-routes.ts";
import { visibleParkedPoses, type RoadTrafficSnapshot, type ViewRoadTraffic } from "./street-traffic-placement.ts";

export type AccidentMistake = "looked away" | "braked late" | "misjudged the gap" | "failed to yield" | "missed the car beside" | "lost the line";
export interface PlannedAccident {
  readonly kind: AccidentKind;
  readonly mistake: AccidentMistake;
  /** The tick at which the first car leaves its usual way, and at which it hits. */
  readonly tick: number; readonly contact: number;
  /** Who drives into whom: ids of flow or parked vehicles, the one that made the mistake first. */
  readonly cars: readonly string[];
  readonly starts: readonly { mode: FlowCar["mode"]; route: number; travel: number }[];
  /** What the crash is worked out from, in metres around `at` (world units), x east and z south; time 0 is `tick`. */
  readonly at: readonly [x: number, z: number]; readonly input: CrashInput; readonly crash: Crash;
}
export interface AccidentStreets {
  readonly through?: ThroughDrive;
  readonly occupied?: (route: number, tick: number) => boolean;
  /** First and last possible movement of the two cars before fresh traffic is counted. */
  readonly window?: readonly [number, number];
  readonly obstacles?: Record<number, number[]> | undefined;
  readonly view: ViewRoadTraffic; readonly rates: AccidentRates; readonly seed: string; readonly scale: number; readonly tickSeconds: number;
  /** How many vehicles of each kind are out at a tick, and which stand parked. */
  readonly out: (tick: number) => Readonly<Record<string, number>>; readonly parked?: (tick: number) => RoadTrafficSnapshot["parkedAt"];
}

const NEAR = 60, SEARCH = 900, SLOW = 3;
// The least dent that shows on both cars (m).
const MARK = .08;
const WORLD = [-Infinity, Infinity, -Infinity, Infinity] as const;
/** The ground (km2) the streets of a view cover: every square of 100 m with a road in it. */
export function streetsKm2(view: ViewRoadTraffic): number {
  const cell = 100 / CITY_UNIT, cells = new Set<string>();
  for (const { points } of view.routes) for (let i = 0; i < points.length; i += 2) cells.add(`${Math.floor(points[i]! / cell)},${Math.floor(points[i + 1]! / cell)}`);
  return cells.size * .01;
}

/** A vehicle at one moment, metres: `h` its heading from x towards z, `speed` metres a second. */
interface Car extends FlowPlace { readonly id: string; readonly mode: FlowCar["mode"]; readonly route: number; readonly speed: number }
/** Cars that one mistake brings together: the one that makes it first, how far it turns off its line and how fast it goes. */
interface Meeting { readonly cars: readonly Car[]; readonly post?: readonly [number, number]; readonly mistake: AccidentMistake; readonly turn?: number; readonly brakes?: number; readonly pace?: number; readonly stops?: boolean }

/** Where a place lies from a car: ahead and to its right (x east, z south), metres. */
const from = (car: Car, x: number, z: number): [ahead: number, right: number] => {
  const c = Math.cos(car.heading), s = Math.sin(car.heading), dx = x - car.x, dz = z - car.z;
  return [dx * c + dz * s, dz * c - dx * s];
};
const long = (car: Car): number => roadCarBody(car.mode).nose, wide = (car: Car): number => roadCarBody(car.mode).half;

/** Turned a little off its line, does the car meet a place `ahead` and `right` of it? By how much it turns, or nothing. */
const drift = (ahead: number, right: number): number | undefined => { const turn = Math.atan2(right, ahead); return Math.abs(turn) > .03 && Math.abs(turn) < .24 ? turn : undefined; };

/** The first meeting of a kind among the cars of a moment. */
function meeting(kind: AccidentKind, moving: readonly Car[], parked: readonly Car[], posts: ViewRoadTraffic["signals"], dice: () => number, live = false): Meeting | undefined {
  const start = Math.floor(dice() * moving.length);
  for (let n = 0; n < moving.length; n++) {
    const car = moving[(start + n) % moving.length]!;
    if (car.speed < SLOW) continue;
    if (kind === "single") {
      for (const { poleAt: [px, , pz] } of posts) {
        const [ahead, right] = from(car, px * CITY_UNIT, pz * CITY_UNIT), gap = ahead - long(car);
        if (gap < 3 || gap > car.speed * 2.5) continue;
        const turn = drift(ahead, right);
        if (turn !== undefined) return { cars: [car], post: [px * CITY_UNIT, pz * CITY_UNIT], mistake: "lost the line", turn, brakes: gap / car.speed - dice() * .5 };
      }
      continue;
    }
    for (const other of kind === "parked" ? parked : moving) {
      if (other === car || Math.abs(other.x - car.x) > NEAR || Math.abs(other.z - car.z) > NEAR) continue;
      const [ahead, right] = from(car, other.x, other.z), way = Math.cos(other.heading - car.heading), gap = ahead - long(car) - long(other), late = gap / car.speed;
      if (kind === "rear") {
        // A driver in free traffic can brake hard while the following driver looks away.
        if (live && way > .996 && Math.abs(right) < .5 && gap > 3 && gap < car.speed * 1.65 && other.speed <= car.speed * 1.12)
          return { cars: [car, other], mistake: "braked late", brakes: late + .55, stops: true };
        // The car ahead stands or crawls, and the driver behind looks up too late.
        if (way > .96 && Math.abs(right) < wide(car) && other.speed < car.speed * .5 && late > .3 && late < 2.5) return { cars: [car, other], mistake: dice() < .6 ? "looked away" : "braked late", brakes: gap / (car.speed - other.speed) - dice() * .35 };
      } else if (kind === "parked") {
        if (late < .3 || late > 2.5 || Math.abs(right) < 1) continue;
        const turn = drift(ahead, right - Math.sign(right) * wide(other) * .8);
        if (turn !== undefined) return { cars: [car, other], mistake: dice() < .5 ? "looked away" : "misjudged the gap", turn, brakes: late };
      } else if (kind === "side") {
        const apart = Math.abs(right) - wide(car) - wide(other);
        if (way > .97 && other.speed > SLOW && Math.abs(ahead) < 4 && apart > .3 && apart < 2.6) return { cars: [car, other], mistake: "missed the car beside", turn: Math.sign(right) * .12 };
      } else if (kind === "crossing" && Math.abs(way) < .75 && other.speed > SLOW) {
        // Both reach the place where their ways cross at almost the same moment: the one who should wait does not.
        const sin = Math.sin(other.heading - car.heading), mine = ahead - right * way / sin, theirs = -right / sin;
        const a = (mine - long(car)) / car.speed, b = theirs / other.speed;
        if (a > .3 && b > .3 && a < 2.5 && b < 2.5 && Math.abs(a - b) < .8) return { cars: [car, other], mistake: "failed to yield", pace: Math.max(.75, Math.min(1.3, a / b)) };
      }
    }
  }
  return undefined;
}

/** What the crash is worked out from. A crash counts its headings from z towards x. */
function setup({ cars, post, turn = 0, brakes, pace = 1, stops }: Meeting, [x, z]: readonly [number, number], seed: number): CrashInput {
  return { seed, cars: cars.map((car, i) => ({ body: roadCarBody(car.mode), at: [car.x - x, car.z - z] as const, heading: Math.PI / 2 - car.heading - (i ? 0 : turn), speed: car.speed * (i ? 1 : pace), ...(i && stops ? { brakes: 0 } : {}), ...(!i && brakes !== undefined && { brakes: Math.max(0, brakes) }) })),
    ...(post && { things: [{ at: [post[0] - x, post[1] - z] as const, radius: .09 }] }) };
}

export function planMeeting(streets: AccidentStreets, { second, kind, seed }: AccidentWish, day: number, taken: ReadonlySet<string>): PlannedAccident | undefined {
  const { view, scale, tickSeconds } = streets, due = (day * 86400 + second) / tickSeconds, dice = accidentDice(seed), snapshot = { parkedAt: streets.parked?.(due) };
  const cars = flowCars(view, streets.out(due), streets.seed, scale, tickSeconds, streets.through).filter((car) => !taken.has(car.id)), dt = .25 / tickSeconds;
  const parked = kind !== "parked" ? [] : visibleParkedPoses(view, snapshot, WORLD, scale, "").flatMap((p): Car[] => p.id && !taken.has(p.id) ? [{ id: p.id, mode: p.mode as Car["mode"], route: -1, speed: 0, travel: 0, x: p.at![0]! * CITY_UNIT, z: p.at![2]! * CITY_UNIT, heading: p.heading ?? 0 }] : []);
  if (!cars.length || (kind === "parked" && !parked.length)) return undefined;
  const attempts = streets.through ? (kind === "rear" ? Math.min(360, 12 + Math.floor(4000 / cars.length)) : 5) : SEARCH * 2;
  for (let n = 0; n < attempts; n++) {
    // The moment itself first, then a second later, a second earlier and so on.
    const range = streets.window;
    const tick = range && n >= 8 ? (range[0] + dice() * (range[1] - range[0])) / tickSeconds
      : due + (n % 2 ? n + 1 : -n) / 2 / tickSeconds;
    if (tick < 0 || (range && (tick * tickSeconds < range[0] || tick * tickSeconds >= range[1]))) continue;
    const moving = cars.flatMap((car): Car[] => {
      if (streets.occupied?.(car.route.index, tick) || (car.present && !car.present(tick))) return [];
      const a = flowPlace(car, tick, view, scale), b = car.travel(tick + dt) - a.travel;
      // Keep the approach, the whole queue, the police and both departures on clear pavement.
      if (streets.obstacles?.[car.route.index]?.some(d => d > a.travel - 115 && d < a.travel + 244)) return [];
      // A car that starts its route again is not on the road at that moment.
      return b < 0 || b > 1.6 || a.travel < 8 || a.travel > car.route.length - 8 ? [] : [{ ...a, x: a.x * CITY_UNIT, z: a.z * CITY_UNIT, id: car.id, mode: car.mode, route: car.route.index, speed: b * CITY_UNIT / .25 }];
    });
    const passenger = streets.through && n < 6 ? moving.filter(car => car.mode === "car") : moving;
    const found = meeting(kind, passenger, parked, view.signals, dice, !!streets.through);
    if (!found) continue;
    const first = found.cars[0]!, at = [first.x, first.z] as const, input = setup(found, at, seed), made = crash(input);
    // A slot catching up after a signal can jump several metres. Never turn a jump into impact energy.
    if (!(made.contact > 0 && made.contact < 3) || made.cars.some(c => Math.max(...c.wreck.crush) >= 1)) continue;
    // A nudge that leaves no mark needs neither the police nor a tow truck.
    if (streets.through && (made.cars.some(c => Math.max(...c.wreck.crush) < MARK) || !canLeave(streets, found, made))) continue;
    const starts = found.cars.map(({ mode, route, travel }) => ({ mode, route, travel }));
    return { kind, starts, mistake: found.mistake, tick, contact: tick + made.contact / tickSeconds, cars: found.cars.map((car) => car.id), at: [at[0] / CITY_UNIT, at[1] / CITY_UNIT], input, crash: made };
  }
  return undefined;
}

// Only accept a collision when the cars can roll back onto the same lanes on which they arrived.
// A skid through a sharp bend would otherwise cut across the queue or through a roadside building.
function canLeave({ view, scale }: AccidentStreets, { cars }: Meeting, made: Crash): boolean {
  const first = cars[0]!;
  return cars.every((car, i) => {
    const route = view.routes[car.route]!;
    for (let t = made.rest; t > 0; t -= .2) {
      const p = crashPose(made, i, t), x = first.x + p.x, z = first.z + p.z;
      const along = (x - car.x) * Math.cos(car.heading) + (z - car.z) * Math.sin(car.heading);
      const distance = car.travel + along / CITY_UNIT;
      if (distance > route.length - 4) return false;
      const [u, , v, h] = sampleRoadRoute(route, distance, view.driveSide, scale);
      if (Math.hypot(u * CITY_UNIT - x, v * CITY_UNIT - z) > .62 || Math.sin(p.heading + h) < .93) return false;
    }
    return true;
  });
}

/** The accidents of a day (0 is the first) in the order they happen. */
export function planAccidents(streets: AccidentStreets, day: number): PlannedAccident[] {
  const taken = new Set<string>(), found: PlannedAccident[] = [];
  for (const wish of accidentWishes(accidentsPerDay(streets.rates, streetsKm2(streets.view)), streets.seed, day)) {
    // A kind that these streets cannot have (no lanes side by side, no parked cars) gives way to the most common one.
    const made = planMeeting(streets, wish, day, taken) ?? (wish.kind === "rear" ? undefined : planMeeting(streets, { ...wish, kind: "rear" }, day, taken));
    if (made) { found.push(made); for (const id of made.cars) taken.add(id); }
  }
  return found.sort((a, b) => a.tick - b.tick);
}
