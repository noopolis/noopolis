// Pure, view-only life on an open square: everyone the session reports staying there, named people and
// counted crowd alike, gathers in small groups that face each other and talk, drifts between groups and
// browses alone. A pose is a function of the square, who is there, the run seed and the render tick only:
// the camera, the actor's kind of mind and earlier frames never change it, and nothing here reaches the run.
import { liveNoise } from "../../../core/index.ts";
export { carriagewayBlock } from "./street-carriageway.ts";
import { pointInRing, ringArea } from "./city-map-plane.ts";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";
import { squareSteps } from "./street-square-apart.ts";
import { unitsPerCrowdStep } from "./street-walk-pace.ts";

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

const TAU = Math.PI * 2;
// Lengths are in resident-scale units, as the crowd's group formations are.
const SLOT_SPACING = 1.7;
const EDGE_MARGIN = 0.9;
const RING_GAP = 0.82;
const RING_MIN = 0.42;
// A gathering spot holds a few conversation knots, each chosen by the person, so a busy spot never becomes one ring.
const KNOTS = 5;
const KNOT_REACH = 2.2;
// The crowd's stroll pace, per tick: the same pace the view walks unrecorded travellers at.
// Crossing a square between gatherings, a little slower than a walk.
export const STROLL_MPS = 1.15;
// One talker holds the floor this many ticks before another picks it up.
const TURN_TICKS: readonly [number, number] = [3, 7];
// A person stays with one gathering for this many ticks before choosing again (5 s ticks: 4 to 11 minutes).
const STAY_TICKS: readonly [number, number] = [48, 132];
// About this many people share a gathering: the square opens one spot per this many people there.
const PER_GATHERING = 1.8;
// A gathering makes room for a newcomer over these ticks, ending as they arrive (or starting as they set off on a
// shorter walk), and closes up over as many after someone leaves, so nobody standing in it is ever shoved.
const EASE_TICKS = 4;

interface Slot { x: number; z: number; angle: number }

const slotCache = new Map<string, readonly Slot[]>();
const blockedSlotCache = new WeakMap<(x: number, z: number) => boolean, Map<string, readonly Slot[]>>();

// Gathering spots spread over the square on a jittered grid, in a seeded order: a quiet square opens the first
// few, a busy one more.
function squareSlots(area: CrowdPlaceArea, seed: string, scale: number, blocked?: (x: number, z: number) => boolean): readonly Slot[] {
  const key = `${seed}|${area.id}|${area.x}|${area.z}|${area.halfW}|${area.halfD}|${scale}`;
  const cache = blocked
    ? blockedSlotCache.get(blocked) ?? blockedSlotCache.set(blocked, new Map()).get(blocked)!
    : slotCache;
  const cached = cache.get(key);
  if (cached) return cached;
  const spacing = SLOT_SPACING * scale, margin = EDGE_MARGIN * scale;
  const w = Math.max(0, area.halfW - margin), d = Math.max(0, area.halfD - margin);
  const cols = Math.max(1, Math.round((2 * w) / spacing));
  const rows = Math.max(1, Math.round((2 * d) / spacing));
  const slots: Slot[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const nx = (c + 0.5) / cols - 0.5, nz = (r + 0.5) / rows - 0.5;
      const out = Math.hypot(nx * 2, nz * 2);
      // The middle of a square stays full. The edges keep fewer knots.
      if (out > 1.05 && liveNoise(seed, area.id, "edge", r, c) > 0.5) continue;
      const jx = (liveNoise(seed, area.id, "slot-x", r, c) - 0.5) * 0.35, jz = (liveNoise(seed, area.id, "slot-z", r, c) - 0.5) * 0.35;
      const x = area.x + (nx + jx / cols) * 2 * w;
      const z = area.z + (nz + jz / rows) * 2 * d;
      if (area.ring && !pointInRing([x, z], area.ring) || area.closed?.(x, z) || area.obstructed?.(x, z) || blocked?.(x, z)) continue;
      slots.push({ x, z, angle: liveNoise(seed, area.id, "slot-angle", r, c) * TAU });
    }
  }
  if (!slots.length) slots.push({ x: area.x, z: area.z, angle: 0 });
  // A quiet square opens the middle first, then spots far from ones already open, so knots stay apart.
  // A full square uses every spot. The order does not depend on how many people are here.
  const ranked = spreadSlots(slots, area);
  if (cache.size > 256) cache.clear();
  cache.set(key, ranked);
  return ranked;
}

