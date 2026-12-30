// The outside wall of the Colosseum: three storeys of eighty deep arches between half columns (Tuscan, Ionic, Corinthian),
// the closed top storey with its windows and round shields, the stones that carry the masts, and the steps round the foot.
// Heights and widths follow Duc's elevation, checked on a photo of the standing north side.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { CLEAR } from "./colosseum-place.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { drawChariot } from "./colosseum-chariot.ts";
import { BAYS, GATE, STOREYS, TOP, type ColosseumSite, type Storey } from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

/** Travertine kept in repair: the ashlar, dressed mouldings, and the stone in the shade of the passages. */
export const TRAVERTINE = ancientPaint("limestone", "#d3c3ab"), DRESSED = ancientPaint("limestone", "#e0d1ba"), SHADED = ancientPaint("limestone", "#b8a791");
const PAVED = ancientPaint("limestone", "#c4b9a9"), PLASTER = ancientPaint("plaster", "#d2c7b7"), DARK = "#2b241d", GILT = ancientPaint("plaster", "#bf9340"), MARBLE = ancientPaint("whiteMarble", "#e0d9cc"), PORPHYRY = ancientPaint("plaster", "#743c38");
/** Thickness of the wall, and where the next wall stands behind the passage. */
export const WALL = 2.7, PASSAGE = 8.5;
/** The paving round the building, and the stones that end it, metres from the wall. */
export const PAVING = 17.5;
const ARCH_STEPS = 8;
/** Where a mast stands before the wall, in bays from the middle of one, and how far out. */
export const MAST_PLACES = [-1 / 3, 0, 1 / 3] as const, MAST_OUT = .62, MAST_STONE = 43.2;

/** Draws on one flat bay of the wall: `s` runs along it from -1 to 1 (its edges), `out` is metres before the wall. */
interface Bay { readonly light: number; readonly half: number; at(s: number, out: number, h: number): Point3 }

function bayOf(site: ColosseumSite, i: number): Bay {
  const [nx, nz] = site.outward(i), corners = new Map<number, readonly [Point3, Point3]>();
  const a = site.at(i - .5, 0, 0), b = site.at(i + .5, 0, 0);
  return {
    light: facing([nx, nz]), half: Math.hypot(b[0] - a[0], b[2] - a[2]) * CITY_UNIT / 2,
    at(s, out, h) {
      let ends = corners.get(out);
      if (!ends) corners.set(out, ends = [site.at(i - .5, -out, 0), site.at(i + .5, -out, 0)]);
      const [p, q] = ends, t = (s + 1) / 2;
      return [p[0] + (q[0] - p[0]) * t, site.y0 + h / CITY_UNIT, p[2] + (q[2] - p[2]) * t];
    },
  };
}

/** Rain darkens the stone just under a cornice and dust its foot: the light at a height of a storey. */
const worn = (h: number, from: number, top: number): number => 1 - .3 * Math.max(0, 1 - (top - h) / 1.8) - (from === 0 ? .3 * Math.max(0, 1 - h / 1.8) : .1 * Math.max(0, 1 - (h - from) / .9));

/** Rain that runs off a cornice leaves dark lines on the wall below it, which fade out downwards. */
function drawStreaks(m: CitySolids, bay: Bay, i: number, top: number, long: number): void {
  for (let j = 0; j < 5; j++) {
    const n = (i * 31 + j * 47 + Math.round(top) * 13) % 97 / 97, side = (j + i) % 2 ? 1 : -1, s = side * (.62 + .3 * n), w = (.08 + .18 * n) / bay.half, low = top - long * (.45 + .55 * ((n * 7) % 1));
    m.face([bay.at(s - w * .5, .035, low), bay.at(s + w * .5, .035, low), bay.at(s + w, .035, top), bay.at(s - w, .035, top)], TRAVERTINE, bay.light, [1, 1, .56, .56]);
  }
}

