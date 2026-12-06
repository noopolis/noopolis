// Generic vertical links (lifts/elevators) connecting floors of a building, usable by any tower or high-rise.
// Pure geometry and timing helpers; no DOM or three.js.
import { modeSpeedUnitsPerSecond, physicalTravelSeconds } from "@noopolis/model";
import { illuminated, type MeshSink } from "./city-solids.ts";
import type { Point2 } from "./footprint-geometry.ts";
import { indoorTripFraction } from "./street-clearance-path.ts";
import type { Point3 } from "./street-turns.ts";

/** A vertical link (such as a lift) connecting two or more floors of a building in its plan frame. */
export interface VerticalLink {
  /** Unique identifier within the building (e.g. "main-lift"). */
  id: string;
  kind: "lift";
  /** Ascending floor indices served by this link (e.g. [0, 1]). */
  floors: readonly number[];
  /** Plan coordinates [x, z] relative to the frame origin where the lift opens onto the floor. */
  at: Point2;
  /** One-way ride duration in simulated seconds across a single floor span in `floors`. */
  rideSeconds: number;
  /** Maximum simultaneous passengers per ride. */
  capacity: number;
  /** When true, emit every floor in `floors` as a scheduled lift service stop rather than a two-stop shuttle. */
  allStops?: true | undefined;
}

/** A vertical link projected onto a single floor's plan coordinates for routing. */
export interface WalkLift {
  id: string;
  kind: "lift";
  floors: readonly number[];
  at: Point3;
  rideSeconds: number;
  capacity: number;
  allStops?: true | undefined;
}

/** One lift step taken while routing from `fromFloor` toward `targetFloor`. */
export interface LiftStep {
  lift: WalkLift;
  toFloor: number;
  rideSeconds: number;
}

/** True when a building's vertical links directly connect two adjacent floors so no walking stairs are needed between them. */
export function isLiftLinked(lifts: readonly VerticalLink[] | undefined, floorA: number, floorB: number): boolean {
  if (!lifts?.length) return false;
  const lo = Math.min(floorA, floorB), hi = Math.max(floorA, floorB);
  return lifts.some((lift) => {
    const first = lift.floors[0], last = lift.floors.at(-1);
    return first !== undefined && last !== undefined && lo >= first && hi <= last;
  });
}

/** Finds the best lift step from `fromFloor` moving toward `targetFloor`, or undefined if none serves this transition. */
export function liftStep(lifts: readonly WalkLift[] | undefined, fromFloor: number, targetFloor: number): LiftStep | undefined {
  if (!lifts?.length || fromFloor === targetFloor) return undefined;
  const dir = Math.sign(targetFloor - fromFloor);
  let best: LiftStep | undefined;
  for (const lift of lifts) {
    const startIdx = lift.floors.indexOf(fromFloor);
    if (startIdx < 0) continue;
    let bestStopIdx = -1;
    for (let i = startIdx + dir; i >= 0 && i < lift.floors.length; i += dir) {
      const stop = lift.floors[i]!;
      if ((dir > 0 && stop <= targetFloor) || (dir < 0 && stop >= targetFloor)) bestStopIdx = i;
      else break;
    }
    if (bestStopIdx < 0) continue;
    const toFloor = lift.floors[bestStopIdx]!;
    const spans = Math.abs(bestStopIdx - startIdx);
    const rideSeconds = lift.rideSeconds * spans;
    if (!best || Math.abs(toFloor - fromFloor) > Math.abs(best.toFloor - fromFloor)
      || (toFloor === best.toFloor && rideSeconds < best.rideSeconds)) {
      best = { lift, toFloor, rideSeconds };
    }
  }
  return best;
}

