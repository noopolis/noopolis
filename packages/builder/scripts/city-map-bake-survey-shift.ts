// How far the detailed look draws walkers, trams and cars beside their simulated lines, so they keep to the surveyed
// pavement and rails while the simulation stays as it is. Every line is sampled each metre; a sample of a sidewalk
// wants the clear middle of the pavement on its side of the street, a sample of a track the middle of its bed. One
// solve joins those wishes smoothly over crossings and corners and holds doors still. The answer is baked as a grid of
// shifts round the lines (city-survey-shift.ts). Metres from the map's north-west corner.
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { SHIFT_PITCH, SHIFT_ROOM, SHIFT_SIDE, type ShiftGrid } from "../src/worlds/engines/street/layout/city-survey-shift.ts";
import type { SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { AreaIndex } from "./city-map-bake-survey-geometry.ts";

export interface WalkPiece { from: Point2; to: Point2; kind: string }
export interface ShiftSpot { at: Point2; room: number }
export interface ShiftWorld {
  covered: AreaIndex<SurveyUse>;
  houses: AreaIndex<true>;
  spots: readonly ShiftSpot[];
  roads: readonly (readonly Point2[])[];
}
export interface Sample { at: Point2; along: Point2; shift: Point2; near: number[]; wish: number; weight: number; push: Point2; pushed: number; held: boolean; kind: string }

const DRIVEN: ReadonlySet<SurveyUse> = new Set(["road", "parking", "tram", "cycle"]);
// Pieces beside a road, whose walkers belong on its pavement; the rest only follow their ends.
const SIDEWALKS: ReadonlySet<string> = new Set(["sidewalk", "pavement", "bridge", "shared-street", "alley"]);
const BODY = .3, REACH = 8.25, PITCH = .25, OFFSETS = Array.from({ length: Math.round(2 * REACH / PITCH) + 1 }, (_, k) => k * PITCH - REACH);
const STIFF = 5, ROUNDS = 6;

class SpotIndex {
  private readonly cells = new Map<string, ShiftSpot[]>();
  constructor(spots: readonly ShiftSpot[]) {
    for (const spot of spots) {
      const key = Math.floor(spot.at[0] / 4) + "," + Math.floor(spot.at[1] / 4), list = this.cells.get(key);
      if (list) list.push(spot); else this.cells.set(key, [spot]);
    }
  }
  /** The spot nearest p's skin and the gap to it, up to 2 m. */
  nearest(p: Point2): { spot: ShiftSpot; gap: number } | undefined {
    let best: { spot: ShiftSpot; gap: number } | undefined;
    for (let i = Math.floor(p[0] / 4) - 1; i <= Math.floor(p[0] / 4) + 1; i++) for (let j = Math.floor(p[1] / 4) - 1; j <= Math.floor(p[1] / 4) + 1; j++)
      for (const spot of this.cells.get(i + "," + j) ?? []) {
        const gap = Math.hypot(spot.at[0] - p[0], spot.at[1] - p[1]) - spot.room;
        if (gap < (best?.gap ?? 2)) best = { spot, gap };
      }
    return best;
  }
}

/** Samples lines joined where their ends meet, a metre apart. */
export function sampleLines(pieces: readonly WalkPiece[]): Sample[] {
  const samples: Sample[] = [], ends = new Map<string, number>();
  const add = (at: Point2, along: Point2, kind: string): number =>
    samples.push({ at, along, shift: [0, 0], near: [], wish: 0, weight: 0, push: [0, 0], pushed: 0, held: false, kind }) - 1;
  const end = (at: Point2, along: Point2, kind: string): number => {
    const key = Math.round(at[0] * 10) + "," + Math.round(at[1] * 10), known = ends.get(key);
    if (known !== undefined) return known;
    const made = add(at, along, kind);
    ends.set(key, made);
    return made;
  };
  for (const { from, to, kind } of pieces) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (length < .02) continue;
    const along: Point2 = [(to[0] - from[0]) / length, (to[1] - from[1]) / length], count = Math.max(1, Math.round(length));
    let last = end(from, along, kind);
    for (let k = 1; k <= count; k++) {
      const next = k === count ? end(to, along, kind) : add([from[0] + (to[0] - from[0]) * k / count, from[1] + (to[1] - from[1]) * k / count], along, kind);
      if (next === last) continue;
      samples[last]!.near.push(next);
      samples[next]!.near.push(last);
      last = next;
    }
  }
  return samples;
}

