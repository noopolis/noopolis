// People on a walk's whole free width (street-crowd-room.ts): lanes side by side, each with its own pace, and places
// along a lane far enough apart that nobody in them can ever meet, whatever their own pace and drift. Everything
// follows from the seed and the clock, so any moment can be drawn on its own.
import { inGroundView, type GroupColorKey } from "../../../shared/layout/index.ts";
import type { CrowdGroupBand, CrowdWalkIndex, WalkPolyline } from "./street-crowd-index.ts";
import type { GiveWay } from "./street-crowd-others.ts";
import { APART, METRE, REACH, ROOM_STRIDE, type CrowdRoom, type WalkRoom } from "./street-crowd-room.ts";
import { crowdId, draw, increment, mixSeed } from "./street-crowd-random.ts";

/** The most people a pavement of a busy street carries for each unit of its length, and for each unit of its width as well. */
const FULL = .5 / METRE, FULL_ACROSS = .2 / (METRE * METRE);
/** A lane's width, a place's length and the space between the people of two places. */
const LANE = .95 * METRE, SHORTEST = 6 * METRE, PLACE = 3 * METRE, CLEAR = .7 * METRE, MOST_LANES = 8, MOST_FILL = .7;
/** People of one group beside each other, and the row behind them. */
const BESIDE = .66 * METRE, BEHIND = .8 * METRE, ROW = 1.4 * METRE;
/** How far along the streets a crowd too large for one walk spreads. */
const NEAR = 60 * METRE;
export const CROWD_REACH = REACH;

export interface CrowdTour { readonly number: number; readonly size: number; readonly phase: number; readonly dir: number }
export interface LaneCrowd {
  readonly room: CrowdRoom;
  /** How full the hour lets a busy street be, 0 to 1. */
  readonly busy: number;
  readonly around?: GiveWay | undefined;
  readonly bounds: readonly [number, number, number, number];
  readonly view?: ArrayLike<number> | undefined;
  readonly seedHash: number;
  readonly renderTick: number;
  readonly baseSpeed: number;
  readonly groups: readonly GroupColorKey[];
  readonly bands: readonly CrowdGroupBand[];
  readonly emit: (pose: Float64Array, group: GroupColorKey, id: string, moving: boolean, groupSize?: number, guide?: boolean, child?: boolean) => void;
}

const GOLDEN = (Math.sqrt(5) - 1) / 2, UNEVEN = .12;
const at = new Float64Array(5), TAU = Math.PI * 2;

// Where someone stands `s` along a walk and `share` across the room of the lanes from `from` to `to` (0 to 1), `beside` further on.
function stand(room: WalkRoom, s: number, from: number, to: number, share: number, beside: number, dir: number): void {
  const { nodes, count, step } = room, node = Math.min(count - 2, Math.floor(s / step)), t = s / step - node;
  const p = node * ROOM_STRIDE, q = p + ROOM_STRIDE, mix = (k: number): number => nodes[p + k]! + (nodes[q + k]! - nodes[p + k]!) * t;
  const low = mix(5) - APART / 2, width = mix(6) + APART / 2 - low;
  const left = low + width * from + APART / 2, span = Math.max(0, width * (to - from) - APART);
  const across = Math.min(span, Math.abs(beside)), o = left + (span - across) * share + (beside < 0 ? 0 : across);
  const nx = mix(3), nz = mix(4);
  at[0] = mix(0) + nx * o;
  at[1] = mix(1);
  at[2] = mix(2) + nz * o;
  at[3] = Math.atan2(-dir * nx, dir * nz);
  // What a narrow lane does not give beside, it gives behind.
  at[4] = beside ? Math.sqrt(Math.max(0, BESIDE * BESIDE - across * across)) : 0;
}

/** The `k`th random number of a place. */
const pick = (own: number, k: number): number => draw((own + k * increment) >>> 0);
const wrap = (s: number, length: number): number => ((s % length) + length) % length;