/** Draws architectural lift doors on a floor, tagged for floor-navigation clicking, and returns the landing marker. */
export function drawLiftDoors(
  mesh: MeshSink,
  owner: string,
  [x, z]: Point2,
  y: number,
  floorIndex: number,
  floors: readonly number[],
  scale = 1,
): { index: number; at: Point3; foot: Point3; top: Point3 } | null {
  const pos = floors.indexOf(floorIndex);
  if (pos < 0 || floors.length < 2) return null;
  const downFloor = pos > 0 ? floors[pos - 1]! : undefined;
  const upFloor = pos + 1 < floors.length ? floors[pos + 1]! : undefined;
  const w = 1.45 * scale, h = 1.65 * scale, d = .28 * scale;
  // Brushed stainless-steel surround frame.
  mesh.tag(owner);
  mesh.box(x, y, z - .32 * scale, w + .24 * scale, h + .18 * scale, d, "#6f777d");
  // Twin sliding lift doors: clicking the left leaf rides down (if possible), right leaf rides up.
  const leftTarget = downFloor ?? upFloor!;
  const rightTarget = upFloor ?? downFloor!;
  mesh.tag("@stairs/" + leftTarget);
  mesh.box(x - w * .24, y, z - .2 * scale, w * .45, h, .08 * scale, "#bcc4ca");
  mesh.tag("@stairs/" + rightTarget);
  mesh.box(x + w * .24, y, z - .2 * scale, w * .45, h, .08 * scale, "#c8cfd4");
  // Illuminated overhead floor indicator above the doors.
  mesh.tag(owner);
  mesh.box(x, y + h + .04 * scale, z - .18 * scale, .62 * scale, .18 * scale, .08 * scale, "#2b3238");
  mesh.box(x, y + h + .06 * scale, z - .14 * scale, .44 * scale, .1 * scale, .04 * scale, illuminated("#f4cf88", true));
  const at: Point3 = [x, y + 1.05 * scale, z];
  return { index: floorIndex, at, foot: [x, y, z], top: [x, y, z] };
}

/** Draws an open-fronted steel-and-glass lift cab around a passenger riding vertically inside a shaft. */
export function liftCabSolids(mesh: MeshSink, [x, y, z]: Point3, scale = 1, yaw = 0): void {
  const w = 1.45 * scale, d = 1.35 * scale, h = 1.75 * scale;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const place = (lx: number, ly: number, lz: number, bw: number, bh: number, bd: number, color: Parameters<MeshSink["box"]>[6]) =>
    mesh.box(x + c * lx - s * lz, y + ly, z + s * lx + c * lz, bw, bh, bd, color, yaw);
  // Cab floor platform and dark steel underside carriage.
  place(0, -.12 * scale, 0, w, .12 * scale, d, "#495259");
  place(0, 0, 0, w * .96, .04 * scale, d * .96, "#cfd5da");
  // Four slim brushed-steel corner posts so the rider inside stays clearly visible from any angle.
  const post = .07 * scale;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    place(sx * (w / 2 - post), .04 * scale, sz * (d / 2 - post), post, h, post, "#98a4ad");
  }
  // Low waist-high brushed-steel railing on three sides and a thin back panel.
  place(0, .04 * scale, -d / 2 + .04 * scale, w - post * 2, h * .95, .04 * scale, "#66717a");
  for (const sx of [-1, 1]) place(sx * (w / 2 - post), .56 * scale, 0, .05 * scale, .06 * scale, d - post * 2, "#c8cfd4");
  // Roof canopy with warm interior cab downlight panel and hoisting cable.
  place(0, h, 0, w + .08 * scale, .1 * scale, d + .08 * scale, "#545f68");
  place(0, h - .05 * scale, 0, w * .72, .05 * scale, d * .72, illuminated("#f7e4b4", true));
  place(0, h + .1 * scale, 0, .16 * scale, .22 * scale, .16 * scale, "#3c4349");
}

/** Real-time breakdown of a sequence of indoor walk/lift legs in simulated seconds. */
export interface IndoorTiming {
  hasLift: boolean;
  liftSeconds: number;
  walkSeconds: number;
  totalSeconds: number;
  legSeconds: number[];
}

/** Computes real-time durations for indoor legs, using `rideSeconds` on lift legs and `walkUnitsPerSec` on walking legs. */
export function indoorLegsTiming(
  legs: readonly { span: number; rideSeconds?: number | undefined }[],
  walkUnitsPerSec: number,
): IndoorTiming {
  const speed = Number.isFinite(walkUnitsPerSec) && walkUnitsPerSec > 0 ? walkUnitsPerSec : 1;
  let hasLift = false, liftSeconds = 0, walkSeconds = 0;
  const legSeconds: number[] = [];
  for (const leg of legs) {
    if (leg.rideSeconds !== undefined && leg.rideSeconds > 0) {
      hasLift = true;
      liftSeconds += leg.rideSeconds;
      legSeconds.push(leg.rideSeconds);
    } else {
      const s = leg.span / speed;
      walkSeconds += s;
      legSeconds.push(s);
    }
  }
  return { hasLift, liftSeconds, walkSeconds, totalSeconds: liftSeconds + walkSeconds, legSeconds };
}

