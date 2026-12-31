// People who stay on a square choose their places on their own, and those who cross it walk straight: two could end up
// inside each other. Whoever comes too close makes room, more the closer they are, so nobody jumps.
import { CITY_UNIT } from "@noopolis/model";
import { CROWD_CLOCK_SECONDS } from "./street-walk-pace.ts";
import { pointInRing } from "./city-map-plane.ts";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";

// What a person on the square visibly does. The robot body animates each one (robot-body-motion.ts).
export type SquareActivity = "talking" | "listening" | "browsing" | "walking" | "sitting" | "smoking";

export interface SquarePose {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly dog?: boolean;
  readonly moving: boolean;
  readonly stride: number;
  readonly activity: SquareActivity;
  // People in the gathering this person stands in (1 when alone or walking).
  readonly groupSize: number;
}

type Pose = Pick<SquarePose, "id" | "x" | "y" | "z" | "heading" | "moving"> & { readonly activity: string };
const APART = .56 / CITY_UNIT, FLOOR = .5, ROUNDS = 6;
/** From how far ahead somebody who walks begins to go round another. */
const AHEAD = 1.4 / CITY_UNIT;

/** The same poses with nobody nearer to another than an arm's width. Whoever sits, and everyone `fixed` names, keeps their place. */
export function keepApart<T extends Pose>(poses: readonly T[], fixed: (id: string) => boolean, heightAt?: (x: number, z: number) => number): T[] {
  const at = new Float64Array(poses.length * 2), order = poses.map((_, i) => i), still = poses.map((pose) => pose.activity === "sitting" || fixed(pose.id));
  poses.forEach((pose, i) => { at[i * 2] = pose.x; at[i * 2 + 1] = pose.z; });
  let moved = false;
  for (let round = 0, close = true; close && round < ROUNDS; round++) {
    close = false;
    order.sort((a, b) => at[a * 2]! - at[b * 2]! || a - b);
    for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
      const a = order[i]!, b = order[j]!, dx = at[b * 2]! - at[a * 2]!, dz = at[b * 2 + 1]! - at[a * 2 + 1]!;
      if (dx >= AHEAD) break;
      const far = Math.hypot(dx, dz);
      if (far >= AHEAD || still[a] && still[b] || Math.abs(poses[a]!.y - poses[b]!.y) > FLOOR) continue;
      const p = poses[a]!, q = poses[b]!;
      // The way one of them walks as the other sees it.
      const wx = (p.moving ? Math.cos(p.heading) : 0) - (q.moving ? Math.cos(q.heading) : 0), wz = (p.moving ? Math.sin(p.heading) : 0) - (q.moving ? Math.sin(q.heading) : 0), pace = Math.hypot(wx, wz);
      let ux = 1, uz = 0, room = APART - far;
      if (pace > .1) {
        // Going round is a step aside, begun early: a push straight away from the other would turn over as they pass.
        // The side is the one they had before anybody made room, so that it never turns over either.
        const side = (q.z - p.z) * wx - (q.x - p.x) * wz < 0 ? -1 : 1, along = (dx * wx + dz * wz) / pace;
        ux = -wz / pace * side;
        uz = wx / pace * side;
        room = APART * (1 - (along / AHEAD) ** 2) ** 2 - (dz * wx - dx * wz) / pace * side;
      } else if (far > 1e-6) {
        ux = dx / far;
        uz = dz / far;
      }
      if (room <= 1e-6) continue;
      const first = still[a] ? 0 : still[b] ? room : room / 2;
      at[a * 2] = at[a * 2]! - ux * first;
      at[a * 2 + 1] = at[a * 2 + 1]! - uz * first;
      at[b * 2] = at[b * 2]! + ux * (room - first);
      at[b * 2 + 1] = at[b * 2 + 1]! + uz * (room - first);
      close = moved = true;
    }
  }
  return moved ? poses.map((pose, i) => at[i * 2] === pose.x && at[i * 2 + 1] === pose.z ? pose
    : { ...pose, x: at[i * 2]!, y: heightAt ? heightAt(at[i * 2]!, at[i * 2 + 1]!) : pose.y, z: at[i * 2 + 1]! }) : [...poses];
}