// One spot per patch, center patches first (any order in a mapped edge), then the leftovers. The old farthest-point pass was quadratic and
// froze a large square the first time it was drawn.
function spreadSlots(slots: readonly Slot[], area: CrowdPlaceArea): Slot[] {
  if (slots.length < 2) return [...slots];
  const cell = 2.4;
  const buckets = new Map<string, { gx: number; gz: number; list: Slot[] }>();
  for (const slot of slots) {
    const gx = Math.round((slot.x - area.x) / cell), gz = Math.round((slot.z - area.z) / cell);
    const key = gx + "," + gz;
    const found = buckets.get(key);
    if (found) found.list.push(slot);
    else buckets.set(key, { gx, gz, list: [slot] });
  }
  const rank = ({ gx, gz }: { gx: number; gz: number }): number => area.ring ? liveNoise(area.id, "patch", gx, gz) : gx * gx + gz * gz;
  const cells = [...buckets.values()].sort((a, b) => rank(a) - rank(b) || a.gx - b.gx || a.gz - b.gz);
  for (const patch of cells) patch.list.sort((a, b) => a.x - b.x || a.z - b.z);
  const out: Slot[] = [];
  const rounds = Math.max(...cells.map(patch => patch.list.length));
  for (let round = 0; round < rounds; round++) for (const patch of cells) {
    const slot = patch.list[round];
    if (slot) out.push(slot);
  }
  return out;
}

function offRoad(x: number, z: number, area: { readonly x: number; readonly z: number }, blocked?: (x: number, z: number) => boolean): [number, number] {
  if (!blocked?.(x, z)) return [x, z];
  for (let step = 1; step <= 8; step++) {
    const t = step / 8;
    const nx = x + (area.x - x) * t, nz = z + (area.z - z) * t;
    if (!blocked(nx, nz)) return [nx, nz];
  }
  return [area.x, area.z];
}

// What the view remembers of one square between frames: each person's choice for their current stay with a
// gathering, so people arriving or leaving never move anyone else to another gathering. A run seeked to any tick
// starts with none and draws the same choices from the seed.
// It also keeps each person's own draws from the seed (`traits`), which never change while they stay.
export interface SquareMemory {
  tick: number;
  picks: Map<string, { epoch: number; slot: number; previous: number }>;
  traits: Map<string, Traits>;
  traitsOf: string;
}
export const squareMemory = (): SquareMemory => ({ tick: NaN, picks: new Map(), traits: new Map(), traitsOf: "" });

const span = ([lo, hi]: readonly [number, number], roll: number): number => lo + Math.floor(roll * (hi - lo + 1));

interface Traits { dwell: number; offset: number; angle: number; knot: number }
interface Plan { id: string; slot: number; previous: number; phase: number; dwell: number; angle: number; knot: number }

function traitsOf(id: string, seed: string, area: string, memory: SquareMemory | undefined): Traits {
  const known = memory?.traits.get(id);
  if (known) return known;
  const dwell = span(STAY_TICKS, liveNoise(seed, area, id, "dwell"));
  const traits = {
    dwell,
    offset: liveNoise(seed, area, id, "offset") * dwell,
    angle: liveNoise(seed, area, id, "angle") * TAU,
    // Knot index is a function of the person alone, so arrivals never move anyone into another knot.
    knot: Math.floor(liveNoise(seed, area, id, "knot") * KNOTS),
  };
  memory?.traits.set(id, traits);
  return traits;
}

// Each person keeps their own rhythm: how long they stay with a gathering, where in that stay they are now,
// which gathering they chose this time and the one they came from. A choice is one of the `open` spots.
function planOf(id: string, seed: string, area: string, open: number, tick: number, memory: SquareMemory | undefined): Plan {
  const { dwell, offset, angle, knot } = traitsOf(id, seed, area, memory);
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
    angle,
    knot,
  };
}

// Someone in a gathering's ring, with the room they take: 1 once there, less while arriving or leaving.
interface Member { plan: Plan; room: number }