// Gauss-Seidel over 2x2 blocks: each sample between its neighbours, its wish across its line and what it is pushed by.
function settle(samples: readonly Sample[], rounds: number): void {
  for (let round = 0; round < rounds; round++) for (const s of samples) {
    if (s.held) { s.shift = [0, 0]; continue; }
    let sx = 0, sz = 0;
    for (const k of s.near) { sx += samples[k]!.shift[0]; sz += samples[k]!.shift[1]; }
    const nx = -s.along[1], nz = s.along[0], base = STIFF * s.near.length + .01 + s.pushed;
    const a = base + s.weight * nx * nx, b = s.weight * nx * nz, c = base + s.weight * nz * nz;
    const p = STIFF * sx + s.weight * s.wish * nx + s.push[0], q = STIFF * sz + s.weight * s.wish * nz + s.push[1], det = a * c - b * b;
    s.shift = [(c * p - b * q) / det, (a * q - b * p) / det];
  }
}

/** Walkers' samples, shifted onto the surveyed pavement. */
export function shiftWalks(pieces: readonly WalkPiece[], world: ShiftWorld): Sample[] {
  const samples = sampleLines(pieces), roads = lineIndex(world.roads, 30), spots = new SpotIndex(world.spots);
  const wall = (p: Point2): boolean => !!world.houses.at(p);
  const free = (p: Point2): boolean => { const use = world.covered.at(p); return !!use && !DRIVEN.has(use) && use !== "green" && !wall(p); };
  // What it costs a sample to stand at each offset across its line.
  const costs = (s: Sample): number[] | undefined => {
    const n: Point2 = [-s.along[1], s.along[0]], road = roads.near(s.at, 25), at = (t: number): Point2 => [s.at[0] + n[0] * t, s.at[1] + n[1] * t];
    const away = road ? Math.sign((s.at[0] - road.at[0]) * n[0] + (s.at[1] - road.at[1]) * n[1]) : 0, open = OFFSETS.map((t) => free(at(t)));
    if (!open.some(Boolean)) return undefined;
    // The room on either side of an offset, along the line across the street.
    const before: number[] = [], after: number[] = [];
    open.forEach((is, k) => { before[k] = is ? (before[k - 1] ?? 9) + PITCH : 0; });
    for (let k = open.length - 1; k >= 0; k--) after[k] = open[k] ? (after[k + 1] ?? 9) + PITCH : 0;
    const middle = OFFSETS.length >> 1, inwards = open[middle] ? 0 : 6;
    return OFFSETS.map((t, k) => {
      const l = before[k]!, r = after[k]!, narrow = Math.min(l, r);
      let cost = .12 * Math.abs(t) + (open[k] ? 0 : 14) + (away && t * away < 0 ? inwards * Math.min(1, -t * away) : 0);
      if (open[k]) cost += l + r < 9 ? .5 * Math.abs(l - r) / 2 : 0;
      cost += 3 * Math.max(0, 1.1 - narrow);
      const hit = open[k] ? spots.nearest(at(t)) : undefined;
      return cost + (hit ? 5 * Math.max(0, BODY + .35 - hit.gap) : 0);
    });
  };
  // Along each run of sidewalk the offsets are chosen together, so it does not hop round every post.
  const taken = new Set<number>();
  samples.forEach((_, first) => {
    if (taken.has(first)) return;
    const run: number[] = [];
    for (let i: number | undefined = first; i !== undefined && !taken.has(i);) {
      const s: Sample = samples[i]!;
      if (!SIDEWALKS.has(s.kind)) { taken.add(i); break; }
      taken.add(i);
      run.push(i);
      i = s.near.find((k) => !taken.has(k) && samples[k]!.kind === s.kind && Math.abs(samples[k]!.along[0] * s.along[0] + samples[k]!.along[1] * s.along[1]) > .9
        && samples[k]!.along[0] * s.along[0] + samples[k]!.along[1] * s.along[1] > 0);
    }
    const steps: { i: number; best: number[]; from: number[] }[] = [];
    for (const i of run) {
      const own = costs(samples[i]!);
      if (!own) continue;
      const last = steps.at(-1), best: number[] = [], from: number[] = [];
      own.forEach((cost, k) => {
        let low = last ? Infinity : 0, pick = k;
        if (last) for (let j = Math.max(0, k - 8); j <= Math.min(own.length - 1, k + 8); j++) {
          const total = last.best[j]! + 1.6 * Math.abs(k - j) * PITCH;
          if (total < low) [low, pick] = [total, j];
        }
        best[k] = low + cost;
        from[k] = pick;
      });
      steps.push({ i, best, from });
    }
    let k = steps.length ? steps.at(-1)!.best.indexOf(Math.min(...steps.at(-1)!.best)) : 0;
    for (const { i, from } of steps.reverse()) {
      const s = samples[i]!;
      [s.wish, s.weight] = [OFFSETS[k]!, 1];
      k = from[k]!;
    }
  });
  for (const s of samples) if (s.kind === "doorway") s.held = true;
  settle(samples, 400);
  // Whoever still stands in something is pushed out of it.
  for (let round = 0; round < ROUNDS; round++) {
    for (const s of samples) {
      if (s.held) continue;
      const at: Point2 = [s.at[0] + s.shift[0], s.at[1] + s.shift[1]], hit = spots.nearest(at), short = hit ? BODY + .12 - hit.gap : 0;
      let push: Point2 | undefined;
      if (hit && short > 0) {
        const nx = -s.along[1], nz = s.along[0], side = Math.sign((at[0] - hit.spot.at[0]) * nx + (at[1] - hit.spot.at[1]) * nz) || 1;
        push = [nx * side * (short + .1), nz * side * (short + .1)];
      }
      // Inside a house the way out is the shortest one to a place with room for a body.
      if (wall(at)) for (let d = .3; !push && d < 7; d += .3) for (let k = 0; !push && k < 16; k++) {
        const c = Math.cos(k * Math.PI / 8), z = Math.sin(k * Math.PI / 8), out: Point2 = [at[0] + c * d, at[1] + z * d];
        if (!wall(out)) push = [c * (d + BODY), z * (d + BODY)];
      }
      for (let k = 0; !push && k < 8; k++) {
        const c = Math.cos(k * Math.PI / 4), z = Math.sin(k * Math.PI / 4);
        if (wall([at[0] + c * BODY, at[1] + z * BODY])) push = [-c * .3, -z * .3];
      }
      if (!push) continue;
      s.pushed = 12;
      s.push = [12 * (s.shift[0] + push[0]), 12 * (s.shift[1] + push[1])];
    }
    settle(samples, 80);
  }
  return samples;
}

