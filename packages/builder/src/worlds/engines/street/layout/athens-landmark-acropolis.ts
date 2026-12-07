// Acropolis of Athens (c. 400 BC) bespoke 3D landmarks seated on the real Copernicus DEM massif:
// - Acropolis Kimonian & Themistoclean circuit walls, western processional ramp, Temple of Athena Nike & Athena Promachos
// - Parthenon (69.5 x 30.9 m stylobate, outward 3-step crepidoma, 8x17 Doric peristyle, polychrome frieze, recessed pediment & ribbed marble roof)
// - Erechtheion (split-level Ionic temple, Eleusinian frieze, East & North porticoes, South Porch of the Caryatids, sacred olive tree)
// - Propylaia (monumental hexastyle Doric/Ionic gateway with Pinakotheke north wing & south wing)
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { cap, facing, polygon, prism } from "./amsterdam-landmark-kit.ts";
import {
  colonnadeRow, crepidoma, doricEntablature, expandRing, frameOf, groundYAt, ionicColumn,
  landmarkElevation, local2, localRect, m2u, pedimentRoof, precinctOliveTree,
} from "./athens-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const ACROPOLIS_ROCK_TOP = m2u(6.0);
export const PARTHENON_TOP = m2u(18.8);
export const ERECHTHEION_TOP = m2u(11.2);
export const PROPYLAIA_TOP = m2u(13.8);

// Draws one continuous, gap-free mitered ashlar wall along an open polyline (outer wall face, inner wall face,
// walkway top, and continuous raised limestone parapet), gripping the cliff edge down to `footAt`.
function drawContinuousCircuitWall(
  m: CitySolids,
  pts: readonly Point2[],
  thick: number,
  footAt: (p: Point2) => number,
  topAt: (p: Point2) => number,
  wallColor: string,
  capColor: string,
): void {
  const n = pts.length;
  if (n < 2) return;
  const half = thick / 2;
  // Compute outward-pointing unit normals per segment (assuming CCW order around the plateau -> right side is outward).
  const segN: Point2[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    // In XZ (+x east, +z south), CCW polygon has interior on the left (-dz, dx) and exterior on the right (dz, -dx).
    segN.push([dz / len, -dx / len]);
  }
  const outerPts: Point2[] = [], innerPts: Point2[] = [];
  const capOutPts: Point2[] = [], capInPts: Point2[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const n0 = segN[Math.max(0, i - 1)]!;
    const n1 = segN[Math.min(segN.length - 1, i)]!;
    let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
    const mLen = Math.hypot(mx, mz);
    let scale = 1;
    if (mLen > 1e-4) {
      mx /= mLen;
      mz /= mLen;
      const dot = mx * n1[0] + mz * n1[1];
      scale = Math.min(1.8, 1 / Math.max(0.45, dot));
    } else {
      [mx, mz] = n1;
    }
    outerPts.push([p[0] + mx * half * scale, p[1] + mz * half * scale]);
    innerPts.push([p[0] - mx * half * scale, p[1] - mz * half * scale]);
    capOutPts.push([p[0] + mx * (half * 1.05) * scale, p[1] + mz * (half * 1.05) * scale]);
    capInPts.push([p[0] + mx * (half * 0.15) * scale, p[1] + mz * (half * 0.15) * scale]);
  }
  const feet = pts.map(footAt);
  const tops = pts.map(topAt);
  const paraH = m2u(1.25);
  const p3 = (p: Point2, y: number): Point3 => [p[0], y, p[1]];
  for (let i = 0; i + 1 < n; i++) {
    const o0 = outerPts[i]!, o1 = outerPts[i + 1]!, i0 = innerPts[i]!, i1 = innerPts[i + 1]!;
    const co0 = capOutPts[i]!, co1 = capOutPts[i + 1]!, ci0 = capInPts[i]!, ci1 = capInPts[i + 1]!;
    const f0 = feet[i]!, f1 = feet[i + 1]!, t0 = tops[i]!, t1 = tops[i + 1]!;
    const [nx, nz] = segN[i]!;
    const outLight = facing([nx, nz]);
    const inLight = facing([-nx, -nz]);
    // Main ashlar retaining curtain wall (outer cliff face, inner sanctuary face, top wall-walk).
    m.face([p3(o0, f0), p3(o1, f1), p3(o1, t1), p3(o0, t0)], wallColor, outLight);
    m.face([p3(i1, f1), p3(i0, f0), p3(i0, t0), p3(i1, t1)], wallColor, inLight);
    m.face([p3(o0, t0), p3(o1, t1), p3(i1, t1), p3(i0, t0)], capColor, 0.96);
    // Continuous crowning limestone parapet along the outer crest.
    m.face([p3(co0, t0), p3(co1, t1), p3(co1, t1 + paraH), p3(co0, t0 + paraH)], capColor, outLight * 1.02);
    m.face([p3(ci1, t1), p3(ci0, t0), p3(ci0, t0 + paraH), p3(ci1, t1 + paraH)], wallColor, inLight);
    m.face([p3(co0, t0 + paraH), p3(co1, t1 + paraH), p3(ci1, t1 + paraH), p3(ci0, t0 + paraH)], capColor, 1.0);
  }
  // Cap the two gate-junction ends where the circuit wall meets the Propylaia wings.
  for (const endIdx of [0, n - 1] as const) {
    const o = outerPts[endIdx]!, inn = innerPts[endIdx]!, fY = feet[endIdx]!, tY = tops[endIdx]!;
    m.face([p3(o, fY), p3(inn, fY), p3(inn, tY), p3(o, tY)], wallColor, 0.85);
  }
}