type Block = (x: number, z: number) => boolean;
interface Walk {
  area: CrowdPlaceArea; road: Block | undefined; seed: string; scale: number; tick: number;
  ids: readonly string[]; from: SquarePose[]; to: SquarePose[]; toById: Map<string, SquarePose>;
}
const paths = new WeakMap<object, Walk>();
// One second of the crowd clock. Between two choices only the feet and the turn advance.
const STEP = 1 / CROWD_CLOCK_SECONDS;

/** Keep the free places and the next step of each walk until somebody arrives or the plan changes.
 *  Recheck the intervening ground on a walk: two clear ends can be on opposite sides of a kerb. */
export function squareSteps(area: CrowdPlaceArea, ids: readonly string[], seed: string, scale: number, time: number,
  fixed: (id: string) => boolean, at: (tick: number) => SquarePose[], road?: Block, memory?: object): SquarePose[] {
  const heightAt = area.rise ? (x: number, z: number): number => area.y + area.rise!(x, z) : undefined;
  const plan = (tick: number): SquarePose[] => clearObstacles(keepApart(at(tick), fixed, heightAt), area, road);
  if (!area.obstructed || !memory) return plan(time);
  const tick = Math.floor(time / STEP);
  const known = paths.get(memory);
  const same = known && known.area === area && known.seed === seed && known.scale === scale && known.road === road
    && known.ids.length === ids.length && known.ids.every((id, i) => id === ids[i]);
  let walk = same && known.tick === tick ? known : undefined;
  if (!walk) {
    const from = same && known.tick + 1 === tick ? known.to : plan(tick * STEP);
    const to = plan((tick + 1) * STEP);
    walk = { area, road, seed, scale, tick, ids: [...ids], from, to, toById: new Map(to.map((p) => [p.id, p])) };
    paths.set(memory, walk);
  }
  const { from, toById } = walk, t = time / STEP - tick;
  return from.map((a) => {
    const b = toById.get(a.id);
    if (!b || !t || (a.x === b.x && a.z === b.z && a.heading === b.heading)) return a;
    const dx = b.x - a.x, dz = b.z - a.z, x = a.x + dx * t, z = a.z + dz * t;
    if ((dx || dz) && (road?.(x, z) || area.obstructed!(x, z))) return t < .5 ? a : b;
    const turn = b.heading - a.heading;
    const y = a.activity === "sitting" || !heightAt ? a.y + (b.y - a.y) * t : heightAt(x, z);
    return { ...a, x, z, y, heading: a.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * t,
      stride: b.stride > a.stride ? a.stride + (b.stride - a.stride) * t : a.stride };
  });
}

const SPOKES = 8, GROWS = 1.5;
/** How many places round (x, z) are tried in vain, eight to a ring and each ring wider, before one is free of the ground's
 *  own obstacles; -1 where (x, z) itself is free, Infinity where none is. */
function triedInVain(area: CrowdPlaceArea, blocked: Block | undefined, x: number, z: number): number {
  const { obstructed, ring, walled } = area, taken: Block = (px, pz) => !!blocked?.(px, pz) || obstructed!(px, pz);
  if (!taken(x, z)) return -1;
  const maxR = 2 * Math.hypot(area.halfW, area.halfD), sure = walled ? walled(x, z) - 1e-6 : 0;
  for (let radius = APART / 2, n = 0; radius <= maxR; radius *= GROWS) for (let j = 0; j < SPOKES; j++, n++) {
    if (radius < sure) continue;
    const angle = j * Math.PI / 4, px = x + radius * Math.cos(angle), pz = z + radius * Math.sin(angle);
    if (pointInRing([px, pz], ring!) && !taken(px, pz)) return n;
  }
  return Infinity;
}

