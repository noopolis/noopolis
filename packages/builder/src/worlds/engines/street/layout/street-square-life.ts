// Pure, view-only life on an open square: everyone the session reports staying there, named people and
// counted crowd alike, gathers in small groups that face each other and talk, drifts between groups and
// browses alone. A pose is a function of the square, who is there, the run seed and the render tick only:
// the camera, the actor's kind of mind and earlier frames never change it, and nothing here reaches the run.
import { liveNoise } from "../../../contract/live-frame.ts";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";

// What a person on the square visibly does. The robot body animates each one (robot-body-motion.ts).
export type SquareActivity = "talking" | "listening" | "browsing" | "walking";

export interface SquarePose {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly moving: boolean;
  readonly stride: number;
  readonly activity: SquareActivity;
  // People in the gathering this person stands in (1 when alone or walking).
  readonly groupSize: number;
}

const TAU = Math.PI * 2;
// Lengths are in resident-scale units, as the crowd's group formations are.
const SLOT_SPACING = 4.2;
const EDGE_MARGIN = 0.9;
const RING_GAP = 0.62;
const RING_MIN = 0.36;
// A first ring holds this many people; more stand in rings this far behind it.
const RING_MAX = 9;
const RING_STEP = 0.7;
// The crowd's stroll pace, per tick: the same pace the view walks unrecorded travellers at.
const STROLL_PER_TICK = 0.9;
// One talker holds the floor this many ticks before another picks it up.
const TURN_TICKS: readonly [number, number] = [3, 7];
// A person stays with one gathering for this many ticks before choosing again (5 s ticks: 4 to 11 minutes).
const STAY_TICKS: readonly [number, number] = [48, 132];

interface Slot { x: number; z: number; angle: number; weight: number }

const slotCache = new Map<string, readonly Slot[]>();

// Gathering spots spread over the square on a jittered grid, each with a seeded draw weight, so a few spots
// draw most people and small squares still form groups.
function squareSlots(area: CrowdPlaceArea, seed: string, scale: number): readonly Slot[] {
  const key = `${seed}|${area.id}|${area.x}|${area.z}|${area.halfW}|${area.halfD}|${scale}`;
  const cached = slotCache.get(key);
  if (cached) return cached;
  const spacing = SLOT_SPACING * scale, margin = EDGE_MARGIN * scale;
  const w = Math.max(0, area.halfW - margin), d = Math.max(0, area.halfD - margin);
  const cols = Math.max(1, Math.min(6, Math.round((2 * w) / spacing)));
  const rows = Math.max(1, Math.min(6, Math.round((2 * d) / spacing)));
  const slots: Slot[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const jx = (liveNoise(seed, area.id, "slot-x", r, c) - 0.5) * 0.5, jz = (liveNoise(seed, area.id, "slot-z", r, c) - 0.5) * 0.5;
      const x = area.x - w + ((c + 0.5 + jx) / cols) * 2 * w;
      const z = area.z - d + ((r + 0.5 + jz) / rows) * 2 * d;
      slots.push({ x, z, angle: liveNoise(seed, area.id, "slot-angle", r, c) * TAU, weight: 0 });
    }
  }
  // A seeded order ranks the spots; the first few are the popular ones.
  const order = slots.map((_, i) => i).sort((a, b) => liveNoise(seed, area.id, "rank", a) - liveNoise(seed, area.id, "rank", b));
  order.forEach((slot, rank) => { slots[slot]!.weight = 1 / (rank + 1.2); });
  if (slotCache.size > 256) slotCache.clear();
  slotCache.set(key, slots);
  return slots;
}

function pickSlot(slots: readonly Slot[], roll: number): number {
  let total = 0;
  for (const slot of slots) total += slot.weight;
  let left = roll * total;
  for (let i = 0; i < slots.length; i++) {
    left -= slots[i]!.weight;
    if (left <= 0) return i;
  }
  return slots.length - 1;
}