/** Acropolis Kimonian & Themistoclean continuous limestone circuit wall, Propylaia gate junction, ramp, Athena Nike & Promachos. */
export function drawAcropolisRock(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { maxY } = landmarkElevation(map, b);
  const plateauY = maxY + m2u(0.35);

  // 1. One continuous mitered limestone circuit wall along the Acropolis cliff rim, opening at the Propylaia gate on the west.
  const prop = map.buildings.find((item) => item.name === "Propylaia");
  const propCx = prop ? prop.centre[0] : local2(f, -f.len * 0.42, 0)[0];
  const propCz = prop ? prop.centre[1] : f.cz;
  const gateHalfZ = prop ? (prop.box[3] - prop.box[2]) * 0.52 + m2u(1.2) : m2u(12.5);
  const westX = prop ? prop.box[0] + m2u(2.0) : outer[0]?.[0] ?? f.cx - f.len / 2;

  // Order outer vertices starting from the NW vertex (smallest x among north vertices) going CCW around N -> E -> S -> SW.
  let startIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < outer.length; i++) {
    const [x, z] = outer[i]!;
    if (z <= propCz) {
      const score = x * 2 + z;
      if (score < bestScore) { bestScore = score; startIdx = i; }
    }
  }
  const ordered: Point2[] = [];
  for (let i = 0; i < outer.length; i++) ordered.push(outer[(startIdx + i) % outer.length]!);
  // Ensure the polyline traverses N -> E -> S (increasing x first) so the west gap is cleanly between the last and first points.
  if (ordered.length >= 3 && ordered[1]![0] < ordered[0]![0] - 1) {
    ordered.reverse();
    ordered.unshift(ordered.pop()!);
  }
  // Subdivide each rim edge into smooth ~18 m spans so the wall bottom follows the cliff contour continuously.
  const circuitPts: Point2[] = [[propCx, propCz - gateHalfZ], [westX, propCz - gateHalfZ - m2u(1.5)]];
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i]!;
    circuitPts.push(a);
    if (i + 1 < ordered.length) {
      const c = ordered[i + 1]!;
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const segs = Math.max(1, Math.ceil(len / m2u(18)));
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        circuitPts.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]);
      }
    }
  }
  circuitPts.push([westX, propCz + gateHalfZ + m2u(1.5)], [propCx, propCz + gateHalfZ]);

  drawContinuousCircuitWall(
    m,
    circuitPts,
    m2u(2.4),
    (p) => Math.min(groundYAt(map, p[0], p[1]) - m2u(6.5), plateauY - m2u(12.0)),
    () => plateauY + m2u(1.1),
    L.limestone,
    L.marbleShade,
  );

  // 2. Stepped western processional ramp climbing from the Panathenaic Way up to the Propylaia gate threshold.
  const rampSteps = 10;
  const footPt: Point2 = [westX - m2u(34), propCz + m2u(1.5)];
  const headPt: Point2 = [westX + m2u(1.5), propCz];
  const footY = groundYAt(map, footPt[0], footPt[1]);
  const headY = groundYAt(map, headPt[0], headPt[1]);
  const rampYaw = Math.atan2(headPt[1] - footPt[1], headPt[0] - footPt[0]);
  const rampLen = Math.hypot(headPt[0] - footPt[0], headPt[1] - footPt[1]);
  for (let i = 0; i < rampSteps; i++) {
    const t = (i + 0.5) / rampSteps;
    const rx = footPt[0] + (headPt[0] - footPt[0]) * t;
    const rz = footPt[1] + (headPt[1] - footPt[1]) * t;
    const stepTop = footY + (headY - footY) * ((i + 1) / rampSteps) + m2u(0.3);
    const stepBase = Math.min(groundYAt(map, rx, rz) - m2u(2.0), stepTop - m2u(1.5));
    m.box(rx, stepBase, rz, rampLen / rampSteps + 0.25, stepTop - stepBase, m2u(11.0), L.limestone, rampYaw);
  }

  // 3. Temple of Athena Nike on the projecting southwest Pyrgos bastion beside the Propylaia south wing.
  const nx = westX - m2u(5.5), nz = propCz + gateHalfZ + m2u(4.5);
  const nikeGround = groundYAt(map, nx, nz);
  const nikeBaseY = Math.max(nikeGround + m2u(3.2), plateauY - m2u(1.2));
  m.box(nx, nikeGround - m2u(7.0), nz, m2u(13.0), nikeBaseY - (nikeGround - m2u(7.0)), m2u(9.6), L.limestone, f.yaw);
  const nikeFrame = { ...f, cx: nx, cz: nz };
  const nikeRing = localRect(nikeFrame, -m2u(4.1), m2u(4.1), -m2u(2.7), m2u(2.7));
  const nikeStyle = crepidoma(m, nikeRing, nikeBaseY, m2u(0.9), 3, L.marbleShade, m2u(0.38));
  const nikeColH = m2u(4.05);
  colonnadeRow(m, local2(nikeFrame, -m2u(3.6), -m2u(2.2)), local2(nikeFrame, -m2u(3.6), m2u(2.2)), 4, nikeStyle, nikeColH, m2u(0.26), "ionic", L.marble);
  colonnadeRow(m, local2(nikeFrame, m2u(3.6), -m2u(2.2)), local2(nikeFrame, m2u(3.6), m2u(2.2)), 4, nikeStyle, nikeColH, m2u(0.26), "ionic", L.marble);
  prism(m, localRect(nikeFrame, -m2u(2.1), m2u(2.1), -m2u(2.0), m2u(2.0)), nikeStyle, nikeStyle + nikeColH, L.marble, L.marble);
  prism(m, expandRing(nikeRing, m2u(0.18)), nikeStyle + nikeColH, nikeStyle + nikeColH + m2u(0.95), L.marble, L.marble);
  pedimentRoof(m, nikeRing, nikeStyle + nikeColH + m2u(0.95), m2u(1.45), L.marbleTile, L.marble, { acroteria: true, sculptures: false });

  // 4. Colossal bronze statue of Athena Promachos (9 m tall) between Propylaia and Parthenon.
  const [px, pz] = local2(f, -f.len * 0.17, -f.wid * 0.04);
  const promY = groundYAt(map, px, pz);
  m.box(px, promY - m2u(0.6), pz, m2u(4.8), m2u(3.0), m2u(4.8), L.marbleShade, f.yaw);
  m.box(px, promY + m2u(2.4), pz, m2u(1.7), m2u(6.4), m2u(1.5), L.bronzePatina, f.yaw);
  m.box(px, promY + m2u(8.8), pz, m2u(1.1), m2u(1.4), m2u(1.1), L.bronze, f.yaw);
  m.box(px + m2u(1.1), promY + m2u(2.4), pz, m2u(0.18), m2u(9.6), m2u(0.18), L.gold, f.yaw);
  return Math.max(plateauY, promY + m2u(12.2));
}

