// Elevated +7.2 m JR viaduct deck, mapped island platforms, steel rails, missing butterfly canopies,
// docked Shinkansen sets, Yaesu GranRoof white tensile membrane sail canopy and GranTokyo North Tower twin.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { edgesOf } from "./amsterdam-landmark-kit.ts";
import type { CityMap } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ringCentre } from "./city-map-plane.ts";
import { TOKYO_STATION_LOOK } from "./skin-tokyo-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import {
  GRANROOF_NAME, GRANTOKYO_NORTH_NAME, TS_CANOPY_EAVE, TS_GRANROOF_DECK_Y, TS_GRANROOF_SAIL_HI,
  TS_GRANROOF_SAIL_LO, TS_PLAT_TOP_Y, TS_TOWER_TOP, TS_VIADUCT_S0, TS_VIADUCT_S1, TS_VIADUCT_T0,
  TS_VIADUCT_T1, TS_VIADUCT_THICK, TS_VIADUCT_Y, tsMetres, type TokyoStationFrame,
} from "./tokyo-landmark-station-frame.ts";

const m = tsMetres;
const VIADUCT_Y = GROUND_Y + TS_VIADUCT_Y;
const SOFFIT_Y = VIADUCT_Y - TS_VIADUCT_THICK;
// Ballast top sits strictly below detail sleepers (3.229) and rail heads (3.30) while clearing overview deck (3.205).
const SLAB_TOP_Y = VIADUCT_Y - 0.115;
const BALLAST_TOP_Y = VIADUCT_Y - 0.09;
const PLAT_TOP_Y = GROUND_Y + TS_PLAT_TOP_Y;
const CANOPY_Y = GROUND_Y + TS_CANOPY_EAVE;

function stBox(
  s: CitySolids, f: TokyoStationFrame, uPos: number, y: number, tPos: number, lenU: number, h: number, lenT: number,
  color: Material,
): void {
  const [x, z] = f.toWorld(uPos, tPos);
  s.box(x, y, z, lenU, h, lenT, color, f.yaw);
}

// Yellow tenji tactile stripes following the tapered/curved track-facing edges of a platform ring, strictly inside it.
function drawPlatformTenji(s: CitySolids, ring: readonly Point2[], f: TokyoStationFrame): void {
  const n = ring.length;
  if (n < 3) return;
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!;
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const inward = area2 >= 0 ? 1 : -1;
  const edges = ring.map((a, i) => {
    const b = ring[(i + 1) % n]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    const ux = len > 1e-6 ? dx / len : 0, uz = len > 1e-6 ? dz / len : 0;
    const nx = -uz * inward, nz = ux * inward;
    const trackFacing = len > 1.2 && Math.abs(ux * f.u[0] + uz * f.u[1]) > 0.55;
    return { a, b, ux, uz, nx, nz, len, trackFacing };
  });
  const dOut = 0.24, dIn = 0.40, endPad = 0.45, y = PLAT_TOP_Y + 0.012;
  const miter = (pNx: number, pNz: number, cNx: number, cNz: number): readonly [number, number] => {
    const bx = pNx + cNx, bz = pNz + cNz;
    const dot = 1 + pNx * cNx + pNz * cNz;
    if (dot < 0.25) return [cNx, cNz];
    const k = Math.min(1.5, 1 / dot);
    return [bx * k, bz * k];
  };
  const ptAt = (i: number, isEnd: boolean): readonly [Point2, Point2] => {
    const e = edges[i]!;
    const other = edges[(i + (isEnd ? 1 : n - 1)) % n]!;
    const base = isEnd ? e.b : e.a;
    if (other.trackFacing) {
      const [mx, mz] = isEnd ? miter(e.nx, e.nz, other.nx, other.nz) : miter(other.nx, other.nz, e.nx, e.nz);
      return [[base[0] + mx * dOut, base[1] + mz * dOut], [base[0] + mx * dIn, base[1] + mz * dIn]];
    }
    const trim = Math.min(endPad, e.len * 0.25) * (isEnd ? -1 : 1);
    const px = base[0] + e.ux * trim, pz = base[1] + e.uz * trim;
    return [[px + e.nx * dOut, pz + e.nz * dOut], [px + e.nx * dIn, pz + e.nz * dIn]];
  };
  for (let i = 0; i < n; i++) {
    if (!edges[i]!.trackFacing) continue;
    const [aOut, aIn] = ptAt(i, false);
    const [bOut, bIn] = ptAt(i, true);
    if (![aOut, bOut, bIn, aIn].every((p) => inFootprint(p, [ring]))) continue;
    const quad: Point3[] = inward > 0
      ? [[aOut[0], y, aOut[1]], [aIn[0], y, aIn[1]], [bIn[0], y, bIn[1]], [bOut[0], y, bOut[1]]]
      : [[aOut[0], y, aOut[1]], [bOut[0], y, bOut[1]], [bIn[0], y, bIn[1]], [aIn[0], y, aIn[1]]];
    s.face(quad, TOKYO_STATION_LOOK.tenji, 0.98);
  }
}

