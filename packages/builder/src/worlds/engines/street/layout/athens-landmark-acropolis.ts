// Acropolis of Athens (c. 400 BC) bespoke 3D landmarks seated on the real Copernicus DEM massif:
// - Kimonian & Themistoclean circuit walls (with south buttresses & north spolia), sloped western ramp,
//   Temple of Athena Nike with sculpted balustrade, colossal bronze Athena Promachos & Great Altar of Athena
// - Parthenon (69.5 x 30.9 m stylobate, 8x17 entasis Doric peristyle, sculpted metopes, Panathenaic cella frieze & portals)
// - Erechtheion (split-level Ionic temple, Eleusinian relief frieze, 7.63 m North Porch & doorway, West engaged columns, draped Caryatids)
// - Propylaia (Mnesiklean stepped central hall with 5 gateways & asymmetric Pinakotheke north wing vs open south wing)
import type { CitySolids } from "../../../shared/layout/index.ts";
import { facing, lathe, prism } from "./amsterdam-landmark-kit.ts";
import {
  colonnadeRow, crepidoma, doricEntablature, expandRing, frameOf, groundYAt, ionicColumn,
  ionicEntablature, landmarkElevation, local2, localRect, m2u, pedimentRoof, precinctOliveTree,
} from "./athens-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const ACROPOLIS_ROCK_TOP = m2u(6.0);
export const PARTHENON_TOP = m2u(18.8);
export const ERECHTHEION_TOP = m2u(11.2);
export const PROPYLAIA_TOP = m2u(13.8);

// Draws one continuous mitered ashlar wall along an open polyline, gripping the cliff edge down to `footAt`,
// with Kimonian south cliff buttresses and Themistoclean column-drum spolia visible along the north wall.
function drawContinuousCircuitWall(
  m: CitySolids, pts: readonly Point2[], thick: number, propCz: number,
  footAt: (p: Point2) => number, topAt: (p: Point2) => number, wallColor: string, capColor: string,
): void {
  const L = ATHENS_LOOK, n = pts.length;
  if (n < 2) return;
  const half = thick / 2, segN: Point2[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    segN.push([dz / len, -dx / len]);
  }
  const outerPts: Point2[] = [], innerPts: Point2[] = [], capOutPts: Point2[] = [], capInPts: Point2[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i]!, n0 = segN[Math.max(0, i - 1)]!, n1 = segN[Math.min(segN.length - 1, i)]!;
    let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
    const mLen = Math.hypot(mx, mz);
    let scale = 1;
    if (mLen > 1e-4) { mx /= mLen; mz /= mLen; scale = Math.min(1.8, 1 / Math.max(0.45, mx * n1[0] + mz * n1[1])); }
    else [mx, mz] = n1;
    outerPts.push([p[0] + mx * half * scale, p[1] + mz * half * scale]);
    innerPts.push([p[0] - mx * half * scale, p[1] - mz * half * scale]);
    capOutPts.push([p[0] + mx * (half * 1.06) * scale, p[1] + mz * (half * 1.06) * scale]);
    capInPts.push([p[0] + mx * (half * 0.14) * scale, p[1] + mz * (half * 0.14) * scale]);
  }
  const feet = pts.map(footAt), tops = pts.map(topAt), paraH = m2u(1.25);
  const p3 = (p: Point2, y: number): Point3 => [p[0], y, p[1]];
  for (let i = 0; i + 1 < n; i++) {
    const o0 = outerPts[i]!, o1 = outerPts[i + 1]!, i0 = innerPts[i]!, i1 = innerPts[i + 1]!;
    const co0 = capOutPts[i]!, co1 = capOutPts[i + 1]!, ci0 = capInPts[i]!, ci1 = capInPts[i + 1]!;
    const f0 = feet[i]!, f1 = feet[i + 1]!, t0 = tops[i]!, t1 = tops[i + 1]!;
    const [nx, nz] = segN[i]!, outLight = facing([nx, nz]), inLight = facing([-nx, -nz]);
    m.face([p3(o0, f0), p3(o1, f1), p3(o1, t1), p3(o0, t0)], wallColor, outLight);
    m.face([p3(i1, f1), p3(i0, f0), p3(i0, t0), p3(i1, t1)], wallColor, inLight);
    m.face([p3(o0, t0), p3(o1, t1), p3(i1, t1), p3(i0, t0)], capColor, 0.96);
    m.face([p3(co0, t0), p3(co1, t1), p3(co1, t1 + paraH), p3(co0, t0 + paraH)], capColor, outLight * 1.02);
    m.face([p3(ci1, t1), p3(ci0, t0), p3(ci0, t0 + paraH), p3(ci1, t1 + paraH)], wallColor, inLight);
    m.face([p3(co0, t0 + paraH), p3(co1, t1 + paraH), p3(ci1, t1 + paraH), p3(ci0, t0 + paraH)], capColor, 1.0);
    const mx = (o0[0] + o1[0]) * 0.5, mz = (o0[1] + o1[1]) * 0.5;
    const yaw = Math.atan2(o1[1] - o0[1], o1[0] - o0[0]);
    const midF = (f0 + f1) * 0.5, midT = (t0 + t1) * 0.5;
    // Kimonian ashlar buttresses gripping the southern cliff curtain wall.
    if (mz > propCz + m2u(18) && i % 2 === 0) {
      m.box(mx + nx * m2u(0.75), midF, mz + nz * m2u(0.75), m2u(2.1), Math.max(m2u(3.0), midT - midF - m2u(0.6)), m2u(1.6), L.limestoneDark, yaw);
    }
    // Themistoclean marble column-drum spolia embedded visibly along the north cliff wall.
    if (mz < propCz - m2u(18) && i % 3 === 1) {
      m.box(mx + nx * m2u(0.28), midT - m2u(2.4), mz + nz * m2u(0.28), m2u(1.6), m2u(1.35), m2u(0.55), L.marbleShade, yaw);
    }
  }
  for (const endIdx of [0, n - 1] as const) {
    const o = outerPts[endIdx]!, inn = innerPts[endIdx]!, fY = feet[endIdx]!, tY = tops[endIdx]!;
    m.face([p3(o, fY), p3(inn, fY), p3(inn, tY), p3(o, tY)], wallColor, 0.85);
  }
}

