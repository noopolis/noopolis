// The ground a crowd can use along each walk: from the walk's line out to the next kerb, wall, lawn or other walk, on
// the side of trees, lamps and tables that leaves more of it. Worked out once per walk, some of it a frame.
import { lineIndex } from "./city-map-plane.ts";
import type { CrowdWalkIndex, WalkPolyline } from "./street-crowd-index.ts";
import type { Point2 } from "./street-path-types.ts";

/** What a city's ground says to a walker's centre. */
export interface CrowdGround {
  /** No one walks here. `strip` asks for the walk's own strip, which a lawn or a deck overhead does not close. */
  blocked(x: number, z: number, strip: boolean): boolean;
  /** A house, water or rails: closed even where people cross a street. */
  wall(x: number, z: number): boolean;
  /** Something stands here that people walk round. */
  thing(x: number, z: number): boolean;
  /** Whether a house or a stone pier stands here, in which nobody is seen. */
  house(x: number, z: number): boolean;
  /** How far beside its line a walk is drawn, read before the next call. */
  shift(x: number, z: number): readonly [number, number];
  /** Changes when a walk's surroundings have to be read again. */
  stamp(walk: WalkPolyline): number;
  /** Exact drawn ground surface elevation at `(x, z)` on terrain maps. */
  groundY?(x: number, z: number): number;
}

/** One walk's nodes, `ROOM_STRIDE` numbers each: x, y, z, the way across (x, z) the room from `low` to `high` along
 *  it, how both edges run aside, and whether the walk is inside a house here, where nobody is seen. */
export interface WalkRoom {
  /** A temporary strip has no measured house flags. Check its actual walking line until it does. */
  readonly closed?: (node: number, side: number) => boolean;
  readonly nodes: Float32Array;
  readonly count: number;
  readonly step: number;
  readonly narrow: number;
  readonly wide: number;
  /** The part of the walk that carries people: a longer walk beside or across it has the rest. */
  readonly from: number;
  readonly to: number;
}
export const ROOM_STRIDE = 10;
/** Scene units in a metre. */
export const METRE = 1 / 2.4;
/** The least distance between two people's centres, and how far from a walk's line anyone goes. */
export const APART = .5 * METRE, REACH = 6 * METRE;
const NODE = .6, SAMPLE = .15, SIDE = Math.floor(REACH / SAMPLE), ACROSS = 2 * SIDE + 1;
/** How far to each side of its line people cross a street. */
const CROSSING = 1.5 * METRE;
/** How fast the room may narrow per unit walked, and how much a bend may squeeze its inner side. */
const SLOPE = .24, SQUEEZE = .25, STRETCH = .4;
/** How far before and after a corner its bend is spread, and how far along a walk people keep to one side of a row of things. */
const TURN = 1.5, ROUND = 1.2, EVEN = 6, ROWS = [4, 2, 1.2], ROOMY = 4;
/** How many nodes a hairpin spans at most, and how much of its length it gets ahead. */
const HAIRPIN = 18, TIGHT = .4;
/** How far from an edge people keep, in samples, where the way is wider than `NARROW`. */
const KERB = Math.round(.3 * METRE / SAMPLE), NARROW = Math.round(1.2 * METRE / SAMPLE);
/** How close to a longer walk's line a walk carries nobody. */
const YIELD = 1.05 * METRE;
/** The most that two walks draw nearer to each other than their lines run. */
const SHIFTED = 4 * METRE;
/** How much nearer two walks may come within `TURN` and still run along each other. */
const LEVEL = .15;
/** The nodes worked out in a frame of a display that keeps up, and the longest wait between two frames that counts: after
 *  a frame that took long, as much is worked out as in the frames a display that keeps up draws meanwhile. */
const NODES_A_FRAME = 200, FRAME_MS = 1000 / 60, LONGEST_MS = 1000;

interface Work { stamp: number; nodes: Float32Array; free: Uint8Array; inside: Uint8Array; count: number; step: number; from: number; to: number; next: number; room?: WalkRoom; strip: WalkRoom }