// Butterfly island-platform canopy matching city-train-sheds.ts at TS_CANOPY_EAVE (for un-shedded platform bays).
function platformCanopy(s: CitySolids, f: TokyoStationFrame, midS: number, midT: number, lenS: number, halfT: number): void {
  const L = TOKYO_STATION_LOOK;
  const wingW = halfT * 0.96, tiltH = m(0.45);
  for (const side of [-1, 1] as const) {
    const tIn = midT, tOut = midT + side * wingW;
    const [x0, z0] = f.toWorld(midS - lenS / 2, tIn), [x1, z1] = f.toWorld(midS + lenS / 2, tIn);
    const [x2, z2] = f.toWorld(midS + lenS / 2, tOut), [x3, z3] = f.toWorld(midS - lenS / 2, tOut);
    s.face([[x0, CANOPY_Y, z0], [x1, CANOPY_Y, z1], [x2, CANOPY_Y + tiltH, z2], [x3, CANOPY_Y + tiltH, z3]], L.slate, 0.94);
    stBox(s, f, midS, CANOPY_Y + tiltH - m(0.14), tOut, lenS, m(0.28), m(0.22), L.steel);
  }
  const cols = Math.max(3, Math.floor(lenS / m(20)));
  for (let i = 0; i <= cols; i++) {
    const cs = midS - lenS / 2 + lenS * (i + 0.5) / (cols + 1);
    stBox(s, f, cs, PLAT_TOP_Y, midT, m(0.38), CANOPY_Y - PLAT_TOP_Y, m(0.38), L.steelDark);
    stBox(s, f, cs, CANOPY_Y - m(0.18), midT, m(2.6), m(0.14), m(0.42), illuminated(L.lit));
  }
}

// Docked Tokaido N700S or Tohoku E5 Shinkansen set resting flush on the +7.2 m elevated viaduct rails.
function dockedShinkansen(
  s: CitySolids, f: TokyoStationFrame, midS: number, midT: number, lenS: number, style: "n700s" | "e5",
): void {
  const L = TOKYO_STATION_LOOK;
  const w = m(3.36), h = m(3.6), y0 = VIADUCT_Y + m(0.18), bodyLen = lenS - m(14);
  if (style === "n700s") {
    stBox(s, f, midS, y0, midT, bodyLen, h, w, L.shinkansenWhite);
    stBox(s, f, midS, y0 + m(0.85), midT, bodyLen + 0.08, m(0.36), w + 0.08, L.jrBlue);
    stBox(s, f, midS, y0 + m(1.32), midT, bodyLen + 0.08, m(0.18), w + 0.08, L.jrBlue);
    stBox(s, f, midS, y0 + m(1.85), midT, bodyLen + 0.06, m(0.82), w + 0.06, L.glass);
    stBox(s, f, midS, y0 + h, midT, bodyLen * 0.96, m(0.24), w * 0.86, L.steel);
    for (const end of [-1, 1] as const) {
      const ns = midS + end * (bodyLen / 2 + m(3.4));
      stBox(s, f, ns, y0, midT, m(6.8), h * 0.72, w * 0.88, L.shinkansenWhite);
      stBox(s, f, ns + end * m(3.3), y0 + m(0.55), midT, m(0.25), m(0.32), w * 0.65, illuminated(L.lit));
    }
  } else {
    stBox(s, f, midS, y0, midT, bodyLen, h * 0.44, w, L.shinkansenWhite);
    stBox(s, f, midS, y0 + h * 0.44, midT, bodyLen, h * 0.56, w, L.shinkansenTeal);
    stBox(s, f, midS, y0 + h * 0.42, midT, bodyLen + 0.08, m(0.26), w + 0.08, L.shinkansenPink);
    stBox(s, f, midS, y0 + m(1.95), midT, bodyLen + 0.06, m(0.76), w + 0.06, L.glass);
    for (const end of [-1, 1] as const) {
      const ns = midS + end * (bodyLen / 2 + m(4.2));
      stBox(s, f, ns, y0, midT, m(8.4), h * 0.66, w * 0.82, L.shinkansenTeal);
      stBox(s, f, ns + end * m(4.1), y0 + m(0.55), midT, m(0.25), m(0.32), w * 0.56, illuminated(L.lit));
    }
  }
}