/** Acropolis Kimonian & Themistoclean circuit wall, sloped processional ramp, Athena Nike bastion, Promachos & Great Altar. */
export function drawAcropolisRock(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { maxY } = landmarkElevation(map, b);
  const plateauY = maxY + m2u(0.35);

  const prop = map.buildings.find((item) => item.name === "Propylaia");
  const propCx = prop ? prop.centre[0] : local2(f, -f.len * 0.42, 0)[0];
  const propCz = prop ? prop.centre[1] : f.cz;
  const gateHalfZ = prop ? (prop.box[3] - prop.box[2]) * 0.52 + m2u(1.2) : m2u(12.5);
  const westX = prop ? prop.box[0] + m2u(2.0) : outer[0]?.[0] ?? f.cx - f.len / 2;

  let startIdx = 0, bestScore = Infinity;
  for (let i = 0; i < outer.length; i++) {
    const [x, z] = outer[i]!;
    if (z <= propCz) { const score = x * 2 + z; if (score < bestScore) { bestScore = score; startIdx = i; } }
  }
  const ordered: Point2[] = [];
  for (let i = 0; i < outer.length; i++) ordered.push(outer[(startIdx + i) % outer.length]!);
  if (ordered.length >= 3 && ordered[1]![0] < ordered[0]![0] - 1) { ordered.reverse(); ordered.unshift(ordered.pop()!); }

  const circuitPts: Point2[] = [[propCx, propCz - gateHalfZ], [westX, propCz - gateHalfZ - m2u(1.5)]];
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i]!;
    circuitPts.push(a);
    if (i + 1 < ordered.length) {
      const c = ordered[i + 1]!, segs = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / m2u(18)));
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        circuitPts.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]);
      }
    }
  }
  circuitPts.push([westX, propCz + gateHalfZ + m2u(1.5)], [propCx, propCz + gateHalfZ]);
  drawContinuousCircuitWall(
    m, circuitPts, m2u(2.4), propCz,
    (p) => Math.min(groundYAt(map, p[0], p[1]) - m2u(6.5), plateauY - m2u(12.0)),
    () => plateauY + m2u(1.1), L.limestone, L.marbleShade,
  );

  // 2. Classical sloped stone-paved western processional ramp (pre-Roman c. 400 BC incline with flanking parapets).
  const footPt: Point2 = [westX - m2u(36), propCz + m2u(1.5)];
  const headPt: Point2 = [westX + m2u(1.5), propCz];
  const footY = groundYAt(map, footPt[0], footPt[1]) + m2u(0.25);
  const headY = groundYAt(map, headPt[0], headPt[1]) + m2u(0.4);
  const rdx = headPt[0] - footPt[0], rdz = headPt[1] - footPt[1], rLen = Math.hypot(rdx, rdz) || 1;
  const rn: Point2 = [-rdz / rLen, rdx / rLen];
  const rHalf = m2u(5.2), rSegs = 6;
  const rPt = (t: number, side: number, y: number): Point3 => [
    footPt[0] + rdx * t + rn[0] * side, y, footPt[1] + rdz * t + rn[1] * side,
  ];
  for (let i = 0; i < rSegs; i++) {
    const t0 = i / rSegs, t1 = (i + 1) / rSegs;
    const y0 = footY + (headY - footY) * t0, y1 = footY + (headY - footY) * t1;
    const f0 = Math.min(groundYAt(map, footPt[0] + rdx * t0, footPt[1] + rdz * t0) - m2u(2.8), y0 - m2u(1.8));
    const f1 = Math.min(groundYAt(map, footPt[0] + rdx * t1, footPt[1] + rdz * t1) - m2u(2.8), y1 - m2u(1.8));
    // Smooth inclined marble-and-limestone roadway surface.
    m.face([rPt(t0, -rHalf, y0), rPt(t1, -rHalf, y1), rPt(t1, rHalf, y1), rPt(t0, rHalf, y0)], L.marbleShade, 0.96);
    // Flanking limestone retaining walls & low protective parapets.
    for (const s of [-1, 1] as const) {
      const wOut = s * (rHalf + m2u(0.75)), wIn = s * rHalf, pH = m2u(0.85);
      const lOut = facing([rn[0] * s, rn[1] * s]);
      m.face([rPt(t0, wOut, f0), rPt(t1, wOut, f1), rPt(t1, wOut, y1 + pH), rPt(t0, wOut, y0 + pH)], L.limestone, lOut);
      m.face([rPt(t1, wIn, y1), rPt(t0, wIn, y0), rPt(t0, wIn, y0 + pH), rPt(t1, wIn, y1 + pH)], L.limestoneDark, 0.78);
      m.face([rPt(t0, wOut, y0 + pH), rPt(t1, wOut, y1 + pH), rPt(t1, wIn, y1 + pH), rPt(t0, wIn, y0 + pH)], L.marbleShade, 1.0);
    }
  }

  // 3. Temple of Athena Nike (c. 425-420 BC) on the Pyrgos bastion with sculpted Nike Balustrade (c. 410 BC).
  const nx = westX - m2u(5.5), nz = propCz + gateHalfZ + m2u(4.5);
  const nikeGround = groundYAt(map, nx, nz);
  const nikeBaseY = Math.max(nikeGround + m2u(3.4), plateauY - m2u(1.0));
  const nikeFrame = { ...f, cx: nx, cz: nz };
  const bastionRing = localRect(nikeFrame, -m2u(6.6), m2u(6.6), -m2u(4.9), m2u(4.9));
  prism(m, bastionRing, nikeGround - m2u(7.5), nikeBaseY - m2u(0.45), L.poros, L.limestone);
  prism(m, expandRing(bastionRing, m2u(0.28)), nikeBaseY - m2u(0.45), nikeBaseY, L.marbleShade, L.marble);
  // Sculpted Pentelic marble Nike Balustrade (1.0 m parapet + bronze crest rail) around outer Pyrgos edges.
  const balH = m2u(1.02), balT = m2u(0.24);
  for (const [s0, s1, t0, t1] of [
    [-m2u(6.6), -m2u(6.6) + balT, -m2u(4.9), m2u(4.9)],
    [-m2u(6.6), m2u(6.6), m2u(4.9) - balT, m2u(4.9)],
    [-m2u(6.6), m2u(6.6), -m2u(4.9), -m2u(4.9) + balT],
  ] as const) {
    const slab = localRect(nikeFrame, s0, s1, t0, t1);
    prism(m, slab, nikeBaseY, nikeBaseY + balH, L.marbleWarm, L.marble);
    prism(m, slab, nikeBaseY + balH, nikeBaseY + balH + m2u(0.18), L.bronze, L.bronze);
  }
  const nikeRing = localRect(nikeFrame, -m2u(4.1), m2u(4.1), -m2u(2.7), m2u(2.7));
  const nikeStyle = crepidoma(m, nikeRing, nikeBaseY, m2u(0.9), 3, L.marbleShade, m2u(0.38));
  const nikeColH = m2u(4.05);
  colonnadeRow(m, local2(nikeFrame, -m2u(3.6), -m2u(2.2)), local2(nikeFrame, -m2u(3.6), m2u(2.2)), 4, nikeStyle, nikeColH, m2u(0.26), "ionic", L.marble);
  colonnadeRow(m, local2(nikeFrame, m2u(3.6), -m2u(2.2)), local2(nikeFrame, m2u(3.6), m2u(2.2)), 4, nikeStyle, nikeColH, m2u(0.26), "ionic", L.marble);
  prism(m, localRect(nikeFrame, -m2u(2.05), m2u(2.05), -m2u(2.0), m2u(2.0)), nikeStyle, nikeStyle + nikeColH, L.marble, L.marble);
  const nikeEave = ionicEntablature(m, nikeRing, nikeStyle + nikeColH, m2u(0.98), L.tympanumBlue, true);
  pedimentRoof(m, nikeRing, nikeEave, m2u(1.45), L.marbleTile, L.marble, { acroteria: true, sculptures: true });

  // 4. Colossal bronze statue of Athena Promachos (~9 m tall) on stepped marble pedestal between Propylaia & Parthenon.
  const [px, pz] = local2(f, -f.len * 0.17, -f.wid * 0.04);
  const promY = groundYAt(map, px, pz);
  const pedRing = localRect({ ...f, cx: px, cz: pz }, -m2u(2.4), m2u(2.4), -m2u(2.4), m2u(2.4));
  const pedMid = crepidoma(m, pedRing, promY - m2u(0.2), m2u(1.0), 2, L.marbleShade, m2u(0.45), promY - m2u(1.2));
  prism(m, localRect({ ...f, cx: px, cz: pz }, -m2u(1.8), m2u(1.8), -m2u(1.8), m2u(1.8)), pedMid, pedMid + m2u(1.8), L.marble, L.marbleShade);
  const statY = pedMid + m2u(1.8);
  // Draped bronze peplos, broader aegis torso, neck & Attic crested helmet, round shield & gilded spear.
  lathe(m, px, pz, [
    [m2u(0.95), statY], [m2u(0.82), statY + m2u(3.4)], [m2u(1.02), statY + m2u(5.2)],
    [m2u(0.45), statY + m2u(6.0)], [m2u(0.52), statY + m2u(6.8)], [m2u(0.32), statY + m2u(7.35)],
  ], 10, L.bronzePatina);
  m.box(px, statY + m2u(7.2), pz, m2u(0.28), m2u(0.75), m2u(1.05), L.gold, f.yaw);
  const [shx, shz] = local2({ ...f, cx: px, cz: pz }, -m2u(0.2), m2u(1.05));
  m.box(shx, statY + m2u(2.2), shz, m2u(0.3), m2u(2.3), m2u(2.1), L.bronze, f.yaw);
  const [spx, spz] = local2({ ...f, cx: px, cz: pz }, m2u(0.25), -m2u(1.05));
  m.box(spx, statY, spz, m2u(0.16), m2u(9.6), m2u(0.16), L.gold, f.yaw);

  // 5. Great Altar of Athena on the sanctuary terrace between Parthenon and Erechtheion.
  const [ax, az] = local2(f, f.len * 0.08, -f.wid * 0.06);
  const altY = groundYAt(map, ax, az);
  const altRing = localRect({ ...f, cx: ax, cz: az }, -m2u(3.4), m2u(3.4), -m2u(2.2), m2u(2.2));
  const altTop = crepidoma(m, altRing, altY, m2u(0.7), 2, L.marbleShade, m2u(0.38), altY - m2u(0.8));
  m.box(ax, altTop, az, m2u(5.2), m2u(1.2), m2u(3.0), L.marble, f.yaw);
  m.box(ax, altTop + m2u(1.2), az, m2u(5.6), m2u(0.24), m2u(3.4), L.marbleShade, f.yaw);
  m.box(ax, altTop + m2u(1.44), az, m2u(1.2), m2u(0.38), m2u(1.2), L.bronze, f.yaw);
  return Math.max(plateauY, statY + m2u(9.8));
}