// Measure only the parts of an unfinished strip that somebody reaches. Its
// centre can miss a wall on one side, so cache each side separately. A new
// survey replaces the strip and its samples together.
function stripWalls(ground: CrowdGround, nodes: Float32Array, count: number, half: number) {
  const across = Math.max(2, 2 * Math.ceil(half / (.95 * METRE))), pitch = 2 * half / across;
  const stride = across + 1, samples = new Uint8Array(count * stride);
  const house = (node: number, col: number): boolean => {
    const key = node * stride + col;
    if (!samples[key]) {
      const p = node * ROOM_STRIDE, side = col * pitch - half;
      samples[key] = ground.house(nodes[p]! + nodes[p + 3]! * side, nodes[p + 2]! + nodes[p + 4]! * side) ? 2 : 1;
    }
    return samples[key] === 2;
  };
  return (node: number, side: number): boolean => {
    const col = Math.max(0, Math.min(across - 1, Math.floor((side + half) / pitch)));
    return house(node, col) || house(node, col + 1);
  };
}

export class CrowdRoom {
  private readonly index: CrowdWalkIndex;
  private readonly ground: CrowdGround;
  private readonly works = new WeakMap<WalkPolyline, Work>();
  private known: ReturnType<typeof lineIndex> | undefined;
  private left = 0;
  private begun = Infinity;
  private remaining = Infinity;
  constructor(index: CrowdWalkIndex, ground: CrowdGround) { this.index = index; this.ground = ground; }

  /** A new frame may work out some more of the room. */
  begin(nodes?: number, budgetMs = Infinity): void {
    const now = performance.now(), waited = this.settled || this.remaining <= 0 ? 0 : Math.min(LONGEST_MS, now - this.begun);
    this.begun = now;
    // A slow frame must not buy another long frame on a phone. Keep the next node for later.
    this.remaining = budgetMs;
    this.left = nodes ?? Math.round(NODES_A_FRAME * Math.max(1, waited / FRAME_MS));
  }

  /** Whether everything asked for since `begin` is worked out: the next frame would get the same. */
  get settled(): boolean { return this.left > 0; }

  /** Exact drawn ground surface elevation at `(x, z)`, when the city has 3D terrain. */
  groundY(x: number, z: number): number | undefined { return this.ground.groundY?.(x, z); }

  /** Whether a house, water (off bridges), or rail occupies `(x, z)`. */
  wall(x: number, z: number): boolean { return this.ground.wall(x, z); }

  /** A walk's room; until it is known its last one, or its own strip. */
  of(walk: WalkPolyline): WalkRoom {
    const stamp = this.ground.stamp(walk);
    let work = this.works.get(walk);
    if (!work || work.stamp !== stamp) this.works.set(walk, work = this.start(walk, stamp, work?.room ?? work?.strip));
    if (work.room) return work.room;
    const limited = this.remaining !== Infinity && this.left > 0;
    let last = limited ? performance.now() : 0;
    while (work.next < work.count && this.left > 0) {
      this.look(walk, work, work.next++);
      this.left--;
      if (limited) {
        const now = performance.now();
        this.remaining -= now - last;
        if (this.remaining <= 0) this.left = 0;
        last = now;
      }
    }
    if (work.next < work.count) return work.strip;
    work.room = finish(work, walk.halfWidth);
    // Where the way does not fit between a house and what stands beside it, nobody is seen in the wall.
    for (let at = 0; at < work.nodes.length; at += ROOM_STRIDE) {
      const n = work.nodes, middle = (n[at + 5]! + n[at + 6]!) / 2;
      if (this.ground.house(n[at]! + n[at + 3]! * middle, n[at + 2]! + n[at + 4]! * middle)) n[at + 9] = 1;
    }
    return work.room;
  }

