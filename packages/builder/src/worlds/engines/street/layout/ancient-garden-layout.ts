// Plans one garden from its per-house input: gutter and walk, stair forecourt, pool, door lanes, shaped beds,
// plants by height class, and sculpture where the input places it. Pure and deterministic: the same input always
// gives the same garden, and a different court, wealth, use or feature list gives a different one.
import type { Point2 } from "../../../shared/layout/index.ts";
import {
  area, around, centre, depth, holds, inflate, inset, nearestEdge, overlaps, rayHit, resolveAnchor, rng, shapedRing,
  sideAxis, subtract, width,
} from "./ancient-garden-geometry.ts";
import { PALETTES, SPECIES } from "./ancient-garden-species.ts";
import type {
  AttestedFeature, Basin, Bed, DoorSpot, GardenInput, GardenPlan, Path, Piece, Plant, Provenance, Rect, Species,
} from "./ancient-garden-types.ts";

/** Gutter inside the colonnade line, in metres. The walk lies inside it. */
const GUTTER = .34, GRAND_DOOR = 2;
const WALK = { rich: .9, comfortable: .9, modest: .7 } as const;
const RECONSTRUCTED: Provenance = {
  basis: "reconstructed", source: "Analogy with Pompeian peristyle gardens published by Jashemski (1979, 1993); no planting record read for this house",
};
// Footprint half-width, half-depth and height of each free-standing kind.
const SIZE: Readonly<Record<string, readonly [number, number, number]>> = {
  statuette: [.3, .3, 1.15], herm: [.2, .2, 1.65], "relief-post": [.3, .12, 1.15], bust: [.2, .2, 1.4], sundial: [.3, .3, 1],
};

function lanesFor(input: GardenInput, door: DoorSpot): { stub: Rect; sight: Rect } {
  const { at, inward } = nearestEdge(input.court, door.at), half = door.width / 2, [x, z] = at, [l, r, a, b] = input.court;
  const stubLen = 3;
  return inward[0]
    ? { stub: [Math.min(x, x + inward[0] * stubLen), Math.max(x, x + inward[0] * stubLen), z - half - .2, z + half + .2], sight: [l, r, z - half, z + half] }
    : { stub: [x - half - .2, x + half + .2, Math.min(z, z + inward[1] * stubLen), Math.max(z, z + inward[1] * stubLen)], sight: [x - half, x + half, a, b] };
}

function placeFeature(input: GardenInput, f: AttestedFeature, pool: Basin | undefined): Piece | undefined {
  if (f.kind === "pool" || f.kind === "gutter") return undefined;
  const c = input.court, base = { id: f.id, kind: f.kind, provenance: f.provenance, ...(f.record && { record: f.record }) };
  if (f.kind === "oscillum" || f.kind === "mask" || f.kind === "pinax") {
    if (!("side" in f.anchor)) return undefined;
    const { axis, sign } = sideAxis(input.compass, f.anchor.side), from = resolveAnchor(c, input.compass, { ...f.anchor, inset: 0 });
    const out: Point2 = axis === 0 ? [sign, 0] : [0, sign];
    if (f.kind === "pinax") {
      const wall = rayHit(input.ring, from, out) ?? from;
      return { ...base, shape: f.shape ?? "relief", mount: "wall", at: wall, facing: [-out[0], -out[1]], height: 1.6, footprint: around(wall, .35) };
    }
    return { ...base, shape: f.shape ?? "disc", mount: "hung", at: from, facing: [-out[0], -out[1]], height: f.kind === "mask" ? 1.6 : 1.85, footprint: around(from, .2) };
  }
  const [hx, hz, h] = SIZE[f.kind] ?? [.25, .25, 1];
  let p = resolveAnchor(c, input.compass, f.anchor);
  if ("poolEnd" in f.anchor) {
    if (!pool) return undefined;
    const [pl, pr, pa, pb] = pool.rect, [cx, cz] = centre(pool.rect), gap = pool.rim + .3 + (width(pool.rect) >= depth(pool.rect) ? hx : hz);
    p = pr - pl >= pb - pa ? [cx + f.anchor.poolEnd * ((pr - pl) / 2 + gap), cz] : [cx, cz + f.anchor.poolEnd * ((pb - pa) / 2 + gap)];
  }
  return { ...base, shape: f.shape ?? f.kind, mount: "free", at: p, facing: [0, 1], height: h, footprint: around(p, hx, hz) };
}

