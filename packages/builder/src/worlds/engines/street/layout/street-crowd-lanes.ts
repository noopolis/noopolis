// People on a walk's whole free width (street-crowd-room.ts): lanes side by side, each with its own pace, and places
// along a lane far enough apart that nobody in them can ever meet, whatever their own pace and drift. Everything
// follows from the seed and the clock, so any moment can be drawn on its own.
import { inGroundView, type GroupColorKey } from "../../../shared/layout/index.ts";
import type { CrowdGroupBand, CrowdWalkIndex, WalkPolyline } from "./street-crowd-index.ts";
import { pass, type Met, type Others } from "./street-crowd-others.ts";
import { APART, METRE, REACH, ROOM_STRIDE, type CrowdRoom, type WalkRoom } from "./street-crowd-room.ts";
import { BEHIND, BESIDE, CLEAR, depthOf, DRIFT, DRIFTED, DRIFTS, FAMILY, GROUP, laneDir, lanePlaces, PLACE_STRIDE, restLane, runLane, SHIFT, SIDE, SIZE, SWAY,
  SWAYED, SWING, TAKEN } from "./street-crowd-places.ts";
import { crowdId, draw, mixSeed } from "./street-crowd-random.ts";

/** The most people a pavement of a busy street carries for each unit of its length, and for each unit of its width as well. */
const FULL = .5 / METRE, FULL_ACROSS = .2 / (METRE * METRE);
/** The most of a walk's places that are taken, and from one row of a tour to the next. */
const MOST_FILL = .7, ROW = 1.4 * METRE;
/** How far along the streets a crowd too large for one walk spreads. */
const NEAR = 60 * METRE;
export const CROWD_REACH = REACH;

export interface CrowdTour { readonly number: number; readonly size: number; readonly phase: number; readonly dir: number }
// An anonymous slot starts a different walk each time it returns to the start.
export interface LanePoint {
  room: WalkRoom; along: number; side: number; lap: number; tick: number; speed: number; dir: number;
}
export interface LaneCrowd {
  readonly walks?: Map<string, LanePoint> | undefined;
  readonly room: CrowdRoom;
  /** How full the hour lets a busy street be, 0 to 1. */
  readonly busy: number;
  readonly share?: number | undefined;
  readonly others?: Others | undefined;
  readonly bounds: readonly [number, number, number, number];
  readonly view?: ArrayLike<number> | undefined;
  readonly seedHash: number;
  readonly renderTick: number;
  readonly baseSpeed: number;
  readonly groups: readonly GroupColorKey[];
  readonly bands: readonly CrowdGroupBand[];
  readonly emit: (pose: Float64Array, group: GroupColorKey, id: string, moving: boolean, groupSize?: number, guide?: boolean, child?: boolean) => void;
}

// x, y, z, heading, how far one falls behind beside another, and whether this is inside a house.
const at = new Float64Array(6), within = (s: number, length: number): number => s < 0 ? 0 : s > length ? length : s;

interface Way { readonly room: WalkRoom; readonly met: Met | undefined; along: number; side: number }
// Where someone stands `s` along a walk and `share` across the room of the lanes from `from` to `to` (0 to 1), `beside` further on; `home` is the share they keep to.
function stand(way: Way, s: number, from: number, to: number, share: number, home: number, beside: number, dir: number): void {
  const { room, met } = way;
  const { nodes, count, step } = room, node = Math.min(count - 2, Math.floor(s / step)), t = s / step - node;
  const p = node * ROOM_STRIDE, q = p + ROOM_STRIDE, u = 1 - t;
  const low = (nodes[p + 5]! * u + nodes[q + 5]! * t) - APART / 2, width = (nodes[p + 6]! * u + nodes[q + 6]! * t) + APART / 2 - low;
  const left = low + width * from + APART / 2, span = Math.max(0, width * (to - from) - APART);
  const across = Math.min(span, Math.abs(beside)), first = left + (beside < 0 ? 0 : across), free = span - across;
  const o = met ? pass(met, s, first + free * share, first + free * home, low + APART / 2, low + width - APART / 2) : first + free * share;
  const nx = (nodes[p + 3]! * u + nodes[q + 3]! * t), nz = (nodes[p + 4]! * u + nodes[q + 4]! * t);
  way.along = s; way.side = o;
  at[5] = nodes[(t < .5 ? p : q) + 9]!;
  at[0] = (nodes[p + 0]! * u + nodes[q + 0]! * t) + nx * o;
  at[1] = (nodes[p + 1]! * u + nodes[q + 1]! * t);
  at[2] = (nodes[p + 2]! * u + nodes[q + 2]! * t) + nz * o;
  // Where the edges run aside, people face the way they really go.
  const part = (o - low) / width, k = (nodes[p + 7]! * u + nodes[q + 7]! * t) * (1 - part) + (nodes[p + 8]! * u + nodes[q + 8]! * t) * part;
  at[3] = Math.atan2(dir * (k * nz - nx), dir * (k * nx + nz));
  // What a narrow lane does not give beside, it gives behind.
  at[4] = beside ? (BESIDE - across) * 1.2 : 0;
}

