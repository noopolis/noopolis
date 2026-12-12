// Social force model (Helbing and Molnar). Keep right, repel approaching discs and enforce
// a hard contact limit by queuing along the incoming path. The camera never advances a journey.
import { CITY_UNIT, memberTask, seededDraw, type PopulationDay, type PopulationWalk } from "@noopolis/model";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";
import { SIDEWALK_WIDTH } from "./city-map-way-width.ts";
import { WALK_Y } from "./city-map-levels.ts";

export const CLEARANCE = 0.60 / CITY_UNIT;
const GAP = CLEARANCE * 1.12;
const LANE = SIDEWALK_WIDTH / 4;
const REACH = CLEARANCE * 2;
type Bounds = readonly [number, number, number, number];
export interface PersonPosition {
  id: string;
  to: string;
  x: number;
  z: number;
  y: number;
  heading: number;
  activity: string;
  moving: boolean;
}

interface Segment {
  x: number; z: number; dx: number; dz: number; start: number; end: number;
}

// Group packets carry many household trips, sometimes on the same train. Keep a member's
// headway, walking rhythm and side preference across frames, camera moves and route corners.
function formation(members: readonly string[], seed: string) {
  let behind = 0, paired = false;
  return members.map((id, i) => {
    const draw = (key: string) => seededDraw(seed, id + ":" + key);
    const companion = i > 0 && !paired && draw("pair") < 0.42;
    if (i && !companion) behind += (0.78 + 1.48 * draw("gap")) / CITY_UNIT;
    paired = companion;
    const side = companion || draw("pass") < 0.20 ? -1 : 1;
    const lane = side * LANE * (0.72 + draw("lane") * 0.43);
    return { id, lane, behind: behind + (companion ? 0.1 * draw("offset") : 0),
      phase: 2 * Math.PI * draw("stride"), pace: 0.08 + 0.16 * draw("pace") };
  });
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
    segments.push({ x: backwards ? a : x, z: backwards ? b : z, dx: sign * (a - x) / d, dz: sign * (b - z) / d, start, end: start + d });
    length += sign * d;
    x = a; z = b;
  };
  for (let i = 0; i < walk.approach.length; i += 2) add(walk.approach[i]!, walk.approach[i + 1]!, true);
  segments.reverse();
  x = walk.path[0]!; z = walk.path[1]!; length = 0;
  for (let i = 2; i < walk.path.length; i += 2) add(walk.path[i]!, walk.path[i + 1]!, false);
  return { segments, length, walk, people: formation(walk.members, seed) };
}

type Obstacle = Pick<PersonPosition, "x" | "z">;

// Wrap the cell addresses into a fixed table. Distant cells can share a bucket, but the
// distance check rejects their bodies. All nine neighbours have distinct bucket addresses.
const bucket = (column: number, row: number): number => (column & 255) | ((row & 255) << 8);
class Neighbours {
  private readonly head = new Uint32Array(256 * 256);
  private readonly tail = new Uint32Array(256 * 256);
  private next = new Uint32Array(1024);
  private points = new Float64Array(2048);
  private count = 0;

  reset(): void {
    this.head.fill(0);
    this.count = 0;
  }

  add({ x, z }: Obstacle): void {
    const index = ++this.count;
    if (index >= this.next.length) {
      const links = new Uint32Array(index * 2), points = new Float64Array(index * 4);
      links.set(this.next); points.set(this.points);
      this.next = links; this.points = points;
    }
    const cell = bucket(Math.floor(x / REACH), Math.floor(z / REACH));
    this.points[index * 2] = x; this.points[index * 2 + 1] = z;
    this.next[index] = 0;
    // Keep insertion order, including when several people occupy the same cell.
    if (this.head[cell]) this.next[this.tail[cell]!] = index;
    else this.head[cell] = index;
    this.tail[cell] = index;
  }

  // Project repulsion onto the path tangent. A hard contact disallows the position even at rest.
  brake(x: number, z: number, dx: number, dz: number): number {
    const column = Math.floor(x / REACH), row = Math.floor(z / REACH);
    let force = 0;
    for (let i = column - 1; i <= column + 1; i++) for (let j = row - 1; j <= row + 1; j++) {
      for (let n = this.head[bucket(i, j)]!; n; n = this.next[n]!) {
        const u = this.points[n * 2]! - x, v = this.points[n * 2 + 1]! - z, d2 = u * u + v * v;
        if (d2 < CLEARANCE * CLEARANCE) return GAP;
        const ahead = u * dx + v * dz;
        if (ahead > 0 && d2 < REACH * REACH) {
          const d = Math.sqrt(d2);
          force += 0.04 * ahead / d * Math.exp((CLEARANCE - d) / 0.09);
        }
      }
    }
    return Math.min(force, GAP / 2);
  }
}

