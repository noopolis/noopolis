// Acropolis of Athens (c. 400 BC) bespoke 3D landmarks seated on the real Copernicus DEM massif:
// - Acropolis Kimonian & Themistoclean circuit walls, western processional ramp, Temple of Athena Nike & Athena Promachos
// - Parthenon (69.5 x 30.9 m stylobate, outward 3-step crepidoma, 8x17 Doric peristyle, polychrome frieze, recessed pediment & ribbed marble roof)
// - Erechtheion (split-level Ionic temple, Eleusinian frieze, East & North porticoes, South Porch of the Caryatids, sacred olive tree)
// - Propylaia (monumental hexastyle Doric/Ionic gateway with Pinakotheke north wing & south wing)
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { cap, edgesOf, onEdge, polygon, prism } from "./amsterdam-landmark-kit.ts";
import {
  colonnadeRow, crepidoma, doricEntablature, expandRing, frameOf, ionicColumn,
  landmarkElevation, local2, localRect, m2u, pedimentRoof, precinctOliveTree, scaleRing,
} from "./athens-landmark-kit.ts";
import { groundYAt } from "./city-landscape.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

export const ACROPOLIS_ROCK_TOP = m2u(6.0);
export const PARTHENON_TOP = m2u(18.8);
export const ERECHTHEION_TOP = m2u(11.2);
export const PROPYLAIA_TOP = m2u(13.8);

/** Acropolis Kimonian & Themistoclean circuit fortification walls, western ramp, Athena Nike & Athena Promachos. */
export function drawAcropolisRock(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { maxY } = landmarkElevation(map, b);
  const plateauY = maxY + m2u(0.6);

  // 1. Sheer ashlar Kimonian & Themistoclean perimeter retaining walls gripping the real DEM Acropolis cliff.
  const wallRing = scaleRing(outer, 0.96);
  for (const e of edgesOf(wallRing, 0.8)) {
    const segs = Math.max(2, Math.ceil(e.length / m2u(22)));
    for (let i = 0; i < segs; i++) {
      const a = onEdge(e, (i * e.length) / segs, 0);
      const c = onEdge(e, ((i + 1) * e.length) / segs, 0);
      const mid: Point2 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
      const groundHere = groundYAt(map, mid[0], mid[1]);
      const wallTop = Math.max(groundHere + m2u(2.2), plateauY - m2u(2.2));
      const wallFoot = Math.min(groundHere - m2u(6.5), wallTop - m2u(10.5));
      const segLen = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const yaw = Math.atan2(c[1] - a[1], c[0] - a[0]);
      // Heavy retaining wall + crowning parapet + external buttress pier.
      m.box(mid[0], wallFoot, mid[1], segLen + 0.15, wallTop - wallFoot, m2u(2.0), L.limestone, yaw);
      m.box(mid[0], wallTop, mid[1], segLen + 0.15, m2u(1.3), m2u(0.95), L.limestoneDark, yaw);
      const [bx, bz] = onEdge(e, ((i + 0.5) * e.length) / segs, m2u(1.15));
      m.box(bx, wallFoot, bz, m2u(2.4), wallTop - wallFoot + m2u(0.4), m2u(1.6), L.limestoneDark, yaw);
    }
  }

  // 2. Stepped western processional ramp climbing from the Panathenaic Way up to the Propylaia threshold.
  const rampSteps = 8;
  const footPt = local2(f, -f.len * 0.58, m2u(3));
  const headPt = local2(f, -f.len * 0.36, m2u(3));
  const footY = groundYAt(map, footPt[0], footPt[1]);
  const headY = groundYAt(map, headPt[0], headPt[1]);
  for (let i = 0; i < rampSteps; i++) {
    const t = (i + 0.5) / rampSteps;
    const [rx, rz] = [footPt[0] + (headPt[0] - footPt[0]) * t, footPt[1] + (headPt[1] - footPt[1]) * t];
    const stepTop = footY + (headY - footY) * ((i + 1) / rampSteps) + m2u(0.5);
    const stepBase = groundYAt(map, rx, rz) - m2u(2.5);
    m.box(rx, stepBase, rz, Math.hypot(headPt[0] - footPt[0], headPt[1] - footPt[1]) / rampSteps + 0.25, stepTop - stepBase, m2u(12.0), L.limestone, f.yaw);
  }

  // 3. Temple of Athena Nike on the projecting southwest Pyrgos bastion (8.17 x 5.40 m amphiprostyle Ionic).
  const [nx, nz] = local2(f, -f.len * 0.44, f.wid * 0.24);
  const nikeGround = groundYAt(map, nx, nz);
  const nikeBaseY = nikeGround + m2u(4.2);
  m.box(nx, nikeGround - m2u(6.0), nz, m2u(13.5), m2u(10.2), m2u(9.6), L.limestone, f.yaw);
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
  m.box(px, promY - m2u(1.0), pz, m2u(4.8), m2u(3.4), m2u(4.8), L.marbleShade, f.yaw);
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