/** Draws the +7.2 m elevated JR viaduct deck, piers, 10 mapped island platforms, steel rails and docked Shinkansen. */
export function drawElevatedViaduct(s: CitySolids, map: CityMap, f: TokyoStationFrame): void {
  const L = TOKYO_STATION_LOOK;
  const deckMidS = (TS_VIADUCT_S0 + TS_VIADUCT_S1) / 2, deckLenS = TS_VIADUCT_S1 - TS_VIADUCT_S0;
  const deckMidT = (TS_VIADUCT_T0 + TS_VIADUCT_T1) / 2, deckLenT = TS_VIADUCT_T1 - TS_VIADUCT_T0;
  stBox(s, f, deckMidS, SOFFIT_Y, deckMidT, deckLenS, SLAB_TOP_Y - SOFFIT_Y, deckLenT, L.viaduct);
  stBox(s, f, deckMidS, SLAB_TOP_Y, deckMidT, deckLenS - 0.4, BALLAST_TOP_Y - SLAB_TOP_Y, deckLenT - 0.8, L.ballast);
  for (const edgeT of [TS_VIADUCT_T0 + 0.3, TS_VIADUCT_T1 - 0.3]) {
    stBox(s, f, deckMidS, SLAB_TOP_Y, edgeT, deckLenS, VIADUCT_Y - SLAB_TOP_Y + m(1.1), m(0.55), L.viaduct);
  }
  for (let ps = TS_VIADUCT_S0 + 10; ps <= TS_VIADUCT_S1 - 10; ps += 24) {
    stBox(s, f, ps, SOFFIT_Y - m(0.95), deckMidT, m(1.2), m(0.95), deckLenT - 1.5, L.steelDark);
    for (const pt of [-42, -26, -10, 6, 22, 32]) {
      stBox(s, f, ps, GROUND_Y, pt, m(1.7), SOFFIT_Y - GROUND_Y, m(1.7), pt > 10 ? L.viaductArch : L.viaduct);
    }
  }
  // Extrude the 10 real mapped elevated JR & Shinkansen island platforms at +7.97 m with Tokyo yellow tenji stripes.
  for (const cover of map.cover) {
    if (cover.kind !== "platform") continue;
    const ring = cover.rings[0] ?? [];
    if (ring.length < 3 || ringArea(ring) < 120) continue;
    const [pcx, pcz] = ringCentre(ring);
    const [ps, pt] = f.fromWorld(pcx, pcz);
    if (ps < TS_VIADUCT_S0 - 6 || ps > TS_VIADUCT_S1 + 6 || pt < TS_VIADUCT_T0 - 2 || pt > TS_VIADUCT_T1 + 2) continue;
    const pob = orientedBox(ring);
    if (Math.abs(pob.u[0] * f.u[0] + pob.u[1] * f.u[1]) < 0.92) continue;
    for (const tri of earClip(ring)) {
      s.face(tri.map(([x, z]): Point3 => [x, PLAT_TOP_Y, z]), L.platform, 0.98);
    }
    for (const e of edgesOf(ring, 1.8)) {
      s.face([
        [e.a[0], BALLAST_TOP_Y, e.a[1]], [e.b[0], BALLAST_TOP_Y, e.b[1]],
        [e.b[0], PLAT_TOP_Y, e.b[1]], [e.a[0], PLAT_TOP_Y, e.a[1]],
      ], L.platformSide, 0.82);
    }
    const pLen = Math.min(pob.hi[0] - pob.lo[0] - 2.0, deckLenS - 4);
    const signColor = pt < 2 ? L.jrBlue : L.jrGreen;
    drawPlatformTenji(s, ring, f);
    for (const frac of [-0.32, 0, 0.32]) {
      const ss = ps + pLen * frac;
      stBox(s, f, ss, PLAT_TOP_Y, pt, m(0.24), m(3.0), m(0.24), L.steelDark);
      stBox(s, f, ss, PLAT_TOP_Y + m(2.6), pt, m(5.8), m(0.82), m(0.36), signColor);
      stBox(s, f, ss, PLAT_TOP_Y + m(2.85), pt, m(4.2), m(0.22), m(0.42), illuminated(L.lit));
      stBox(s, f, ss, PLAT_TOP_Y + m(4.2), pt, m(16), m(0.22), m(0.62), illuminated(L.lit, true));
    }
  }
  // Missing butterfly canopies for the two un-shedded elevated bays (Chuo Tracks 1-2 and Shinkansen Tracks 14-15).
  platformCanopy(s, f, -1.0, 28.6, 100, 2.5);
  platformCanopy(s, f, -4.0, -21.0, 162, 3.6);
  const railY = VIADUCT_Y, halfGauge = m(0.62), railW = m(0.11);
  for (const rail of map.rails) {
    if (rail.kind !== "rail" || (rail.flags & WAY_TUNNEL)) continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const a = rail.points[i]!, c = rail.points[i + 1]!;
      const [ms, mt] = f.fromWorld((a[0] + c[0]) / 2, (a[1] + c[1]) / 2);
      if (ms < TS_VIADUCT_S0 || ms > TS_VIADUCT_S1 || mt < TS_VIADUCT_T0 || mt > TS_VIADUCT_T1) continue;
      const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 1.8) continue;
      const nx = -dz / len, nz = dx / len;
      for (const side of [-1, 1]) {
        const ox = nx * halfGauge * side, oz = nz * halfGauge * side;
        s.face([
          [a[0] + ox - nx * railW, railY, a[1] + oz - nz * railW],
          [c[0] + ox - nx * railW, railY, c[1] + oz - nz * railW],
          [c[0] + ox + nx * railW, railY, c[1] + oz + nz * railW],
          [a[0] + ox + nx * railW, railY, a[1] + oz + nz * railW],
        ], L.rail, 0.95);
      }
    }
  }
  dockedShinkansen(s, f, 26.0, -32.2, m(165), "n700s");
  dockedShinkansen(s, f, -24.0, -15.6, m(155), "e5");
}

