// Plans one garden from its per-house input: gutter and walk, stair forecourt, pool(s), door lanes, seeded layout
// archetype (axial, focal court, asymmetric grove, terraced strips), shaped beds, attested cavity plants and
// reconstructed plants by height class, and sculpture. Pure and deterministic.
import type { Point2 } from "../../../shared/layout/index.ts";
import {
  area, around, centre, depth, holds, inflate, inset, nearestEdge, overlaps, rayHit, resolveAnchor, rng, shapedRing,
  sideAxis, subtract, width,
} from "./ancient-garden-geometry.ts";
import { PALETTES, SPECIES } from "./ancient-garden-species.ts";
import type {
  AttestedFeature, AttestedPlant, Basin, Bed, DoorSpot, GardenInput, GardenPlan, Path, Piece, Plant, Provenance,
  Rect, Species,
} from "./ancient-garden-types.ts";

/** Gutter inside the colonnade line, in metres. The walk lies inside it. */
const GUTTER = .34, GRAND_DOOR = 2;
const WALK = { rich: .9, comfortable: .85, modest: .65 } as const;
const RECONSTRUCTED: Provenance = {
  basis: "reconstructed", source: "Analogy with Pompeian peristyle gardens published by Jashemski (1979, 1993); no planting record read for this house",
};
// Footprint half-width, half-depth and height of each free-standing kind.
const SIZE: Readonly<Record<string, readonly [number, number, number]>> = {
  statuette: [.3, .3, 1.15], herm: [.2, .2, 1.65], "relief-post": [.3, .12, 1.15], bust: [.2, .2, 1.4], sundial: [.3, .3, 1], table: [.55, .3, .76],
};

function lanesFor(input: GardenInput, door: DoorSpot): { stub: Rect; sight: Rect } {
  const { at, inward } = nearestEdge(input.court, door.at), half = door.width / 2, [x, z] = at, [l, r, a, b] = input.court;
  const stubLen = Math.min(3, Math.max(1.2, Math.min(r - l, b - a) * .35));
  return inward[0]
    ? { stub: [Math.min(x, x + inward[0] * stubLen), Math.max(x, x + inward[0] * stubLen), z - half - .2, z + half + .2], sight: [l, r, z - half, z + half] }
    : { stub: [x - half - .2, x + half + .2, Math.min(z, z + inward[1] * stubLen), Math.max(z, z + inward[1] * stubLen)], sight: [x - half, x + half, a, b] };
}

function clampRect(r: Rect, outer: Rect): Rect {
  const l = Math.max(r[0], outer[0]), rt = Math.min(r[1], outer[1]), a = Math.max(r[2], outer[2]), b = Math.min(r[3], outer[3]);
  return [l, Math.max(l, rt), a, Math.max(a, b)];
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
  const safe = inset(c, .22 + Math.max(hx, hz));
  if (safe[1] > safe[0] && safe[3] > safe[2]) p = [Math.min(Math.max(p[0], safe[0]), safe[1]), Math.min(Math.max(p[1], safe[2]), safe[3])];
  return { ...base, shape: f.shape ?? f.kind, mount: "free", at: p, facing: [0, 1], height: h, footprint: around(p, hx, hz) };
}

function poolsFor(input: GardenInput, planted: Rect, arch: number): Basin[] {
  const named = input.features.filter((f) => f.kind === "pool");
  const pw = width(planted), pd = depth(planted);
  if (pw <= 1.2 || pd <= 1.2) return [];
  const generated = !named.length && !input.noGeneratedPool && input.mode !== "production" && input.wealth !== "modest"
    && Math.min(pw, pd) > 5 && (input.wealth === "rich" || arch === 0);
  const list: (AttestedFeature | undefined)[] = named.length ? named : generated ? [undefined] : [];
  const longZ = pd >= pw, rim = .22, safe = inset(planted, rim + .15);
  if (safe[1] <= safe[0] || safe[3] <= safe[2]) return [];
  const out: Basin[] = [];
  for (const f of list) {
    const maxLong = Math.max(width(safe), depth(safe)) * .78, maxShort = Math.min(width(safe), depth(safe)) * .48;
    const rawLen = f?.size?.[0] ?? Math.min(5.2, Math.max(pd, pw) * .4);
    const rawWid = f?.size?.[1] ?? Math.min(2.2, Math.min(pw, pd) * .2);
    const len = Math.min(rawLen, maxLong), wid = Math.min(rawWid, maxShort);
    if (len < .6 || wid < .45) continue;
    const [cx, cz] = resolveAnchor(planted, input.compass, f?.anchor ?? { centre: true });
    const raw: Rect = longZ ? [cx - wid / 2, cx + wid / 2, cz - len / 2, cz + len / 2] : [cx - len / 2, cx + len / 2, cz - wid / 2, cz + wid / 2];
    const rect = clampRect(raw, safe);
    if (width(rect) < .5 || depth(rect) < .4) continue;
    out.push({
      id: f?.id ?? "pool", rect, rim,
      provenance: f?.provenance ?? { ...RECONSTRUCTED, note: "pool added for a wealthy court; not attested" },
      ...(f?.record && { record: f.record }),
    });
  }
  return out;
}

