// How a bather goes through a bath: a list of rooms in order, with the places to sit or stand in each and how long people
// stay. Bathers come one after another at a steady pace, and each takes the next place of a room, so a room never has two
// people in one place. Ways run along the middle of the rooms and through the doorways the halls are drawn with
// (pompeii-bath-halls.ts). Everything is worked out from the clock, so any minute can be drawn on its own.
import type { Point2 } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { orientedRect, rectPoint, ringOf, type OrientedRect } from "./pompeii-bath-hall-kit.ts";
import { hallDoors, type HallJob } from "./pompeii-bath-halls.ts";
import { alongWay, FADE_M, leg, wayMinutes, wayOf, type MovingPerson, type Way } from "./pompeii-venue-crowd.ts";

/** Somewhere in a room: metres from its middle along (u) and across (v), and metres over the floor. */
export interface BathPlace {
  readonly u: number; readonly v: number; readonly y: number;
  /** Direction faced: the point of the room looked at. */
  readonly to: readonly [number, number];
  /** Sitting: metres from the seat down to where the feet rest. Undefined for someone standing. */
  readonly step?: number;
  readonly activity: string;
}
export type BathRoom = {
  /** The line people walk along in the room: across offset, and how far it runs each way. */
  readonly lane?: readonly [v: number, from: number, to: number];
  /** A round room: people walk round the basin at this radius. */
  readonly ringM?: number;
};
export type BathStep =
  | string
  /** Points to walk by between the rooms before and after; `tight` where there is no room to keep to one side. */
  | { readonly by: readonly Point2[]; readonly tight?: boolean }
  | { readonly room: string; readonly minutes: number; readonly places: readonly BathPlace[] };
export interface BathTour {
  readonly id: string;
  readonly job: HallJob;
  readonly rooms: Readonly<Record<string, BathRoom>>;
  readonly steps: readonly BathStep[];
  /** Minutes between one bather and the next, and the most a walk between two rooms takes. */
  readonly everyMin: number;
  readonly walkMin: number;
}

/** A bather's pace over a wet floor, metres a minute, and how far to the right of the middle they keep. */
const PACE_M = 48, KEEP_M = 0.26;

const rects = new WeakMap<object, Map<string, OrientedRect>>();
export function roomRect(job: HallJob, id: string): OrientedRect {
  let kept = rects.get(job);
  if (!kept) rects.set(job, (kept = new Map()));
  let r = kept.get(id);
  if (!r) kept.set(id, (r = orientedRect(ringOf(job.spaces, id))));
  return r;
}
const inRoom = (r: OrientedRect, [x, z]: Point2): readonly [number, number] => {
  const c = Math.cos(r.yaw), s = Math.sin(r.yaw), dx = (x - r.cx) * M, dz = (z - r.cz) * M;
  return [dx * c + dz * s, -dx * s + dz * c];
};

/** The walk inside one room from beside one point to beside another. */
function across(tour: BathTour, id: string, from: Point2, to: Point2): Point2[] {
  const r = roomRect(tour.job, id), spec = tour.rooms[id] ?? {};
  if (spec.ringM !== undefined) {
    const [au, av] = inRoom(r, from), [bu, bv] = inRoom(r, to), a = Math.atan2(av, au), turn = Math.atan2(Math.sin(Math.atan2(bv, bu) - a), Math.cos(Math.atan2(bv, bu) - a));
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.35));
    return Array.from({ length: steps + 1 }, (_, i) => rectPoint(r, Math.cos(a + (turn * i) / steps) * spec.ringM!, Math.sin(a + (turn * i) / steps) * spec.ringM!));
  }
  const [v, lo, hi] = spec.lane ?? [0, 1.1 - r.longM / 2, r.longM / 2 - 1.1];
  return [from, to].map((p) => rectPoint(r, Math.max(lo, Math.min(hi, inRoom(r, p)[0])), v));
}

