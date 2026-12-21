// Shared Classical Greek architectural solids for Athens bespoke landmarks (no three.js, no DOM):
// Doric and Ionic columns, outward-stepping 3-step crepidoma with terrain stereobate skirt,
// polychrome triglyph-metope entablatures, pedimented roofs with eave overhang, raking cornices,
// recessed polychrome tympanum and tiled roof ribbing, and Attic limestone rock strata.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { orientedBox } from "../../../shared/layout/index.ts";
import { band, cap, edgesOf, facing, lathe, onEdge, prism } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const m2u = (metres: number): number => metres / CITY_UNIT;

export interface RingFrame {
  cx: number; cz: number; u: Point2; v: Point2; len: number; wid: number; yaw: number;
}

/** Oriented frame of a footprint: centre (cx, cz), long axis u, short axis v, full length L and width W. */
export function frameOf(ring: readonly Point2[]): RingFrame {
  const { u, v, lo, hi } = orientedBox(ring);
  const mu = (lo[0] + hi[0]) / 2, mv = (lo[1] + hi[1]) / 2;
  return {
    cx: u[0] * mu + v[0] * mv, cz: u[1] * mu + v[1] * mv,
    u, v, len: hi[0] - lo[0], wid: hi[1] - lo[1], yaw: Math.atan2(u[1], u[0]),
  };
}

/** Projects local (s along u, t along v) into world Point2 relative to frame centre. */
export const local2 = (f: { cx: number; cz: number; u: Point2; v: Point2 }, s: number, t: number): Point2 =>
  [f.cx + f.u[0] * s + f.v[0] * t, f.cz + f.u[1] * s + f.v[1] * t];

/** Counter-clockwise rectangle in frame coordinates. */
export const localRect = (f: { cx: number; cz: number; u: Point2; v: Point2 }, s0: number, s1: number, t0: number, t1: number): Point2[] =>
  [local2(f, s0, t0), local2(f, s1, t0), local2(f, s1, t1), local2(f, s0, t1)];