/**
 * Parthenon (447-432 BC): 69.50 x 30.88 m stylobate over outward 3-step crepidoma, 8x17 entasis Doric peristyle,
 * hexastyle pronaos & opisthodomos, cella with continuous Panathenaic Ionic frieze & bronze double portals,
 * polychrome Doric entablature with sculpted metopes, recessed Aegean-blue tympanum & ribbed marble roof.
 */
export function drawParthenon(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, stylobate = b.rings[0] ?? [], f = frameOf(stylobate);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const styleY = crepidoma(m, stylobate, baseY, m2u(1.55), 3, L.marbleShade, m2u(0.7), skirtY);
  const colH = m2u(10.43), colR = m2u(0.95);
  const insetS = f.len / 2 - (colR + m2u(0.22)), insetT = f.wid / 2 - (colR + m2u(0.22));
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, insetS, -insetT), 17, styleY, colH, colR, "doric", L.marble, 10);
  colonnadeRow(m, local2(f, -insetS, insetT), local2(f, insetS, insetT), 17, styleY, colH, colR, "doric", L.marble, 10);
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, -insetS, insetT), 8, styleY, colH, colR, "doric", L.marble, 10);
  colonnadeRow(m, local2(f, insetS, -insetT), local2(f, insetS, insetT), 8, styleY, colH, colR, "doric", L.marble, 10);

  // Inner Pentelic marble cella with continuous Panathenaic Ionic frieze (1.02 m high) & monumental bronze portals.
  const cellaRing = localRect(f, -f.len * 0.36, f.len * 0.36, -f.wid * 0.31, f.wid * 0.31);
  prism(m, cellaRing, styleY, styleY + colH - m2u(1.45), L.marbleShade, L.marble);
  ionicEntablature(m, cellaRing, styleY + colH - m2u(1.45), m2u(1.2), L.tympanumBlue, true);
  for (const sign of [-1, 1] as const) {
    colonnadeRow(m, local2(f, sign * f.len * 0.4, -f.wid * 0.28), local2(f, sign * f.len * 0.4, f.wid * 0.28), 6, styleY, colH - m2u(0.35), m2u(0.68), "doric", L.marble, 8);
    const [dx, dz] = local2(f, sign * (f.len * 0.36 + m2u(0.08)), 0);
    m.box(dx, styleY, dz, m2u(0.32), m2u(7.6), m2u(4.9), L.marble, f.yaw);
    m.box(dx, styleY, dz, m2u(0.38), m2u(7.1), m2u(4.2), L.bronzeDark, f.yaw);
  }
  const entRing = localRect(f, -insetS - colR * 0.85, insetS + colR * 0.85, -insetT - colR * 0.85, insetT + colR * 0.85);
  const eaveY = doricEntablature(m, entRing, styleY + colH, m2u(3.25), true);
  return pedimentRoof(m, entRing, eaveY, m2u(3.55), L.marbleTile, L.marble, {
    acroteria: true, sculptures: true, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
    eaveOverhang: m2u(0.9), gableOverhang: m2u(0.75),
  });
}

