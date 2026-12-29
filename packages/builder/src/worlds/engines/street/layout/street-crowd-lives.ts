// Social force model (Helbing and Molnar). Keep right, repel approaching discs and enforce
// a hard contact limit by queuing along the incoming path. The camera never advances a journey.
import { CITY_UNIT, memberTask, memberDraws, seededDraw, type PopulationDay, type PopulationWalk } from "@noopolis/model";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";
import { SIDEWALK_WIDTH } from "./city-map-way-width.ts";
import { pointInRing } from "./city-map-plane.ts";
import type { RoadSection } from "./street-path-types.ts";
import { WALK_Y } from "./city-map-levels.ts";

export const CLEARANCE = 0.60 / CITY_UNIT;
const GAP = CLEARANCE * 1.12;
const LANE = SIDEWALK_WIDTH / 4;
const REACH = 1.8 / CITY_UNIT;
const CELL = 2 * REACH;
const MAX_LANE = 1.15;
type Bounds = readonly [number, number, number, number];
export interface PersonPosition {
  id: string;
  to: string;
  x: number;
  z: number;
  y: number;
  heading: number;
  stride?: number;
  activity: string;
  moving: boolean;
}

interface Segment {
  x: number; z: number; dx: number; dz: number; heading: number; start: number; end: number;
}

// A resident's gait is seeded by identity, independent of the current group, path or minute.
function gait(seed: string, id: string) {
  const draw = memberDraws(seed, id);
  return { pairs: draw("pair") < .23, gap: (2 + 1.5 * draw("gap")) / CITY_UNIT, release: draw("release"),
    passes: draw("pass") < .12, width: LANE * (MAX_LANE - (1 - draw("lane")) * .47),
    spread: draw("spread"), phase: 2 * Math.PI * draw("stride"), offset: draw("offset") };
}
const gaits = new Map<string, ReturnType<typeof gait>>();
let gaitSeed: string | undefined;
function gaitOf(seed: string, id: string) {
  if (seed !== gaitSeed) { gaits.clear(); gaitSeed = seed; }
  let known = gaits.get(id);
  if (!known) {
    // Limit memory when a large city streams different residents through the view all day.
    if (gaits.size >= 32768) gaits.clear();
    gaits.set(id, known = gait(seed, id));
  }
  return known;
}

// Group packets carry many household trips, sometimes on the same train. Keep a member's
// headway, walking rhythm and side preference across frames, camera moves and route corners.
function formation(members: readonly string[], seed: string) {
  // Leave room for followers on the approach when a whole household shares a route.
  const releaseSpan = members.length === 1 ? 0 : Math.min(10, Math.max(0, 14 - 2 * members.length));
  let behind = 0, paired = false, phase = 0, lane = 0, spread = 0;
  const people: { id: string; companion: boolean; lane: number; spread: number; behind: number; phase: number }[] = [];
  return (i: number) => {
    const known = people[i];
    if (known) return known;
    const id = members[i]!, step = gaitOf(seed, id);
    const companion = i > 0 && !paired && step.pairs;
    if (!companion) {
      if (!i) behind = (0.65 + releaseSpan * step.release) / CITY_UNIT;
      else behind += step.gap;
      spread = step.spread;
      phase = step.phase;
      lane = step.passes ? -1 : 1;
    } else lane = -lane;
    paired = companion;
    const side = lane * step.width;
    const offset = companion ? step.offset : 0;
    return people[i] = { id, companion, lane: side, spread, behind: behind + 0.06 * offset, phase: phase + 0.52 * offset };
  };
}

function route(walk: PopulationWalk, seed: string) {
  const segments: Segment[] = [];
  let length = 0;
  let x = walk.path[0]!, z = walk.path[1]!;
  const add = (a: number, b: number, backwards: boolean) => {
    const d = Math.hypot(a - x, b - z);
    if (!d) return;
    const sign = backwards ? -1 : 1;
    const start = backwards ? length - d : length;
    const dx = sign * (a - x) / d, dz = sign * (b - z) / d;
    segments.push({ x: backwards ? a : x, z: backwards ? b : z, dx, dz, heading: Math.atan2(dz, dx), start, end: start + d });
    length += sign * d;
    x = a; z = b;
  };
  for (let i = 0; i < walk.approach.length; i += 2) add(walk.approach[i]!, walk.approach[i + 1]!, true);
  segments.reverse();
  x = walk.path[0]!; z = walk.path[1]!; length = 0;
  for (let i = 2; i < walk.path.length; i += 2) add(walk.path[i]!, walk.path[i + 1]!, false);
  return { segments, length, walk, personAt: formation(walk.members, seed) };
}