/** Trams' samples along their rails, shifted onto the surveyed bed: its edges are the outer rails. */
export function shiftTracks(lines: readonly (readonly Point2[])[], bed: AreaIndex<SurveyUse>): Sample[] {
  const pieces = lines.flatMap((line) => line.slice(1).map((to, i): WalkPiece => ({ from: line[i]!, to, kind: "track" }))), samples = sampleLines(pieces);
  const on = (s: Sample, t: number): boolean => bed.at([s.at[0] - s.along[1] * t, s.at[1] + s.along[0] * t], (use) => use === "tram") !== undefined;
  for (const s of samples) {
    // The bed's edges beside the line: from the nearest place on it outward both ways.
    let start: number | undefined;
    for (let k = 0; k <= 34 && start === undefined; k++) for (const t of [k * .05, -k * .05]) if (start === undefined && on(s, t)) start = t;
    if (start === undefined) continue;
    let low = start, high = start;
    while (low > -7 && on(s, low - .05)) low -= .05;
    while (high < 7 && on(s, high + .05)) high += .05;
    const width = high - low, wishes = width < 1.2 ? [] : width < 2.3 ? [(low + high) / 2] : width > 3.6 ? [low + .75, high - .75] : [];
    const wish = wishes.sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    if (wish !== undefined && Math.abs(wish) < 1.7) [s.wish, s.weight] = [wish, .6];
  }
  settle(samples, 600);
  return samples;
}