  private start(crooked: WalkPolyline, stamp: number, last?: WalkRoom): Work {
    const walk = untangled(crooked);
    const count = Math.max(2, Math.ceil(walk.length / NODE) + 1), step = walk.length / (count - 1);
    const nodes = new Float32Array(count * ROOM_STRIDE), a: [number, number, number] = [0, 0, 0], b: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < count; i++) {
      const s = i * step, at = i * ROOM_STRIDE;
      // A corner is walked as a curve.
      for (let j = -2; j <= 2; j++) {
        along(walk, s + j * ROUND / 2, a);
        for (let k = 0; k < 3; k++) nodes[at + k] = nodes[at + k]! + a[k]! / 5;
      }
      along(walk, s - TURN, a);
      along(walk, s + TURN, b);
      const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz) || 1;
      nodes[at + 3] = -dz / length;
      nodes[at + 4] = dx / length;
    }
    // The steps to the surveyed pavement, evened out so that nobody hurries where they change.
    const steps = Array.from({ length: count }, (_, i) => [...this.ground.shift(nodes[i * ROOM_STRIDE]!, nodes[i * ROOM_STRIDE + 2]!)]);
    for (let i = 0; i < count; i++) for (const k of [0, 1]) {
      let sum = 0;
      for (let j = -EVEN; j <= EVEN; j++) sum += steps[Math.max(0, Math.min(count - 1, i + j))]![k]!;
      nodes[i * ROOM_STRIDE + k * 2] = nodes[i * ROOM_STRIDE + k * 2]! + sum / (2 * EVEN + 1);
    }
    const [from, to] = this.own(crooked, walk, count, step), strip = nodes.slice(), half = Math.max(APART / 2, walk.halfWidth);
    for (let i = 0; i < count; i++) {
      strip[i * ROOM_STRIDE + 5] = -half;
      strip[i * ROOM_STRIDE + 6] = half;
    }
    return { stamp, nodes, count, step, from, to, next: 0, free: new Uint8Array(count * ACROSS), inside: new Uint8Array(count),
      strip: last ?? { nodes: strip, count, step, narrow: half * 2, wide: half * 2, from, to, closed: stripWalls(this.ground, strip, count, half) } };
  }

  private lines(): ReturnType<typeof lineIndex> {
    return this.known ??= lineIndex(this.index.polylines.map((poly) => Array.from(poly.cumLen, (_, i): Point2 => [poly.points[i * 3]!, poly.points[i * 3 + 2]!])), 12);
  }

  private drawn([x, z]: Point2): Point2 {
    const [dx, dz] = this.ground.shift(x, z);
    return [x + dx, z + dz];
  }

  // The longest part of a walk that no longer walk runs along or across.
  private own(crooked: WalkPolyline, walk: WalkPolyline, count: number, step: number): [from: number, to: number] {
    const { polylines } = this.index, self = this.place(crooked), at: [number, number, number] = [0, 0, 0];
    const longer = polylines.flatMap((other, i) => i !== self && (other.length > crooked.length || (other.length === crooked.length && i < self))
      && other.minX < walk.maxX + 2 && other.maxX > walk.minX - 2 && other.minZ < walk.maxZ + 2 && other.maxZ > walk.minZ - 2 ? [i] : []);
    let from = 0, best: [number, number] = [0, 0];
    for (let i = 0; i <= count; i++) {
      along(walk, i * step, at);
      const p: Point2 = [at[0], at[2]], [x, z] = this.drawn(p);
      if (i < count && !longer.some((line) => {
        const near = this.lines().near(p, YIELD + SHIFTED, line);
        if (!near) return false;
        const [a, b] = this.drawn(near.at);
        return Math.hypot(a - x, b - z) < YIELD;
      })) continue;
      if (i - 1 - from > best[1] - best[0]) best = [from, i - 1];
      from = i + 1;
    }
    return [best[0] * step, best[1] * step];
  }

  // Which places across the walk are open ground (1) and which of them hold something to walk round (2).
  private look(walk: WalkPolyline, work: Work, node: number): void {
    const { nodes, free } = work, at = node * ROOM_STRIDE, first = node * ACROSS + SIDE;
    const x = nodes[at]!, z = nodes[at + 2]!, nx = nodes[at + 3]!, nz = nodes[at + 4]!;
    const [sx, sz] = this.ground.shift(x, z), strip = Math.floor(walk.halfWidth / SAMPLE);
    const open = (k: number): boolean => {
      const o = k * SAMPLE, inside = Math.abs(k) <= strip;
      if (this.ground.blocked(x + nx * o, z + nz * o, inside)) return false;
      if (!k) return true;
      // The ground from halfway to another walk is that walk's, with room for a body between the two crowds.
      const p = o + Math.sign(o) * APART / 2;
      const other = this.lines().near([x + nx * p - sx, z + nz * p - sz], Math.abs(p) - .02);
      return !other || other.line === this.place(walk) || (inside && !beside(other.line));
    };
    // Its own strip a walk shares only with one that runs along it; one that crosses it meets it as people do.
    const beside = (line: number): boolean => {
      const [here, back, ahead] = [0, -TURN, TURN].map((s) => this.lines().near([x + nz * s - sx, z - nx * s - sz], SIDE * SAMPLE, line)?.distance);
      return !!here && !!back && !!ahead && here >= YIELD && Math.abs(back - here) < LEVEL && Math.abs(ahead - here) < LEVEL;
    };
    let from = 0;
    for (let k = 0; k <= Math.max(1, strip); k++) {
      if (open(k)) { from = k; break; }
      if (k && open(-k)) { from = -k; break; }
      if (k === Math.max(1, strip)) {
        work.inside[node] = +this.ground.house(x, z);
        const wide = Math.floor(CROSSING / SAMPLE);
        for (const way of [1, -1]) for (let i = 0; i <= Math.max(strip, wide); i++) {
          const o = way * i * SAMPLE;
          if (i > strip && this.ground.wall(x + nx * o, z + nz * o)) break;
          free[first + way * i] = 1;
        }
        return;
      }
    }
    for (const way of [1, -1]) for (let k = way > 0 ? from : from - 1; Math.abs(k) <= SIDE && (k === from || open(k)); k += way)
      free[first + k] = this.ground.thing(x + nx * k * SAMPLE, z + nz * k * SAMPLE) ? 2 : 1;
  }

  private places: Map<WalkPolyline, number> | undefined;
  private place(walk: WalkPolyline): number {
    return (this.places ??= new Map(this.index.polylines.map((poly, i) => [poly, i]))).get(walk) ?? -1;
  }
}