/** Draws `expected` people, or as many as the walk really carries, and its tour. Returns how many are in view. */
export function placeLanes(crowd: LaneCrowd, walk: WalkPolyline, expected: number, tour: CrowdTour | undefined, most: number): number {
  const { view, seedHash, renderTick, baseSpeed, groups, bands, emit } = crowd, [minX, maxX, minZ, maxZ] = crowd.bounds;
  const room = crowd.room.of(walk), seed = mixSeed(seedHash, walk.seed ?? walk.index, 5);
  const lanes = Math.max(2, Math.min(MOST_LANES, Math.floor((room.narrow + APART) / LANE)));
  // Nobody stands on the very end, where the next walk begins, nor on a link of a few steps.
  const end = room.from + APART * .7, length = room.to - APART * .7 - end;
  if (length < SHORTEST) return 0;
  const places = Math.max(1, Math.floor(length / PLACE)), place = length / places;
  const heads = 1 + bands.reduce((sum, band) => sum + band.weight * (Math.min(3, (band.minSize + band.maxSize) / 2) - 1), 0);
  const people = Math.min(expected, length * crowd.busy * Math.min(FULL, FULL_ACROSS * (room.wide + APART)));
  const fill = Math.min(MOST_FILL, people / (lanes * places * heads));
  const tourLength = tour ? Math.ceil(tour.size / 2) * ROW : 0;
  let placed = 0;
  const show = (group: GroupColorKey, id: string, size: number, guide: boolean, child: boolean, moving = true): void => {
    crowd.around?.(at);
    const x = at[0]!, z = at[2]!;
    if (placed >= most || x < minX || x > maxX || z < minZ || z > maxZ || (view && !inGroundView(view, x, z))) return;
    emit(at, group, id, moving, size, guide, child);
    placed++;
  };
  for (let lane = 0; lane < lanes; lane++) {
    // Keep to the right: the way across points to the right of someone walking along the line.
    const dir = lane * 2 >= lanes ? 1 : -1, guided = tour?.dir === dir, from = lane / lanes, to = (lane + 1) / lanes;
    // Where there is room, some stand and talk along one edge, and on a broad path some run along its middle.
    const rest = !guided && lanes > 4 && lane === lanes - 1, run = !guided && lanes > 3 && walk.halfWidth >= 1 && lane === (lanes >> 1) - 1;
    const pace = baseSpeed * (rest ? 0 : run ? 1.7 : guided ? .86 : .9 + .2 * draw(mixSeed(seed, lane, 11))), travel = renderTick * pace;
    const offset = draw(mixSeed(seed, lane, 19)), start = guided ? 0 : draw(mixSeed(seed, lane, 13)) * place;
    for (let i = 0; i < places; i++) {
      const own = mixSeed(seed, lane * 4096 + i, 17);
      // Steps of the golden ratio leave gaps of much the same size, whatever the share of places taken.
      if ((i * GOLDEN + offset + pick(own, 0) * UNEVEN) % 1 >= (rest || run ? fill / 3 : fill)) continue;
      if (guided && Math.abs(wrap((i + .5) * place - tour!.phase * length + length / 2, length) - length / 2) < (tourLength + place) / 2 + CLEAR) continue;
      let roll = pick(own, 1), chosen: CrowdGroupBand | undefined;
      for (let b = 0; b < bands.length && !chosen; b++) {
        if (roll < bands[b]!.weight) chosen = bands[b];
        roll -= bands[b]!.weight;
      }
      const size = chosen && !run ? Math.min(3, chosen.minSize + Math.floor(pick(own, 2) * (chosen.maxSize - chosen.minSize + 1))) : 1;
      const depth = size > 2 ? BESIDE + BEHIND : size > 1 ? BESIDE : 0, spare = Math.max(0, place - depth - CLEAR) / 2;
      const swing = spare * (.3 + .4 * pick(own, 3)), shift = (spare - swing) * (pick(own, 4) * 2 - 1);
      const sway = Math.sin(travel / (METRE * (9 + 8 * pick(own, 5))) + TAU * pick(own, 6)) * swing, walked = travel + sway;
      const drift = Math.sin(travel / (METRE * (12 + 14 * pick(own, 7))) + TAU * pick(own, 8));
      const side = run ? .5 : pick(own, 9), share = side + (run ? 0 : drift * Math.min(side, 1 - side, .2));
      const front = start + dir * walked + (i + .5) * place + dir * (shift + depth / 2);
      const group = groups[Math.floor(pick(own, 10) * groups.length)] ?? "coral", key = walk.key ?? walk.index;
      const first = wrap(front, length);
      let lastX = 0, lastZ = 0;
      for (let m = 0; m < size; m++) {
        const beside = size < 2 ? 0 : m === 1 ? BESIDE : -BESIDE, along = (behind: number): number => Math.max(0, Math.min(length, first - dir * behind));
        let behind = m === 2 ? BESIDE + BEHIND : 0;
        stand(room, end + along(behind), from, to, share, beside, dir);
        if (m === 1 && at[4]! > 1e-6) stand(room, end + along(behind = at[4]!), from, to, share, beside, dir);
        // The inner side of a bend brings a party together: the one behind falls back.
        for (let again = 0; m && again < 3; again++) {
          const close = BESIDE * .95 - Math.hypot(at[0]! - lastX, at[2]! - lastZ);
          if (close <= 0) break;
          stand(room, end + along(behind += close * 1.2), from, to, share, beside, dir);
        }
        lastX = at[0]!;
        lastZ = at[2]!;
        // Who has not come onto the walk yet, behind the first of the party, is not there.
        if (first - dir * behind < 0 || first - dir * behind > length) continue;
        at[4] = walked;
        // Two who talk turn to each other, someone alone looks across the street.
        if (rest) at[3] = at[3]! + (size > 1 && m !== 1 ? Math.PI / 2 : -Math.PI / 2);
        show(group, crowdId(key, (lane * places + i) * 3 + m), size, false, chosen?.kind === "family" && size > 2 && m === 2, !rest);
      }
    }
  }
  if (tour) for (let m = 0, travel = renderTick * baseSpeed * .86; m < tour.size; m++) {
    // The guide goes first, the others two by two behind.
    const row = Math.ceil(m / 2), beside = !m ? 0 : m % 2 ? -BESIDE : BESIDE, half = tour.dir > 0 ? .5 : 0;
    const s = tour.phase * length + tour.dir * (travel + tourLength / 2 - row * ROW);
    stand(room, end + wrap(s, length), half, half + .5, .5, beside, tour.dir);
    if (beside > 0 && at[4]! > 1e-6) stand(room, end + wrap(s - tour.dir * ROW / 2, length), half, half + .5, .5, beside, tour.dir);
    at[4] = travel;
    show("blue", `crowd-tour.${tour.number}.${m}`, tour.size, m === 0, false);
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