/**
 * Parthenon (447-432 BC): 69.5 x 30.9 m stylobate crowned over an outward-projecting 3-step crepidoma,
 * 8x17 Doric peristyle sitting squarely on the stylobate, hexastyle pronaos & opisthodomos, polychrome
 * Doric entablature, recessed Aegean-blue tympanum with stepped marble sculptures, overhanging raking
 * cornices, ribbed Pentelic marble roof tiles and gilded bronze acroteria.
 */
export function drawParthenon(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, stylobate = b.rings[0] ?? [], f = frameOf(stylobate);
  const { baseY, skirtY } = landmarkElevation(map, b);
  // 1. Outward-projecting 3-step Pentelic marble crepidoma (1.55 m tall, 0.70 m treads outside the 69.5 x 30.9 m stylobate).
  const styleY = crepidoma(m, stylobate, baseY, m2u(1.55), 3, L.marbleShade, m2u(0.7), skirtY);
  // 2. Peristyle: 8 columns across short facades, 17 along long flanks, seated squarely on the stylobate.
  const colH = m2u(10.43), colR = m2u(0.95);
  const insetS = f.len / 2 - (colR + m2u(0.22)), insetT = f.wid / 2 - (colR + m2u(0.22));
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, insetS, -insetT), 17, styleY, colH, colR, "doric", L.marble);
  colonnadeRow(m, local2(f, -insetS, insetT), local2(f, insetS, insetT), 17, styleY, colH, colR, "doric", L.marble);
  colonnadeRow(m, local2(f, -insetS, -insetT), local2(f, -insetS, insetT), 8, styleY, colH, colR, "doric", L.marble);
  colonnadeRow(m, local2(f, insetS, -insetT), local2(f, insetS, insetT), 8, styleY, colH, colR, "doric", L.marble);
  // 3. Inner Pentelic marble cella (Hekatompedos naos + Parthenon chamber) with hexastyle pronaos & opisthodomos.
  const cellaRing = localRect(f, -f.len * 0.36, f.len * 0.36, -f.wid * 0.31, f.wid * 0.31);
  prism(m, cellaRing, styleY, styleY + colH - m2u(0.25), L.marbleShade, L.marble);
  for (const sign of [-1, 1] as const) {
    colonnadeRow(m, local2(f, sign * f.len * 0.4, -f.wid * 0.28), local2(f, sign * f.len * 0.4, f.wid * 0.28), 6, styleY, colH - m2u(0.35), m2u(0.68), "doric", L.marble);
  }
  // 4. Polychrome Doric entablature (3.25 m tall: architrave, blue triglyphs, red metopes, overhanging geison).
  const entRing = localRect(f, -insetS - colR * 0.85, insetS + colR * 0.85, -insetT - colR * 0.85, insetT + colR * 0.85);
  const eaveY = doricEntablature(m, entRing, styleY + colH, m2u(3.25));
  // 5. Recessed pedimented Pentelic marble roof with eave overhang, raking cornices, ribbed tiles & acroteria.
  return pedimentRoof(m, entRing, eaveY, m2u(3.55), L.marbleTile, L.marble, {
    acroteria: true,
    sculptures: true,
    tympanumColor: L.tympanumBlue,
    ribColor: L.marbleTileRib,
    eaveOverhang: m2u(0.9),
    gableOverhang: m2u(0.75),
  });
}