const key = (x: number, z: number) => x + z * 1048576;
type Obstacle = Pick<PersonPosition, "x" | "z"> & { heading?: number };

// Wrap the cell addresses into a fixed table. Distant cells can share a bucket, but the
// distance check rejects their bodies. All nine neighbours have distinct bucket addresses.
const bucket = (column: number, row: number): number => (column & 255) | ((row & 255) << 8);
class Neighbours {
  private readonly head = new Uint32Array(256 * 256);
  private readonly tail = new Uint32Array(256 * 256);
  private readonly lastContact = new Uint32Array(256 * 256);
  private next = new Uint32Array(4096);
  private readonly points: Obstacle[] = [];
  private count = 0;

  reset(): void {
    this.head.fill(0);
    this.count = 0;
    this.points.length = 0;
  }

  add(point: Obstacle): void {
    const { x, z } = point;
    const left = Math.floor((x - REACH) / CELL), right = Math.floor((x + REACH) / CELL);
    const top = Math.floor((z - REACH) / CELL), bottom = Math.floor((z + REACH) / CELL);
    if (this.count + (right - left + 1) * (bottom - top + 1) >= this.next.length) {
      const links = new Uint32Array(this.next.length * 2);
      links.set(this.next);
      this.next = links;
    }
    for (let column = left; column <= right; column++) for (let row = top; row <= bottom; row++) {
      const cell = bucket(column, row), index = ++this.count;
      this.points[index] = point;
      this.next[index] = 0;
      if (this.head[cell]) this.next[this.tail[cell]!] = index;
      else { this.head[cell] = index; this.lastContact[cell] = 0; }
      this.tail[cell] = index;
    }
  }

  // Project repulsion onto the path tangent. A hard contact disallows the position even at rest.
  brake(x: number, z: number, dx: number, dz: number, braking = false, partner?: Obstacle): number {
    const cell = bucket(Math.floor(x / CELL), Math.floor(z / CELL));
    const first = this.head[cell]!;
    if (!first) return 0;
    // Successive trials along a crowded approach often hit the same body in this cell.
    const last = this.lastContact[cell]!;
    if (last) {
      const point = this.points[last]!;
      const u = point.x - x, v = point.z - z;
      if (u * u + v * v < CLEARANCE * CLEARANCE) return GAP;
    }
    let force = 0;
    for (let n = first; n; n = this.next[n]!) {
      const other = this.points[n]!;
      const u = other.x - x, v = other.z - z, d2 = u * u + v * v;
      if (d2 < CLEARANCE * CLEARANCE) { this.lastContact[cell] = n; return GAP; }
      if (d2 >= REACH * REACH) continue;
      const ahead = u * dx + v * dz, d = Math.sqrt(d2);
      // Keep breathing room between unrelated walkers in the same stream. A pair
      // can stay abreast, and everyone still has to pass the hard contact check.
      if (other !== partner && other.heading !== undefined && dx * Math.cos(other.heading) + dz * Math.sin(other.heading) > 0.86) {
        // A queue needs a step of headway even after the first correction. Keep the adjacent lane open.
        if (braking && ahead > 0 && ahead < 1 / CITY_UNIT && Math.abs(u * dz - v * dx) < CLEARANCE) return GAP;
        if (!braking) force += ahead / d * (REACH - d);
      } else if (!braking && ahead > 0) force += 0.04 * ahead / d * Math.exp((CLEARANCE - d) / 0.09);
    }
    return Math.max(-0.9 * GAP, Math.min(force, 0.9 * GAP));
  }
}