const STOOD = 1024;
interface Stood { blocked: Block | undefined; readonly at: Float64Array; readonly tried: Float64Array }
const stood = new WeakMap<CrowdPlaceArea, Stood>();
/** The same for somebody who stands: most of a square does, plan after plan, and what is `walled` stays too. The latest places are kept. */
function triedByStanding(area: CrowdPlaceArea, blocked: Block | undefined, x: number, z: number): number {
  let known = stood.get(area);
  if (!known || known.blocked !== blocked) stood.set(area, known = { blocked, at: new Float64Array(2 * STOOD).fill(NaN), tried: new Float64Array(STOOD) });
  const { at, tried } = known, k = (Math.imul(x * 1024, 73856093) ^ Math.imul(z * 1024, 19349663)) >>> 22;
  if (at[2 * k] !== x || at[2 * k + 1] !== z) {
    tried[k] = triedInVain(area, blocked, x, z);
    at[2 * k] = x;
    at[2 * k + 1] = z;
  }
  return tried[k]!;
}

/** The last step of a group or the line between two groups can reach an obstacle even when both centres are clear. */
export function clearObstacles<T extends Pose>(poses: T[], area: CrowdPlaceArea, blocked?: (x: number, z: number) => boolean): T[] {
  const { obstructed, ring } = area;
  if (!obstructed || !ring) return poses;
  const maxR = 2 * Math.hypot(area.halfW, area.halfD);
  const dropped = new Set<number>();
  const clearAt = (x: number, z: number, self: T): boolean => {
    if (!pointInRing([x, z], ring) || blocked?.(x, z) || obstructed(x, z)) return false;
    return !poses.some((p, k) => p !== self && !dropped.has(k) && (p.x - x) ** 2 + (p.z - z) ** 2 < APART ** 2);
  };
  const unresolved: number[] = [];
  for (const [i, pose] of poses.entries()) {
    if (pose.activity === "sitting") continue;
    const tried = (area.walled && !pose.moving ? triedByStanding : triedInVain)(area, blocked, pose.x, pose.z);
    if (tried < 0) continue;
    let found = false, n = 0;
    // Pass 1: original 8-direction expanding rings (keeps cleared positions bit-identical on existing squares).
    if (tried < Infinity) search: for (let radius = APART / 2; radius <= maxR; radius *= GROWS) {
      for (let j = 0; j < SPOKES; j++, n++) {
        if (n < tried) continue;
        const angle = j * Math.PI / 4, x = pose.x + radius * Math.cos(angle), z = pose.z + radius * Math.sin(angle);
        if (!clearAt(x, z, pose)) continue;
        poses[i] = { ...pose, x, z, y: area.y + (area.rise?.(x, z) ?? 0) };
        found = true;
        break search;
      }
    }
    if (!found) unresolved.push(i);
  }
  for (const i of unresolved) {
    const pose = poses[i]!;
    let found = false;
    // Pass 2: finer and wider search across the full square, then around the square centre.
    wider: for (let radius = APART / 2; radius <= Math.max(4, maxR * 1.5); radius *= 1.35) {
      for (let j = 0; j < 16; j++) {
        const angle = (j * Math.PI * 2) / 16, x = pose.x + radius * Math.cos(angle), z = pose.z + radius * Math.sin(angle);
        if (!clearAt(x, z, pose)) continue;
        poses[i] = { ...pose, x, z, y: area.y + (area.rise?.(x, z) ?? 0) };
        found = true;
        break wider;
      }
    }
    if (found) continue;
    center: for (let radius = 0; radius <= Math.max(4, maxR * 0.75); radius = radius === 0 ? APART : radius * 1.4) {
      const spokes = radius === 0 ? 1 : 12;
      for (let j = 0; j < spokes; j++) {
        const angle = (j * Math.PI * 2) / spokes, x = area.x + radius * Math.cos(angle), z = area.z + radius * Math.sin(angle);
        if (!clearAt(x, z, pose)) continue;
        poses[i] = { ...pose, x, z, y: area.y + (area.rise?.(x, z) ?? 0) };
        found = true;
        break center;
      }
    }
    if (!found) dropped.add(i);
  }
  return dropped.size ? poses.filter((_, i) => !dropped.has(i)) : poses;
}