export function drawColosseumOutside(m: CitySolids, site: ColosseumSite): void {
  for (let i = 0; i < BAYS; i++) {
    const bay = bayOf(site, i), tone = 1 + ((i * 7) % 5 - 2) * .012;
    for (const storey of STOREYS) {
      drawArch(m, bay, storey, tone);
      drawColumn(m, site, i, bay, storey);
      drawPassage(m, bay, storey, i);
      drawStreaks(m, bay, i, storey.top - (storey.order === "tuscan" ? 2.3 : 2.1), 5);
      moulding(m, site, i, bay.light, storey.top, storey.order === "tuscan" ? 2.3 : 2.1);
    }
    drawTopStorey(m, site, i, bay, tone);
    drawStreaks(m, bay, i, 46.6, 7);
    drawFoot(m, site, i, bay.light);
    if (site.free(i, -PAVING)) drawStone(m, site, i);
  }
  drawGates(m, site);
}

// The wall round one arch, the stone inside it, its moulded rim and the blocks it springs from.
function drawArch(m: CitySolids, bay: Bay, t: Storey, tone: number): void {
  const { from, sill, crown, half } = t, w = half / bay.half, spring = crown - half, top = t.top - 1, light = bay.light * tone;
  const wall = (s0: number, s1: number, h0: number, h1: number): void => {
    const lo = worn(h0, from, t.top), hi = worn(h1, from, t.top);
    m.face([bay.at(s0, 0, h0), bay.at(s1, 0, h0), bay.at(s1, 0, h1), bay.at(s0, 0, h1)], TRAVERTINE, light, [lo, lo, hi, hi]);
  };
  for (const side of [-1, 1]) {
    wall(side, side * w, from, from + 1.6);
    wall(side, side * w, from + 1.6, top);
    // The block the arch springs from, and the side of the opening.
    m.face([bay.at(side * w * .98, .1, spring - .5), bay.at(side * w * 1.22, .1, spring - .5), bay.at(side * w * 1.22, .1, spring), bay.at(side * w * .98, .1, spring)], DRESSED, light);
    m.face([bay.at(side * w, 0, sill), bay.at(side * w, -WALL, sill), bay.at(side * w, -WALL, spring), bay.at(side * w, 0, spring)], TRAVERTINE, light * .86, [.86, .6, .66, .95]);
  }
  if (sill > from) wall(-w, w, from, sill);
  if (sill > from) m.face([bay.at(-w, 0, sill), bay.at(w, 0, sill), bay.at(w, -WALL, sill), bay.at(-w, -WALL, sill)], DRESSED, .92);
  const rim = half + .5, wr = rim / bay.half;
  for (let j = 0; j < ARCH_STEPS; j++) {
    const p = Math.PI * (1 - j / ARCH_STEPS), q = Math.PI * (1 - (j + 1) / ARCH_STEPS);
    const s0 = w * Math.cos(p), s1 = w * Math.cos(q), h0 = spring + half * Math.sin(p), h1 = spring + half * Math.sin(q);
    m.face([bay.at(s0, 0, h0), bay.at(s1, 0, h1), bay.at(s1, 0, top), bay.at(s0, 0, top)], TRAVERTINE, light, [1, 1, .74, .74]);
    m.face([bay.at(s0, 0, h0), bay.at(s0, -WALL, h0), bay.at(s1, -WALL, h1), bay.at(s1, 0, h1)], TRAVERTINE, light * .8, [.86, .55, .55, .86]);
    m.face([bay.at(s0, .09, h0), bay.at(s1, .09, h1), bay.at(wr * Math.cos(q), .09, spring + rim * Math.sin(q)), bay.at(wr * Math.cos(p), .09, spring + rim * Math.sin(p))], DRESSED, light * 1.02);
  }
}