// Navigation samples can start and end partway along a mapped pedestrian street.
// Match the centreline at map precision, tapering back to sidewalk lanes at junctions.
export function pavementRoom(ways: readonly RoadSection[]) {
  const cells = new Map<number, { x: number; z: number; dx: number; dz: number; length: number; room: number }[]>();
  const cell = (v: number) => Math.floor(v / 8);
  for (const way of ways) {
    if (way.surface !== "pavement") continue;
    const room = (way.walkWidth ?? 2 * way.halfWidth) / 2 - 0.16 - LANE * MAX_LANE;
    if (room <= 0) continue;
    for (let i = 1; i < way.points.length; i++) {
      const [x, , z] = way.points[i - 1]!, [u, , v] = way.points[i]!;
      const length = Math.hypot(u - x, v - z);
      if (!length) continue;
      const segment = { x, z, dx: (u - x) / length, dz: (v - z) / length, length, room };
      for (let a = cell(Math.min(x, u)); a <= cell(Math.max(x, u)); a++) {
        for (let b = cell(Math.min(z, v)); b <= cell(Math.max(z, v)); b++) {
          const bucket = cells.get(key(a, b));
          if (bucket) bucket.push(segment);
          else cells.set(key(a, b), [segment]);
        }
      }
    }
  }
  return (x: number, z: number, dx: number, dz: number) => {
    const bucket = cells.get(key(cell(x), cell(z)));
    if (bucket) for (const s of bucket) {
      const u = x - s.x, v = z - s.z;
      if (Math.abs(u * s.dz - v * s.dx) > 0.002 || Math.abs(dx * s.dx + dz * s.dz) < 0.99) continue;
      const along = u * s.dx + v * s.dz;
      if (along >= 0 && along <= s.length) return Math.min(s.room, along / 3, (s.length - along) / 3);
    }
    return 0;
  };
}

// An emit callback can resolve another view, so each active draw borrows its own grid.
const availableGrids: Neighbours[] = [];

function queue(group: ReturnType<typeof route>, amount: number, time: number, space: Neighbours,
  room: ReturnType<typeof pavementRoom> | undefined, emit: (p: PersonPosition) => void,
  wallBlocked?: (x: number, z: number) => boolean) {
  const { walk, segments, length } = group;
  let previousDistance = 0, previous: Obstacle | undefined;
  for (let i = 0; i < walk.members.length; i++) {
    const person = group.personAt(i);
    const partner = person.companion ? previous : undefined;
    // Bound a person's change of pace to 0.16 m/s, even across a tick boundary.
    const advance = length ? CLEARANCE * Math.sin(person.phase + time) : 0;
    let distance = length * amount - person.behind + advance;
    let index = segments.length - 1, braking = false;
    if (partner) distance = Math.min(distance, previousDistance + GAP);
    while (index >= 0) {
      const s = segments[index]!;
      if (distance < s.start) { index--; continue; }
      const u = s.x + (distance - s.start) * s.dx, v = s.z + (distance - s.start) * s.dz;
      const extra = room?.(u, v, s.dx, s.dz) ?? 0;
      const spread = extra * person.spread;
      let lane = person.lane + spread;
      if (wallBlocked?.(u - s.dz * lane, v + s.dx * lane))
        lane = !wallBlocked(u, v) ? 0 : !wallBlocked(u + s.dz * person.lane, v - s.dx * person.lane) ? -person.lane : 0;
      let correction = space.brake(u - s.dz * lane, v + s.dx * lane, s.dx, s.dz, braking, partner);
      if (correction >= GAP) {
        // Try the free side first, then yield on the approach if neither side fits.
        const alt = -person.lane + spread;
        lane = wallBlocked?.(u - s.dz * alt, v + s.dx * alt) ? 0 : alt;
        correction = space.brake(u - s.dz * lane, v + s.dx * lane, s.dx, s.dz, braking, partner);
      }
      if (correction) {
        distance = Math.min(s.end, distance - correction);
        braking = true;
        continue;
      }
      const pose = { x: u - s.dz * lane, z: v + s.dx * lane, y: WALK_Y, id: person.id, to: walk.to,
        stride: length ? distance : 0, heading: s.heading, moving: length > 0, activity: length ? "walking" : "waiting" };
      previous = pose;
      space.add(pose);
      emit(pose);
      previousDistance = distance;
      break;
    }
    if (index < 0) break;
  }
}