/**
 * Erechtheion (421-406 BC): asymmetric split-level Ionic temple with Eleusinian blue-grey sculpted frieze,
 * East hexastyle portico (6.58 m), taller North tetrastyle portico (7.63 m) & carved North Doorway,
 * West facade with 4 engaged Ionic half-columns & bronze-grilled windows, and South Porch of the Caryatids.
 */
export function drawErechtheion(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const mainRing = localRect(f, -f.len * 0.42, f.len * 0.38, -f.wid * 0.28, f.wid * 0.24);
  const styleY = crepidoma(m, mainRing, baseY, m2u(1.05), 3, L.marbleShade, m2u(0.42), skirtY);
  const wallH = m2u(6.58);
  const cellaRing = localRect(f, -f.len * 0.36, f.len * 0.24, -f.wid * 0.25, f.wid * 0.21);
  prism(m, cellaRing, styleY, styleY + wallH, L.marble, L.marble);
  const entTop = ionicEntablature(m, mainRing, styleY + wallH, m2u(1.25), L.eleusinian, true);

  // East hexastyle Ionic portico (6 columns, 6.58 m) + bronze cella doorway.
  colonnadeRow(m, local2(f, f.len * 0.35, -f.wid * 0.24), local2(f, f.len * 0.35, f.wid * 0.2), 6, styleY, wallH, m2u(0.32), "ionic", L.marble, 8);
  const [edx, edz] = local2(f, f.len * 0.245, -f.wid * 0.02);
  m.box(edx, styleY, edz, m2u(0.24), m2u(4.4), m2u(2.1), L.bronzeDark, f.yaw);

  // West facade facing Pandroseion: tall podium wall with 4 engaged Ionic half-columns & 3 bronze-grilled windows.
  const westS = -f.len * 0.365;
  const winY = styleY + m2u(2.4), winH = wallH - m2u(2.4);
  colonnadeRow(m, local2(f, westS, -f.wid * 0.22), local2(f, westS, f.wid * 0.18), 4, winY, winH, m2u(0.28), "ionic", L.marbleWarm, 8);
  for (let i = 0; i < 3; i++) {
    const wt = -f.wid * 0.22 + ((i + 0.5) / 3) * (f.wid * 0.4);
    const [wx, wz] = local2(f, westS - m2u(0.05), wt);
    m.box(wx, winY + m2u(0.2), wz, m2u(0.18), winH - m2u(0.6), m2u(1.4), L.bronzeDark, f.yaw);
  }

  // Taller North tetrastyle Ionic porch (7.63 m columns) on lower north terrace + monumental carved North Doorway.
  const northRing = localRect(f, -f.len * 0.44, -f.len * 0.04, -f.wid * 0.58, -f.wid * 0.24);
  const northStyle = crepidoma(m, northRing, baseY - m2u(1.05), m2u(0.85), 3, L.marbleShade, m2u(0.36), skirtY);
  const northH = m2u(7.63);
  colonnadeRow(m, local2(f, -f.len * 0.41, -f.wid * 0.54), local2(f, -f.len * 0.07, -f.wid * 0.54), 4, northStyle, northH, m2u(0.36), "ionic", L.marble, 8);
  for (const s of [-f.len * 0.41, -f.len * 0.07]) {
    const [cx, cz] = local2(f, s, -f.wid * 0.39);
    ionicColumn(m, cx, northStyle, cz, m2u(0.36), northH, L.marble, 8);
  }
  const [ndx, ndz] = local2(f, -f.len * 0.24, -f.wid * 0.255);
  m.box(ndx, northStyle, ndz, m2u(2.9), m2u(5.1), m2u(0.36), L.marbleWarm, f.yaw);
  m.box(ndx, northStyle, ndz, m2u(2.35), m2u(4.7), m2u(0.42), L.bronzeDark, f.yaw);
  const northEntTop = ionicEntablature(m, northRing, northStyle + northH, m2u(1.18), L.eleusinian, true);
  pedimentRoof(m, northRing, northEntTop, m2u(1.55), L.marbleTile, L.marble, {
    acroteria: false, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
  });

  // South Porch of the Caryatids: moulded podium + 6 sculpted draped korai + flat dentil canopy.
  const caryRing = localRect(f, -f.len * 0.32, -f.len * 0.02, f.wid * 0.21, f.wid * 0.46);
  const podH = m2u(2.2), koraiH = m2u(2.32);
  prism(m, expandRing(caryRing, m2u(0.25)), skirtY, styleY, L.limestone, L.limestone);
  prism(m, caryRing, styleY, styleY + podH, L.marbleShade, L.marble);
  prism(m, expandRing(caryRing, m2u(0.2)), styleY + podH - m2u(0.24), styleY + podH, L.marble, L.marble);
  const koraiPts: Point2[] = [
    local2(f, -f.len * 0.29, f.wid * 0.42), local2(f, -f.len * 0.21, f.wid * 0.42),
    local2(f, -f.len * 0.13, f.wid * 0.42), local2(f, -f.len * 0.05, f.wid * 0.42),
    local2(f, -f.len * 0.29, f.wid * 0.3), local2(f, -f.len * 0.05, f.wid * 0.3),
  ];
  for (const [kx, kz] of koraiPts) {
    const ky = styleY + podH;
    lathe(m, kx, kz, [
      [m2u(0.32), ky], [m2u(0.28), ky + koraiH * 0.56], [m2u(0.33), ky + koraiH * 0.72],
      [m2u(0.18), ky + koraiH * 0.82], [m2u(0.22), ky + koraiH * 0.92], [m2u(0.31), ky + koraiH],
    ], 8, L.marbleWarm);
  }
  prism(m, expandRing(caryRing, m2u(0.34)), styleY + podH + koraiH, styleY + podH + koraiH + m2u(0.95), L.marble, L.marbleTile);

  // Main pedimented roof + Pandroseion low marble precinct wall & sacred olive tree of Athena.
  const peak = pedimentRoof(m, mainRing, entTop, m2u(2.15), L.marbleTile, L.marble, {
    acroteria: true, sculptures: true, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
  });
  const [ox, oz] = local2(f, -f.len * 0.56, 0);
  precinctOliveTree(m, ox, groundYAt(map, ox, oz), oz, 1.15);
  return peak;
}