// A half column on the pillar at the start of a bay, with its base (on a pedestal above the ground floor) and its capital.
function drawColumn(m: CitySolids, site: ColosseumSite, i: number, bay: Bay, t: Storey): void {
  const k = i - .5, wide = .5 / (bay.half * 2), [lo, hi] = t.column, r = t.order === "tuscan" ? .52 : .46, cap = t.order === "corinthian" ? 1.05 : .55;
  const block = (h0: number, h1: number, half0: number, half1: number, out0: number, out1: number, paint: Material): void => {
    const p = (side: number, half: number, out: number, h: number): Point3 => site.at(k + side * half * 2 * wide, -out, h);
    m.face([p(-1, half0, out0, h0), p(1, half0, out0, h0), p(1, half1, out1, h1), p(-1, half1, out1, h1)], paint, bay.light);
    for (const side of [-1, 1]) m.face([p(side, half0, 0, h0), p(side, half0, out0, h0), p(side, half1, out1, h1), p(side, half1, 0, h1)], paint, bay.light * .9);
    if (out1 > out0) m.face([p(-1, half0, out0, h0), p(1, half0, out0, h0), p(1, half0, 0, h0), p(-1, half0, 0, h0)], paint, .6);
    else m.face([p(-1, half1, out1, h1), p(1, half1, out1, h1), p(1, half1, 0, h1), p(-1, half1, 0, h1)], paint, .96);
  };
  if (lo > t.from) block(t.from, lo, .78, .78, .62, .62, TRAVERTINE);
  block(lo, lo + .42, .74, .66, .66, .6, DRESSED);
  const from = lo + .42, to = hi - cap;
  for (let j = 0; j < 4; j++) {
    const a = Math.PI * j / 4, b = Math.PI * (j + 1) / 4, thin = r * .88, x = (q: number, radius: number): number => k - Math.cos(q) * radius * 2 * wide;
    const shade = [.68, 1, 1.06, .74][j]!;
    m.face([site.at(x(a, r), -r * Math.sin(a), from), site.at(x(b, r), -r * Math.sin(b), from), site.at(x(b, thin), -thin * Math.sin(b), to), site.at(x(a, thin), -thin * Math.sin(a), to)],
      DRESSED, bay.light * shade, t.from === 0 ? [.84, .84, 1, 1] : undefined);
  }
  block(to, hi, r * .94, t.order === "corinthian" ? .78 : .82, r * .94, t.order === "corinthian" ? .72 : .7, DRESSED);
}

// Beam, frieze and cornice, running round the whole building over the columns.
function moulding(m: CitySolids, site: ColosseumSite, i: number, light: number, top: number, high: number, reach = 1.05): void {
  const ring = (h0: number, out0: number, h1: number, out1: number, shade: number): void =>
    m.face([site.at(i - .5, -out0, h0), site.at(i + .5, -out0, h0), site.at(i + .5, -out1, h1), site.at(i - .5, -out1, h1)], DRESSED, shade);
  const beam = top - high;
  ring(beam, 0, beam, .56, .58);
  ring(beam, .56, beam + high * .62, .6, light * .97);
  ring(beam + high * .62, .6, beam + high * .72, reach, .62);
  ring(beam + high * .72, reach, top - .08, reach + .08, light * 1.04);
  ring(top - .08, reach + .08, top + .12, 0, 1);
}