// A frame is immutable. A seek or zoom may replace it without changing which people occupy a room.
const cache = new WeakMap<PopulationDay, ReturnType<typeof indexDay>>();
function indexDay(day: PopulationDay) {
  // A tick can have thousands of walks. Only build segments and personal formations for
  // packets in the observed area. Reuse the shortlist while the camera stays inside it.
  const packets = day.walks.map(walk => {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const points of [walk.path, walk.approach]) for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i]!); maxX = Math.max(maxX, points[i]!);
      minZ = Math.min(minZ, points[i + 1]!); maxZ = Math.max(maxZ, points[i + 1]!);
    }
    return { walk, minX, minZ, maxX, maxZ, group: undefined as ReturnType<typeof route> | undefined };
  });
  const visitors = new Map<string, { ids: string[]; source: Generator<string> }>();
  const intersects = (p: typeof packets[number], l: number, r: number, t: number, b: number) =>
    p.maxX >= l - 2 && p.minX <= r + 2 && p.maxZ >= t - 2 && p.minZ <= b + 2;
  let shortlist = packets, window: Bounds | undefined;
  function nearby(l: number, r: number, t: number, b: number) {
    if (!window || l < window[0] || r > window[1] || t < window[2] || b > window[3] ||
        window[1] - window[0] > (r - l) * 2 + 20 || window[3] - window[2] > (b - t) * 2 + 20) {
      window = [l - 8, r + 8, t - 8, b + 8];
      shortlist = packets.filter(p => intersects(p, l - 8, r + 8, t - 8, b + 8));
    }
    return shortlist;
  }
  return { nearby, intersects, visitors };
}
function indexOf(day: PopulationDay) {
  let index = cache.get(day);
  if (!index) cache.set(day, index = indexDay(day));
  return index;
}

function* membersAt(day: PopulationDay, place: string) {
  const code = day.places.indexOf(place) + 1;
  if (!code) return;
  const key = String.fromCharCode(code);
  for (const [group, row] of Object.entries(day.stays)) {
    for (let i = row.indexOf(key); i >= 0; i = row.indexOf(key, i + 1)) yield group + "." + i;
  }
}

export function occupants(day: PopulationDay, place: string, capacity: number): string[] {
  const visitors = indexOf(day).visitors;
  let row = visitors.get(place);
  if (!row) {
    row = { ids: [], source: membersAt(day, place) };
    visitors.set(place, row);
  }
  while (row.ids.length < capacity) {
    const next = row.source.next();
    if (next.done) break;
    row.ids.push(next.value);
  }
  return row.ids.slice(0, capacity);
}

export function resolvePeople(day: PopulationDay, amount: number, bounds: Bounds, areas: readonly CrowdPlaceArea[],
  emit: (person: PersonPosition) => void, blocked?: (x: number, z: number) => boolean, tickSeconds = 15, reserved: readonly Obstacle[] = [],
  counts?: Readonly<Record<string, number>>, room?: ReturnType<typeof pavementRoom>, wallBlocked?: (x: number, z: number) => boolean) {
  const space = availableGrids.pop() ?? new Neighbours();
  try {
    placePeople(space, day, amount, bounds, areas, emit, blocked, tickSeconds, reserved, counts, room, wallBlocked);
  } finally {
    space.reset();
    availableGrids.push(space);
  }
}

type BlockFn = ((x: number, z: number) => boolean) | undefined;
type RingCache = { seed: string; park: boolean; blocked: BlockFn; wallBlocked: BlockFn; spots: readonly { x: number; z: number }[] };
const ringSpotCache = new WeakMap<CrowdPlaceArea, RingCache>();

function ringCandidates(area: CrowdPlaceArea, seed: string, park: boolean, blocked: BlockFn, wallBlocked: BlockFn): readonly { x: number; z: number }[] {
  const hit = ringSpotCache.get(area);
  if (hit && hit.seed === seed && hit.park === park && hit.blocked === blocked && hit.wallBlocked === wallBlocked) return hit.spots;
  const ring = area.ring!, pitch = 1.6;
  const cols = Math.max(1, Math.floor((2 * area.halfW) / pitch)), rows = Math.max(1, Math.floor((2 * area.halfD) / pitch));
  const raw: { x: number; z: number; rank: number }[] = [];
  for (let slot = 0; slot < cols * rows; slot++) {
    const jx = (seededDraw(seed, `${area.id}:jx:${slot}`) - 0.5) * pitch * 0.7;
    const jz = (seededDraw(seed, `${area.id}:jz:${slot}`) - 0.5) * pitch * 0.7;
    const x = area.x + ((slot % cols) - (cols - 1) / 2) * pitch + jx, z = area.z + (Math.floor(slot / cols) - (rows - 1) / 2) * pitch + jz;
    if (!pointInRing([x, z], ring) || area.obstructed?.(x, z) || (park && blocked?.(x, z)) || wallBlocked?.(x, z)) continue;
    raw.push({ x, z, rank: seededDraw(seed, `${area.id}:rank:${slot}`) });
  }
  raw.sort((a, b) => a.rank - b.rank);
  const spots = raw.map(({ x, z }) => ({ x, z }));
  ringSpotCache.set(area, { seed, park, blocked, wallBlocked, spots });
  return spots;
}