/** Scales a polygon inward or outward around its centroid. */
export function scaleRing(ring: readonly Point2[], factor: number): Point2[] {
  let cx = 0, cz = 0;
  for (const [x, z] of ring) [cx, cz] = [cx + x / ring.length, cz + z / ring.length];
  return ring.map(([x, z]) => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

/** Expands a rectangular or convex ring outward by `extra` scene units along both frame axes. */
export function expandRing(ring: readonly Point2[], extra: number): Point2[] {
  if (Math.abs(extra) < 1e-6) return [...ring];
  const f = frameOf(ring);
  if (ring.length === 4) {
    return localRect(f, -f.len / 2 - extra, f.len / 2 + extra, -f.wid / 2 - extra, f.wid / 2 + extra);
  }
  const scale = 1 + (2 * extra) / Math.max(1, Math.min(f.len, f.wid));
  return scaleRing(ring, scale);
}

/** World-space ground Y at (x, z) on a real-city map (GROUND_Y + optional DEM terrain offset). */
export const groundYAt = (map: CityMap, x: number, z: number): number => GROUND_Y + map.groundOffset(x, z);

/** Terrain-aware base elevation (`baseY`) and downhill foundation skirt floor (`skirtY`) for a landmark. */
export function landmarkElevation(map: CityMap, b: MapBuilding): { baseY: number; skirtY: number; maxY: number } {
  const outer = b.rings[0] ?? [];
  const centre = map.groundOffset(b.centre[0], b.centre[1]);
  let min = centre, max = centre;
  for (const [x, z] of outer) {
    const h = map.groundOffset(x, z);
    if (h < min) min = h;
    if (h > max) max = h;
  }
  const baseY = GROUND_Y + centre;
  const skirtY = GROUND_Y + min - (map.hasTerrain ? m2u(0.45) : 0);
  return { baseY, skirtY, maxY: GROUND_Y + max };
}

/** Returns +1 or -1 along frame short axis `v` pointing toward world target (tx, tz). */
export function towardsV(f: { cx: number; cz: number; v: Point2 }, tx: number, tz: number): 1 | -1 {
  return (tx - f.cx) * f.v[0] + (tz - f.cz) * f.v[1] >= 0 ? 1 : -1;
}

/** Tapered Doric column with subtle entasis swell, necking ring, flared echinus capital and square abacus. */
export function doricColumn(
  m: CitySolids, x: number, y: number, z: number, r: number, h: number,
  color: Material = ATHENS_LOOK.marble, sides = 8,
): void {
  const capH = Math.min(r * 1.18, h * 0.12), shaftH = h - capH;
  lathe(m, x, z, [
    [r, y],
    [r * 0.94, y + shaftH * 0.36],
    [r * 0.79, y + shaftH * 0.94],
    [r * 0.76, y + shaftH],
    [r * 1.1, y + shaftH + capH * 0.54],
  ], sides, color);
  const ab = r * 2.22;
  m.box(x, y + shaftH + capH * 0.54, z, ab, capH * 0.46, ab, color);
}

/** Slender Ionic column with Attic moulded base (double torus), tapered shaft and volute bolster capital. */
export function ionicColumn(
  m: CitySolids, x: number, y: number, z: number, r: number, h: number,
  color: Material = ATHENS_LOOK.marble, sides = 8,
): void {
  const baseH = Math.min(r * 0.95, h * 0.085), capH = Math.min(r * 1.15, h * 0.1);
  lathe(m, x, z, [
    [r * 1.32, y],
    [r * 1.1, y + baseH * 0.48],
    [r * 1.2, y + baseH * 0.85],
    [r * 0.92, y + baseH],
    [r * 0.8, y + h - capH],
    [r * 0.96, y + h - capH * 0.65],
  ], sides, color);
  m.box(x, y + h - capH * 0.72, z, r * 2.65, capH * 0.46, r * 1.65, color);
  m.box(x, y + h - capH * 0.28, z, r * 2.15, capH * 0.28, r * 2.15, color);
}

/** Evenly spaced row of Doric or Ionic columns between world points a and b. */
export function colonnadeRow(
  m: CitySolids, a: Point2, b: Point2, count: number, y: number, h: number, r: number,
  style: "doric" | "ionic" = "doric", color: Material = ATHENS_LOOK.marble, sides = 8,
): void {
  const n = Math.max(2, count);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    if (style === "doric") doricColumn(m, x, y, z, r, h, color, sides);
    else ionicColumn(m, x, y, z, r, h, color, sides);
  }
}

/**
 * Stepped Classical Greek crepidoma projecting OUTWARD past `stylobateRing` (so the top stylobate
 * step matches the exact measured footprint and columns sit squarely on it). Adds an ashlar
 * stereobate foundation skirt down to `skirtY` when standing on sloped terrain.
 */
export function crepidoma(
  m: CitySolids, stylobateRing: readonly Point2[], y0: number, totalH: number, steps = 3,
  color: Material = ATHENS_LOOK.marbleShade, tread = m2u(0.68), skirtY?: number, bottomStepColor?: Material,
): number {
  const sh = totalH / steps;
  const bottomRing = expandRing(stylobateRing, (steps - 1) * tread);
  if (skirtY !== undefined && skirtY < y0 - 0.02) {
    prism(m, expandRing(bottomRing, m2u(0.22)), skirtY, y0, ATHENS_LOOK.limestone, ATHENS_LOOK.limestone);
  }
  for (let i = 0; i < steps; i++) {
    const extra = (steps - 1 - i) * tread;
    const stepRing = extra > 0 ? expandRing(stylobateRing, extra) : stylobateRing;
    const stepCol = i === 0 && bottomStepColor ? bottomStepColor : color;
    prism(m, stepRing, y0 + i * sh, y0 + (i + 1) * sh, stepCol, i === steps - 1 ? ATHENS_LOOK.marble : stepCol);
  }
  return y0 + totalH;
}

/** Classical Doric entablature: architrave with taenia, polychrome blue-triglyph & sculpted-metope frieze, and overhanging geison. */
export function doricEntablature(
  m: CitySolids, ring: readonly Point2[], y0: number, totalH: number, sculptedMetopes = false,
): number {
  const L = ATHENS_LOOK;
  const archH = totalH * 0.37, friezeH = totalH * 0.41;
  prism(m, ring, y0, y0 + archH, L.marble, L.marble);
  prism(m, ring, y0 + archH, y0 + archH + friezeH, L.marbleShade, L.marbleShade);
  for (const e of edgesOf(ring, 0.3)) {
    const yaw = Math.atan2(e.u[1], e.u[0]);
    band(m, e, y0 + archH - 0.04, 0.07, 0.06, L.redFrieze);
    const count = Math.max(2, Math.round(e.length / m2u(2.15)));
    const step = e.length / count;
    for (let i = 0; i < count; i++) {
      const at = (i + 0.5) * step;
      const [tx, tz] = onEdge(e, at, 0.035);
      m.box(tx, y0 + archH + 0.02, tz, Math.min(m2u(0.65), step * 0.36), friezeH - 0.04, 0.08, L.blueTriglyph, yaw);
      if (i + 1 < count) {
        const [mx, mz] = onEdge(e, at + step * 0.5, 0.02);
        m.box(mx, y0 + archH + 0.05, mz, step * 0.5, friezeH - 0.1, 0.04, L.redFrieze, yaw);
        if (sculptedMetopes) {
          const [rx, rz] = onEdge(e, at + step * 0.5, 0.055);
          m.box(rx, y0 + archH + friezeH * 0.18, rz, step * 0.24, friezeH * 0.62, 0.05, L.marbleWarm, yaw);
        }
      }
    }
  }
  const geisonRing = expandRing(ring, m2u(0.52));
  prism(m, geisonRing, y0 + archH + friezeH, y0 + totalH, L.marble, L.marble);
  return y0 + totalH;
}

/** Classical Ionic entablature: stepped architrave, continuous sculpted frieze (e.g. Eleusinian or blue ground), and projecting cornice. */
export function ionicEntablature(
  m: CitySolids, ring: readonly Point2[], y0: number, totalH: number,
  friezeBg: Material = ATHENS_LOOK.eleusinian, reliefFigures = true,
): number {
  const L = ATHENS_LOOK;
  const archH = totalH * 0.36, friezeH = totalH * 0.4;
  prism(m, ring, y0, y0 + archH * 0.5, L.marbleShade, L.marble);
  prism(m, expandRing(ring, m2u(0.06)), y0 + archH * 0.5, y0 + archH, L.marble, L.marble);
  prism(m, ring, y0 + archH, y0 + archH + friezeH, friezeBg, friezeBg);
  if (reliefFigures) {
    for (const e of edgesOf(ring, 0.3)) {
      const yaw = Math.atan2(e.u[1], e.u[0]);
      const count = Math.max(2, Math.round(e.length / m2u(1.45)));
      const step = e.length / count;
      for (let i = 0; i < count; i++) {
        const [rx, rz] = onEdge(e, (i + 0.5) * step, 0.035);
        m.box(rx, y0 + archH + friezeH * 0.14, rz, Math.min(m2u(0.42), step * 0.36), friezeH * 0.72, 0.05, L.marbleWarm, yaw);
      }
    }
  }
  prism(m, expandRing(ring, m2u(0.36)), y0 + archH + friezeH, y0 + totalH, L.marble, L.marble);
  return y0 + totalH;
}

export interface PedimentOptions {
  acroteria?: boolean;
  sculptures?: boolean;
  tympanumColor?: Material;
  ribColor?: Material;
  eaveOverhang?: number;
  gableOverhang?: number;
}

/**
 * Low-pitched Classical Greek pedimented temple roof with:
 * - projecting horizontal geison and eave overhang along flanks and gables,
 * - recessed polychrome tympanum with optional stepped marble pediment sculptures,
 * - overhanging raking cornices (raking geison + sima),
 * - raised cover-tile roof ribbing (kalypteres) and ridge spine,
 * - optional gilded apex and corner acroteria.
 */
export function pedimentRoof(
  m: CitySolids, ring: readonly Point2[], eave: number, rise: number, roofColor: Material,
  gableColor: Material = ATHENS_LOOK.marble, acroteriaOrOpts: boolean | PedimentOptions = true,
): number {
  const opts: PedimentOptions = typeof acroteriaOrOpts === "boolean" ? { acroteria: acroteriaOrOpts } : acroteriaOrOpts;
  const L = ATHENS_LOOK, f = frameOf(ring);
  const acroteria = opts.acroteria ?? true;
  const sculptures = opts.sculptures ?? acroteria;
  const tympColor = opts.tympanumColor ?? (roofColor === L.marbleTile ? L.tympanumBlue : L.redFrieze);
  const ribColor = opts.ribColor ?? (roofColor === L.marbleTile ? L.marbleTileRib : L.terracottaRib);
  const eaveOver = opts.eaveOverhang ?? Math.min(m2u(0.75), f.wid * 0.06);
  const gableOver = opts.gableOverhang ?? Math.min(m2u(0.6), f.len * 0.04);
  const recess = Math.min(m2u(0.7), f.len * 0.045);
  const hs = f.len / 2 + gableOver, ht = f.wid / 2 + eaveOver;
  const rakingH = Math.min(m2u(0.38), rise * 0.16);
  const p3 = (s: number, t: number, y: number): Point3 => {
    const [x, z] = local2(f, s, t);
    return [x, y, z];
  };

  // 1. Two main roof slopes with eave overhang + ridge spine + raised cover-tile ribbing (kalypteres).
  const slopeLen = Math.hypot(ht, rise);
  const nScale = slopeLen || 1;
  for (const side of [-1, 1] as const) {
    const light = facing([f.v[0] * side * (rise / nScale), f.v[1] * side * (rise / nScale)]);
    m.face([p3(-hs, side * ht, eave), p3(hs, side * ht, eave), p3(hs, 0, eave + rise), p3(-hs, 0, eave + rise)], roofColor, 0.88 + 0.12 * light);
    // Lateral sima / eave fascia lip.
    m.face([p3(-hs, side * ht, eave - m2u(0.24)), p3(hs, side * ht, eave - m2u(0.24)), p3(hs, side * ht, eave + m2u(0.12)), p3(-hs, side * ht, eave + m2u(0.12))], gableColor, light);
  }
  // Raised kalypteres cover-tile ribs running ridge-to-eave along both slopes + eave antefixes.
  const ribCount = Math.min(26, Math.max(6, Math.round((hs * 2) / m2u(2.4))));
  const ribW = Math.min(m2u(0.24), (hs * 2) / (ribCount * 3.8));
  const ribLift = m2u(0.14);
  const antH = Math.min(m2u(0.42), rise * 0.14);
  for (let i = 1; i < ribCount; i++) {
    const s = -hs + (i / ribCount) * (hs * 2);
    for (const side of [-1, 1] as const) {
      const a0 = p3(s - ribW, side * ht, eave + ribLift), b0 = p3(s + ribW, side * ht, eave + ribLift);
      const b1 = p3(s + ribW, 0, eave + rise + ribLift), a1 = p3(s - ribW, 0, eave + rise + ribLift);
      m.face([a0, b0, b1, a1], ribColor, side > 0 ? 0.96 : 0.84);
      if (i % 2 === 1 && rise >= m2u(1.4)) {
        const [ex, ez] = local2(f, s, side * (ht - m2u(0.08)));
        m.box(ex, eave + m2u(0.06), ez, ribW * 1.9, antH, m2u(0.14), gableColor, f.yaw);
      }
    }
  }
  // Raised ridge-tile spine (kalypter hegemon).
  m.box(f.cx, eave + rise - m2u(0.05), f.cz, hs * 2, m2u(0.32), m2u(0.45), ribColor, f.yaw);

  // 2. Both gable ends: recessed polychrome tympanum, stepped pediment sculptures & overhanging raking cornices.
  for (const sign of [-1, 1] as const) {
    const outerS = sign * hs;
    const tympS = sign * (f.len / 2 - recess);
    const tympHt = Math.max(f.wid * 0.34, f.wid / 2 - m2u(0.55));
    const tympApexY = eave + Math.max(0.2, rise - rakingH * 1.15);
    const light = facing([f.u[0] * sign, f.u[1] * sign]);

    // Solid gable backing behind recessed tympanum so no gaps show from oblique angles.
    m.face([p3(tympS, -f.wid / 2, eave), p3(tympS, f.wid / 2, eave), p3(tympS, 0, eave + rise)], gableColor, light * 0.92);
    // Horizontal geison shelf floor under the recessed pediment.
    m.face([p3(outerS, -ht, eave), p3(outerS, ht, eave), p3(tympS, f.wid / 2, eave), p3(tympS, -f.wid / 2, eave)], gableColor, 0.95);
    // Deeply recessed polychrome tympanum triangle.
    const insetFaceS = tympS + sign * 0.03;
    m.face([p3(insetFaceS, -tympHt, eave + 0.04), p3(insetFaceS, tympHt, eave + 0.04), p3(insetFaceS, 0, tympApexY)], tympColor, light * 0.82);

    // Stepped Pentelic marble pediment sculpture group (central deities, flanking chariots, reclining corner figures).
    if (sculptures && rise >= m2u(1.4)) {
      const figS = tympS + sign * Math.min(m2u(0.3), recess * 0.5);
      const figD = Math.min(m2u(0.44), recess * 0.56);
      const figures: readonly (readonly [number, number, number])[] = [
        [-0.07, 0.72, 0.09], [0.07, 0.72, 0.09], [-0.24, 0.56, 0.1], [0.24, 0.56, 0.1],
        [-0.44, 0.38, 0.11], [0.44, 0.38, 0.11], [-0.66, 0.2, 0.12], [0.66, 0.2, 0.12],
      ];
      for (const [tFrac, hFrac, wFrac] of figures) {
        const [fx, fz] = local2(f, figS, tFrac * tympHt);
        m.box(fx, eave + 0.05, fz, figD, (tympApexY - eave) * hFrac, tympHt * wFrac, L.marbleWarm, f.yaw);
      }
    }

    // Overhanging raking cornices (geison + sima) framing both slopes of the pediment.
    for (const side of [-1, 1] as const) {
      const eaveOut = p3(outerS, side * ht, eave), apexOut = p3(outerS, 0, eave + rise);
      const eaveIn = p3(tympS, side * ht, eave), apexIn = p3(tympS, 0, eave + rise);
      const eaveTop = p3(outerS, side * ht, eave + rakingH), apexTop = p3(outerS, 0, eave + rise + rakingH);
      const eaveInTop = p3(tympS, side * ht, eave + rakingH), apexInTop = p3(tympS, 0, eave + rise + rakingH);
      // Front raking cornice face, shaded soffit underside, and top bevel.
      m.face([eaveOut, apexOut, apexTop, eaveTop], gableColor, light);
      m.face([eaveIn, eaveOut, apexOut, apexIn], L.marbleShade, 0.62);
      m.face([eaveTop, apexTop, apexInTop, eaveInTop], L.marble, 0.98);
    }

    if (acroteria) {
      const apexH = Math.min(m2u(1.65), rise * 0.48);
      const [ax, az] = local2(f, outerS - sign * m2u(0.15), 0);
      m.box(ax, eave + rise + rakingH, az, m2u(0.55), apexH * 0.28, m2u(0.72), L.marble, f.yaw);
      m.box(ax, eave + rise + rakingH + apexH * 0.28, az, m2u(0.32), apexH * 0.72, m2u(0.95), L.gold, f.yaw);
      for (const side of [-1, 1] as const) {
        const [cx, cz] = local2(f, outerS - sign * m2u(0.15), side * (ht - m2u(0.25)));
        m.box(cx, eave + rakingH, cz, m2u(0.42), apexH * 0.2, m2u(0.46), L.marble, f.yaw);
        m.box(cx, eave + rakingH + apexH * 0.2, cz, m2u(0.28), apexH * 0.42, m2u(0.54), L.gold, f.yaw);
      }
    }
  }
  return eave + rise + rakingH + (acroteria ? Math.min(m2u(1.5), rise * 0.45) : 0);
}

/** Layered Attic limestone rocky outcrop strata. */
export function rockMassif(
  m: CitySolids, ring: readonly Point2[], y0: number, topY: number, tiers: number,
  topColor: Material = ATHENS_LOOK.rockLight,
): number {
  const shades = [ATHENS_LOOK.rockDark, ATHENS_LOOK.rockMid, ATHENS_LOOK.rockLight, ATHENS_LOOK.limestone];
  const dh = (topY - y0) / tiers;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers, t1 = (i + 1) / tiers;
    const s0 = 1.0 - t0 * 0.22, s1 = 1.0 - t1 * 0.24;
    const low = scaleRing(ring, s0), high = scaleRing(ring, s1);
    const col = shades[Math.min(shades.length - 1, i)]!;
    const ya = y0 + i * dh, yb = y0 + (i + 1) * dh;
    for (let k = 0; k < low.length; k++) {
      const next = (k + 1) % low.length;
      const a = low[k]!, b = low[next]!, c = high[next]!, d = high[k]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      m.face([[a[0], ya, a[1]], [b[0], ya, b[1]], [c[0], yb, c[1]], [d[0], yb, d[1]]], col, facing([dz / len, -dx / len]));
    }
    if (i === tiers - 1) cap(m, high, yb, topColor, 0.96);
  }
  return topY;
}

/** Mediterranean olive tree inside a landmark precinct (gnarled trunk + multi-lobe tapered canopy). */
export function precinctOliveTree(m: CitySolids, x: number, y: number, z: number, scale = 1): void {
  const L = ATHENS_LOOK;
  lathe(m, x, z, [[0.18 * scale, y], [0.12 * scale, y + 0.65 * scale], [0.14 * scale, y + 1.05 * scale]], 6, L.timber);
  const lobes: readonly (readonly [number, number, number, number, string])[] = [
    [0, 0, 0.95, 1.02, L.olive],
    [0.42, 0.25, 0.72, 0.86, L.oliveLight],
    [-0.38, -0.22, 0.68, 0.82, L.oliveDark],
  ];
  for (const [dx, dz, rad, h, col] of lobes) {
    const cx = x + dx * scale, cz = z + dz * scale, y0 = y + (0.82 + (h - 0.82) * 0.4) * scale;
    lathe(m, cx, cz, [
      [rad * 0.45 * scale, y0],
      [rad * scale, y0 + 0.42 * h * scale],
      [rad * 0.78 * scale, y0 + 0.86 * h * scale],
      [0, y0 + 1.08 * h * scale],
    ], 7, col);
  }
}
