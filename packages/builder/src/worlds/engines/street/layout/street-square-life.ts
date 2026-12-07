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
const SLOT_SPACING = 5;
const EDGE_MARGIN = 0.9;
const RING_GAP = 0.95;
const RING_MIN = 0.55;
// The crowd's stroll pace, per tick: the same pace the view walks unrecorded travellers at.
const STROLL_PER_TICK = 0.9;
// One talker holds the floor this many ticks before another picks it up.
const TURN_TICKS: readonly [number, number] = [3, 7];
// A person stays with one gathering for this many ticks before choosing again (5 s ticks: 4 to 11 minutes).
const STAY_TICKS: readonly [number, number] = [48, 132];
// About this many people share a gathering: the square opens one spot per this many people there.
const PER_GATHERING = 3.4;
// A gathering makes room for a newcomer over the last ticks of their walk and closes up over the first ticks after
// someone leaves, so nobody standing in it is ever shoved.
const EASE_TICKS = 4;

interface Slot { x: number; z: number; angle: number }

const slotCache = new Map<string, readonly Slot[]>();

// Gathering spots spread over the square on a jittered grid, in a seeded order: a quiet square opens the first
// few, a busy one more.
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
      slots.push({ x, z, angle: liveNoise(seed, area.id, "slot-angle", r, c) * TAU });
    }
  }
  const order = slots.map((slot, i) => ({ slot, rank: liveNoise(seed, area.id, "rank", i) })).sort((a, b) => a.rank - b.rank);
  const ranked = order.map(({ slot }) => slot);
  if (slotCache.size > 256) slotCache.clear();
  slotCache.set(key, ranked);
  return ranked;
}

// What the view remembers of one square between frames: each person's choice for their current stay with a
// gathering, so people arriving or leaving never move anyone else to another gathering. A run seeked to any tick
// starts with none and draws the same choices from the seed.
export interface SquareMemory { tick: number; picks: Map<string, { epoch: number; slot: number; previous: number }> }
export const squareMemory = (): SquareMemory => ({ tick: NaN, picks: new Map() });

const span = ([lo, hi]: readonly [number, number], roll: number): number => lo + Math.floor(roll * (hi - lo + 1));

interface Plan { id: string; slot: number; previous: number; phase: number; dwell: number; angle: number }

// Each person keeps their own rhythm: how long they stay with a gathering, where in that stay they are now,
// which gathering they chose this time and the one they came from. A choice is one of the `open` spots.
function planOf(id: string, seed: string, area: string, open: number, tick: number, memory: SquareMemory | undefined): Plan {
  const dwell = span(STAY_TICKS, liveNoise(seed, area, id, "dwell"));
  const offset = liveNoise(seed, area, id, "offset") * dwell;
  const epoch = Math.floor((tick + offset) / dwell);
  const draw = (stay: number): number => Math.min(open - 1, Math.floor(liveNoise(seed, area, id, "slot", stay) * open));
  const known = memory?.picks.get(id);
  const pick = known?.epoch === epoch ? known
    : { epoch, slot: draw(epoch), previous: known?.epoch === epoch - 1 ? known.slot : draw(epoch - 1) };
  memory?.picks.set(id, pick);
  return {
    id,
    slot: pick.slot,
    previous: pick.previous,
    phase: tick + offset - epoch * dwell,
    dwell,
    angle: liveNoise(seed, area, id, "angle") * TAU,
  };
}

// Someone in a gathering's ring, with the room they take: 1 once there, less while arriving or leaving.
interface Member { plan: Plan; room: number }

// Members stand on one ring around the gathering's middle, in the order of their own angles, each given a share of
// it as wide as their room. The ring starts at the spot's own angle and grows with the room taken, so someone
// arriving or leaving moves the others smoothly.
function ringSpots(members: readonly Member[], center: Slot, scale: number): Map<string, [number, number]> {
  const sorted = [...members].sort((a, b) => a.plan.angle - b.plan.angle || (a.plan.id < b.plan.id ? -1 : 1));
  // A ring with less than one person's room left (its last members leaving) keeps their shares as they were.
  const room = Math.max(1, sorted.reduce((sum, member) => sum + member.room, 0));
  const radius = Math.max(RING_MIN, (room * RING_GAP) / TAU) * scale, spots = new Map<string, [number, number]>();
  let before = 0;
  for (const { plan, room: own } of sorted) {
    const angle = center.angle + (TAU * (before + own / 2)) / room;
    before += own;
    spots.set(plan.id, [center.x + Math.cos(angle) * radius, center.z + Math.sin(angle) * radius]);
  }
  return spots;
}
const smooth = (t: number): number => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/**
 * Poses for everyone staying on an open square at `renderTick`. `ids` lists who is there, in any order;
 * the result follows the same order.
 */