const span = ([lo, hi]: readonly [number, number], roll: number): number => lo + Math.floor(roll * (hi - lo + 1));

interface Plan { id: string; slot: number; previous: number; phase: number; dwell: number; angle: number }

// Each person keeps their own rhythm: how long they stay with a gathering, where in that stay they are now,
// which gathering they chose this time and the one they came from.
function planOf(id: string, seed: string, area: string, slots: readonly Slot[], tick: number): Plan {
  const dwell = span(STAY_TICKS, liveNoise(seed, area, id, "dwell"));
  const offset = liveNoise(seed, area, id, "offset") * dwell;
  const epoch = Math.floor((tick + offset) / dwell);
  return {
    id,
    slot: pickSlot(slots, liveNoise(seed, area, id, "slot", epoch)),
    previous: pickSlot(slots, liveNoise(seed, area, id, "slot", epoch - 1)),
    phase: tick + offset - epoch * dwell,
    dwell,
    angle: liveNoise(seed, area, id, "angle") * TAU,
  };
}

// Members stand on rings around the gathering's middle, in the order of their own angles, spaced evenly; a big
// gathering fills a second ring behind the first. The rings start at the spot's own angle, so nobody's leaving
// turns the others.
function ringSpots(members: readonly Plan[], center: Slot, scale: number): Map<string, [number, number]> {
  const sorted = [...members].sort((a, b) => a.angle - b.angle || (a.id < b.id ? -1 : 1));
  const spots = new Map<string, [number, number]>();
  let placed = 0, radius = Math.max(RING_MIN, (Math.min(sorted.length, RING_MAX) * RING_GAP) / TAU);
  while (placed < sorted.length) {
    const ring = sorted.slice(placed, placed + Math.max(1, Math.floor((TAU * radius) / RING_GAP)));
    ring.forEach((plan, i) => {
      const angle = center.angle + (i * TAU) / ring.length;
      spots.set(plan.id, [center.x + Math.cos(angle) * radius * scale, center.z + Math.sin(angle) * radius * scale]);
    });
    placed += ring.length;
    radius += RING_STEP;
  }
  return spots;
}

/**
 * Poses for everyone staying on an open square at `renderTick`. `ids` lists who is there, in any order;
 * the result follows the same order.
 */