/** Erechtheion (421-406 BC): asymmetric split-level Ionic temple with Eleusinian frieze, East & North porticoes & Caryatids. */
export function drawErechtheion(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const mainRing = localRect(f, -f.len * 0.42, f.len * 0.38, -f.wid * 0.28, f.wid * 0.24);
  const styleY = crepidoma(m, mainRing, baseY, m2u(1.05), 3, L.marbleShade, m2u(0.42), skirtY);
  const wallH = m2u(6.6);
  // Central Pentelic marble cella with dark Eleusinian blue-grey limestone frieze band.
  prism(m, localRect(f, -f.len * 0.34, f.len * 0.24, -f.wid * 0.25, f.wid * 0.21), styleY, styleY + wallH, L.marble, L.marble);
  const entY = styleY + wallH;
  prism(m, mainRing, entY, entY + m2u(0.42), L.marble, L.marble);
  prism(m, mainRing, entY + m2u(0.42), entY + m2u(0.92), L.eleusinian, L.eleusinian);
  prism(m, expandRing(mainRing, m2u(0.35)), entY + m2u(0.92), entY + m2u(1.25), L.marble, L.marble);
  // East hexastyle Ionic portico (6 slender Ionic columns seated squarely on the stylobate).
  colonnadeRow(m, local2(f, f.len * 0.35, -f.wid * 0.24), local2(f, f.len * 0.35, f.wid * 0.2), 6, styleY, wallH, m2u(0.32), "ionic", L.marble);
  // Tall North tetrastyle Ionic porch projecting north at -v with pedimented ribbed marble roof.
  const northRing = localRect(f, -f.len * 0.44, -f.len * 0.04, -f.wid * 0.56, -f.wid * 0.24);
  const northStyle = crepidoma(m, northRing, baseY - m2u(0.6), m2u(0.85), 3, L.marbleShade, m2u(0.36), skirtY);
  const northH = wallH + m2u(0.8);
  colonnadeRow(m, local2(f, -f.len * 0.41, -f.wid * 0.52), local2(f, -f.len * 0.07, -f.wid * 0.52), 4, northStyle, northH, m2u(0.35), "ionic", L.marble);
  for (const s of [-f.len * 0.41, -f.len * 0.07]) {
    const [cx, cz] = local2(f, s, -f.wid * 0.38);
    ionicColumn(m, cx, northStyle, cz, m2u(0.35), northH, L.marble);
  }
  prism(m, northRing, northStyle + northH, northStyle + northH + m2u(0.45), L.marble, L.marble);
  prism(m, northRing, northStyle + northH + m2u(0.45), northStyle + northH + m2u(0.9), L.eleusinian, L.eleusinian);
  prism(m, expandRing(northRing, m2u(0.3)), northStyle + northH + m2u(0.9), northStyle + northH + m2u(1.18), L.marble, L.marble);
  pedimentRoof(m, northRing, northStyle + northH + m2u(1.18), m2u(1.55), L.marbleTile, L.marble, {
    acroteria: false, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
  });
  // South Porch of the Caryatids (6 draped korai on high moulded marble podium at +v).
  const caryRing = localRect(f, -f.len * 0.32, -f.len * 0.02, f.wid * 0.21, f.wid * 0.46);
  const podH = m2u(2.2), koraiH = m2u(2.35);
  prism(m, expandRing(caryRing, m2u(0.25)), skirtY, styleY, L.limestone, L.limestone);
  prism(m, caryRing, styleY, styleY + podH, L.marbleShade, L.marble);
  prism(m, expandRing(caryRing, m2u(0.18)), styleY + podH - m2u(0.22), styleY + podH, L.marble, L.marble);
  const koraiPts: Point2[] = [
    local2(f, -f.len * 0.29, f.wid * 0.42), local2(f, -f.len * 0.21, f.wid * 0.42),
    local2(f, -f.len * 0.13, f.wid * 0.42), local2(f, -f.len * 0.05, f.wid * 0.42),
    local2(f, -f.len * 0.29, f.wid * 0.3), local2(f, -f.len * 0.05, f.wid * 0.3),
  ];
  for (const [kx, kz] of koraiPts) {
    m.box(kx, styleY + podH, kz, m2u(0.56), koraiH * 0.68, m2u(0.48), L.marble, f.yaw);
    m.box(kx, styleY + podH + koraiH * 0.68, kz, m2u(0.36), koraiH * 0.22, m2u(0.36), L.marbleShade, f.yaw);
    m.box(kx, styleY + podH + koraiH * 0.9, kz, m2u(0.48), koraiH * 0.1, m2u(0.48), L.marble, f.yaw);
  }
  prism(m, expandRing(caryRing, m2u(0.35)), styleY + podH + koraiH, styleY + podH + koraiH + m2u(0.95), L.marble, L.marbleTile);
  // Main recessed pedimented roof + sacred olive tree of Athena in the Pandroseion just west.
  const peak = pedimentRoof(m, mainRing, entY + m2u(1.25), m2u(2.15), L.marbleTile, L.marble, {
    acroteria: true, sculptures: true, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
  });
  const [ox, oz] = local2(f, -f.len * 0.56, 0);
  precinctOliveTree(m, ox, groundYAt(map, ox, oz), oz, 1.15);
  return peak;
}

