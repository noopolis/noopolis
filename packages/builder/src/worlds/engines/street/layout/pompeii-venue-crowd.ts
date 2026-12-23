// What any Pompeii venue brings to the schedule loop (pompeii-theatre-life.ts): its places, how full each zone gets, the
// wall that hides them from outside, and the people on their way in, out or performing. Also the small tools the venues
// share: a stable draw, period dress by role, and a walk along a line of points.
import { periodCrowdOutfit } from "@noopolis/model";
import { robotSeatHeight } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import type { VenueData, VenueState } from "./pompeii-venue-schedule.ts";
import type { NightPose } from "./red-window-figures.ts";
import type { Point3 } from "./street-path-types.ts";

/** One place a person can stand in any venue: the theatre's rows, an arena's tiers, a bath's benches. */
export interface CrowdFigure {
  readonly id: string;
  readonly zone: string;
  readonly at: readonly [number, number, number];
  readonly heading: number;
  readonly posture: "seated" | "standing";
  readonly activity: string;
  /** The figure is present while this is below the zone's filling (0 to 1). */
  readonly rank: number;
  /** Seated on stone: how far the tread for the feet lies under the seat, world units. `at` is then the seat itself. */
  readonly step?: number | undefined;
}

/** The wall as a cylinder: centre x, z, radius, top; an oval one adds its long axis and how much longer it is, a box a 1 after them. */
export type VenueShellOf = readonly [x: number, z: number, radius: number, top: number, ux?: number, uz?: number, stretch?: number, box?: number];

/** A new venue registers one of these next to its row in the venue table; the loop reads nothing else. */
export interface VenueCrowd {
  figures(map: CityMap, b: MapBuilding): readonly CrowdFigure[];
  shell(map: CityMap, b: MapBuilding): VenueShellOf;
  readonly density: Readonly<Record<string, number>>;
  /** The zone of performers, present only while the venue's actors are; it is never hidden by the shell. */
  readonly actorZone: string;
  /** The opened building is drawn without this venue's seats and arena, so its people show only while it is closed. */
  readonly closedOnly?: boolean;
  /** People on the move at this minute: arriving, leaving, performing. */
  moving?(map: CityMap, b: MapBuilding, minute: number, state: VenueState, data: VenueData, emit: (person: MovingPerson) => void): void;
}

export interface MovingPerson {
  readonly id: string;
  readonly at: Point3;
  readonly heading: number;
  /** Distance walked so far, world units; undefined for someone standing. */
  readonly stride?: number | undefined;
  readonly activity?: string | undefined;
  readonly alpha?: number | undefined;
  /** Behind the venue's outer wall, so an eye outside does not see them. */
  readonly walled?: boolean | undefined;
  /** Under the building's roof: drawn only while the building is cut open. */
  readonly indoors?: boolean | undefined;
  /** Seated, as `CrowdFigure` says it: `at` is the seat. */
  readonly posture?: "seated" | "standing" | undefined;
  readonly step?: number | undefined;
}

/** A stable draw from 0 to 1 for a text; another salt draws again. */
export function hash01(text: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}

type Outfit = ReturnType<typeof periodCrowdOutfit>;
export type Body = "man" | "woman";
/** Whether the drawn body of a crowd id is a woman's or a man's: the same draw the figures make from the id. */
export const bodyOf = (id: string): Body => (hash01(id, 51) < 0.5 ? "woman" : "man");
/** What only women wore; children's tunics fit anyone, and everything else is a man's unless the role asks for a woman. */
const WOMENS: readonly Outfit[] = ["tunica-femina", "stola-palla"];
const fits = (outfit: Outfit, id: string, body: Body | undefined): boolean =>
  (WOMENS.includes(outfit) ? body !== "man" && bodyOf(id) === "woman" : outfit === "tunica-puer" && !body ? true : bodyOf(id) === (body ?? "man"));
/** An id that wears one of these outfits: the crowd is dressed and given its body by its id, so the role picks the id. */
export function dressedId(base: string, wears: readonly Outfit[], body?: Body): string {
  for (let k = 0; k < 4000; k++) {
    const id = `${base}~${k}`;
    const outfit = periodCrowdOutfit(id);
    if (wears.includes(outfit) && fits(outfit, id, body)) return id;
  }
  return base;
}