function along(walk: WalkPolyline, distance: number, out: [number, number, number]): void {
  const { points, cumLen } = walk, s = Math.max(0, Math.min(walk.length, distance));
  let lo = 0, hi = cumLen.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (cumLen[mid]! <= s) lo = mid;
    else hi = mid - 1;
  }
  const t = (s - cumLen[lo]!) / Math.max(1e-6, cumLen[lo + 1]! - cumLen[lo]!);
  for (let k = 0; k < 3; k++) out[k] = points[lo * 3 + k]! + (points[lo * 3 + 3 + k]! - points[lo * 3 + k]!) * t;
}

// A walk without the hairpins that some mapped paths make in a few steps: nobody turns round on the spot and back.
function untangled(walk: WalkPolyline): WalkPolyline {
  const count = Math.max(2, Math.ceil(walk.length / NODE) + 1), spots = Array.from({ length: count }, (_, i) => {
    const at: [number, number, number] = [0, 0, 0];
    along(walk, i * walk.length / (count - 1), at);
    return at;
  });
  const kept: (readonly [number, number, number])[] = [];
  for (let i = 0; i < count;) {
    kept.push(spots[i]!);
    let next = i + 1;
    for (let j = i + 4; j < Math.min(count, i + HAIRPIN); j++)
      if (Math.hypot(spots[j]![0] - spots[i]![0], spots[j]![2] - spots[i]![2]) < TIGHT * (j - i) * NODE) next = j;
    i = next;
  }
  if (kept.length === count) return walk;
  const cumLen = new Float32Array(kept.length);
  for (let i = 1; i < kept.length; i++) cumLen[i] = cumLen[i - 1]! + Math.hypot(...kept[i]!.map((v, k) => v - kept[i - 1]![k]!));
  return { ...walk, points: Float32Array.from(kept.flat()), cumLen, length: cumLen[kept.length - 1]! };
}