function shuffled<T>(list: T[], rand: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

function paletteFor(input: GardenInput, rand: () => number): { trees: Species[]; shrubs: Species[]; cover: Species[] } {
  if (input.mode === "production" || (input.mode === "reused" && input.cropKind)) {
    return PALETTES[`production-${input.cropKind ?? "kitchen"}`] ?? PALETTES["production"]!;
  }
  const base = PALETTES["ornamental-" + input.wealth]!;
  // Seeded species bias so same-size generated houses differ in dominant trees and shrubs.
  const t = shuffled(base.trees, rand), sh = shuffled(base.shrubs, rand), cv = shuffled(base.cover, rand);
  return { trees: t.slice(0, Math.max(1, t.length - (rand() < .5 ? 1 : 0))), shrubs: sh.slice(0, Math.max(2, sh.length - (rand() < .4 ? 1 : 0))), cover: cv };
}

function placeAttestedPlant(input: GardenInput, ap: AttestedPlant, rand: () => number, lanes: Rect[]): Plant {
  const s = SPECIES[ap.species], safe = inset(input.court, Math.max(.35, s.radius[1] * .4));
  let p = resolveAnchor(input.court, input.compass, ap.anchor);
  if (safe[1] > safe[0] && safe[3] > safe[2]) p = [Math.min(Math.max(p[0], safe[0]), safe[1]), Math.min(Math.max(p[1], safe[2]), safe[3])];
  const radius = s.radius[0] + (s.radius[1] - s.radius[0]) * rand(), height = s.height[0] + (s.height[1] - s.height[0]) * rand();
  // Pull slightly off any sightline lane if a reconstructed inset nudges onto one.
  if (height > .7) {
    const [cl, cr, ca, cb] = safe;
    for (const ln of lanes) {
      if (!overlaps(ln, around(p, radius))) continue;
      const [ll, lr, la, lb] = ln;
      const raw: Point2[] = [
        [ll - radius - .05, p[1]], [lr + radius + .05, p[1]],
        [p[0], la - radius - .05], [p[0], lb + radius + .05],
      ];
      const cands = raw.filter(([x, z]) => x >= cl && x <= cr && z >= ca && z <= cb);
      cands.sort((u, v) => Math.hypot(u[0] - p[0], u[1] - p[1]) - Math.hypot(v[0] - p[0], v[1] - p[1]));
      if (cands[0]) p = cands[0];
    }
  }
  return {
    id: ap.id, bed: "attested", species: ap.species, cls: s.cls, at: p, radius, height,
    trunk: s.cls === "tree" ? height * s.trunk : 0, ...(ap.staked && { staked: true }), provenance: ap.provenance,
  };
}

function fill(
  input: GardenInput, bed: Bed, rand: () => number, out: Plant[], lanes: Rect[], pieces: Piece[],
  pal: { trees: Species[]; shrubs: Species[]; cover: Species[] }, treeBias: number,
): void {
  const usePal = bed.row || input.mode === "production" ? paletteFor(input, rand) : pal;
  const [l, r, a, b] = bed.rect, w = r - l, d = b - a, aRect = area(bed.rect);
  const provBase = input.plantingProvenance ?? RECONSTRUCTED;
  const pick = (list: Species[]): Species => list[Math.floor(rand() * list.length)]!;
  const apart = (p: Point2, gap: number): boolean => out.every((o) => Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) >= gap + (o.cls === "tree" ? o.radius * .5 : 0));
  const pad = Math.min(.25, Math.min(w, d) * .22);
  const room = (p: Point2, rad: number, tall: boolean): boolean => holds(inset(bed.rect, pad), p)
    && !(tall && lanes.some((ln) => overlaps(ln, around(p, rad))))
    && !pieces.some((pc) => pc.mount === "free" && overlaps(pc.footprint, around(p, rad)));
  const add = (sp: Species, p: Point2): void => {
    const s = SPECIES[sp], radius = s.radius[0] + (s.radius[1] - s.radius[0]) * rand(), height = s.height[0] + (s.height[1] - s.height[0]) * rand();
    out.push({ id: `${bed.id}/p${out.length}`, bed: bed.id, species: sp, cls: s.cls, at: p, radius, height,
      trunk: s.cls === "tree" ? height * s.trunk : 0, provenance: { ...provBase, note: `${s.latin}, ${s.cls}${provBase.note ? "; " + provBase.note : ""}` } });
  };
  if (bed.row) {
    const alongX = w >= d, longLen = alongX ? w : d, shortLen = alongX ? d : w;
    const isVineyard = input.cropKind === "vineyard", isOrchard = input.cropKind === "orchard";
    const step = isVineyard ? 1.45 : isOrchard ? 2.4 : aRect > 30 ? 1.1 : .6;
    const rows = Math.max(1, Math.min(6, Math.floor(shortLen / (isVineyard ? 1.5 : isOrchard ? 2.6 : 1.1))));
    const n = Math.max(2, Math.min(18, Math.floor(longLen / step)));
    for (let ri = 0; ri < rows; ri++) {
      const fShort = rows === 1 ? .5 : (ri + .5) / rows;
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n;
        const p: Point2 = alongX ? [l + w * t, a + d * fShort] : [l + w * fShort, a + d * t];
        if (isOrchard) {
          const sp = pick(usePal.trees);
          if (room(p, SPECIES[sp].radius[1], true) && apart(p, 2.2)) add(sp, p);
          else if (room(p, .28, false) && apart(p, .7)) add(pick(usePal.cover), p);
        } else if (isVineyard) {
          if (room(p, SPECIES["vine"].radius[1], true) && apart(p, 1.1)) add("vine", p);
        } else if (room(p, .25, false) && apart(p, .45)) add(pick(usePal.cover), p);
      }
    }
    const mid = centre(bed.rect), treeSp = pick(usePal.trees);
    if (!isOrchard && Math.min(w, d) >= 1.8 && room(mid, SPECIES[treeSp].radius[1], true) && apart(mid, 1.6)) add(treeSp, mid);
    return;
  }
  const wide = aRect > 7 && Math.min(w, d) > 2.2, strip = input.wealth === "rich" && aRect >= 3 && Math.min(w, d) >= 1.3;
  const rawTrees = wide ? Math.min(4, Math.floor(aRect / 12) + (input.wealth === "rich" ? 1 : 0)) : strip ? 1 : 0;
  const treeBudget = input.attestedPlants?.length ? 0 : Math.max(0, rawTrees + treeBias);
  const step = aRect > 80 ? 2.1 : aRect > 35 ? 1.6 : 1.15;
  const nx = Math.max(1, Math.floor((w - .7) / step) + 1), nz = Math.max(1, Math.floor((d - .7) / step) + 1), cells: Point2[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    cells.push([nx === 1 ? (l + r) / 2 : l + .35 + (w - .7) * i / (nx - 1) + (rand() - .5) * .25,
      nz === 1 ? (a + b) / 2 : a + .35 + (d - .7) * j / (nz - 1) + (rand() - .5) * .25]);
  }
  let trees = 0;
  const shrubChance = .38 + rand() * .32;
  for (const p of shuffled(cells, rand)) {
    if (trees < treeBudget) {
      const sp = pick(usePal.trees);
      if (room(p, SPECIES[sp].radius[1], true) && apart(p, 2.3)) { add(sp, p); trees++; continue; }
    }
    if (rand() < shrubChance) {
      const sp = pick(usePal.shrubs), tall = SPECIES[sp].height[1] > .7;
      if (room(p, SPECIES[sp].radius[1], tall) && apart(p, .9)) { add(sp, p); continue; }
    }
    if (room(p, .28, false) && apart(p, .6)) add(pick(usePal.cover), p);
  }
}