const wrap = (s: number, length: number): number => s - length * Math.floor(s / length);
/** A sine of `turns` whole turns, close to a thousandth and much cheaper than the exact one. */
const wave = (turns: number): number => {
  const t = turns - Math.floor(turns) - .5, y = t * (Math.abs(t) * 16 - 8);
  return y * (.225 * Math.abs(y) + .775);
};

/** Draws `expected` people, or as many as the walk really carries, and its tour. Returns how many are in view. */
export function placeLanes(crowd: LaneCrowd, walk: WalkPolyline, expected: number, tour: CrowdTour | undefined, most: number): number {
  const { view, seedHash, renderTick, baseSpeed, groups, bands, emit } = crowd, [minX, maxX, minZ, maxZ] = crowd.bounds;
  const room = crowd.room.of(walk), seed = mixSeed(seedHash, walk.seed ?? walk.index, 5);
  const known = lanePlaces(walk, room, seed, tour?.dir ?? 0, groups, bands);
  if (!known) return 0;
  const { lanes, places, place, end, length, values, order } = known, key = walk.key ?? walk.index;
  const people = Math.min(expected, length * crowd.busy * Math.min(FULL, FULL_ACROSS * (room.wide + APART)));
  const fill = Math.min(MOST_FILL, people / (lanes * places * known.heads)) * (crowd.share ?? 1);
  const tourLength = tour ? Math.ceil(tour.size / 2) * ROW : 0;
  const way: Way = { room, along: 0, side: 0, met: crowd.others?.(walk, room) };
  let placed = 0;
  const seen = (): boolean => {
    const x = at[0]!, z = at[2]!;
    if (placed >= most || at[5] || x < minX || x > maxX || z < minZ || z > maxZ || (view && !inGroundView(view, x, z))) return false;
    if (room.closed) {
      const i = Math.min(room.count - 2, Math.floor(way.along / room.step));
      if (room.closed(i, way.side) || room.closed(i + 1, way.side)) return false;
    }
    const gy = crowd.room.groundY(x, z);
    if (gy !== undefined) {
      if (crowd.room.wall(x, z)) return false;
      at[1] = gy;
    }
    return true;
  };
  for (let lane = 0; lane < lanes; lane++) {
    // Keep to the right: the way across points to the right of someone walking along the line.
    const dir = laneDir(lanes, lane), guided = tour?.dir === dir, from = lane / lanes, to = (lane + 1) / lanes;
    // Where there is room, some stand and talk along one edge, and on a broad path some run along its middle.
    const rest = restLane(lanes, lane, guided), run = runLane(lanes, lane, guided, walk), taken = rest || run ? fill / 3 : fill;
    const pace = baseSpeed * (rest ? 0 : run ? 1.7 : guided ? .86 : .9 + .2 * draw(mixSeed(seed, lane, 11))), travel = renderTick * pace;
    const start = guided ? 0 : draw(mixSeed(seed, lane, 13)) * place;
    for (let o = lane * places, last = o + places; o < last; o++) {
      const i = order[o]!, slot = lane * places + i, v = slot * PLACE_STRIDE;
      if (values[v + TAKEN]! >= taken) break;
      if (guided && Math.abs(wrap((i + .5) * place - tour!.phase * length + length / 2, length) - length / 2) < (tourLength + place) / 2 + CLEAR) continue;
      const size = values[v + SIZE]!, walked = travel + wave(travel * values[v + SWAY]! + values[v + SWAYED]!) * values[v + SWING]!;
      const home = values[v + SIDE]!, share = home + wave(travel * values[v + DRIFT]! + values[v + DRIFTED]!) * values[v + DRIFTS]!;
      const distance = start + dir * walked + (i + .5) * place + dir * (values[v + SHIFT]! + depthOf(size) / 2);
      const first = wrap(distance, length);
      const group = groups[values[v + GROUP]!] ?? "coral";
      let lastX = 0, lastZ = 0;
      for (let m = 0; m < size; m++) {
        const beside = size < 2 ? 0 : m === 1 ? BESIDE : -BESIDE;
        let behind = m === 2 ? BESIDE + BEHIND : 0;
        stand(way, end + within(first - dir * behind, length), from, to, share, home, beside, dir);
        if (m === 1 && at[4]! > 1e-6) stand(way, end + within(first - dir * (behind = at[4]!), length), from, to, share, home, beside, dir);
        // The inner side of a bend brings a party together: the one behind falls back.
        for (let again = 0; m && again < 3; again++) {
          const dx = at[0]! - lastX, dz = at[2]! - lastZ, close = BESIDE * .85 - Math.sqrt(dx * dx + dz * dz);
          if (close <= 0) break;
          stand(way, end + within(first - dir * (behind += close * 1.2), length), from, to, share, home, beside, dir);
        }
        lastX = at[0]!;
        lastZ = at[2]!;
        // Who has not come onto the walk yet, behind the first of the party, is not there.
        if (first - dir * behind < 0 || first - dir * behind > length) continue;
        at[4] = walked;
        // Two who talk turn to each other, someone alone looks across the street.
        if (rest) at[3] = at[3]! + (size > 1 && m !== 1 ? Math.PI / 2 : -Math.PI / 2);
        if (!seen()) continue;
        const id = crowdId(key, slot * 3 + m);
        if (!rest) crowd.walks?.set(id, { room, along: way.along, side: way.side, lap: Math.floor(distance / length), tick: renderTick, speed: pace, dir });
        emit(at, group, id, !rest, size, false, m === 2 && !!values[v + FAMILY]);
        placed++;
      }
    }
  }
  if (tour) for (let m = 0, travel = renderTick * baseSpeed * .86, lastX = 0, lastZ = 0, back = 0; m < tour.size; m++) {
    // The guide goes first, the others two by two behind.
    const row = Math.ceil(m / 2), beside = !m ? 0 : m % 2 ? -BESIDE : BESIDE, half = Math.ceil(lanes / 2) / lanes, from = tour.dir > 0 ? half : 0, to = tour.dir > 0 ? 1 : half;
    const s = tour.phase * length + tour.dir * (travel + tourLength / 2 - row * ROW), put = (behind: number): void =>
      stand(way, end + wrap(s - tour.dir * behind, length), from, to, .5, .5, beside, tour.dir);
    put(back);
    const late = beside > 0 ? at[4]! : 0;
    if (late) put(back + late);
    // The inner side of a bend brings them together: from there on all fall back.
    for (let again = 0; m && again < 3; again++) {
      const close = BESIDE * .85 - Math.hypot(at[0]! - lastX, at[2]! - lastZ);
      if (close <= 0) break;
      put((back += close * 1.2) + late);
    }
    lastX = at[0]!;
    lastZ = at[2]!;
    at[4] = travel;
    if (!seen()) continue;
    const id = `crowd-tour.${tour.number}.${m}`;
    crowd.walks?.set(id, { room, along: way.along, side: way.side, lap: Math.floor((s - tour.dir * (back + late)) / length), tick: renderTick, speed: baseSpeed * .86, dir: tour.dir });
    emit(at, "blue", id, true, tour.size, m === 0, false);
    placed++;
  }
  return placed;
}