/** The point halfway through a doorway, by the two rooms it joins. */
const doorways = new WeakMap<HallJob, Map<string, Point2>>();
export function doorway(job: HallJob, a: string, b: string): Point2 {
  let kept = doorways.get(job);
  if (!kept) doorways.set(job, (kept = new Map()));
  const key = [a, b].sort().join("|"), hit = kept.get(key);
  if (hit) return hit;
  const doors = hallDoors(job, (id) => ringOf(job.spaces, id)), other = doors.get(b) ?? [];
  const door = (doors.get(a) ?? []).find((d) => other.includes(d));
  if (!door) throw new Error(`no doorway between ${a} and ${b}`);
  kept.set(key, door.at);
  return door.at;
}

type Stop = Exclude<BathStep, string | { by: unknown }>;
const isStop = (s: BathStep): s is Stop => typeof s !== "string" && "room" in s;

interface Plan { readonly stops: readonly { readonly step: Stop; readonly index: number; readonly from: number; readonly until: number }[]; readonly total: number }
const plans = new WeakMap<BathTour, Plan>(), ways = new WeakMap<BathTour, Map<string, Way>>();
function planOf(tour: BathTour): Plan {
  const hit = plans.get(tour);
  if (hit) return hit;
  let at = 0;
  const stops = tour.steps.flatMap((step, index) => {
    if (!isStop(step)) return [];
    const from = at + tour.walkMin, until = (at = from + step.minutes);
    return [{ step, index, from, until }];
  });
  const plan = { stops, total: at + tour.walkMin };
  plans.set(tour, plan);
  return plan;
}
/** Minutes a visit takes from the street door and back to it. */
export const tourMinutes = (tour: BathTour): number => planOf(tour).total;

const placeOf = (tour: BathTour, stop: Stop, bather: number): BathPlace => stop.places[(bather * stride(stop.places.length)) % stop.places.length]!;
/** A step through the places that visits each once before any comes again, so neighbours in line do not sit side by side. */
const stride = (n: number): number => (n < 5 ? 1 : n % 2 ? 2 : n % 3 ? 3 : 1);
export const placeAt = (tour: BathTour, room: string, p: Pick<BathPlace, "u" | "v">): Point2 => rectPoint(roomRect(tour.job, room), p.u, p.v);

/** The way between two stops (or the street) for the places taken there. */
function wayBetween(tour: BathTour, i: number, bather: number, floorY: number): Way {
  const { stops } = planOf(tour), a = stops[i - 1], b = stops[i];
  const pa = a && placeOf(tour, a.step, bather), pb = b && placeOf(tour, b.step, bather);
  const key = `${i}|${pa ? a.step.places.indexOf(pa) : ""}|${pb ? b.step.places.indexOf(pb) : ""}`;
  let kept = ways.get(tour);
  if (!kept) ways.set(tour, (kept = new Map()));
  const hit = kept.get(key);
  if (hit) return hit;
  const steps = tour.steps.slice(a ? a.index : 0, b ? b.index + 1 : undefined), out: Point2[] = [], tight = new Set<Point2>();
  let at: Point2 | undefined = pa && placeAt(tour, a.step.room, pa);
  const roomOf = (s: BathStep | undefined): string | undefined => (s === undefined ? undefined : typeof s === "string" ? s : isStop(s) ? s.room : undefined);
  if (at) out.push(at);
  steps.forEach((s, k) => {
    const room = roomOf(s);
    if (room === undefined) { if (typeof s !== "string" && "by" in s) { out.push(...s.by); if (s.tight) for (const p of s.by) tight.add(p); at = s.by.at(-1)!; } return; }
    const next = steps[k + 1], nextRoom = roomOf(next);
    const goal = k === steps.length - 1 ? (pb ? placeAt(tour, room, pb) : undefined) : nextRoom ? doorway(tour.job, room, nextRoom) : typeof next === "object" && "by" in next ? next.by[0] : undefined;
    if (goal) { if (at) { const walk = across(tour, room, at, goal); out.push(...walk); if (tour.rooms[room]?.ringM !== undefined) for (const p of walk) tight.add(p); } out.push(goal); at = goal; }
  });
  const way = wayOf([leg(keepRight(out, tight).map(([x, z]) => [x, floorY, z] as const))]);
  kept.set(key, way);
  return way;
}