// Members stand on one ring around the gathering's middle, in the order of their own angles, each given a share of
// it as wide as their room. The ring starts at the spot's own angle and grows with the room taken, so someone
// arriving or leaving moves the others smoothly.
function ringSpots(members: readonly Member[], center: Slot, scale: number): Map<string, [number, number]> {
  const sorted = [...members].sort((a, b) => a.plan.angle - b.plan.angle || (a.plan.id < b.plan.id ? -1 : 1));
  const room = Math.max(1, sorted.reduce((sum, member) => sum + member.room, 0));
  const radius = Math.max(RING_MIN, Math.min(0.4, (room * RING_GAP) / TAU)) * scale;
  const spots = new Map<string, [number, number]>();
  let before = 0;
  for (const { plan, room: own } of sorted) {
    const angle = center.angle + (TAU * (before + own / 2)) / room;
    before += own;
    spots.set(plan.id, [center.x + Math.cos(angle) * radius, center.z + Math.sin(angle) * radius]);
  }
  return spots;
}
const smooth = (t: number): number => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

// Everyone's choice of gathering at `renderTick`, kept in `memory`. A square nobody looks at still makes these
// choices every frame, so where the camera looks never changes who stands where.
function squarePlans(area: CrowdPlaceArea, ids: readonly string[], seed: string, renderTick: number, scale: number,
  memory?: SquareMemory, blocked?: (x: number, z: number) => boolean): { slots: readonly Slot[]; plans: Plan[] } | undefined {
  // A memory is good for playback: a jump, a step back or a square out of mind for a while starts afresh.
  if (memory && !(renderTick >= memory.tick && renderTick - memory.tick <= 2)) memory.picks.clear();
  if (memory) memory.tick = renderTick;
  if (memory && memory.traitsOf !== seed + "|" + area.id) { memory.traits.clear(); memory.traitsOf = seed + "|" + area.id; }
  if (!ids.length) return undefined;
  const slots = squareSlots(area, seed, scale, blocked);
  const open = Math.max(1, Math.min(slots.length, Math.ceil(ids.length / PER_GATHERING)));
  const plans = ids.map(id => planOf(id, seed, area.id, open, renderTick, memory));
  if (memory && memory.picks.size > ids.length * 2) {
    const here = new Set(ids);
    for (const id of memory.picks.keys()) if (!here.has(id)) { memory.picks.delete(id); memory.traits.delete(id); }
  }
  return { slots, plans };
}

/**
 * Poses for everyone staying on an open square at `renderTick`. `ids` lists who is there, in any order;
 * the result follows the same order.
 */