// Picks one passage along the whole walk, the widest that hangs together, and smooths its edges.
function finish({ nodes, free, inside, count, step, from: begin, to: end }: Work, halfWidth: number): WalkRoom {
  const spreads = [...ROWS.map((row) => Math.max(1, Math.round(row / step))), 0];
  const runs: [low: number, high: number][][] = [], best: number[][] = [], back: number[][] = [];
  for (let i = 0; i < count; i++) {
    // The inner side of a bend is short and its outer side long: keep people off both.
    const p = Math.max(0, i - 1) * ROOM_STRIDE, q = Math.min(count - 1, i + 1) * ROOM_STRIDE;
    const turn = (nodes[p + 3]! * nodes[q + 4]! - nodes[p + 4]! * nodes[q + 3]!) / Math.max(.1, Math.hypot(nodes[q]! - nodes[p]!, nodes[q + 2]! - nodes[p + 2]!));
    const inner = Math.max(SAMPLE, SQUEEZE / Math.max(1e-3, Math.abs(turn))), outer = Math.max(SAMPLE, STRETCH / Math.max(1e-3, Math.abs(turn)));
    const least = -(turn < 0 ? inner : outer), most = turn < 0 ? outer : inner;
    const clear = (k: number, wide: number): boolean => {
      const o = (k - SIDE) * SAMPLE;
      if (!free[i * ACROSS + k] || o < least - 1e-6 || o > most + 1e-6) return false;
      for (let j = Math.max(0, i - wide); j <= Math.min(count - 1, i + wide); j++) if (free[j * ACROSS + k] === 2) return false;
      return true;
    };
    let here: [number, number][] = [];
    for (const wide of spreads) {
      here = [];
      for (let k = 0, from = -1; k <= ACROSS; k++) {
        const ok = k < ACROSS && clear(k, wide);
        if (ok && from < 0) from = k;
        if (!ok && from >= 0) {
          // Nobody balances on the kerb where there is room beside it.
          const off = Math.max(0, Math.min(KERB, Math.floor((k - 1 - from - NARROW) / 2)));
          here.push([from + off, k - 1 - off]);
          from = -1;
        }
      }
      if (here.some(([l, h]) => h - l >= (wide ? ROOMY : 0))) break;
    }
    if (inside[i]) nodes[i * ROOM_STRIDE + 9] = 1;
    if (!here.length) here = [[SIDE - Math.floor(halfWidth / SAMPLE), SIDE + Math.floor(halfWidth / SAMPLE)]];
    runs.push(here);
    best.push([]);
    back.push([]);
    here.forEach(([low, high]) => {
      let top = i ? -Infinity : 0, from = 0;
      if (i) runs[i - 1]!.forEach(([l, h], q) => {
        const shared = Math.min(h, high) - Math.max(l, low), score = best[i - 1]![q]! - (shared < 1 ? 60 + 10 * (1 - shared) : 0);
        if (score > top) [top, from] = [score, q];
      });
      best[i]!.push(top + Math.min(20, high - low));
      back[i]!.push(from);
    });
  }
  const low = new Float32Array(count), high = new Float32Array(count);
  for (let i = count - 1, r = best[i]!.indexOf(Math.max(...best[i]!)); i >= 0; i--) {
    low[i] = (runs[i]![r]![0] - SIDE) * SAMPLE;
    high[i] = (runs[i]![r]![1] - SIDE) * SAMPLE;
    r = back[i]![r]!;
  }
  const limit = (edge: Float32Array, sign: number): Float32Array => {
    for (let i = 1; i < count; i++) edge[i] = sign * Math.min(sign * edge[i]!, sign * edge[i - 1]! + SLOPE * step);
    for (let i = count - 2; i >= 0; i--) edge[i] = sign * Math.min(sign * edge[i]!, sign * edge[i + 1]! + SLOPE * step);
    return edge.map((e, i) => (edge[Math.max(0, i - 1)]! + e + edge[Math.min(count - 1, i + 1)]!) / 3);
  };
  const a = limit(low, -1), b = limit(high, 1);
  let narrow = Infinity, wide = 0;
  for (let i = 0; i < count; i++) {
    const middle = (a[i]! + b[i]!) / 2, half = Math.max(APART / 2, (b[i]! - a[i]!) / 2), at = i * ROOM_STRIDE;
    nodes[at + 5] = middle - half;
    nodes[at + 6] = middle + half;
    if (i * step >= begin && i * step <= end) narrow = Math.min(narrow, half * 2);
    wide += half * 2 / count;
  }
  for (let i = 0; i < count; i++) for (const k of [5, 6]) {
    const p = Math.max(0, i - 1), q = Math.min(count - 1, i + 1);
    nodes[i * ROOM_STRIDE + k + 2] = (nodes[q * ROOM_STRIDE + k]! - nodes[p * ROOM_STRIDE + k]!) / ((q - p) * step);
  }
  return { nodes, count, step, narrow, wide, from: begin, to: end };
}