function poolFor(input: GardenInput, planted: Rect): Basin | undefined {
  const named = input.features.find((f) => f.kind === "pool");
  const generated = input.mode !== "production" && input.wealth !== "modest" && Math.min(width(planted), depth(planted)) > 5;
  if (!named && !generated) return undefined;
  const longZ = depth(planted) >= width(planted);
  const [len, wid] = named?.size ?? [Math.min(5.2, Math.max(depth(planted), width(planted)) * .4), Math.min(2.2, Math.min(width(planted), depth(planted)) * .2)];
  const [cx, cz] = resolveAnchor(planted, input.compass, named?.anchor ?? { centre: true });
  const rect: Rect = longZ ? [cx - wid / 2, cx + wid / 2, cz - len / 2, cz + len / 2] : [cx - len / 2, cx + len / 2, cz - wid / 2, cz + wid / 2];
  return {
    id: named?.id ?? "pool", rect, rim: .22,
    provenance: named?.provenance ?? { ...RECONSTRUCTED, note: "pool added for a wealthy court; not attested" },
    ...(named?.record && { record: named.record }),
  };
}

function shuffled<T>(list: T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

function fill(input: GardenInput, bed: Bed, rand: () => number, out: Plant[], lanes: Rect[], pieces: Piece[]): void {
  const pal = PALETTES[input.mode === "production" ? "production" : "ornamental-" + input.wealth]!;
  const [l, r, a, b] = bed.rect, w = r - l, d = b - a;
  const pick = (list: Species[]): Species => list[Math.floor(rand() * list.length)]!;
  const apart = (p: Point2, gap: number): boolean => out.every((o) => Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) >= gap + (o.cls === "tree" ? o.radius * .5 : 0));
  const room = (p: Point2, rad: number, tall: boolean): boolean => holds(inset(bed.rect, .25), p)
    && !(tall && lanes.some((ln) => overlaps(ln, around(p, rad))))
    && !pieces.some((pc) => pc.mount === "free" && overlaps(pc.footprint, around(p, rad)));
  const add = (sp: Species, p: Point2): void => {
    const s = SPECIES[sp], radius = s.radius[0] + (s.radius[1] - s.radius[0]) * rand(), height = s.height[0] + (s.height[1] - s.height[0]) * rand();
    out.push({ id: `${bed.id}/p${out.length}`, bed: bed.id, species: sp, cls: s.cls, at: p, radius, height,
      trunk: s.cls === "tree" ? height * s.trunk : 0, provenance: { ...RECONSTRUCTED, note: `${s.latin}, ${s.cls}` } });
  };
  if (bed.row) {
    // Production rows: crops in a line along the long side, a fruit tree in the middle of a wide bed.
    const alongX = w >= d, n = Math.max(2, Math.floor((alongX ? w : d) / .5));
    for (let i = 0; i < n; i++) {
      const t = (i + .5) / n, p: Point2 = alongX ? [l + w * t, (a + b) / 2] : [(l + r) / 2, a + d * t];
      if (room(p, .2, false)) add(pick(pal.cover), p);
    }
    const mid = centre(bed.rect);
    if (Math.min(w, d) >= 1.8 && room(mid, .9, true) && apart(mid, 1.6)) add(pick(pal.trees), mid);
    return;
  }
  const wide = area(bed.rect) > 7 && Math.min(w, d) > 2.2, strip = input.wealth === "rich" && area(bed.rect) >= 3 && Math.min(w, d) >= 1.3;
  const treeBudget = wide ? Math.min(2, Math.floor(area(bed.rect) / 9) + (input.wealth === "rich" ? 1 : 0)) : strip ? 1 : 0;
  const nx = Math.max(1, Math.floor((w - .8) / 1.1) + 1), nz = Math.max(1, Math.floor((d - .8) / 1.1) + 1), cells: Point2[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    cells.push([nx === 1 ? (l + r) / 2 : l + .4 + (w - .8) * i / (nx - 1) + (rand() - .5) * .3,
      nz === 1 ? (a + b) / 2 : a + .4 + (d - .8) * j / (nz - 1) + (rand() - .5) * .3]);
  }
  let trees = 0;
  for (const p of shuffled(cells, rand)) {
    if (trees < treeBudget && room(p, wide ? 1 : .6, true) && apart(p, 2.4)) { add(pick(pal.trees), p); trees++; continue; }
    const roll = rand();
    if (roll < .55) {
      const sp = pick(pal.shrubs), tall = SPECIES[sp].height[1] > .7;
      if (room(p, .5, tall) && apart(p, .9)) { add(sp, p); continue; }
    }
    if (room(p, .3, false) && apart(p, .6)) add(pick(pal.cover), p);
  }
}