export function squareLife(area: CrowdPlaceArea, ids: readonly string[], seed: string, renderTick: number, scale: number,
  memory?: SquareMemory, blocked?: (x: number, z: number) => boolean): SquarePose[] {
  // Reserve actual bench positions before arranging the standing groups.
  const seated = new Map<string, SquarePose>();
  if (area.benches?.length) {
    const guests = ids.filter(id => id.startsWith("crowd-at.")).sort();
    for (const [i, bench] of area.benches.entries()) {
      const id = guests[i];
      if (id) seated.set(id, { ...bench, id, moving: false, stride: 0, activity: "sitting", groupSize: 1, dog: i === 0 });
    }
    if (seated.size) {
      const others = squareLife({ ...area, benches: [] }, ids.filter(id => !seated.has(id)), seed, renderTick, scale, memory, blocked);
      let next = 0;
      return ids.map(id => seated.get(id) ?? others[next++]!);
    }
  }
  const planned = squarePlans(area, ids, seed, renderTick, scale, memory, blocked);
  if (!planned) return [];
  const { slots, plans } = planned;
  // Someone still crossing to a new gathering has not joined it yet.
  const walkTicks = (plan: Plan): number => {
    if (plan.slot === plan.previous) return 0;
    const a = slots[plan.previous]!, b = slots[plan.slot]!;
    return Math.hypot(b.x - a.x, b.z - a.z) / unitsPerCrowdStep(scale, STROLL_MPS);
  };
  const knotKey = (slot: number, plan: Plan): number => slot * KNOTS + plan.knot;
  const knotCenter = (slot: number, knot: number): Slot => {
    const center = slots[slot]!;
    if (knot === 0) return center;
    const ang = center.angle + (knot * TAU) / KNOTS;
    const reach = KNOT_REACH * scale;
    const x = Math.max(area.x - area.halfW + 0.4, Math.min(area.x + area.halfW - 0.4, center.x + Math.cos(ang) * reach));
    const z = Math.max(area.z - area.halfD + 0.4, Math.min(area.z + area.halfD - 0.4, center.z + Math.sin(ang) * reach));
    return { x, z, angle: center.angle };
  };
  // Who talks together: those who have arrived. Who takes room in a ring: they, and anyone arriving or leaving.
  const bySlot = new Map<number, Plan[]>(), rings = new Map<number, Member[]>();
  const add = <T>(map: Map<number, T[]>, slot: number, item: T): void => {
    let list = map.get(slot);
    if (!list) map.set(slot, (list = []));
    list.push(item);
  };
  for (const plan of plans) {
    const walk = walkTicks(plan), joins = Math.max(0, walk - EASE_TICKS);
    if (plan.phase >= walk) add(bySlot, knotKey(plan.slot, plan), plan);
    if (walk === 0 || plan.phase > joins) add(rings, knotKey(plan.slot, plan), { plan, room: walk === 0 ? 1 : smooth((plan.phase - joins) / EASE_TICKS) });
    if (walk > 0 && plan.phase < EASE_TICKS) add(rings, knotKey(plan.previous, plan), { plan, room: 1 - smooth(plan.phase / EASE_TICKS) });
  }
  const spots = new Map<string, [number, number]>(), leaving = new Map<string, [number, number]>();
  for (const [key, members] of rings) {
    const slot = Math.floor(key / KNOTS), knot = key % KNOTS;
    const at = ringSpots(members, knotCenter(slot, knot), scale);
    for (const { plan } of members) (knotKey(plan.slot, plan) === key ? spots : leaving).set(plan.id, at.get(plan.id)!);
  }

  const seatFor = new Map<string, { x: number; y: number; z: number }>();
  const seats = area.seats ?? [];
  if (seats.length) {
    const chosen = plans.filter((plan) => liveNoise(seed, plan.id, "bleacher") < 0.45).sort((a, b) => (a.id < b.id ? -1 : 1));
    chosen.forEach((plan, i) => {
      const seat = seats[i % seats.length]!;
      const lap = Math.floor(i / seats.length);
      seatFor.set(plan.id, { x: seat.x + (lap - 0.5) * 0.35, y: seat.y, z: seat.z });
    });
  }
  const tread = (x: number, z: number): number => {
    const step = area.step;
    if (!step) return area.y + (area.rise?.(x, z) ?? 0);
    const along = (x - area.x) * step.x + (z - area.z) * step.z;
    return area.y + (along > 0 ? Math.min(step.height, (along / Math.max(area.halfW, area.halfD)) * step.height) : 0);
  };
  // Who holds the floor in each gathering, worked out once for all its members.
  const talkers = new Map<number, Plan>();
  const talkerOf = (knot: number, members: readonly Plan[]): Plan => {
    const known = talkers.get(knot);
    if (known) return known;
    const order = [...members].sort((a, b) => (a.id < b.id ? -1 : 1));
    const turn = span(TURN_TICKS, liveNoise(seed, area.id, knot, "turn"));
    const talker = order[Math.floor((renderTick + liveNoise(seed, area.id, knot, "talk") * turn) / turn) % order.length]!;
    talkers.set(knot, talker);
    return talker;
  };
  return plans.map((plan): SquarePose => {
    const center = knotCenter(plan.slot, plan.knot);
    const walk = walkTicks(plan);
    if (plan.phase < walk) {
      // From the place this person held in the gathering they left to the one they will hold in the next, each
      // where it would be with them in that ring.
      const ringPlace = (slot: number, known: [number, number] | undefined): [number, number] => known ??
        ringSpots([...(rings.get(knotKey(slot, plan)) ?? []), { plan, room: 1e-6 }], knotCenter(slot, plan.knot), scale).get(plan.id) ?? [knotCenter(slot, plan.knot).x, knotCenter(slot, plan.knot).z];
      const [ax, az] = ringPlace(plan.previous, leaving.get(plan.id)), [bx, bz] = ringPlace(plan.slot, spots.get(plan.id)), t = plan.phase / walk;
      const wx = ax + (bx - ax) * t, wz = az + (bz - az) * t;
      return { id: plan.id, x: wx, y: tread(wx, wz), z: wz, heading: Math.atan2(bz - az, bx - ax), moving: true,
        stride: t * Math.hypot(bx - ax, bz - az), activity: "walking", groupSize: 1 };
    }
    const members = bySlot.get(knotKey(plan.slot, plan)) ?? [plan];
    const stood = spots.get(plan.id) ?? [center.x, center.z];
    const onSeat = seatFor.get(plan.id);
    const [x, z] = onSeat ? [onSeat.x, onSeat.z] : offRoad(stood[0], stood[1], slots[plan.slot]!, blocked);
    const yHere = onSeat ? onSeat.y : tread(x, z);
    if (members.length === 1) {
      // Alone: look around the square, turning slowly from side to side.
      const sweep = Math.sin(TAU * (renderTick / (9 + 6 * liveNoise(seed, plan.id, "sweep")) + plan.angle));
      return { id: plan.id, x, y: yHere, z, heading: plan.angle + Math.PI + 1.1 * sweep, moving: false, stride: 0,
        activity: onSeat ? "sitting" : plan.id.startsWith("crowd-at.") && liveNoise(seed, plan.id, "break") < .12 ? "smoking" : "browsing", groupSize: 1 };
    }
    // Together: one member talks at a time and the others turn to them.
    const talker = talkerOf(knotKey(plan.slot, plan), members);
    const middle = Math.atan2(center.z - z, center.x - x);
    if (talker.id === plan.id) {
      return { id: plan.id, x, y: yHere, z, heading: middle, moving: false, stride: 0, activity: onSeat ? "sitting" : "talking", groupSize: members.length };
    }
    const [tx, tz] = spots.get(talker.id) ?? [center.x, center.z];
    // Listeners turn halfway from the middle of the gathering toward whoever talks.
    const toward = Math.atan2(tz - z, tx - x), lean = Math.atan2(Math.sin(toward - middle), Math.cos(toward - middle));
    return { id: plan.id, x, y: yHere, z, heading: middle + lean * 0.6, moving: false, stride: 0, activity: onSeat ? "sitting" : "listening",
      groupSize: members.length };
  });
}