/** Moves a line a little to the right of its direction, but for its ends and the narrow places, so people going both ways pass each other. */
function keepRight(line: readonly Point2[], tight: ReadonlySet<Point2>): Point2[] {
  const pts = line.filter((p, i) => i === 0 || Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) * M > 0.12);
  return pts.map((p, i) => {
    if (i === 0 || i === pts.length - 1 || tight.has(p)) return p;
    const a = pts[i - 1]!, b = pts[i + 1]!, d1 = Math.hypot(p[0] - a[0], p[1] - a[1]), d2 = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const nx = -(p[1] - a[1]) / d1 - (b[1] - p[1]) / d2, nz = (p[0] - a[0]) / d1 + (b[0] - p[0]) / d2, n = Math.hypot(nx, nz);
    return n < 0.6 ? p : [p[0] + (nx / n) * (KEEP_M / M), p[1] + (nz / n) * (KEEP_M / M)];
  });
}

export interface Bather extends Omit<MovingPerson, "id"> { readonly index: number; readonly step?: number | undefined; readonly posture: "seated" | "standing" }

/** Everyone inside `minutes` after the first bather came, when `count` come in all. */
export function bathersAt(tour: BathTour, minutes: number, count: number, floorY: number, emit: (b: Bather) => void): void {
  const { stops, total } = planOf(tour);
  for (let k = Math.max(0, Math.ceil((minutes - total) / tour.everyMin)); k < count; k++) {
    const t = minutes - k * tour.everyMin;
    if (t < 0) return;
    const i = stops.findIndex((s) => t < s.until), left = i === 0 ? 0 : (stops.at(i < 0 ? -1 : i - 1)!).until;
    const n = i < 0 ? stops.length : i, way = wayBetween(tour, n, k, floorY), walked = ((t - left) * PACE_M) / M;
    if (walked < way.length) {
      const spot = alongWay(way, walked), rest = ((way.length - walked) * M) / FADE_M;
      if (spot) emit({ index: k, ...spot, posture: "standing", alpha: Math.min(1, n === 0 ? walked * M / FADE_M : 1, n === stops.length ? rest : 1) });
      continue;
    }
    if (i < 0) continue;
    const stop = stops[i]!.step, p = placeOf(tour, stop, k), r = roomRect(tour.job, stop.room), [x, z] = rectPoint(r, p.u, p.v), look = rectPoint(r, ...p.to);
    emit({ index: k, at: [x, floorY + p.y / M, z], heading: Math.atan2(look[1] - z, look[0] - x), activity: p.activity, posture: p.step === undefined ? "standing" : "seated", step: p.step === undefined ? undefined : p.step / M });
  }
}

/** Every way of a tour with every place it can lead to, for the checks. */
export function* tourWays(tour: BathTour, floorY: number): Generator<{ label: string; way: Way; minutes: number }> {
  const { stops } = planOf(tour), turns = Math.max(...stops.map((s) => s.step.places.length)) * 6;
  for (let i = 0; i <= stops.length; i++) {
    const seen = new Set<Way>();
    for (let k = 0; k < turns; k++) seen.add(wayBetween(tour, i, k, floorY));
    for (const way of seen) yield { label: `${tour.id}.${i}`, way, minutes: wayMinutes(way, PACE_M) };
  }
}
/** The stops with what they need, for the checks: places, and people there at once at most. */
export const tourStops = (tour: BathTour): readonly { room: string; places: readonly BathPlace[]; most: number }[] =>
  planOf(tour).stops.map((s) => ({ room: s.step.room, places: s.step.places, most: Math.ceil((s.until - s.from + tour.walkMin) / tour.everyMin) }));