export function planGarden(input: GardenInput): GardenPlan {
  const rand = rng(input.seed + "|" + input.id), court = input.court, walk = WALK[input.wealth];
  const guttered = input.features.some((f) => f.kind === "gutter");
  const paths: Path[] = [], lanes: Rect[] = [], cuts: Rect[] = [], pieces: Piece[] = [];
  const gutter = input.features.find((f) => f.kind === "gutter");
  if (gutter) paths.push({ id: "gutter", rect: inset(court, .12), kind: "gutter", provenance: gutter.provenance });
  const edge = guttered ? GUTTER : .1;
  paths.push({ id: "walk", rect: inset(court, edge), kind: "walk", provenance: RECONSTRUCTED });

  let planted: Rect = inset(court, edge + walk);
  let apron: GardenPlan["apron"];
  if (input.apron) {
    const { axis, sign } = sideAxis(input.compass, input.apron.side), [l, r, a, b] = court, dep = input.apron.depth;
    const rect: Rect = axis === 0 ? (sign > 0 ? [r - dep, r, a, b] : [l, l + dep, a, b]) : (sign > 0 ? [l, r, b - dep, b] : [l, r, a, a + dep]);
    apron = { rect, provenance: input.apron.provenance };
    const [pl, pr, pa, pb] = planted;
    planted = axis === 0 ? (sign > 0 ? [pl, rect[0] - walk, pa, pb] : [rect[1] + walk, pr, pa, pb])
      : (sign > 0 ? [pl, pr, pa, rect[2] - walk] : [pl, pr, rect[3] + walk, pb]);
    // The stair axis stays clear from the apron into the planted court.
    const [cx, cz] = centre(rect);
    lanes.push(axis === 0 ? [rect[0] - 3, rect[1] + 3, cz - 1.1, cz + 1.1] : [cx - 1.1, cx + 1.1, rect[2] - 3, rect[3] + 3]);
  }
  const basins: Basin[] = [];
  const pool = poolFor(input, planted);
  for (const f of input.features) {
    const piece = placeFeature(input, f, pool);
    if (!piece) continue;
    pieces.push(piece);
    if (piece.mount === "free") cuts.push(inflate(piece.footprint, .25));
  }
  if (pool) {
    basins.push(pool);
    const ring = inflate(pool.rect, pool.rim + walk);
    cuts.push(ring);
    paths.push({ id: "pool-walk", rect: ring, kind: "ring", provenance: RECONSTRUCTED });
    // Two arms along the short axis join the pool walk to the court walk, so the pool stays reachable.
    const [rl, rr, ra, rb] = ring, [cx, cz] = centre(pool.rect), [pl, pr, pa, pb] = planted;
    const arms: Rect[] = width(pool.rect) >= depth(pool.rect)
      ? [[cx - .7, cx + .7, pa, ra], [cx - .7, cx + .7, rb, pb]] : [[pl, rl, cz - .7, cz + .7], [rr, pr, cz - .7, cz + .7]];
    arms.forEach((rect, i) => {
      if (rect[1] - rect[0] <= .1 || rect[3] - rect[2] <= .1) return;
      cuts.push(rect);
      paths.push({ id: `pool-arm-${i}`, rect, kind: "ring", provenance: RECONSTRUCTED });
    });
  }
  for (const door of input.doors.filter((dr) => dr.width >= GRAND_DOOR)) {
    const { stub, sight } = lanesFor(input, door);
    lanes.push(sight);
    paths.push({ id: "lane-" + door.id, rect: stub, kind: "lane", provenance: RECONSTRUCTED });
    cuts.push(inflate(stub, .1));
  }

  let rects: Rect[] = [planted];
  for (const cut of cuts) rects = rects.flatMap((rc) => subtract(rc, cut));
  // A long bed of a wealthy court is cut across by a narrow walk, so no bed runs the whole length of the court.
  if (input.mode !== "production" && input.wealth !== "modest") {
    rects = rects.flatMap((rc): Rect[] => {
      const alongX = width(rc) >= depth(rc), len = alongX ? width(rc) : depth(rc);
      if (len < 6.5) return [rc];
      const mid = (alongX ? rc[0] : rc[2]) + len * (.45 + rand() * .1);
      const gap: Rect = alongX ? [mid - .4, mid + .4, rc[2], rc[3]] : [rc[0], rc[1], mid - .4, mid + .4];
      paths.push({ id: `cross${paths.length}`, rect: gap, kind: "cross", provenance: RECONSTRUCTED });
      return subtract(rc, gap);
    });
  }
  const beds: Bed[] = rects.filter((rc) => Math.min(width(rc), depth(rc)) >= 1 && area(rc) >= 1.8).map((rect, i) => {
    const row = input.mode === "production" || (input.mode === "reused" && i % 2 === 1);
    const shape = row || input.wealth === "modest" ? "plain" : (["chamfered", "apsed", "chamfered"] as const)[Math.floor(rand() * 3)]!;
    return { id: `bed${i}`, ring: shapedRing(rect, shape, Math.min(.45, Math.min(width(rect), depth(rect)) / 4)), rect, shape, row, provenance: RECONSTRUCTED };
  });
  const plants: Plant[] = [];
  for (const bed of beds) fill(input, bed, rand, plants, lanes, pieces);
  return { id: input.id, kind: input.kind, mode: input.mode, wealth: input.wealth, court, planted, ...(apron && { apron }),
    paths, beds, plants, basins, pieces, lanes };
}