export function squareLife(area: CrowdPlaceArea, ids: readonly string[], seed: string, renderTick: number, scale: number): SquarePose[] {
  if (!ids.length) return [];
  const slots = squareSlots(area, seed, scale);
  const plans = ids.map(id => planOf(id, seed, area.id, slots, renderTick));
  // Someone still crossing to a new gathering has not joined it yet.
  const walkTicks = (plan: Plan): number => {
    if (plan.slot === plan.previous) return 0;
    const a = slots[plan.previous]!, b = slots[plan.slot]!;
    return Math.hypot(b.x - a.x, b.z - a.z) / (STROLL_PER_TICK * scale);
  };
  const bySlot = new Map<number, Plan[]>();
  for (const plan of plans) {
    if (plan.phase < walkTicks(plan)) continue;
    let list = bySlot.get(plan.slot);
    if (!list) bySlot.set(plan.slot, (list = []));
    list.push(plan);
  }
  const spots = new Map<string, [number, number]>();
  for (const [slot, members] of bySlot) for (const [id, at] of ringSpots(members, slots[slot]!, scale)) spots.set(id, at);

  return plans.map((plan): SquarePose => {
    const center = slots[plan.slot]!;
    const walk = walkTicks(plan);
    if (plan.phase < walk) {
      const from = slots[plan.previous]!, t = plan.phase / walk;
      const ox = Math.cos(plan.angle) * RING_MIN * scale, oz = Math.sin(plan.angle) * RING_MIN * scale;
      const x = from.x + ox + (center.x - from.x) * t, z = from.z + oz + (center.z - from.z) * t;
      return { id: plan.id, x, y: area.y, z, heading: Math.atan2(center.z - from.z, center.x - from.x), moving: true,
        stride: plan.phase * STROLL_PER_TICK * scale, activity: "walking", groupSize: 1 };
    }
    const members = bySlot.get(plan.slot) ?? [plan];
    const [x, z] = spots.get(plan.id) ?? [center.x, center.z];
    if (members.length === 1) {
      // Alone: look around the square, turning slowly from side to side.
      const sweep = Math.sin(TAU * (renderTick / (9 + 6 * liveNoise(seed, plan.id, "sweep")) + plan.angle));
      return { id: plan.id, x, y: area.y, z, heading: plan.angle + Math.PI + 1.1 * sweep, moving: false, stride: 0,
        activity: "browsing", groupSize: 1 };
    }
    // Together: one member talks at a time and the others turn to them.
    const order = [...members].sort((a, b) => (a.id < b.id ? -1 : 1));
    const turn = span(TURN_TICKS, liveNoise(seed, area.id, plan.slot, "turn"));
    const talker = order[Math.floor((renderTick + liveNoise(seed, area.id, plan.slot, "talk") * turn) / turn) % order.length]!;
    const middle = Math.atan2(center.z - z, center.x - x);
    if (talker.id === plan.id) {
      return { id: plan.id, x, y: area.y, z, heading: middle, moving: false, stride: 0, activity: "talking", groupSize: members.length };
    }
    const [tx, tz] = spots.get(talker.id) ?? [center.x, center.z];
    // Listeners turn halfway from the middle of the gathering toward whoever talks.
    const toward = Math.atan2(tz - z, tx - x), lean = Math.atan2(Math.sin(toward - middle), Math.cos(toward - middle));
    return { id: plan.id, x, y: area.y, z, heading: middle + lean * 0.6, moving: false, stride: 0, activity: "listening",
      groupSize: members.length };
  });
}

// Most people one square draws, as the scattered crowd drew before.
const MAX_PER_SQUARE = 240;

/**
 * Lays out every open square near `bounds`: the people the frame reports staying there (`staying`, by their
 * `siteId`) and the counted crowd resting there (`crowdAt`, named `crowd-at.<square>.<n>`). Each pose is handed to
 * `emit` with the staying person it belongs to, if any. Squares wholly outside `bounds` are skipped; the poses
 * inside one never depend on it.
 */
export function squareOccupants<P extends { readonly id: string; readonly [detail: string]: unknown }>(
  areas: readonly CrowdPlaceArea[],
  staying: Iterable<P>,
  crowdAt: Readonly<Record<string, number>> | undefined,
  seed: string,
  renderTick: number,
  scale: number,
  bounds: readonly [minX: number, maxX: number, minZ: number, maxZ: number],
  emit: (pose: SquarePose, person: P | undefined) => void,
): void {
  const bySquare = new Map<string, P[]>();
  for (const person of staying) {
    const site = person["siteId"];
    if (typeof site !== "string") continue;
    let list = bySquare.get(site);
    if (!list) bySquare.set(site, (list = []));
    list.push(person);
  }
  const [minX, maxX, minZ, maxZ] = bounds;
  for (const area of areas) {
    if (area.x + area.halfW < minX || area.x - area.halfW > maxX || area.z + area.halfD < minZ || area.z - area.halfD > maxZ) continue;
    const people = bySquare.get(area.id) ?? [];
    const crowd = Math.max(0, Math.min(MAX_PER_SQUARE, Math.floor(crowdAt?.[area.id] ?? 0)));
    if (!people.length && !crowd) continue;
    const byId = new Map(people.map(person => [person.id, person]));
    const ids = [...byId.keys()].sort();
    for (let i = 0; i < crowd; i++) ids.push(`crowd-at.${area.id}.${i}`);
    for (const pose of squareLife(area, ids, seed, renderTick, scale)) emit(pose, byId.get(pose.id));
  }
}