export function planGarden(input: GardenInput): GardenPlan {
  const rand = rng(input.seed + "|" + input.id), court = input.court;
  const arch = Math.floor(rand() * 4);
  const minSpan = Math.min(width(court), depth(court));
  const walk = Math.min(WALK[input.wealth], Math.max(.32, minSpan * .16));
  const gutter = input.features.find((f) => f.kind === "gutter");
  const paths: Path[] = [], lanes: Rect[] = [], cuts: Rect[] = [], pieces: Piece[] = [];
  if (gutter) paths.push({ id: "gutter", rect: inset(court, .12), kind: "gutter", provenance: gutter.provenance });
  const edge = gutter ? Math.min(GUTTER, minSpan * .08) : .1;
  const walkRect = inset(court, edge);
  if (width(walkRect) > .2 && depth(walkRect) > .2) paths.push({ id: "walk", rect: walkRect, kind: "walk", provenance: RECONSTRUCTED });

  let planted: Rect = inset(court, edge + walk);
  let apron: GardenPlan["apron"];
  if (input.apron && minSpan > input.apron.depth + 2) {
    const { axis, sign } = sideAxis(input.compass, input.apron.side), [l, r, a, b] = court, dep = input.apron.depth;
    const rect: Rect = axis === 0 ? (sign > 0 ? [r - dep, r, a, b] : [l, l + dep, a, b]) : (sign > 0 ? [l, r, b - dep, b] : [l, r, a, a + dep]);
    apron = { rect, provenance: input.apron.provenance };
    const [pl, pr, pa, pb] = planted;
    planted = axis === 0 ? (sign > 0 ? [pl, rect[0] - walk, pa, pb] : [rect[1] + walk, pr, pa, pb])
      : (sign > 0 ? [pl, pr, pa, rect[2] - walk] : [pl, pr, rect[3] + walk, pb]);
    const [cx, cz] = centre(rect);
    lanes.push(axis === 0 ? [rect[0] - 3, rect[1] + 3, cz - 1.1, cz + 1.1] : [cx - 1.1, cx + 1.1, rect[2] - 3, rect[3] + 3]);
  }
  const basins = poolsFor(input, planted, arch);
  const mainPool = basins[0];
  for (const f of input.features) {
    const piece = placeFeature(input, f, mainPool);
    if (!piece) continue;
    pieces.push(piece);
    if (piece.mount === "free") cuts.push(inflate(piece.footprint, .25));
  }
  // Archetype 1 on undocumented non-production courts without a pool: reconstructed central focal feature.
  if (!basins.length && !input.features.length && !input.attestedPlants?.length && input.mode !== "production" && input.wealth !== "modest"
    && arch === 1 && Math.min(width(planted), depth(planted)) > 3.6) {
    const focalKind = rand() < .5 ? "sundial" : "table";
    const focal = placeFeature(input, { id: "focal-" + focalKind, kind: focalKind, anchor: { centre: true },
      provenance: { ...RECONSTRUCTED, note: `reconstructed garden ${focalKind} for layout variation` } }, undefined);
    if (focal) {
      pieces.push(focal);
      const clearing = clampRect(inflate(focal.footprint, .75), court);
      cuts.push(clearing);
      paths.push({ id: "focal-ring", rect: clearing, kind: "ring", provenance: RECONSTRUCTED });
    }
  }
  for (const pool of basins) {
    const ring = clampRect(inflate(pool.rect, pool.rim + walk), court);
    cuts.push(ring);
    paths.push({ id: pool.id + "-walk", rect: ring, kind: "ring", provenance: RECONSTRUCTED });
    const [rl, rr, ra, rb] = ring, [cx, cz] = centre(pool.rect), [pl, pr, pa, pb] = planted;
    const arms: Rect[] = width(pool.rect) >= depth(pool.rect)
      ? [[cx - .7, cx + .7, pa, ra], [cx - .7, cx + .7, rb, pb]] : [[pl, rl, cz - .7, cz + .7], [rr, pr, cz - .7, cz + .7]];
    arms.forEach((raw, i) => {
      const rect = clampRect(raw, court);
      if (width(rect) <= .1 || depth(rect) <= .1) return;
      cuts.push(rect);
      paths.push({ id: `${pool.id}-arm-${i}`, rect, kind: "ring", provenance: RECONSTRUCTED });
    });
  }
  for (const door of input.doors.filter((dr) => dr.width >= GRAND_DOOR)) {
    const { stub, sight } = lanesFor(input, door);
    lanes.push(sight);
    paths.push({ id: "lane-" + door.id, rect: clampRect(stub, court), kind: "lane", provenance: RECONSTRUCTED });
    cuts.push(inflate(stub, .1));
  }

  let rects: Rect[] = width(planted) > .4 && depth(planted) > .4 ? [planted] : [];
  for (const cut of cuts) rects = rects.flatMap((rc) => subtract(rc, cut));
  if (input.mode !== "production" && input.wealth !== "modest") {
    // Seeded bed subdivision: axial cross (0), focal ring (1), asymmetric offset walk (2), terraced strips (3).
    rects = rects.flatMap((rc): Rect[] => {
      const alongX = width(rc) >= depth(rc), len = alongX ? width(rc) : depth(rc), cross = alongX ? depth(rc) : width(rc);
      if (arch === 2 && cross >= 4.2 && len >= 4.5) {
        const frac = rand() < .5 ? .34 : .66;
        const pos = (alongX ? rc[2] : rc[0]) + cross * frac;
        const gap: Rect = alongX ? [rc[0], rc[1], pos - .4, pos + .4] : [pos - .4, pos + .4, rc[2], rc[3]];
        paths.push({ id: `cross${paths.length}`, rect: gap, kind: "cross", provenance: RECONSTRUCTED });
        return subtract(rc, gap);
      }
      if (arch === 3 && len >= 7.5) {
        const lo = alongX ? rc[0] : rc[2], p1 = lo + len * .33, p2 = lo + len * .67;
        const g1: Rect = alongX ? [p1 - .35, p1 + .35, rc[2], rc[3]] : [rc[0], rc[1], p1 - .35, p1 + .35];
        const g2: Rect = alongX ? [p2 - .35, p2 + .35, rc[2], rc[3]] : [rc[0], rc[1], p2 - .35, p2 + .35];
        paths.push({ id: `cross${paths.length}`, rect: g1, kind: "cross", provenance: RECONSTRUCTED });
        paths.push({ id: `cross${paths.length}`, rect: g2, kind: "cross", provenance: RECONSTRUCTED });
        return subtract(rc, g1).flatMap((sub) => subtract(sub, g2));
      }
      if (len < (arch === 0 ? 5.2 : 6.5)) return [rc];
      const mid = (alongX ? rc[0] : rc[2]) + len * (.44 + rand() * .12);
      const gap: Rect = alongX ? [mid - .4, mid + .4, rc[2], rc[3]] : [rc[0], rc[1], mid - .4, mid + .4];
      paths.push({ id: `cross${paths.length}`, rect: gap, kind: "cross", provenance: RECONSTRUCTED });
      return subtract(rc, gap);
    });
  }
  const minSide = input.wealth === "modest" ? .6 : .9, minArea = input.wealth === "modest" ? .6 : 1.5;
  const provBed = input.plantingProvenance ?? RECONSTRUCTED;
  const shapePool: readonly ("plain" | "chamfered" | "apsed")[] = arch === 3 ? ["plain", "apsed"] : arch === 2 ? ["plain", "chamfered"] : ["chamfered", "apsed", "plain"];
  const beds: Bed[] = rects.filter((rc) => Math.min(width(rc), depth(rc)) >= minSide && area(rc) >= minArea).map((rect, i) => {
    const row = input.mode === "production" || (input.mode === "reused" && !input.attestedPlants?.length && (input.cropKind === "orchard" || i % 2 === 1));
    const shape = row || input.wealth === "modest" ? "plain" : shapePool[Math.floor(rand() * shapePool.length)]!;
    return { id: `bed${i}`, ring: shapedRing(rect, shape, Math.min(.45, Math.min(width(rect), depth(rect)) / 4)), rect, shape, row, provenance: provBed };
  });
  const plants: Plant[] = [];
  for (const ap of input.attestedPlants ?? []) plants.push(placeAttestedPlant(input, ap, rand, lanes));
  const pal = paletteFor(input, rand);
  const treeBias = Math.floor(rand() * 3) - 1;
  for (const bed of beds) fill(input, bed, rand, plants, lanes, pieces, pal, treeBias);
  return { id: input.id, kind: input.kind, mode: input.mode, ...(input.cropKind && { cropKind: input.cropKind }), wealth: input.wealth,
    court, planted, ...(apron && { apron }), paths, beds, plants, basins, pieces, lanes };
}