const spreads = new WeakMap<Float32Array, Float32Array>(), neighbours = new WeakMap<WalkPolyline, number[]>();

/** How far apart the two pavements of a street lie at most, and how often along a walk the other one is looked for. */
const ACROSS = 34 * METRE, LOOK = 20 * METRE;
const across = new WeakMap<WalkPolyline, ReadonlyMap<number, number>>();

// The walks that run along a walk on the other side of its street, and the length they share.
function acrossOf(index: CrowdWalkIndex, walk: WalkPolyline): ReadonlyMap<number, number> {
  const known = across.get(walk);
  if (known) return known;
  const shared = new Map<number, number>(), { points, cumLen } = walk;
  const near = index.polylines.flatMap((other, p) => other !== walk && other.minX < walk.maxX + ACROSS && other.maxX > walk.minX - ACROSS
    && other.minZ < walk.maxZ + ACROSS && other.maxZ > walk.minZ - ACROSS ? [p] : []);
  for (let i = 0; i + 1 < cumLen.length; i++) {
    const long = cumLen[i + 1]! - cumLen[i]!, dx = (points[i * 3 + 3]! - points[i * 3]!) / long, dz = (points[i * 3 + 5]! - points[i * 3 + 2]!) / long;
    for (let k = 0, n = Math.ceil(long / LOOK); k < n; k++) {
      const x = points[i * 3]! + dx * long * (k + .5) / n, z = points[i * 3 + 2]! + dz * long * (k + .5) / n;
      let best = ACROSS, at = -1;
      for (const p of near) {
        const { points: q, cumLen: c } = index.polylines[p]!;
        for (let j = 0; j + 1 < c.length; j++) {
          const l = c[j + 1]! - c[j]!, ex = (q[j * 3 + 3]! - q[j * 3]!) / l, ez = (q[j * 3 + 5]! - q[j * 3 + 2]!) / l;
          if (Math.abs(ex * dx + ez * dz) < .9) continue;
          const t = (x - q[j * 3]!) * ex + (z - q[j * 3 + 2]!) * ez, off = Math.abs((x - q[j * 3]!) * ez - (z - q[j * 3 + 2]!) * ex);
          if (t >= 0 && t <= l && off < best && off > METRE) { best = off; at = p; }
        }
      }
      if (at >= 0) shared.set(at, (shared.get(at) ?? 0) + long / n);
    }
  }
  across.set(walk, shared);
  return shared;
}