// The vaulted passage behind the arches: floor, vault, and the next wall with its own dark arches.
function drawPassage(m: CitySolids, bay: Bay, t: Storey, i: number): void {
  const { floor } = t, spring = t.crown + .05, high = t.crown + 1.5, back = -PASSAGE, mid = -(WALL + PASSAGE) / 2;
  const across = (out0: number, h0: number, out1: number, h1: number, paint: Material, light: number): void =>
    m.face([bay.at(-1, out0, h0), bay.at(1, out0, h0), bay.at(1, out1, h1), bay.at(-1, out1, h1)], paint, light);
  across(-WALL * (floor ? 1 : 0), floor, back, floor, SHADED, .8);
  across(-WALL, spring, mid + 1.4, high, PLASTER, .5);
  across(mid + 1.4, high, mid - 1.4, high, PLASTER, .46);
  across(mid - 1.4, high, back, spring, PLASTER, .54);
  across(back, floor, back, spring, SHADED, .62);
  // On the ground every bay leads on; higher up the stairs come out in every second one.
  if (floor && i % 2) return;
  const half = 1.75, w = half / bay.half, top = Math.min(spring - .3, floor + 5.6) - half, rim: Point3[] = [bay.at(-w, back + CLEAR, floor), bay.at(w, back + CLEAR, floor)];
  for (let j = 0; j <= 6; j++) rim.push(bay.at(w * Math.cos(Math.PI * j / 6), back + CLEAR, top + half * Math.sin(Math.PI * j / 6)));
  m.face(rim, DARK, 1);
}

// The top storey: flat pilasters, a large window in every second bay, in the others a round shield over a small window,
// three stones for the masts, and the great cornice with the holes the masts pass through.
function drawTopStorey(m: CitySolids, site: ColosseumSite, i: number, bay: Bay, tone: number): void {
  const from = 34.5, top = TOP - 1.9, light = bay.light * tone, open = i % 2 === 0;
  const [half, lo, hi] = open ? [1.05, 39.6, 42.2] : [.65, 34.95, 36.05], w = half / bay.half, deep = -1.1;
  const wall = (s0: number, s1: number, h0: number, h1: number): void => {
    if (h1 > h0) m.face([bay.at(s0, 0, h0), bay.at(s1, 0, h0), bay.at(s1, 0, h1), bay.at(s0, 0, h1)], TRAVERTINE, light, [h0, h0, h1, h1].map((h) => worn(h, from, TOP)));
  };
  wall(-1, 1, from, lo); wall(-1, -w, lo, hi); wall(w, 1, lo, hi); wall(-1, 1, hi, 44); wall(-1, 1, 44, top);
  for (const side of [-1, 1]) m.face([bay.at(side * w, 0, lo), bay.at(side * w, deep, lo), bay.at(side * w, deep, hi), bay.at(side * w, 0, hi)], TRAVERTINE, light * .7);
  m.face([bay.at(-w, 0, lo), bay.at(w, 0, lo), bay.at(w, deep, lo), bay.at(-w, deep, lo)], DRESSED, .85);
  m.face([bay.at(-w, 0, hi), bay.at(w, 0, hi), bay.at(w, deep, hi), bay.at(-w, deep, hi)], TRAVERTINE, .45);
  m.face([bay.at(-w, deep, lo), bay.at(w, deep, lo), bay.at(w, deep, hi), bay.at(-w, deep, hi)], DARK, 1);
  if (!open) drawShield(m, bay, 40.9);
  const strip = (s0: number, s1: number, out: number, h0: number, h1: number, paint: Material): void => {
    m.face([bay.at(s0, out, h0), bay.at(s1, out, h0), bay.at(s1, out, h1), bay.at(s0, out, h1)], paint, light);
  };
  const edge = .5 / bay.half;
  for (const side of [-1, 1]) {
    strip(side, side * (1 - edge), .24, 36.75, 45.4, DRESSED);
    strip(side, side * (1 - edge * 1.35), .4, 45.4, top, DRESSED);
    m.face([bay.at(side * (1 - edge), 0, 36.75), bay.at(side * (1 - edge), .24, 36.75), bay.at(side * (1 - edge), .24, 45.4), bay.at(side * (1 - edge), 0, 45.4)], DRESSED, light * .8);
  }
  strip(-1, 1, .16, 36.4, 36.75, DRESSED);
  for (const place of MAST_PLACES) {
    const s = place * 2, a = .34 / bay.half, h0 = MAST_STONE - 1.15, h1 = MAST_STONE, out = 1.05;
    m.face([bay.at(s - a, out, h1 - .5), bay.at(s + a, out, h1 - .5), bay.at(s + a, out, h1), bay.at(s - a, out, h1)], DRESSED, light);
    m.face([bay.at(s - a, 0, h0), bay.at(s + a, 0, h0), bay.at(s + a, out, h1 - .5), bay.at(s - a, out, h1 - .5)], DRESSED, light * .7);
    m.face([bay.at(s - a, 0, h1), bay.at(s + a, 0, h1), bay.at(s + a, out, h1), bay.at(s - a, out, h1)], DRESSED, .98);
    for (const side of [-1, 1]) m.face([bay.at(s + side * a, 0, h0), bay.at(s + side * a, out, h1 - .5), bay.at(s + side * a, out, h1), bay.at(s + side * a, 0, h1)], DRESSED, light * .84);
  }
  moulding(m, site, i, bay.light, TOP, 1.9, 1.2);
}