/** Draws Helmut Jahn's 234 m white PTFE membrane GranRoof canopy and the 205 m GranTokyo North Tower twin. */
export function drawYaesuGranRoofAndTower(s: CitySolids, map: CityMap, f: TokyoStationFrame): void {
  const L = TOKYO_STATION_LOOK;
  const granRoof = map.buildings.find((b) => b.name === GRANROOF_NAME);
  let grS0 = -6.6, grS1 = 91.1, grT0 = -60.8, grT1 = -48.3;
  if (granRoof?.rings[0]?.length) {
    const pts = granRoof.rings[0].map(([x, z]) => f.fromWorld(x, z));
    grS0 = Math.min(...pts.map(([u]) => u));
    grS1 = Math.max(...pts.map(([u]) => u));
    grT0 = Math.min(...pts.map(([, t]) => t));
    grT1 = Math.max(...pts.map(([, t]) => t));
  }
  const grMidS = (grS0 + grS1) / 2, grLen = grS1 - grS0;
  const deckY = GROUND_Y + TS_GRANROOF_DECK_Y, deckMidT = (grT0 + grT1) / 2, deckW = grT1 - grT0;
  stBox(s, f, grMidS, deckY - m(0.85), deckMidT, grLen, m(0.85), deckW, L.granite);
  stBox(s, f, grMidS, deckY, grT0 + 0.2, grLen, m(1.15), 0.16, L.glassLight);
  stBox(s, f, grMidS, deckY - m(0.45), grT0 + 0.12, grLen - 2, m(0.24), 0.22, illuminated(L.lit));
  const bays = 12;
  for (let i = 0; i <= bays; i++) {
    const bs = grS0 + grLen * i / bays;
    for (const pt of [grT0 + 1.4, grT1 - 1.4]) {
      stBox(s, f, bs, GROUND_Y, pt, m(0.65), deckY - GROUND_Y - m(0.8), m(0.65), L.steel);
    }
  }
  const sailLo = GROUND_Y + TS_GRANROOF_SAIL_LO, sailHi = GROUND_Y + TS_GRANROOF_SAIL_HI;
  const sailInnerT = grT1 + 1.4, sailOuterT = grT0 - 1.8;
  const sailPt = (ss: number, q: number, dy = 0): Point3 => {
    const t = sailInnerT + (sailOuterT - sailInnerT) * q;
    const y = sailLo + (sailHi - sailLo) * (0.28 * q + 0.72 * q * q) + dy;
    const [x, z] = f.toWorld(ss, t);
    return [x, y, z];
  };
  const curveSteps = 4;
  for (let i = 0; i < bays; i++) {
    const s0 = grS0 + grLen * i / bays, s1 = grS0 + grLen * (i + 1) / bays;
    for (let j = 0; j < curveSteps; j++) {
      const q0 = j / curveSteps, q1 = (j + 1) / curveSteps;
      // Crisp white PTFE membrane top (keeps sculpted shading day and night) with luminous backlit underside.
      s.face([sailPt(s0, q0), sailPt(s1, q0), sailPt(s1, q1), sailPt(s0, q1)], L.granRoof, 1.0);
      s.face([sailPt(s0, q1, -0.14), sailPt(s1, q1, -0.14), sailPt(s1, q0, -0.14), sailPt(s0, q0, -0.14)],
        illuminated(L.granRoofGlow, true), 0.92);
    }
    stBox(s, f, s0, deckY, grT1 - 1.5, m(0.42), sailLo - deckY, m(0.42), L.steel);
    stBox(s, f, s0, deckY, deckMidT - 0.8, m(0.36), (sailLo + sailHi) * 0.48 - deckY, m(0.36), L.steel);
    const ribHalf = m(0.26);
    for (let j = 0; j < curveSteps; j++) {
      const q0 = j / curveSteps, q1 = (j + 1) / curveSteps;
      s.face([
        sailPt(s0 - ribHalf, q0, 0.1), sailPt(s0 + ribHalf, q0, 0.1),
        sailPt(s0 + ribHalf, q1, 0.1), sailPt(s0 - ribHalf, q1, 0.1),
      ], L.steel, 0.95);
    }
  }
  const [px, pz] = f.toWorld(grMidS, sailOuterT);
  s.box(px, sailHi - m(0.24), pz, grLen, m(0.44), m(0.44), illuminated(L.granRoofGlow, true), f.yaw);
  for (const sc of [grS0 + grLen * 0.25, grS0 + grLen * 0.75]) {
    for (let step = 0; step < 5; step++) {
      const sy = GROUND_Y + (deckY - GROUND_Y) * (step + 1) / 5;
      stBox(s, f, sc, GROUND_Y, grT0 - 0.4 - (4 - step) * 0.65, m(11), sy - GROUND_Y, 0.72, L.granite);
    }
  }

  // GranTokyo North Tower (205 m glass skyscraper twin to GranTokyo South Tower, replacing its 5 m OSM stub).
  const northTower = map.buildings.find((b) => b.name === GRANTOKYO_NORTH_NAME);
  if (northTower?.rings[0]?.length) {
    const tPts = northTower.rings[0].map(([x, z]) => f.fromWorld(x, z));
    const ns0 = Math.min(...tPts.map(([u]) => u)), ns1 = Math.max(...tPts.map(([u]) => u));
    const nt0 = Math.min(...tPts.map(([, t]) => t)), nt1 = Math.max(...tPts.map(([, t]) => t));
    const nMidS = (ns0 + ns1) / 2, nMidT = (nt0 + nt1) / 2;
    const nLenS = (ns1 - ns0) * 0.86, nLenT = (nt1 - nt0) * 0.84;
    const podiumH = m(18.0), towerTopY = GROUND_Y + TS_TOWER_TOP;
    // Sleek Daimaru Tokyo glass-and-stone retail podium connecting to GranRoof.
    stBox(s, f, nMidS, GROUND_Y, nMidT, nLenS * 1.04, podiumH, nLenT * 1.04, L.steelDark);
    stBox(s, f, nMidS, GROUND_Y + podiumH - m(1.6), nMidT, nLenS * 1.06, m(1.6), nLenT * 1.06, L.granite);
    stBox(s, f, nMidS, GROUND_Y + m(1.2), nMidT, nLenS * 1.05, m(4.2), nLenT * 1.05, illuminated(L.lit));
    // Sleek 43-storey curtain-wall glass shaft with slender vertical silver fins and realistic office window lights.
    const shaftW = nLenS * 0.72, shaftD = nLenT * 0.72;
    stBox(s, f, nMidS, GROUND_Y + podiumH, nMidT, shaftW, TS_TOWER_TOP - podiumH, shaftD, L.towerGlass);
    // Vertical silver curtain-wall mullion fins along both major facades.
    for (let k = -3; k <= 3; k++) {
      stBox(s, f, nMidS + k * (shaftW / 7), GROUND_Y + podiumH, nMidT, m(0.45), TS_TOWER_TOP - podiumH, shaftD + 0.32, L.towerMullion);
    }
    for (let k = -2; k <= 2; k++) {
      stBox(s, f, nMidS, GROUND_Y + podiumH, nMidT + k * (shaftD / 5), shaftW + 0.32, TS_TOWER_TOP - podiumH, m(0.45), L.towerMullion);
    }
    // Fine horizontal floor spandrels and staggered warm office window ribbons strictly flush with the glass shaft.
    for (let fl = 0; fl < 16; fl++) {
      const h = 24 + fl * 11;
      if (fl % 3 === 0) {
        stBox(s, f, nMidS, GROUND_Y + m(h), nMidT, shaftW + 0.34, m(0.9), shaftD + 0.34, L.steel);
      }
      const litW = shaftW * (0.28 + ((fl * 7) % 5) * 0.11);
      const maxOffS = Math.max(0, (shaftW - litW) / 2 - 0.15);
      const offS = Math.max(-maxOffS, Math.min(maxOffS, (((fl * 13) % 7) - 3) * (shaftW * 0.08)));
      stBox(s, f, nMidS + offS, GROUND_Y + m(h + 3.2), nMidT, litW, m(1.6), shaftD + 0.24, illuminated(L.lit, true));
      const litD = shaftD * (0.3 + ((fl * 5) % 4) * 0.14);
      const maxOffT = Math.max(0, (shaftD - litD) / 2 - 0.15);
      const offT = Math.max(-maxOffT, Math.min(maxOffT, (((fl * 11) % 5) - 2) * (shaftD * 0.09)));
      stBox(s, f, nMidS, GROUND_Y + m(h + 6.4), nMidT + offT, shaftW + 0.24, m(1.5), litD, illuminated(L.lit, true));
    }
    // Stepped glass-and-steel crown frame at 205 m matching GranTokyo South Tower.
    stBox(s, f, nMidS, towerTopY - m(5.2), nMidT, shaftW + 0.45, m(5.2), shaftD + 0.45, L.steelDark);
    stBox(s, f, nMidS, towerTopY - m(2.6), nMidT, shaftW + 0.55, m(1.2), shaftD + 0.55, illuminated(L.granRoofGlow, true));
  }
}
