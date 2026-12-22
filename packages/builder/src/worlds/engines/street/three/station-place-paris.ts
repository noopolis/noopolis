// Part 4 station architecture for Paris Metro Line 6 Bir-Hakeim:
// dark asphalt platforms with pale limestone coping and ribbed tactile bands,
// white bevelled metro-tile outer walls, riveted steel arches, glass skylight
// roof with plank side eaves and yellow glass end gables, brand-free graphic
// posters and wrought-iron stairwell railings matched to real station photos.
import { cityMesh, drawSignLine } from "../../../shared/three/index.ts";
import { orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { ringCentre } from "../layout/city-map-plane.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";

const metres = (m: number): number => m / CITY_UNIT;
const glaze = (hex: string): Rgb => { const [r, g, b] = rgb(hex); return [r, -1 - g, b]; };

// Photo-measured Bir-Hakeim surface palette (warmed to counterbalance cool sky shadow).
const ASPHALT = rgb("#8c867b");
const ASPHALT_PATCH = rgb("#7e786e");
const ASPHALT_SEAM = rgb("#5e5a52");
const COPING = rgb("#f0ead8");
const COPING_SIDE = rgb("#9e9a90");
const TACTILE = rgb("#e6d9b4");
const TACTILE_RIB = rgb("#bfb28e");
const YELLOW_LINE = rgb("#d8b632");
const TILE_WALL = rgb("#e6e3da");
const TILE_GROUT = rgb("#b8b5ac");
const WALL_SKIRT = rgb("#464544");
const STEEL_WEB = rgb("#696660");
const STEEL_DARK = rgb("#42403d");
const STEEL_LIGHT = rgb("#86837c");
const PLANK_EAVES = rgb("#eae3d4");
const PLANK_SEAM = rgb("#b4ad9e");
const ROOF_GLASS = glaze("#f4f1ea");
const ROOF_GLASS_DIM = glaze("#dedad0");
const YELLOW_GABLE = glaze("#f2e47e");
const BALLAST = rgb("#696258");
const BALLAST_DARK = rgb("#524c44");
const SLEEPER = rgb("#423930");
const RAIL_STEEL = rgb("#adb2b6");
const RAIL_IRON = rgb("#282c32");
const LAMP_TUBE: Rgb = [0.98, 0.96, -3.86];
const POSTER_FRAME = rgb("#262a30");
const POSTER_MAT = rgb("#e4e6e8");
const POSTER_INK = rgb("#f4f5f6");

const POSTER_THEMES = [
  { bg: rgb("#8a3c28"), accent: rgb("#d4963c"), title: "EXPOSITION", sub: "ART MODERNE" },
  { bg: rgb("#243b68"), accent: rgb("#c85a38"), title: "CONCERT", sub: "SAISON D'ÉTÉ" },
  { bg: rgb("#2a5846"), accent: rgb("#d8b448"), title: "MUSÉE", sub: "ARCHITECTURE" },
  { bg: rgb("#5c2a42"), accent: rgb("#d68e4c"), title: "THÉÂTRE", sub: "SCÈNE DE PARIS" },
] as const;

interface BirHakeimFrame {
  readonly cx: number;
  readonly cz: number;
  readonly ux: number;
  readonly uz: number;
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly platY: number;
  readonly trackY: number;
  readonly halfLenM: number;
  readonly trackHalfM: number;
  readonly outerHalfM: number;
  readonly covers: readonly MapCover[];
}

const bhCache = new WeakMap<CityMap, BirHakeimFrame | null>();

function resolveBirHakeim(map: CityMap): BirHakeimFrame | null {
  const cached = bhCache.get(map);
  if (cached !== undefined) return cached;
  if (map.city !== "paris") { bhCache.set(map, null); return null; }
  const m6 = cityTransit("paris")?.lines.find((l) => l.id === "m6");
  const bh = m6?.stops.find((s) => s.id === "bir-hakeim");
  if (!bh) { bhCache.set(map, null); return null; }

  const elev = cityRailElevation(map);
  const plats = map.cover.filter((c) => {
    const ring = c.rings[0];
    if (c.kind !== "platform" || !ring || ring.length < 3) return false;
    const ctr = ringCentre(ring);
    return Math.hypot(ctr[0] - bh.at[0], ctr[1] - bh.at[1]) < 45 && elev.platformYAt(c) !== undefined;
  });
  if (plats.length < 2) { bhCache.set(map, null); return null; }

  const p0 = plats[0]!, p1 = plats[1]!;
  const b0 = orientedBox(p0.rings[0]!), b1 = orientedBox(p1.rings[0]!);
  const c0 = ringCentre(p0.rings[0]!), c1 = ringCentre(p1.rings[0]!);
  const cx = (c0[0] + c1[0]) / 2, cz = (c0[1] + c1[1]) / 2;
  let ux = b0.u[0] + (b0.u[0] * b1.u[0] + b0.u[1] * b1.u[1] >= 0 ? b1.u[0] : -b1.u[0]);
  let uz = b0.u[1] + (b0.u[0] * b1.u[0] + b0.u[1] * b1.u[1] >= 0 ? b1.u[1] : -b1.u[1]);
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul; uz /= ul;
  const vx = -uz, vz = ux;

  // Measure exact transverse extent across both mapped side platforms.
  let minS = Infinity, maxS = -Infinity, maxT = 0;
  for (const p of [p0, p1]) {
    for (const [x, z] of p.rings[0]!) {
      const s = ((x - cx) * ux + (z - cz) * uz) * CITY_UNIT;
      const t = Math.abs(((x - cx) * vx + (z - cz) * vz) * CITY_UNIT);
      if (s < minS) minS = s;
      if (s > maxS) maxS = s;
      if (t > maxT) maxT = t;
    }
  }
  const midS = (minS + maxS) / 2;
  const cxMid = cx + ux * metres(midS), czMid = cz + uz * metres(midS);
  const platY = elev.platformYAt(p0) ?? 3.02;
  const trackY = elev.trackYAt(cxMid, czMid);
  const frame: BirHakeimFrame = {
    cx: cxMid, cz: czMid, ux, uz, vx, vz,
    yaw: Math.atan2(uz, ux),
    platY, trackY,
    halfLenM: Math.min(41.5, (maxS - minS) / 2),
    trackHalfM: 3.05,
    outerHalfM: Math.max(7.6, Math.min(8.3, maxT)),
    covers: [p0, p1],
  };
  bhCache.set(map, frame);
  return frame;
}

/** True when a Paris platform cover belongs to Bir-Hakeim elevated station. */
export function isParisBirHakeimPlatform(map: CityMap, cover: MapCover): boolean {
  const frame = resolveBirHakeim(map);
  return Boolean(frame && frame.covers.includes(cover));
}

/** True when a map point falls inside Bir-Hakeim's elevated canopy footprint (prevents street trees piercing platforms). */
export function insideParisBirHakeimCanopy(map: CityMap, x: number, z: number): boolean {
  if (map.city !== "paris") return false;
  const f = resolveBirHakeim(map);
  if (!f) return false;
  const s = ((x - f.cx) * f.ux + (z - f.cz) * f.uz) * CITY_UNIT;
  const t = ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * CITY_UNIT;
  return Math.abs(s) <= f.halfLenM + 5.0 && Math.abs(t) <= f.outerHalfM + 4.5;
}

function pt(f: BirHakeimFrame, sM: number, tM: number, hM: number): Point3 {
  const su = metres(sM), tu = metres(tM);
  return [f.cx + f.ux * su + f.vx * tu, f.platY + metres(hM), f.cz + f.uz * su + f.vz * tu];
}

// Arch roof profile from outer wall (frac=0) to ridge above twin tracks (frac=1).
// Side eaves slope gently from 3.75 m to 5.15 m; central skylight vaults up to 7.45 m.
const ARCH_PROFILE: readonly (readonly [number, number])[] = [
  [0.00, 3.75],
  [0.24, 4.45],
  [0.44, 5.15],
  [0.62, 6.25],
  [0.82, 7.05],
  [1.00, 7.45],
];

function archPt(f: BirHakeimFrame, side: 1 | -1, sM: number, idx: number, dhM = 0): Point3 {
  const [frac, h] = ARCH_PROFILE[idx]!;
  return pt(f, sM, side * f.outerHalfM * (1 - frac), h + dhM);
}

function drawWallText(
  sink: BackdropSink, f: BirHakeimFrame, side: 1 | -1,
  sM: number, tM: number, hM: number, text: string, heightM: number, maxWidthM: number, color: Rgb,
): void {
  const mesh = cityMesh();
  drawSignLine(mesh, text, { x: 0, y: -heightM * 0.48, z: 0, height: heightM, width: maxWidthM, depth: 0, face: "#ffffff" });
  for (const { points } of mesh.faces) {
    for (let i = 1; i + 1 < points.length; i++) {
      const a = points[0]!, b = points[i]!, c = points[i + 1]!;
      const mapPt = (p: readonly number[]) => pt(f, sM - side * p[0]!, tM, hM + p[1]!);
      sink.triangle(mapPt(a), mapPt(b), mapPt(c), color, 1);
    }
  }
}

function drawPlatformSurface(sink: BackdropSink, f: BirHakeimFrame, side: 1 | -1): void {
  const s0 = -f.halfLenM, s1 = f.halfLenM;
  const tInner = side * f.trackHalfM;
  const tCoping = side * (f.trackHalfM + 0.38);
  const tTactile = side * (f.trackHalfM + 0.80);
  const tYellow = side * (f.trackHalfM + 0.86);
  const tOuter = side * f.outerHalfM;
  const quadFloor = (sa: number, sb: number, ta: number, tb: number, hM: number, col: Rgb, light = 0.98) => {
    const a = pt(f, sa, ta, hM), b = pt(f, sb, ta, hM), c = pt(f, sb, tb, hM), d = pt(f, sa, tb, hM);
    if (side > 0) sink.quad(a, b, c, d, col, light);
    else sink.quad(d, c, b, a, col, light);
  };

  // Pale limestone coping + recessed platform vertical apron facing the track trough.
  quadFloor(s0, s1, tInner, tCoping, 0.012, COPING, 0.99);
  const a0 = pt(f, s0, tInner, -0.82), a1 = pt(f, s1, tInner, -0.82);
  const a2 = pt(f, s1, tInner, 0.012), a3 = pt(f, s0, tInner, 0.012);
  if (side > 0) sink.quad(a0, a1, a2, a3, COPING_SIDE, 0.72);
  else sink.quad(a1, a0, a3, a2, COPING_SIDE, 0.72);

  // Cream-ochre tactile warning band with subtle raised transverse rib marks + yellow line.
  quadFloor(s0, s1, tCoping, tTactile, 0.013, TACTILE, 0.98);
  for (let s = s0 + 0.6; s < s1 - 0.6; s += 1.2) {
    quadFloor(s, s + 0.09, tCoping + side * 0.04, tTactile - side * 0.04, 0.015, TACTILE_RIB, 0.94);
  }
  quadFloor(s0, s1, tTactile, tYellow, 0.014, YELLOW_LINE, 0.98);

  // Weathered dark charcoal asphalt floor broken into realistic poured bays with joint seams.
  const bays = 12, bayLen = (s1 - s0) / bays;
  for (let i = 0; i < bays; i++) {
    const sa = s0 + i * bayLen, sb = sa + bayLen;
    quadFloor(sa, sb, tYellow, tOuter, 0.011, i % 2 === 0 ? ASPHALT : ASPHALT_PATCH, 0.96);
    if (i > 0) quadFloor(sa - 0.025, sa + 0.025, tYellow, tOuter, 0.013, ASPHALT_SEAM, 0.90);
  }
}

function drawTiledWallAndPosters(sink: BackdropSink, f: BirHakeimFrame, side: 1 | -1, bayStep: number, bayCount: number): void {
  const s0 = -f.halfLenM, s1 = f.halfLenM;
  const wallT = side * (f.outerHalfM - 0.08);
  const inFace = wallT - side * 0.07;
  const wallQuad = (sa: number, sb: number, ha: number, hb: number, t: number, col: Rgb, light = 0.86) => {
    const a = pt(f, sa, t, ha), b = pt(f, sb, t, ha), c = pt(f, sb, t, hb), d = pt(f, sa, t, hb);
    if (side > 0) sink.quad(a, b, c, d, col, light);
    else sink.quad(b, a, d, c, col, light);
  };

  // Solid outer masonry wall backing + white bevelled metro tiles + dark skirting board.
  wallQuad(s0, s1, -0.35, 3.78, wallT + side * 0.07, STEEL_DARK, 0.68);
  wallQuad(s0, s1, 0.0, 0.24, inFace, WALL_SKIRT, 0.78);
  wallQuad(s0, s1, 0.24, 3.75, inFace, TILE_WALL, 0.92);
  // Crisp horizontal metro-tile course grout lines.
  for (let h = 0.48; h < 3.65; h += 0.34) {
    wallQuad(s0, s1, h, h + 0.016, inFace - side * 0.004, TILE_GROUT, 0.84);
  }

  // Brand-free Parisian graphic art posters framed between steel columns with tube lights above.
  for (let b = 1; b < bayCount - 1; b += 2) {
    const sc = s0 + (b + 0.5) * bayStep;
    const theme = POSTER_THEMES[(b + (side > 0 ? 0 : 2)) % POSTER_THEMES.length]!;
    const pw = Math.min(3.5, bayStep - 0.95), ph = 1.92, py0 = 0.72, py1 = py0 + ph;
    const ft = inFace - side * 0.03;
    wallQuad(sc - pw / 2 - 0.07, sc + pw / 2 + 0.07, py0 - 0.07, py1 + 0.07, ft, POSTER_FRAME, 0.80);
    wallQuad(sc - pw / 2, sc + pw / 2, py0, py1, ft - side * 0.012, POSTER_MAT, 0.92);
    const ix0 = sc - pw / 2 + 0.12, ix1 = sc + pw / 2 - 0.12;
    wallQuad(ix0, ix1, py0 + 0.12, py1 - 0.12, ft - side * 0.022, theme.bg, 0.92);
    // Bold geometric art band inside poster (no real brands or logos).
    wallQuad(ix0 + 0.18, ix0 + (ix1 - ix0) * 0.38, py0 + 0.22, py1 - 0.22, ft - side * 0.028, theme.accent, 0.94);
    drawWallText(sink, f, side, sc + (side > 0 ? -0.35 : 0.35), ft - side * 0.034, py0 + ph * 0.56, theme.title, 0.28, pw * 0.54, POSTER_INK);
    wallQuad(ix0 + (ix1 - ix0) * 0.44, ix1 - 0.20, py0 + 0.44, py0 + 0.52, ft - side * 0.030, POSTER_MAT, 0.92);
    wallQuad(ix0 + (ix1 - ix0) * 0.44, ix1 - 0.45, py0 + 0.28, py0 + 0.34, ft - side * 0.030, theme.accent, 0.94);

    // Linear warm-white wall-washer fluorescent tube directly above the poster.
    const lt = inFace - side * 0.24;
    wallQuad(sc - 0.85, sc + 0.85, py1 + 0.24, py1 + 0.31, lt, LAMP_TUBE, 1.0);
    const lPos = pt(f, sc, lt, py1 + 0.31);
    block(sink, lPos[0], lPos[1], lPos[2], metres(1.75), metres(0.05), metres(0.11), STEEL_DARK, f.yaw);
  }

  // Black wrought-iron stairwell railing enclosing mid-platform descent opening.
  const rs0 = -4.2, rs1 = 4.2, rt = side * (f.trackHalfM + 2.45);
  const railH = 1.02;
  beam(sink, pt(f, rs0, rt, railH), pt(f, rs1, rt, railH), metres(0.045), RAIL_IRON);
  beam(sink, pt(f, rs0, rt, 0.14), pt(f, rs1, rt, 0.14), metres(0.035), RAIL_IRON);
  for (let s = rs0; s <= rs1 + 0.01; s += 0.84) {
    wallQuad(s - 0.02, s + 0.02, 0.01, railH, rt, RAIL_IRON, 0.80);
  }
}

function drawArchCanopy(sink: BackdropSink, f: BirHakeimFrame, bayStep: number, bayCount: number): void {
  const s0 = -f.halfLenM;

  // Riveted steel side columns, curved brackets, and full-span arched roof trusses.
  for (let i = 0; i <= bayCount; i++) {
    const s = s0 + i * bayStep;
    for (const side of [1, -1] as const) {
      const colT = side * (f.outerHalfM - 0.24);
      const cBase = pt(f, s, colT, 0.0);
      block(sink, cBase[0], cBase[1], cBase[2], metres(0.24), metres(3.75), metres(0.26), STEEL_WEB, f.yaw);
      // Curved steel haunch bracket curving inward from wall column to roof eaves.
      beam(sink, pt(f, s, colT, 2.25), pt(f, s, colT - side * 1.15, 3.68), metres(0.12), STEEL_DARK);
      beam(sink, pt(f, s, colT, 2.75), pt(f, s, colT - side * 1.65, 4.18), metres(0.09), STEEL_LIGHT);

      for (let k = 1; k < ARCH_PROFILE.length; k++) {
        const aTop = archPt(f, side, s, k - 1, 0), bTop = archPt(f, side, s, k, 0);
        const aBot = archPt(f, side, s, k - 1, -0.34), bBot = archPt(f, side, s, k, -0.34);
        sink.quad(aTop, bTop, bBot, aBot, STEEL_WEB, 0.80);
        beam(sink, aBot, bBot, metres(0.08), STEEL_DARK);
      }
    }

    // Yellow-tinted translucent glass gable screen at both ends of the Bir-Hakeim hall.
    if (i === 0 || i === bayCount) {
      for (const side of [1, -1] as const) {
        for (let k = 3; k < ARCH_PROFILE.length; k++) {
          const a = archPt(f, side, s, k - 1, -0.05), b = archPt(f, side, s, k, -0.05);
          const aLow = pt(f, s, side * f.outerHalfM * (1 - ARCH_PROFILE[k - 1]![0]), 4.85);
          const bLow = pt(f, s, side * f.outerHalfM * (1 - ARCH_PROFILE[k]![0]), 4.85);
          sink.quad(a, b, bLow, aLow, YELLOW_GABLE, 1.0);
          beam(sink, a, aLow, metres(0.045), STEEL_DARK);
        }
      }
    }
  }

  // Longitudinal eaves planking (over platforms) + central arched glass skylight (over tracks).
  for (let i = 0; i < bayCount; i++) {
    const sa = s0 + i * bayStep, sb = sa + bayStep;
    for (const side of [1, -1] as const) {
      for (let k = 1; k < ARCH_PROFILE.length; k++) {
        const a0 = archPt(f, side, sa, k - 1), b0 = archPt(f, side, sb, k - 1);
        const a1 = archPt(f, side, sa, k), b1 = archPt(f, side, sb, k);
        if (k <= 2) {
          // Pale painted timber soffit planks under side eaves + plank seam + purlin.
          sink.quad(a0, b0, b1, a1, PLANK_EAVES, 0.86);
          const m0 = archPt(f, side, sa, k - 1, -0.04), m1 = archPt(f, side, sb, k - 1, -0.04);
          beam(sink, m0, m1, metres(0.055), PLANK_SEAM);
        } else {
          // Translucent daylight skylight glazing + steel purlin + crisp dark glazing bars.
          sink.quad(a0, b0, b1, a1, k === 3 ? ROOF_GLASS_DIM : ROOF_GLASS, 1.0);
          beam(sink, a0, b0, metres(0.065), STEEL_WEB);
          for (let j = 1; j < 4; j++) {
            const sj = sa + (bayStep * j) / 4;
            sink.quad(
              archPt(f, side, sj - 0.022, k - 1, -0.025), archPt(f, side, sj + 0.022, k - 1, -0.025),
              archPt(f, side, sj + 0.022, k, -0.025), archPt(f, side, sj - 0.022, k, -0.025),
              STEEL_DARK, 0.78,
            );
          }
        }
      }
      // Ridge beam at top crown.
      beam(sink, archPt(f, side, sa, ARCH_PROFILE.length - 1, -0.04), archPt(f, side, sb, ARCH_PROFILE.length - 1, -0.04), metres(0.085), STEEL_DARK);
    }
  }
}

function drawTrackTrough(sink: BackdropSink, f: BirHakeimFrame): void {
  const s0 = -f.halfLenM, s1 = f.halfLenM, th = f.trackHalfM;
  const bedH = (f.trackY - f.platY) * CITY_UNIT - 0.14;
  const q = (sa: number, sb: number, ta: number, tb: number, hM: number, col: Rgb, light = 0.94) =>
    sink.quad(pt(f, sa, ta, hM), pt(f, sb, ta, hM), pt(f, sb, tb, hM), pt(f, sa, tb, hM), col, light);
  // Crushed brown-grey ballast trough spanning cleanly between the two side platforms.
  for (let i = 0; i < 16; i++) {
    const sa = s0 + ((s1 - s0) * i) / 16, sb = s0 + ((s1 - s0) * (i + 1)) / 16;
    q(sa, sb, -th, th, bedH, i % 2 === 0 ? BALLAST : BALLAST_DARK, 0.92);
  }
  // Dark timber sleepers + twin standard-gauge steel rails on both Line 6 tracks.
  for (const trackT of [-1.55, 1.55]) {
    for (let s = s0 + 0.5; s < s1 - 0.5; s += 1.05) {
      q(s - 0.11, s + 0.11, trackT - 1.05, trackT + 1.05, bedH + 0.04, SLEEPER, 0.88);
    }
    for (const rOff of [-0.72, 0.72]) {
      q(s0, s1, trackT + rOff - 0.045, trackT + rOff + 0.045, bedH + 0.13, RAIL_STEEL, 0.98);
    }
  }
}

/** Draws the authentic Paris Bir-Hakeim station platform, tiled walls, posters and iron-glass roof. */
export function drawParisBirHakeimStation(sink: BackdropSink, map: CityMap, cover: MapCover): void {
  const f = resolveBirHakeim(map);
  if (!f) return;
  const idx = f.covers.indexOf(cover);
  if (idx < 0) return;

  // First mapped Bir-Hakeim platform draws the complete unified station ensemble once.
  if (idx === 0) {
    const bayCount = 14;
    const bayStep = (f.halfLenM * 2) / bayCount;
    drawTrackTrough(sink, f);
    for (const side of [1, -1] as const) {
      drawPlatformSurface(sink, f, side);
      drawTiledWallAndPosters(sink, f, side, bayStep, bayCount);
    }
    drawArchCanopy(sink, f, bayStep, bayCount);
  }
}

/** Exports resolved Bir-Hakeim frame for verification tests and matched-camera proofs. */
export function parisBirHakeimFrameForTest(map: CityMap): BirHakeimFrame | null {
  return resolveBirHakeim(map);
}