/** An anchor that may carry an indoor route with vertical lift legs. */
export interface LiftAnchorLike {
  door?: unknown;
  indoor?: ((from?: never, to?: never) => { legs: readonly { span: number; rideSeconds?: number | undefined }[] }) | undefined;
}

/** Measures whether entering or leaving an anchor rides a lift, and its real indoor duration in seconds. */
export function anchorLiftTiming(
  anchor: { door?: unknown; indoor?: ((from?: never, to?: never) => { legs?: readonly { span: number; rideSeconds?: number | undefined }[] }) | undefined } | null | undefined,
  leaving: boolean,
  streetScale = 1,
): { hasLift: boolean; liftSeconds: number; indoorSeconds: number } {
  if (!anchor?.indoor) return { hasLift: false, liftSeconds: 0, indoorSeconds: 0 };
  const call = anchor.indoor as (from?: unknown, to?: unknown) => { legs?: readonly { span: number; rideSeconds?: number | undefined }[] };
  const legs = call(leaving ? anchor : undefined, leaving ? undefined : anchor)?.legs;
  if (!legs?.length) return { hasLift: false, liftSeconds: 0, indoorSeconds: 0 };
  const timing = indoorLegsTiming(legs, modeSpeedUnitsPerSecond("walk", streetScale));
  return { hasLift: timing.hasLift, liftSeconds: timing.liftSeconds, indoorSeconds: timing.totalSeconds };
}

/** Progress fractions [lead, tail] and extra indoor seconds for a trip whose endpoints may contain lifts.
 *  When neither endpoint uses a lift, returns the standard `indoorTripFraction` with zero extra seconds. */
export function tripIndoorFractions(
  streetLength: number,
  mode: string | undefined,
  streetScale: number,
  from: { door?: unknown; indoor?: unknown } | null | undefined,
  to: { door?: unknown; indoor?: unknown } | null | undefined,
): { lead: number; tail: number; totalSeconds: number; hasLift: boolean } {
  const fromLift = anchorLiftTiming(from as Parameters<typeof anchorLiftTiming>[0], true, streetScale);
  const toLift = anchorLiftTiming(to as Parameters<typeof anchorLiftTiming>[0], false, streetScale);
  const streetSec = physicalTravelSeconds(streetLength, mode, streetScale);
  if (!fromLift.hasLift && !toLift.hasLift) {
    return {
      lead: from?.door ? indoorTripFraction : 0,
      tail: to?.door ? indoorTripFraction : 0,
      totalSeconds: streetSec,
      hasLift: false,
    };
  }
  const doorSec = Math.min(18, Math.max(4, streetSec * indoorTripFraction));
  const leadSec = fromLift.hasLift ? fromLift.indoorSeconds : (from?.door ? doorSec : 0);
  const tailSec = toLift.hasLift ? toLift.indoorSeconds : (to?.door ? doorSec : 0);
  const totalSeconds = Math.max(1, streetSec + leadSec + tailSec);
  return { lead: leadSec / totalSeconds, tail: tailSec / totalSeconds, totalSeconds, hasLift: true };
}

/** Interpolated floor elevation at continuous floor `position` from a `PlaceFrame`'s `levels` array. */
export function levelHeightAt(levels: readonly number[], position: number, ceilings?: readonly number[]): number {
  const count = Math.max(1, levels.length - 1);
  const clamped = Math.max(0, Math.min(count - 1, position));
  const lo = Math.floor(clamped), hi = Math.min(count - 1, lo + 1), t = clamped - lo;
  const baseLo = levels[lo] ?? 0;
  const topLo = ceilings?.[lo] ?? levels[lo + 1] ?? baseLo + 1.45;
  const yLo = baseLo + Math.min(2.2, Math.max(.8, topLo - baseLo)) * .38;
  if (lo === hi || t === 0) return yLo;
  const baseHi = levels[hi] ?? baseLo;
  const topHi = ceilings?.[hi] ?? levels[hi + 1] ?? baseHi + 1.45;
  const yHi = baseHi + Math.min(2.2, Math.max(.8, topHi - baseHi)) * .38;
  return yLo + (yHi - yLo) * t;
}