/** Propylaia (437-432 BC): monumental Doric-Ionic gateway of the Acropolis with Pinakotheke north wing & south wing. */
export function drawPropylaia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const centerRing = localRect(f, -f.len * 0.36, f.len * 0.36, -f.wid * 0.34, f.wid * 0.34);
  const styleY = crepidoma(m, centerRing, baseY, m2u(1.3), 3, L.marbleShade, m2u(0.5), skirtY);
  const colH = m2u(8.8), colR = m2u(0.72);
  // Hexastyle Doric west and east facades seated squarely on the central stylobate.
  for (const sign of [-1, 1] as const) {
    colonnadeRow(m, local2(f, sign * (f.len * 0.36 - colR - m2u(0.15)), -f.wid * 0.3),
      local2(f, sign * (f.len * 0.36 - colR - m2u(0.15)), f.wid * 0.3), 6, styleY, colH, colR, "doric", L.marble);
  }
  // Flanking solid marble side walls + inner Ionic colonnade along the Panathenaic ramp passage.
  for (const side of [-1, 1] as const) {
    const wallR = localRect(f, -f.len * 0.26, f.len * 0.26, side * f.wid * 0.26, side * f.wid * 0.34);
    prism(m, wallR, styleY, styleY + colH, L.marbleShade, L.marble);
    colonnadeRow(m, local2(f, -f.len * 0.16, side * f.wid * 0.1), local2(f, f.len * 0.16, side * f.wid * 0.1), 3, styleY, colH + m2u(0.6), m2u(0.45), "ionic", L.marble);
  }
  const eaveY = doricEntablature(m, centerRing, styleY + colH, m2u(2.15));
  const peak = pedimentRoof(m, centerRing, eaveY, m2u(2.6), L.marbleTile, L.marble, {
    acroteria: false, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
    eaveOverhang: m2u(0.7), gableOverhang: m2u(0.6),
  });
  // North Pinakotheke wing & South wing projecting west, each with crepidoma, Doric portico, entablature & ribbed pediment roof.
  for (const side of [-1, 1] as const) {
    const wing = localRect(f, -f.len * 0.56, -f.len * 0.24, side * f.wid * 0.34, side * f.wid * 0.68);
    const wingStyle = crepidoma(m, wing, baseY, m2u(1.0), 3, L.marbleShade, m2u(0.35), skirtY);
    const wingH = m2u(7.0);
    const wingBody = localRect(f, -f.len * 0.54, -f.len * 0.26, side * f.wid * 0.44, side * f.wid * 0.66);
    prism(m, wingBody, wingStyle, wingStyle + wingH, L.marble, L.marble);
    colonnadeRow(m, local2(f, -f.len * 0.52, side * f.wid * 0.38), local2(f, -f.len * 0.28, side * f.wid * 0.38), 3, wingStyle, wingH, m2u(0.42), "doric", L.marble);
    const wingEave = doricEntablature(m, wing, wingStyle + wingH, m2u(1.35));
    pedimentRoof(m, wing, wingEave, m2u(1.65), L.marbleTile, L.marble, {
      acroteria: false, sculptures: false, tympanumColor: L.tympanumBlue, ribColor: L.marbleTileRib,
    });
  }
  cap(m, polygon(f.cx, f.cz, m2u(1.2), 4), styleY + 0.02, L.marble);
  return peak;
}