// A round shield of gilded bronze: a flat rim round a boss that swells from the wall.
function drawShield(m: CitySolids, bay: Bay, h: number): void {
  const p = (j: number, r: number, out: number): Point3 => bay.at(r / bay.half * Math.cos(j * Math.PI / 6), out, h + r * Math.sin(j * Math.PI / 6));
  for (let j = 0; j < 12; j++) {
    const up = .86 + .14 * Math.sin((j + .5) * Math.PI / 6);
    m.face([p(j, 1.35, .08), p(j + 1, 1.35, .08), p(j + 1, 1.12, .26), p(j, 1.12, .26)], GILT, bay.light * up);
    m.face([p(j, 1.12, .2), p(j + 1, 1.12, .2), p(j + 1, .5, .46), p(j, .5, .46)], GILT, bay.light * (up + .06));
    m.face([p(j, .5, .46), p(j + 1, .5, .46), bay.at(0, .56, h)], GILT, bay.light * 1.1);
  }
}

/** The steps and the paving alone, for the view that opens the building. */
export function drawColosseumFoot(m: CitySolids, site: ColosseumSite): void {
  for (let i = 0; i < BAYS; i++) { drawFoot(m, site, i, bayOf(site, i).light); if (site.free(i, -PAVING)) drawStone(m, site, i); }
}

// A walk of slabs before the arches, then steps down to the ground, as many as it lies lower there.
function drawFoot(m: CitySolids, site: ColosseumSite, i: number, light: number): void {
  const flat = (d0: number, d1: number, h: number): void =>
    m.face([site.at(i - .5, -d0, h), site.at(i + .5, -d0, h), site.at(i + .5, -d1, h), site.at(i - .5, -d1, h)], SHADED, 1);
  let out = 1.5, h = 0;
  flat(0, out, 0);
  for (let step = 0; step < 14; step++) {
    const low = Math.min(site.ground(i - .5, -out), site.ground(i + .5, -out));
    m.face([site.at(i - .5, -out, h - .3), site.at(i + .5, -out, h - .3), site.at(i + .5, -out, h), site.at(i - .5, -out, h)], SHADED, light * .82);
    h -= .3;
    if (low > h) break;
    flat(out, out + .42, h);
    out += .42;
  }
  // Slabs of travertine lie from there to the boundary stones, on the ground as it is.
  const RINGS = 6, PARTS = 4, ring = (k: number): number => out + (PAVING - out) * k / RINGS;
  // Over a bump of the ground they lie on its top; at a street or a building they dip under it.
  const lie = (bay: number, d: number): Point3 => site.at(bay, -d, site.free(bay, -d)
    ? Math.max(...[-.12, 0, .12].flatMap((x) => [-1.2, 0, 1.2].map((y) => site.ground(bay + x, -d - y)))) + .1 : site.ground(bay, -d) - .4);
  for (let k = 0; k < RINGS; k++) for (let j = 0; j < PARTS; j++) {
    const from = i - .5 + j / PARTS, to = from + 1 / PARTS;
    m.face([lie(from, ring(k)), lie(to, ring(k)), lie(to, ring(k + 1)), lie(from, ring(k + 1))], PAVED, .97 + ((i * 5 + (k >> 1) * 3) % 4) * .012);
  }
}