// Most people one square draws, as the scattered crowd drew before.
// A small square, or one with little free ground, draws no more of the counted crowd than fits its gathering spots.
const MAX_PER_SQUARE = 240, PER_SPOT = 5;
const GROUND_EACH = 2.8; // Of a square with a mapped edge, 16 square metres: closer together they are one heap from the air.
// The counted crowd's names per square, made once rather than every frame.
const crowdIds = new Map<string, string[]>();
const crowdId = (square: string, n: number): string => {
  let ids = crowdIds.get(square);
  if (!ids) crowdIds.set(square, (ids = []));
  return (ids[n] ??= `crowd-at.${square}.${n}`);
};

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
  blocked?: (x: number, z: number) => boolean,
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
    if (!people.length && !crowdAt?.[area.id]) continue;
    const crowd = Math.max(0, Math.min(MAX_PER_SQUARE, squareSlots(area, seed, scale, blocked).length * PER_SPOT, area.ring ? Math.ceil(Math.abs(ringArea(area.ring)) / GROUND_EACH) : Infinity, Math.floor(crowdAt?.[area.id] ?? 0)));
    let memory = memories?.get(area.id);
    if (memories && !memory) memories.set(area.id, (memory = squareMemory()));
    const byId = new Map(people.map(person => [person.id, person]));
    const ids = [...byId.keys()].sort();
    for (let i = 0; i < crowd; i++) ids.push(crowdId(area.id, i));
    if (area.x + area.halfW < minX || area.x - area.halfW > maxX || area.z + area.halfD < minZ || area.z - area.halfD > maxZ) {
      if (memory) squarePlans(area, ids, seed, renderTick, scale, memory, blocked);
      continue;
    }
    const poses = squareSteps(area, ids, seed, scale, renderTick, id => byId.has(id), t => squareLife(area, ids, seed, t, scale, memory, blocked), blocked, memory);
    for (const pose of poses) emit(pose, byId.get(pose.id));
  }
}