function placePeople(space: Neighbours, day: PopulationDay, amount: number, bounds: Bounds, areas: readonly CrowdPlaceArea[],
  emit: (person: PersonPosition) => void, blocked: ((x: number, z: number) => boolean) | undefined, tickSeconds: number, reserved: readonly Obstacle[],
  counts?: Readonly<Record<string, number>>, room?: ReturnType<typeof pavementRoom>, wallBlocked?: (x: number, z: number) => boolean) {
  const [left, right, top, bottom] = bounds;
  for (const point of reserved) space.add(point);
  const progress = Math.max(0, Math.min(1, amount));
  const index = indexOf(day);
  const phase = ((day.clock?.minute ?? 0) * 60 + progress * tickSeconds) * 0.26;
  for (const packet of index.nearby(left, right, top, bottom)) {
    if (!index.intersects(packet, left, right, top, bottom)) continue;
    const group = packet.group ??= route(packet.walk, day.clock?.seed ?? "");
    queue(group, progress, phase, space, room, emit, wallBlocked);
  }
  for (const area of areas) {
    if (area.x + area.halfW < left || area.x - area.halfW > right || area.z + area.halfD < top || area.z - area.halfD > bottom) continue;
    if (counts && !counts[area.id]) continue;
    const park = day.clock?.uses[area.id] === "park";
    const minute = (day.clock?.minute ?? 0) + Math.min(progress * tickSeconds, Math.max(0, tickSeconds - 5)) / 60;
    if (area.ring) {
      // Scatter open plaza occupants organically across the cached walkable ring instead of a row-0 wall.
      const seed = day.clock?.seed ?? "";
      const candidates = ringCandidates(area, seed, park, blocked, wallBlocked);
      const ids = occupants(day, area.id, candidates.length);
      let next = 0;
      for (const spot of candidates) {
        if (next >= ids.length) break;
        if (space.brake(spot.x, spot.z, 0, 0)) continue;
        const id = ids[next++]!;
        const { activity, phase: actPhase } = memberTask(day, id, minute);
        const heading = seededDraw(seed, id + ":head") * Math.PI * 2 + (actPhase - 1.5) * 0.12;
        const person = { id, to: area.id, x: spot.x, z: spot.z, y: area.y + (area.rise?.(spot.x, spot.z) ?? 0), heading, moving: false, activity };
        space.add(person);
        emit(person);
      }
      continue;
    }
    const pitch = park ? 1.2 : 0.95;
    const cols = Math.max(1, Math.floor(2 * area.halfW / pitch)), rows = Math.max(1, Math.floor(2 * area.halfD / pitch));
    const ids = occupants(day, area.id, cols * rows);
    const rest = park ? area.rest : undefined, mapped = rest?.length ?? 0;
    let next = 0;
    for (let slot = 0; slot < mapped + cols * rows && next < ids.length; slot++) {
      const spot = rest?.[slot], grid = slot - mapped;
      const x = spot?.[0] ?? area.x + (grid % cols - (cols - 1) / 2) * pitch;
      const z = spot?.[2] ?? area.z + (Math.floor(grid / cols) - (rows - 1) / 2) * pitch;
      if ((park && blocked?.(x, z)) || space.brake(x, z, 0, 0)) continue;
      const id = ids[next++]!;
      const { activity, phase } = memberTask(day, id, minute);
      const person = { id, to: area.id, x, z, y: spot?.[1] ?? area.y, heading: (slot % 2 ? Math.PI : 0) + (phase - 1.5) * 0.18, moving: false, activity };
      space.add(person);
      emit(person);
    }
  }
}