/** The scenery pose of a seated or standing figure at the people's true size. A stone seat holds the body by its hips. */
export function figurePose(f: CrowdFigure): NightPose {
  const [x, y, z] = f.at, seated = f.step !== undefined;
  return {
    id: f.id, at: [x, seated ? y - robotSeatHeight * PEOPLE_SCALE : y, z], heading: f.heading, mode: "walk", posture: f.posture, moving: false,
    offstage: false, activity: f.activity, stride: 0, scale: PEOPLE_SCALE, ...(seated && { rest: { kind: "chair", step: f.step }, placed: true }),
  };
}

export const movingPose = (p: MovingPerson): NightPose => (p.posture === "seated"
  ? figurePose({ id: p.id, zone: "", at: p.at, heading: p.heading, posture: "seated", activity: p.activity ?? "listening", rank: 0, step: p.step })
  : {
    id: p.id, at: [...p.at], heading: p.heading, mode: "walk", posture: "standing", moving: p.stride !== undefined, offstage: false,
    activity: p.activity ?? (p.stride === undefined ? "listening" : "walking"), stride: p.stride ?? 0, scale: PEOPLE_SCALE, placed: true,
    ...((p.activity === "cheer" || p.activity === "applaud") && { rest: { kind: "stand", act: p.activity } }),
    ...(p.alpha !== undefined && p.alpha < 1 && { alpha: Math.max(0, p.alpha) }),
  });

/** Metres walked in a minute: an easy walk in a crowd. */
export const WALK_PACE_M = 66;

/** A stretch of a way: its points with the distance to each (world units), and how it is seen. */
export interface Leg {
  readonly points: readonly Point3[];
  readonly far: readonly number[];
  /** Out of sight in a closed corridor: nobody is drawn. */
  readonly hidden?: boolean | undefined;
  readonly walled?: boolean | undefined;
}
export interface Way {
  readonly legs: readonly Leg[]; readonly length: number; readonly fade: number;
  /** How far along the ways that lead to one opening from several sides come together, world units. */
  readonly joins: number;
}

export function leg(points: readonly Point3[], seen: { hidden?: boolean; walled?: boolean } = {}): Leg {
  const far = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    far.push(far[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  return { points, far, ...seen };
}
/** Metres over which someone steps into view at the outer end of a way: under a third of a second, so nobody is seen through. */
export const FADE_M = 0.3;
export const wayOf = (legs: readonly Leg[], joins = 0): Way => ({ legs, length: legs.reduce((n, l) => n + (l.far.at(-1) ?? 0), 0), fade: FADE_M / M, joins });
export const wayMinutes = (way: Way, paceM = WALK_PACE_M): number => (way.length * M) / paceM;

/** Where someone is `d` world units along a way, or undefined where nobody sees them. `back` walks it the other way.
 * Nothing more is worked out for a point that `sees` turns down. */
export function alongWay(way: Way, d: number, back = false, sees?: (x: number, y: number, z: number) => boolean): Omit<MovingPerson, "id"> | undefined {
  if (d < 0 || d > way.length) return undefined;
  const target = back ? way.length - d : d;
  let start = 0;
  for (const l of way.legs) {
    const len = l.far.at(-1) ?? 0;
    if (target > start + len) { start += len; continue; }
    if (l.hidden) return undefined;
    const local = target - start;
    const i = pieceAt(l, local), a = l.points[i - 1]!, b = l.points[i]!, span = l.far[i]! - l.far[i - 1]!, t = span > 0 ? (local - l.far[i - 1]!) / span : 0;
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
    if (sees && !sees(x, y, z)) return undefined;
    // Face where the way goes over the next half metre, so a stair's upright does not turn the body.
    const to = Math.min(len, local + 0.25), from = Math.max(0, local - 0.05), p = pieceAt(l, to), q = pieceAt(l, from);
    const turn = Math.atan2(coordAt(l, p, to, 2) - coordAt(l, q, from, 2), coordAt(l, p, to, 0) - coordAt(l, q, from, 0)) + (back ? Math.PI : 0);
    return { at: [x, y, z], heading: turn, stride: d,
      alpha: Math.min(1, target / way.fade), walled: l.walled };
  }
  return undefined;
}

/** The piece of a leg that holds a distance: the index of its far end. */
function pieceAt(l: Leg, d: number): number {
  let low = 1, high = l.far.length - 1;
  while (low < high) { const mid = (low + high) >> 1; if (l.far[mid]! < d) low = mid + 1; else high = mid; }
  return low;
}

/** One coordinate of a point of a leg, on the piece that holds it. */
function coordAt(l: Leg, i: number, d: number, k: 0 | 2): number {
  const a = l.points[i - 1]![k], start = l.far[i - 1]!, span = l.far[i]! - start;
  return span > 0 ? a + ((l.points[i]![k] - a) * (d - start)) / span : a;
}