/** The people of each walk once a street's two pavements share theirs and those too many for one use the other side of the street and the ways beside it. */
export function spreadLoads(index: CrowdWalkIndex, loads: Float32Array): Float32Array {
  const known = spreads.get(loads);
  if (known) return known;
  const out = loads.slice(), full = (p: number): number => index.polylines[p]!.length * FULL * .7;
  for (let p = 0; p < out.length; p++) {
    if (!loads[p]) continue;
    const walk = index.polylines[p]!;
    for (const [q, shared] of acrossOf(index, walk)) {
      const other = index.polylines[q]!, more = Math.max(0, loads[p]! / walk.length - loads[q]! / other.length) / 2 * Math.min(shared, other.length);
      out[p] = out[p]! - more;
      out[q] = out[q]! + more;
    }
  }
  for (let p = 0; p < out.length; p++) {
    let over = out[p]! - full(p);
    if (over <= 0) continue;
    const walk = index.polylines[p]!;
    let near = neighbours.get(walk);
    if (!near) neighbours.set(walk, near = beside(index, walk));
    out[p] = full(p);
    for (let i = 0; i < near.length && over > 0; i++) {
      const more = Math.min(over, Math.max(0, full(near[i]!) - out[near[i]!]!));
      out[near[i]!] = out[near[i]!]! + more;
      over -= more;
    }
  }
  spreads.set(loads, out);
  return out;
}

// The walks near a walk's middle and quarters, nearest first.
function beside(index: CrowdWalkIndex, walk: WalkPolyline): number[] {
  const found: [number, number][] = [], n = walk.cumLen.length;
  const spots = [.25, .5, .75].map((share) => Math.min(n - 1, Math.round((n - 1) * share)) * 3);
  index.polylines.forEach((other, p) => {
    if (other === walk || other.minX > walk.maxX + NEAR || other.maxX < walk.minX - NEAR || other.minZ > walk.maxZ + NEAR || other.maxZ < walk.minZ - NEAR) return;
    let least = Infinity;
    for (const spot of spots) for (let i = 0; i < other.cumLen.length; i++)
      least = Math.min(least, Math.hypot(other.points[i * 3]! - walk.points[spot]!, other.points[i * 3 + 2]! - walk.points[spot + 2]!));
    if (least < NEAR) found.push([least, p]);
  });
  return found.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, p]) => p);
}