/**
 * Propylaia (437-432 BC, Mnesikles): monumental Doric-Ionic Acropolis gateway with stepped east-west level
 * transition, 5-gateway cross-wall, inner Ionic colonnade, full North Pinakotheke gallery wing (with doorway
 * and flanking windows), and truncated open-air South Wing respecting the Temple of Athena Nike.
 */
export function drawPropylaia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const centerRing = localRect(f, -f.len * 0.36, f.len * 0.36, -f.wid * 0.34, f.wid * 0.34);
  const styleY = crepidoma(m, centerRing, baseY, m2u(1.3), 3, L.marbleShade, m2u(0.5), skirtY);
  const colH = m2u(8.8), colR = m2u(0.72);
  // West (lower) and East (stepped higher) hexastyle Doric facades with entasis columns.
  colonnadeRow(m, local2(f, -(f.len * 0.36 - colR - m2u(0.15)), -f.wid * 0.3), local2(f, -(f.len * 0.36 - colR - m2u(0.15)), f.wid * 0.3), 6, styleY, colH, colR, "doric", L.marble, 10);
  const eastStepY = styleY + m2u(1.1);
  prism(m, localRect(f, f.len * 0.14, f.len * 0.36, -f.wid * 0.34, f.wid * 0.34), styleY, eastStepY, L.eleusinian, L.marble);
  colonnadeRow(m, local2(f, f.len * 0.36 - colR - m2u(0.15), -f.wid * 0.3), local2(f, f.len * 0.36 - colR - m2u(0.15), f.wid * 0.3), 6, eastStepY, colH - m2u(0.5), colR, "doric", L.marble, 10);

  // Flanking marble side walls, 5-gateway cross-wall piers, and 3 pairs of tall inner Ionic columns.
  for (const side of [-1, 1] as const) {
    prism(m, localRect(f, -f.len * 0.26, f.len * 0.26, side * f.wid * 0.26, side * f.wid * 0.34), styleY, styleY + colH, L.marbleShade, L.marble);
    colonnadeRow(m, local2(f, -f.len * 0.18, side * f.wid * 0.11), local2(f, f.len * 0.1, side * f.wid * 0.11), 3, styleY, colH + m2u(0.6), m2u(0.45), "ionic", L.marble, 8);
    // Cross-wall piers framing the central chariot passage and flanking pedestrian doors.
    prism(m, localRect(f, f.len * 0.11, f.len * 0.16, side * f.wid * 0.12, side * f.wid * 0.26), styleY, styleY + colH, L.marble, L.marble);
  }
  const eaveY = doricEntablature(m, centerRing, styleY + colH, m2u(2.15));
  const peak = pedimentRoof(m, centerRing, eaveY, m2u(2.6), L.marbleTile, L.marble, {
    acroteria: false, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
    eaveOverhang: m2u(0.7), gableOverhang: m2u(0.6),
  });

  // North Pinakotheke wing (-v): enclosed picture gallery with 3-column south-facing Doric porch, doorway & 2 windows.
  const northWing = localRect(f, -f.len * 0.58, -f.len * 0.22, -f.wid * 0.72, -f.wid * 0.34);
  const nStyle = crepidoma(m, northWing, baseY, m2u(1.0), 3, L.marbleShade, m2u(0.35), skirtY);
  const wingH = m2u(6.8);
  prism(m, localRect(f, -f.len * 0.56, -f.len * 0.24, -f.wid * 0.7, -f.wid * 0.45), nStyle, nStyle + wingH, L.marble, L.marble);
  colonnadeRow(m, local2(f, -f.len * 0.54, -f.wid * 0.38), local2(f, -f.len * 0.26, -f.wid * 0.38), 3, nStyle, wingH, m2u(0.4), "doric", L.marble, 8);
  const [pdx, pdz] = local2(f, -f.len * 0.4, -f.wid * 0.445);
  m.box(pdx, nStyle, pdz, m2u(2.0), m2u(3.9), m2u(0.24), L.bronzeDark, f.yaw);
  for (const ws of [-f.len * 0.5, -f.len * 0.3]) {
    const [wx, wz] = local2(f, ws, -f.wid * 0.445);
    m.box(wx, nStyle + m2u(1.8), wz, m2u(1.2), m2u(1.9), m2u(0.22), L.bronzeDark, f.yaw);
  }
  const nEave = doricEntablature(m, northWing, nStyle + wingH, m2u(1.3));
  pedimentRoof(m, northWing, nEave, m2u(1.6), L.marbleTile, L.marble, { acroteria: false, sculptures: false });

  // Truncated open-air South Wing (+v): shallower 3-column Doric vestibule stepping aside for the Athena Nike sanctuary.
  const southWing = localRect(f, -f.len * 0.5, -f.len * 0.24, f.wid * 0.34, f.wid * 0.56);
  const sStyle = crepidoma(m, southWing, baseY, m2u(1.0), 3, L.marbleShade, m2u(0.35), skirtY);
  prism(m, localRect(f, -f.len * 0.28, -f.len * 0.24, f.wid * 0.34, f.wid * 0.54), sStyle, sStyle + wingH, L.marble, L.marble);
  colonnadeRow(m, local2(f, -f.len * 0.48, f.wid * 0.38), local2(f, -f.len * 0.26, f.wid * 0.38), 3, sStyle, wingH, m2u(0.4), "doric", L.marble, 8);
  colonnadeRow(m, local2(f, -f.len * 0.48, f.wid * 0.38), local2(f, -f.len * 0.48, f.wid * 0.52), 2, sStyle, wingH, m2u(0.4), "doric", L.marble, 8);
  const sEave = doricEntablature(m, southWing, sStyle + wingH, m2u(1.3));
  pedimentRoof(m, southWing, sEave, m2u(1.4), L.marbleTile, L.marble, { acroteria: false, sculptures: false });
  return peak;
}
