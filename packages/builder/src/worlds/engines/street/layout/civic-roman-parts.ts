// The Roman art set's civic palette and the parts its public buildings share: arcades, tiled roofs, statues.
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import type { CivicLot } from "./civic-parts.ts";
import { framedWindow } from "./facade-openings.ts";
import type { Point3 } from "./street-path-types.ts";

export const roman = {
  wall: "#edc695", warm: "#e0b48b", brick: "#c98a62", stone: "#ecd0a5", marble: "#f2dcad", pale: "#f4e6c4",
  trim: "#e8d5b0", tile: "#bd694b", tileDark: "#a55840", bronze: "#8f6c3c", dark: "#6e4e3a", shade: "#5b4334",
  sand: "#e6cf9c", water: "#6ea5a0", leaf: "#7f9e6a", wood: "#9b7657", purple: "#7d4a6e",
} as const;

/** How much taller a model stands on a bigger lot: 1 on a town lot, up to 1.45 on a metropolis block. */
export const heightScale = (lot: CivicLot): number => Math.min(1.45, Math.max(.9, Math.sqrt(lot.width * lot.depth / 30.36)));
/** A depth coordinate measured from the lot's centre toward the street. */
export const toStreet = (lot: CivicLot, t: number): number => lot.z + lot.front * t;

/** Round arches across a wall face at z: dark openings between piers, under a cornice band. */
export function arcade(m: CitySolids, x: number, z: number, y: number, span: number, bays: number, h: number, front: number,
  pier: Material = roman.trim, opening: Material = roman.dark): void {
  const step = span / bays, r = step * .34, face = z + front * .04;
  for (let i = 0; i < bays; i++) {
    const cx = x - span / 2 + step * (i + .5), spring = y + h - r;
    m.face([[cx - r, y, face], [cx + r, y, face], [cx + r, spring, face], [cx - r, spring, face]], opening, .9);
    m.face(Array.from({ length: 8 }, (_, k): Point3 => {
      const a = Math.PI * k / 7;
      return [cx + r * Math.cos(a), spring + r * Math.sin(a), face];
    }), opening, .9);
  }
  for (let i = 0; i <= bays; i++) m.box(x - span / 2 + step * i, y, z, step - 2 * r + .02, h + .06, .3, pier);
  m.box(x, y + h, z, span + .2, .2, .34, roman.marble);
}

/** A hall's tiled roof with the ridge along X, its eaves trimmed with tile runs. */
export function tiledRoof(m: CitySolids, x: number, y: number, z: number, w: number, d: number, rise: number,
  gable: Material = roman.wall, tile: Material = roman.tile): number {
  m.box(x, y, z, w + .2, .16, d + .2, roman.marble);
  m.roof(x, y + .16, z, w + .4, rise, d + .4, tile, gable);
  const runs = Math.max(3, Math.round(w / .7));
  for (let i = 1; i < runs; i++) {
    const xx = x - w / 2 + w * i / runs;
    for (const side of [-1, 1])
      m.face([[xx, y + .16 + rise, z], [xx + .07, y + .16 + rise, z], [xx + .07, y + .18, z + side * (d / 2 + .2)],
        [xx, y + .18, z + side * (d / 2 + .2)]], roman.tileDark, .93);
  }
  m.box(x, y + .1 + rise, z, w + .45, .1, .14, tile);
  return y + .16 + rise;
}

/** A statue on a plinth: a draped figure in bronze or marble. */
export function statue(m: CitySolids, x: number, y: number, z: number, size: number, stone: Material = roman.bronze): number {
  m.box(x, y, z, .5 * size, .55 * size, .5 * size, roman.marble);
  m.box(x, y + .55 * size, z, .22 * size, .62 * size, .2 * size, stone);
  m.box(x, y + 1.17 * size, z, .13 * size, .17 * size, .13 * size, stone);
  m.box(x + .16 * size, y + .9 * size, z, .08 * size, .3 * size, .08 * size, stone);
  return y + 1.34 * size;
}

/** A row of tall lit windows set into a wall face. */
export function romanWindows(m: CitySolids, x: number, faceZ: number, front: number, y: number, span: number, count: number,
  h: number, seed: number): void {
  const out: 1 | -1 = front > 0 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    const xx = x - span / 2 + span * (i + .5) / count;
    framedWindow(m, {
      axis: "z", wallPos: faceZ - front * .02, out, along: xx, y, width: .44, height: h + .08,
      frame: roman.marble, sill: roman.stone, glass: "#745747", lit: (i + seed) % 3 === 0,
      mullion: roman.trim, mullions: "cross", sheen: "#c2aa8e",
    });
  }
}

/** The curved outer wall of a theatre: a half ring away from the street, with a row of dark arches. */
export function halfRingWall(m: CitySolids, x: number, y: number, z: number, r: number, h: number, open: number, steps = 10): void {
  const at = (i: number, yy: number, s = 1): Point3 => {
    const a = Math.PI * i / steps;
    return [x + r * s * Math.cos(a), yy, z - open * r * s * Math.sin(a)];
  };
  for (let i = 0; i < steps; i++) {
    const light = .72 + .2 * Math.cos(Math.PI * i / steps - .8);
    m.face([at(i, y), at(i + 1, y), at(i + 1, y + h), at(i, y + h)], roman.warm, light);
    m.face([at(i + .25, y + h * .15, 1.01), at(i + .75, y + h * .15, 1.01), at(i + .75, y + h * .55, 1.01), at(i + .25, y + h * .55, 1.01)],
      roman.dark, light);
    m.face([at(i, y + h), at(i + 1, y + h), at(i + 1, y + h, .94), at(i, y + h, .94)], roman.marble);
  }
}

/** Rows of stepped seats on an arc around (x, z), highest at radius r and falling inward to `inner`: a half ring
 * opening toward `open` along Z (a theatre), or a whole oval (an amphitheatre) with `sweep` 2 pi and depth radius `rz`. */
export function cavea(m: CitySolids, x: number, y: number, z: number, r: number, rows: number, top: number, open: number,
  seats: Material, steps = 9, rz = r, sweep = Math.PI, innermost = r / (rows + 1)): void {
  const half = (radius: number, yy: number): Point3[] => Array.from({ length: steps + 1 }, (_, i): Point3 => {
    const a = sweep * i / steps;
    return [x + radius * Math.cos(a), yy, z - open * radius * rz / r * Math.sin(a)];
  });
  for (let k = 0; k < rows; k++) {
    const ring = (n: number): number => r - (r - innermost) * n / rows;
    const outer = ring(k), inner = ring(k + 1);
    const yy = top - (top - y) * k / rows;
    const o = half(outer, yy), n = half(inner, yy);
    for (let i = 0; i < steps; i++) {
      const [o0, o1, n0, n1] = [o[i], o[i + 1], n[i], n[i + 1]];
      if (o0 && o1 && n0 && n1) m.face([o0, o1, n1, n0], seats, k % 2 ? .86 : 1);
    }
    // The riser down to the next row.
    const drop = top - (top - y) * (k + 1) / rows;
    for (let i = 0; i < steps; i++) {
      const [a, b] = [n[i], n[i + 1]];
      if (a && b) m.face([a, b, [b[0], drop, b[2]], [a[0], drop, a[2]]], seats, .7);
    }
  }
}