// A boundary stone in every bay at the edge of the paving, as five still stand on the east side: a round-headed post.
function drawStone(m: CitySolids, site: ColosseumSite, i: number): void {
  const [x, y, z] = site.at(i, -PAVING, site.ground(i, -PAVING)), [nx, nz] = site.outward(i), u = CITY_UNIT, yaw = Math.atan2(nz, nx);
  m.box(x, y - .2 / u, z, .36 / u, 1.75 / u, .62 / u, DRESSED, yaw);
  m.box(x, y + 1.55 / u, z, .34 / u, .2 / u, .4 / u, DRESSED, yaw);
}

// The four gates on the axes. Those of the emperor and of the giver of the games have a porch of two columns with a bronze
// chariot on it, all of marble like the walls behind; those of the parade and of the dead have a frame of marble.
function drawGates(m: CitySolids, site: ColosseumSite): void {
  for (const gate of Object.values(GATE)) {
    const [nx, nz] = site.outward(gate), light = facing([nx, nz]), porch = gate === GATE.emperor || gate === GATE.giver;
    const put = (s: number, out: number, h: number): Point3 => {
      const [x, y, z] = site.at(gate, 0, h);
      return [x + (nx * out - nz * s) / CITY_UNIT, y, z + (nz * out + nx * s) / CITY_UNIT];
    };
    const block = (s0: number, s1: number, o0: number, o1: number, h0: number, h1: number, paint: Material): void => {
      m.face([put(s0, o1, h0), put(s1, o1, h0), put(s1, o1, h1), put(s0, o1, h1)], paint, light);
      for (const s of [s0, s1]) m.face([put(s, o0, h0), put(s, o1, h0), put(s, o1, h1), put(s, o0, h1)], paint, light * .88);
      m.face([put(s0, o0, h1), put(s1, o0, h1), put(s1, o1, h1), put(s0, o1, h1)], paint, 1);
      m.face([put(s0, o0, h0), put(s1, o0, h0), put(s1, o1, h0), put(s0, o1, h0)], paint, .6);
    };
    if (!porch) {
      for (const side of [-1, 1]) block(side * 2.15, side * 2.85, 0, .8, 0, 7.6, MARBLE);
      block(-3.2, 3.2, 0, 1.1, 7.6, 8.5, MARBLE);
      continue;
    }
    for (const side of [-1, 1]) {
      const c = side * 2.75;
      block(c - .7, c + .7, 1.6, 3, 0, .7, MARBLE);
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI / 4, b = a + Math.PI / 4, q = (t: number, r: number, h: number): Point3 => put(c + r * Math.cos(t), 2.3 + r * Math.sin(t), h);
        m.face([q(a, .5, .7), q(b, .5, .7), q(b, .43, 7), q(a, .43, 7)], PORPHYRY, light * (.84 + .16 * Math.max(0, Math.sin(a + .4))));
      }
      block(c - .72, c + .72, 1.55, 3.05, 7, 7.9, MARBLE);
    }
    block(-3.7, 3.7, 0, 3.3, 7.9, 9.2, MARBLE);
    // The sides of the arch and of the passage behind it are lined with marble.
    for (const side of [-1, 1]) m.face([put(side * 2.04, .05, 0), put(side * 2.04, -PASSAGE, 0), put(side * 2.04, -PASSAGE, 4.9), put(side * 2.04, .05, 4.9)], MARBLE, light * .8, [.9, .55, .6, 1]);
    block(-2.6, 2.6, .2, 3.2, 9.2, 10, MARBLE);
    const [x, y, z] = put(0, 1.9, 10);
    drawChariot(m, [x, z], y, [nx, nz]);
  }
}