export function squareLife(area: CrowdPlaceArea, ids: readonly string[], seed: string, renderTick: number, scale: number,
  memory?: SquareMemory): SquarePose[] {
  // A memory is good for playback: a jump, a step back or a square out of mind for a while starts afresh.
  if (memory && !(renderTick >= memory.tick && renderTick - memory.tick <= 2)) memory.picks.clear();
  if (memory) memory.tick = renderTick;
  if (!ids.length) return [];
  const slots = squareSlots(area, seed, scale);
  const open = Math.max(1, Math.min(slots.length, Math.round(ids.length / PER_GATHERING)));
  const plans = ids.map(id => planOf(id, seed, area.id, open, renderTick, memory));
  if (memory && memory.picks.size > ids.length * 2) {
    const here = new Set(ids);
    for (const id of memory.picks.keys()) if (!here.has(id)) memory.picks.delete(id);
  }
  // Someone still crossing to a new gathering has not joined it yet.
  const walkTicks = (plan: Plan): number => {
    if (plan.slot === plan.previous) return 0;
    const a = slots[plan.previous]!, b = slots[plan.slot]!;
    return Math.hypot(b.x - a.x, b.z - a.z) / (STROLL_PER_TICK * scale);
  };
  // Who talks together: those who have arrived. Who takes room in a ring: they, and anyone arriving or leaving.
  const bySlot = new Map<number, Plan[]>(), rings = new Map<number, Member[]>();
  const add = <T>(map: Map<number, T[]>, slot: number, item: T): void => {
    let list = map.get(slot);
    if (!list) map.set(slot, (list = []));
    list.push(item);
  };
  for (const plan of plans) {
    const walk = walkTicks(plan), ease = Math.min(EASE_TICKS, walk);
    if (plan.phase >= walk) add(bySlot, plan.slot, plan);
    if (plan.phase >= walk || plan.phase > walk - ease) add(rings, plan.slot, { plan, room: plan.phase >= walk ? 1 : smooth((plan.phase - walk + ease) / ease) });
    if (plan.phase < walk && plan.phase < ease) add(rings, plan.previous, { plan, room: 1 - smooth(plan.phase / ease) });
  }
  const spots = new Map<string, [number, number]>(), leaving = new Map<string, [number, number]>();
  for (const [slot, members] of rings) {
    const at = ringSpots(members, slots[slot]!, scale);
    for (const { plan } of members) (plan.slot === slot ? spots : leaving).set(plan.id, at.get(plan.id)!);
  }

  return plans.map((plan): SquarePose => {
    const center = slots[plan.slot]!;
    const walk = walkTicks(plan);
    if (plan.phase < walk) {
      // From the place this person held in the gathering they left to the one they will hold in the next, each
      // where it would be with them in that ring.
      const ringPlace = (slot: number, known: [number, number] | undefined): [number, number] => known ??
        ringSpots([...(rings.get(slot) ?? []), { plan, room: 1e-6 }], slots[slot]!, scale).get(plan.id) ?? [slots[slot]!.x, slots[slot]!.z];
      const [ax, az] = ringPlace(plan.previous, leaving.get(plan.id)), [bx, bz] = ringPlace(plan.slot, spots.get(plan.id)), t = plan.phase / walk;
      return { id: plan.id, x: ax + (bx - ax) * t, y: area.y, z: az + (bz - az) * t, heading: Math.atan2(bz - az, bx - ax), moving: true,
        stride: t * Math.hypot(bx - ax, bz - az), activity: "walking", groupSize: 1 };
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
 * Lays out every open square: the people the frame reports staying there (`staying`, by their `siteId`) and the
 * counted crowd resting there (`crowdAt`, named `crowd-at.<square>.<n>`). Poses on squares overlapping `bounds` are
 * handed to `emit` with the staying person they belong to, if any. Every square is worked out whatever the bounds,
 * so where the camera looks never changes who stands where; `memories` keeps each square's choices between frames.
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
  memories?: Map<string, SquareMemory>,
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
    const people = bySquare.get(area.id) ?? [];
    const crowd = Math.max(0, Math.min(MAX_PER_SQUARE, Math.floor(crowdAt?.[area.id] ?? 0)));
    let memory = memories?.get(area.id);
    if (memories && !memory) memories.set(area.id, (memory = squareMemory()));
    const byId = new Map(people.map(person => [person.id, person]));
    const ids = [...byId.keys()].sort();
    for (let i = 0; i < crowd; i++) ids.push(`crowd-at.${area.id}.${i}`);
    const poses = squareLife(area, ids, seed, renderTick, scale, memory);
    if (area.x + area.halfW < minX || area.x - area.halfW > maxX || area.z + area.halfD < minZ || area.z - area.halfD > maxZ) continue;
    for (const pose of poses) emit(pose, byId.get(pose.id));
  }
}