/** Driving lanes' samples, shifted sideways just as far as a car needs to keep off kerbs and parked cars. `filled` holds the
 *  roads that the survey left out: they are road wherever no surveyed area lies over them. */
export function shiftRoads(lanes: readonly (readonly [Point2, Point2])[], covered: AreaIndex<SurveyUse>, filled?: AreaIndex<true>): Sample[] {
  const samples = sampleLines(lanes.map(([from, to]) => ({ from, to, kind: "lane" }))), STEP = .15, SIDE = 7, FAR = 30;
  const open = (p: Point2): boolean => { const use = covered.at(p, (one) => one !== "tram"); return use === "road" || (!use && (covered.at(p) === "tram" || !!filled?.at(p))); };
  for (const s of samples) {
    const at = (t: number): boolean => open([s.at[0] - s.along[1] * t, s.at[1] + s.along[0] * t]), row = Array.from({ length: 2 * (FAR + SIDE) + 1 }, (_, k) => at((k - FAR - SIDE) * STEP));
    let best: number | undefined;
    for (let k = -FAR; k <= FAR; k++) if (row.slice(k + FAR, k + FAR + 2 * SIDE + 1).every(Boolean) && (best === undefined || Math.abs(k) < Math.abs(best))) best = k;
    if (best !== undefined) [s.wish, s.weight] = [best * STEP, 1];
  }
  settle(samples, 400);
  return samples;
}

/** Spreads samples' shifts over the grid nodes of each tile near them. */
export function shiftGrids(samples: readonly Pick<Sample, "at" | "shift">[], tile: number, margin: number): Map<string, ShiftGrid> {
  const pitch = SHIFT_PITCH * tile, sums = new Map<string, [w: number, x: number, z: number, gap: number]>();
  // Whole nodes over the map; a node's shift is that of the samples round it, fading out away from every line.
  for (const { at, shift } of samples) {
    const reach = 3.6, i0 = Math.ceil((at[0] - reach) / pitch), i1 = Math.floor((at[0] + reach) / pitch);
    for (let i = i0; i <= i1; i++) for (let j = Math.ceil((at[1] - reach) / pitch); j <= Math.floor((at[1] + reach) / pitch); j++) {
      const gap = Math.hypot(i * pitch - at[0], j * pitch - at[1]);
      if (gap > reach) continue;
      const key = i + "," + j, w = Math.exp(-gap * gap / (2 * .55 * .55)) + 1e-9, sum = sums.get(key);
      if (sum) { sum[0] += w; sum[1] += w * shift[0]; sum[2] += w * shift[1]; sum[3] = Math.min(sum[3], gap); } else sums.set(key, [w, w * shift[0], w * shift[1], gap]);
    }
  }
  const grids = new Map<string, ShiftGrid>(), across = Math.round(1 / SHIFT_PITCH);
  for (const [key, [w, x, z, gap]] of sums) {
    const [i = 0, j = 0] = key.split(",").map(Number), t = Math.min(1, Math.max(0, (3.6 - gap) / 1.6)), fade = t * t * (3 - 2 * t);
    const dx = Math.round(x / w * fade * 100), dz = Math.round(z / w * fade * 100);
    if (!dx && !dz) continue;
    for (let column = Math.floor((i - margin - 1) / across); column <= Math.floor((i + margin) / across); column++)
      for (let row = Math.floor((j - margin - 1) / across); row <= Math.floor((j + margin) / across); row++) {
        const u = i - column * across + SHIFT_ROOM, v = j - row * across + SHIFT_ROOM;
        if (u < SHIFT_ROOM - margin || v < SHIFT_ROOM - margin || u > SHIFT_ROOM + across + margin || v > SHIFT_ROOM + across + margin) continue;
        const name = column + "_" + row;
        let grid = grids.get(name);
        if (!grid) grids.set(name, grid = new Int16Array(SHIFT_SIDE * SHIFT_SIDE * 2));
        grid[(v * SHIFT_SIDE + u) * 2] = dx;
        grid[(v * SHIFT_SIDE + u) * 2 + 1] = dz;
      }
  }
  return grids;
}