// An emit callback can resolve another view, so each active draw borrows its own grid.
const availableGrids: Neighbours[] = [];

function queue(group: ReturnType<typeof route>, amount: number, time: number, space: Neighbours, emit: (p: PersonPosition) => void) {
  const { walk, segments, length } = group;
  let tail = 0;
  for (const person of group.people) {
    // Smooth speed changes return to the simulation's anchor at the tick boundary. A faster
    // follower can move ahead in the passing lane without changing the packet's arrival.
    const advance = Math.min(1.6, length / Math.PI) * person.pace * Math.sin(person.phase + time) * Math.sin(Math.PI * amount);
    let distance = Math.min(length, length * amount - person.behind + advance);
    let index = segments.length - 1, braking = false;
    distance = Math.min(distance, length * amount - tail + GAP);
    while (index >= 0) {
      const s = segments[index]!;
      if (distance < s.start) { index--; continue; }
      const u = s.x + (distance - s.start) * s.dx, v = s.z + (distance - s.start) * s.dz;
      let lane = person.lane;
      let correction = space.brake(u - s.dz * lane, v + s.dx * lane, s.dx, s.dz);
      if (correction >= GAP) {
        // Try the free side first, then yield on the approach if neither side fits.
        lane = -lane;
        correction = space.brake(u - s.dz * lane, v + s.dx * lane, s.dx, s.dz);
      }
      if (correction >= GAP || (!braking && correction > 0)) { distance -= correction; braking = true; continue; }
      const pose = { x: u - s.dz * lane, z: v + s.dx * lane, y: WALK_Y, id: person.id, to: walk.to,
        heading: Math.atan2(s.dz, s.dx), moving: length > 0, activity: length ? "walking" : "waiting" };
      space.add(pose);
      emit(pose);
      tail = length * amount - distance;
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
  counts?: Readonly<Record<string, number>>) {
  const space = availableGrids.pop() ?? new Neighbours();
  try {
    placePeople(space, day, amount, bounds, areas, emit, blocked, tickSeconds, reserved, counts);
  } finally {
    space.reset();
    availableGrids.push(space);
  }
}

function placePeople(space: Neighbours, day: PopulationDay, amount: number, bounds: Bounds, areas: readonly CrowdPlaceArea[],
  emit: (person: PersonPosition) => void, blocked: ((x: number, z: number) => boolean) | undefined, tickSeconds: number, reserved: readonly Obstacle[],
  counts?: Readonly<Record<string, number>>) {
  const [left, right, top, bottom] = bounds;
  for (const point of reserved) space.add(point);
  const progress = Math.max(0, Math.min(1, amount));
  const index = indexOf(day);
  for (const packet of index.nearby(left, right, top, bottom)) {
    if (!index.intersects(packet, left, right, top, bottom)) continue;
    const group = packet.group ??= route(packet.walk, day.clock?.seed ?? "");
    queue(group, progress, (day.clock?.minute ?? 0) * 0.6, space, emit);
  }
  for (const area of areas) {
    if (area.x + area.halfW < left || area.x - area.halfW > right || area.z + area.halfD < top || area.z - area.halfD > bottom) continue;
    if (counts && !counts[area.id]) continue;
    const park = day.clock?.uses[area.id] === "park";
    const pitch = park ? 1.2 : 0.95;
    const cols = Math.max(1, Math.floor(2 * area.halfW / pitch)), rows = Math.max(1, Math.floor(2 * area.halfD / pitch));
    const ids = occupants(day, area.id, cols * rows);
    let next = 0;
    for (let slot = 0; slot < cols * rows && next < ids.length; slot++) {
      const x = area.x + (slot % cols - (cols - 1) / 2) * pitch;
      const z = area.z + (Math.floor(slot / cols) - (rows - 1) / 2) * pitch;
      if ((park && blocked?.(x, z)) || space.brake(x, z, 0, 0)) continue;
      const id = ids[next++]!, minute = (day.clock?.minute ?? 0) + Math.min(progress * tickSeconds, Math.max(0, tickSeconds - 5)) / 60;
      const { activity, phase } = memberTask(day, id, minute);
      const person = { id, to: area.id, x, z, y: area.y, heading: (slot % 2 ? Math.PI : 0) + (phase - 1.5) * 0.18, moving: false, activity };
      space.add(person);
      emit(person);
    }
  }
}
