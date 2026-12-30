// Imperial Rome (AD 320) temples and Imperial Fora landmarks: Temple of Saturn, Temple of Jupiter Optimus Maximus,
// Temple of Mars Ultor (with Subura firewall), Temple of Venus and Roma (back-to-back apsed twin cellae, decastyle
// peripteral colonnade under gilded bronze roof, enclosing granite porticoes), and Basilica Ulpia with Trajan's Column.
import { ancientPaint, type CitySolids } from "../../../shared/layout/index.ts";
import {
  ancientBasilica, ancientColumnRow, ancientPedimentRoof, subRect,
} from "./ancient-building-kit.ts";
import {
  band, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth,
  type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const TEMPLE_SATURN_TOP = metres(23);
export const TEMPLE_JUPITER_TOP = metres(34);
export const TEMPLE_MARS_TOP = metres(34);
export const TEMPLE_VENUS_ROMA_TOP = metres(32);
export const BASILICA_ULPIA_TOP = metres(42);

/** Lean gilded bronze quadriga silhouette (chariot + 4 horses) for temple and basilica pediment apexes. */
function drawQuadriga(m: CitySolids, f: LandmarkFrame, u: number, v: number, y: number, scale = 1): void {
  const g = ROME_STONES.giltBronze;
  const [cx, cz] = f.at(u - metres(0.55 * scale), v);
  m.box(cx, y, cz, metres(1.3 * scale), metres(1.8 * scale), metres(1.9 * scale), g, f.yaw);
  for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
    const [hx, hz] = f.at(u + metres(0.75 * scale), v + metres(offset * 0.65 * scale));
    m.box(hx, y, hz, metres(1.5 * scale), metres(1.55 * scale), metres(0.42 * scale), g, f.yaw);
    const [nx, nz] = f.at(u + metres(1.35 * scale), v + metres(offset * 0.65 * scale));
    m.box(nx, y + metres(1.2 * scale), nz, metres(0.45 * scale), metres(0.85 * scale), metres(0.36 * scale), g, f.yaw);
  }
}

/** Temple of Saturn (Aerarium treasury): high travertine podium, prostyle hexastyle Ionic pronaos with grey Mons Claudianus
 *  granite front shafts and pink Aswan granite flank shafts under white marble capitals, and gilded Triton acroteria. */
export function drawTempleSaturn(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, S = ROME_STONES, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podiumH = metres(6.2), colH = metres(11.0), entabH = metres(2.1), rise = metres(3.8);
  const podium = y0 + podiumH, eave = podium + colH, stairU = f.halfU * 0.68;

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, subRect(f, -f.halfU, stairU, -f.halfV, f.halfV), y0, podium, L.stone, L.marble);
  prism(m, subRect(f, -f.halfU * 1.03, stairU, -f.halfV * 1.03, f.halfV * 1.03), podium - metres(0.55), podium, L.marble, L.marble);
  // Aerarium treasury bronze door set into the high travertine podium flank.
  const [ax, az] = f.at(-f.halfU * 0.15, f.halfV + metres(0.1));
  m.box(ax, y0 + metres(0.8), az, metres(2.2), metres(3.4), metres(0.35), S.bronze, f.yaw);
  // Cheek-walled front marble staircase.
  for (const side of [-1, 1] as const) {
    const v0 = side > 0 ? f.halfV * 0.76 : -f.halfV, v1 = side > 0 ? f.halfV : -f.halfV * 0.76;
    prism(m, subRect(f, stairU, f.halfU, v0, v1), y0, podium, L.stone, L.marble);
  }
  for (let s = 0; s < 5; s++) {
    const u0 = stairU + (f.halfU - stairU) * (s / 5), u1 = stairU + (f.halfU - stairU) * ((s + 1) / 5);
    prism(m, subRect(f, u0, u1, -f.halfV * 0.76, f.halfV * 0.76), y0, y0 + podiumH * (1 - (s / 5) * 0.84), L.marble, L.marble);
  }

  // Travertine-and-stucco cella behind the deep prostyle pronaos + bronze portal.
  const cellaU0 = -f.halfU * 0.92, cellaU1 = f.halfU * 0.12, cellaV = f.halfV * 0.82;
  prism(m, subRect(f, cellaU0, cellaU1, -cellaV, cellaV), podium, eave - metres(0.2), S.stucco, L.marble);
  const [dx, dz] = f.at(cellaU1 + metres(0.18), 0);
  m.box(dx, podium, dz, metres(0.45), colH * 0.65, Math.min(cellaV * 0.68, metres(4.2)), S.bronze, f.yaw);

  // Hexastyle Ionic pronaos: 6 grey Mons Claudianus granite front shafts + 2 pink Aswan granite flank shafts per side.
  const colR = metres(0.56), frontU = stairU - colR - metres(0.22), flankV = f.halfV - colR - metres(0.22);
  ancientColumnRow(m, f.at(frontU, -flankV), f.at(frontU, flankV), 6, podium, colH, colR, "ionic", S.greyGranite, L.marble, f.yaw);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(frontU - metres(3.3), side * flankV), f.at(cellaU1 + metres(0.8), side * flankV), 2, podium, colH, colR, "ionic", S.pinkGranite, L.marble, f.yaw);
  }

  const roofRing = subRect(f, -f.halfU * 0.96, stairU + metres(0.25), -f.halfV * 0.96, f.halfV * 0.96);
  prism(m, roofRing, eave, eave + entabH * 0.55, L.marble, L.marble);
  prism(m, subRect(f, -f.halfU * 0.99, stairU + metres(0.42), -f.halfV * 0.99, f.halfV * 0.99), eave + entabH * 0.55, eave + entabH, L.trim, L.marble);
  ancientPedimentRoof(m, roofRing, eave + entabH, rise, {
    roof: L.roof, rib: L.roofRib, gable: L.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });
  return y0 + TEMPLE_SATURN_TOP;
}

/** Temple of Jupiter Optimus Maximus on the Capitoline (Domitian's AD 82 Pentelic marble rebuild): colossal 62 x 53 m
 *  hexastyle peripteral sine postico temple with triple-deep pronaos, three gilded bronze Capitoline Triad doors,
 *  gilded bronze roof tiles, polychrome tympanum, and articulated gilded bronze quadriga. */
export function drawTempleJupiter(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podiumH = metres(5.8), colH = metres(16.2), entabH = metres(2.5), rise = metres(6.6);
  const podium = y0 + podiumH, eave = podium + colH, stairU = f.halfU * 0.7;

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, subRect(f, -f.halfU, stairU, -f.halfV, f.halfV), y0, podium, L.stone, L.marble);
  prism(m, subRect(f, -f.halfU * 1.02, stairU, -f.halfV * 1.02, f.halfV * 1.02), podium - metres(0.6), podium, L.marble, L.marble);
  for (const side of [-1, 1] as const) {
    const v0 = side > 0 ? f.halfV * 0.8 : -f.halfV, v1 = side > 0 ? f.halfV : -f.halfV * 0.8;
    prism(m, subRect(f, stairU, f.halfU, v0, v1), y0, podium, L.stone, L.marble);
  }
  for (let s = 0; s < 6; s++) {
    const u0 = stairU + (f.halfU - stairU) * (s / 6), u1 = stairU + (f.halfU - stairU) * ((s + 1) / 6);
    prism(m, subRect(f, u0, u1, -f.halfV * 0.8, f.halfV * 0.8), y0, y0 + podiumH * (1 - (s / 6) * 0.85), L.marble, L.marble);
  }

  // Sine postico solid rear wall + triple cella (Jupiter center, Juno and Minerva flanking) with gilded bronze doors.
  const cellaU0 = -f.halfU * 0.94, cellaU1 = f.halfU * 0.04, cellaV = f.halfV * 0.72;
  prism(m, subRect(f, cellaU0, cellaU1, -cellaV, cellaV), podium, eave - metres(0.2), L.wall, L.marble);
  // Solid rear peristyle wall (sine postico).
  prism(m, subRect(f, -f.halfU * 0.97, cellaU0, -f.halfV * 0.94, f.halfV * 0.94), podium, eave - metres(0.2), L.marble, L.marble);
  for (const [dv, dw, dh] of [[0, metres(4.6), colH * 0.68], [-cellaV * 0.56, metres(3.3), colH * 0.56], [cellaV * 0.56, metres(3.3), colH * 0.56]] as const) {
    const [dx, dz] = f.at(cellaU1 + metres(0.2), dv);
    m.box(dx, podium, dz, metres(0.5), dh, dw, S.giltBronze, f.yaw);
  }

  // Hexastyle Pentelic marble Corinthian facade + 3-row deep pronaos + flank colonnades (sine postico).
  const colR = metres(0.76), frontU = stairU - colR - metres(0.3), flankV = f.halfV - colR - metres(0.28);
  for (const rowFrac of [1, 0.72, 0.44]) {
    const ru = cellaU1 + (frontU - cellaU1) * rowFrac;
    ancientColumnRow(m, f.at(ru, -flankV), f.at(ru, flankV), 6, podium, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  }
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(frontU, side * flankV), f.at(cellaU0 + metres(1.2), side * flankV), 7, podium, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  }

  const roofRing = subRect(f, -f.halfU * 0.97, stairU + metres(0.3), -f.halfV * 0.97, f.halfV * 0.97);
  prism(m, roofRing, eave, eave + entabH * 0.55, L.marble, L.marble);
  prism(m, subRect(f, -f.halfU * 1.0, stairU + metres(0.5), -f.halfV * 1.0, f.halfV * 1.0), eave + entabH * 0.55, eave + entabH, L.trim, L.marble);
  ancientPedimentRoof(m, roofRing, eave + entabH, rise, {
    roof: S.giltBronze, rib: L.gold, gable: L.marble, tympanum: S.pompeianRed, gold: S.giltBronze, acroteria: true,
  });
  drawQuadriga(m, f, stairU - metres(0.15), 0, eave + entabH + rise + metres(0.3), 1.15);
  return y0 + TEMPLE_JUPITER_TOP;
}

/** Temple of Mars Ultor (octastyle peripteral sine postico) backed solidly into the 33 m dark peperino Subura firewall
 *  with travertine stringcourses, Arco dei Pantani passage arch, and flanking Forum of Augustus marble portico wings. */
export function drawTempleMarsUltor(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podiumH = metres(4.5), colH = metres(15.2), entabH = metres(2.2), rise = metres(5.0);
  const podium = y0 + podiumH, eave = podium + colH, stairU = f.halfU * 0.68;

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, subRect(f, -f.halfU, stairU, -f.halfV, f.halfV), y0, podium, L.marble, L.marble);
  for (const side of [-1, 1] as const) {
    const v0 = side > 0 ? f.halfV * 0.78 : -f.halfV, v1 = side > 0 ? f.halfV : -f.halfV * 0.78;
    prism(m, subRect(f, stairU, f.halfU, v0, v1), y0, podium, L.stone, L.marble);
  }
  for (let s = 0; s < 5; s++) {
    const u0 = stairU + (f.halfU - stairU) * (s / 5), u1 = stairU + (f.halfU - stairU) * ((s + 1) / 5);
    prism(m, subRect(f, u0, u1, -f.halfV * 0.78, f.halfV * 0.78), y0, y0 + podiumH * (1 - (s / 5) * 0.84), L.marble, L.marble);
  }

  // Apsidal cella backed into the Subura firewall + monumental bronze portal.
  const cellaU0 = -f.halfU * 0.92, cellaU1 = f.halfU * 0.24, cellaV = f.halfV * 0.68;
  prism(m, subRect(f, cellaU0, cellaU1, -cellaV, cellaV), podium, eave - metres(0.2), L.wall, L.marble);
  const [dx, dz] = f.at(cellaU1 + metres(0.2), 0);
  m.box(dx, podium, dz, metres(0.45), colH * 0.66, metres(4.2), S.bronze, f.yaw);

  // Octastyle Corinthian front + 8-column flanks (sine postico: stops cleanly at the peperino firewall).
  const colR = metres(0.62), frontU = stairU - colR - metres(0.25), flankV = f.halfV - colR - metres(0.22);
  ancientColumnRow(m, f.at(frontU, -flankV), f.at(frontU, flankV), 8, podium, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(frontU, side * flankV), f.at(cellaU0 + metres(1.0), side * flankV), 8, podium, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  }

  const roofRing = subRect(f, -f.halfU * 0.95, stairU + metres(0.25), -f.halfV * 0.96, f.halfV * 0.96);
  prism(m, roofRing, eave, eave + entabH, L.marble, L.marble);
  ancientPedimentRoof(m, roofRing, eave + entabH, rise, {
    roof: L.roof, rib: L.roofRib, gable: L.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });

  // 33 m dark peperino/Gabine stone Subura firewall with travertine stringcourses & Arco dei Pantani passage.
  const fw = subRect(f, -f.halfU * 1.12, -f.halfU * 0.94, -f.halfV * 1.7, f.halfV * 1.7);
  retainingPlinth(m, map, fw, y0, ROME_TUFF_LOOK.wall);
  prism(m, fw, y0, y0 + metres(32), ROME_TUFF_LOOK.wall, ROME_TUFF_LOOK.stone);
  for (const e of edgesOf(fw)) {
    band(m, e, y0 + metres(10.5), metres(0.75), 0.14, L.stone);
    band(m, e, y0 + metres(21.5), metres(0.75), 0.14, L.stone);
    band(m, e, y0 + metres(31.2), metres(0.8), 0.18, L.stone);
    if (e.length > f.halfV * 2.5) {
      opening(m, e, { at: e.length * 0.84, y: y0 + metres(0.4), width: metres(4.2), height: metres(6.8), head: "round", glass: L.dark, frame: L.stone, arcSteps: 4 });
    }
  }
  return y0 + TEMPLE_MARS_TOP;
}

/** East retaining wall of Hadrian's Temple of Venus and Roma facing Area Colossei and the Colosseum:
 *  coursed travertine ashlar wall with stepped plinth, pilasters framing 7 vaulted substructure bays,
 *  stringcourse, cornice, parapet, and twin recessed double-flight corner staircases at the NE and SE ends. */
function drawVenusRomaEastWall(m: CitySolids, map: CityMap, f: LandmarkFrame, terraceH: number): void {
  const trav = ancientPaint("limestone", "#d3c3ab"), dress = ancientPaint("limestone", "#e0d1ba");
  const shade = ancientPaint("limestone", "#b8a791"), stepMat = ancientPaint("whiteMarble", ROME_MARBLE_LOOK.marble);
  const dark = ROME_TRAVERTINE_LOOK.dark;
  const [ex, ez] = f.at(f.halfU + metres(2), 0);
  const squareY = map.hasTerrain ? GROUND_Y + map.groundOffset(ex, ez) : 0;
  const footY = squareY - metres(0.8);
  const stairSpan = metres(15.4), stairInnerV = f.halfV - stairSpan, recessU = f.halfU - metres(2.55);

  // Central east ashlar retaining wall: stepped travertine plinth, main wall, mid stringcourse, cornice and parapet.
  prism(m, subRect(f, recessU, f.halfU + metres(0.65), -stairInnerV, stairInnerV), footY, squareY + metres(1.1), trav, dress);
  prism(m, subRect(f, recessU, f.halfU + metres(0.35), -stairInnerV, stairInnerV), squareY + metres(1.1), squareY + metres(2.1), trav, dress);
  prism(m, subRect(f, recessU, f.halfU, -stairInnerV, stairInnerV), squareY + metres(2.1), terraceH, trav, dress);
  const midY = squareY + (terraceH - squareY) * 0.52;
  prism(m, subRect(f, f.halfU - metres(0.2), f.halfU + metres(0.28), -stairInnerV, stairInnerV), midY - metres(0.45), midY + metres(0.2), dress, dress);
  prism(m, subRect(f, f.halfU - metres(0.2), f.halfU + metres(0.42), -stairInnerV, stairInnerV), terraceH - metres(0.95), terraceH, dress, dress);
  prism(m, subRect(f, f.halfU - metres(0.65), f.halfU + metres(0.08), -stairInnerV, stairInnerV), terraceH, terraceH + metres(1.15), dress, dress);

  // 8 travertine pilasters framing 7 recessed vaulted substructure niches across the east face.
  const bays = 7, spanV = stairInnerV * 2, pilW = metres(1.6);
  for (let i = 0; i <= bays; i++) {
    const pv = -stairInnerV + (spanV * i) / bays;
    prism(m, subRect(f, f.halfU - metres(0.1), f.halfU + metres(0.32), pv - pilW * 0.5, pv + pilW * 0.5),
      squareY + metres(2.1), terraceH - metres(0.95), dress, dress);
  }
  const eastA = f.at(f.halfU + metres(0.02), -stairInnerV), eastB = f.at(f.halfU + metres(0.02), stairInnerV);
  const eastEdge = { a: eastA, b: eastB, length: spanV, u: f.v, n: f.u };
  for (let i = 0; i < bays; i++) {
    const bayCenter = (spanV * (i + 0.5)) / bays;
    opening(m, eastEdge, {
      at: bayCenter, y: squareY + metres(2.3), width: metres(4.2), height: Math.min(metres(5.6), midY - squareY - metres(3.1)),
      head: "round", glass: dark, frame: shade, arcSteps: 14,
    });
  }

  // Twin recessed double-flight staircases at the NE (side=-1) and SE (side=+1) corners, open at step 1 to the square.
  const outerU0 = f.halfU - metres(1.05), outerU1 = f.halfU + metres(0.45);
  const innerU0 = recessU, innerU1 = f.halfU - metres(1.05);
  const entrySpan = metres(2.8);
  for (const side of [-1, 1] as const) {
    const cornerV = side * f.halfV;
    const vAt = (d: number): number => cornerV - side * d;
    const vSpan = (d0: number, d1: number): [number, number] => [Math.min(vAt(d0), vAt(d1)), Math.max(vAt(d0), vAt(d1))];
    // Back retaining wall behind stairwell + inner corner pier (only behind upper flight so foot of stairs stays open).
    const [allV0, allV1] = vSpan(0, stairSpan);
    prism(m, subRect(f, recessU - metres(0.3), recessU + metres(0.05), allV0, allV1), footY, terraceH, shade, dress);
    const [pierV0, pierV1] = vSpan(0, metres(1.0));
    prism(m, subRect(f, recessU, innerU1, pierV0, pierV1), footY, terraceH + metres(1.15), dress, dress);
    // Open marble entry landing at the foot of the stairs (open directly onto the square and corner, zero parapet blocking step 1).
    const [entryV0, entryV1] = vSpan(0, entrySpan);
    prism(m, subRect(f, outerU0, outerU1, entryV0, entryV1), footY, squareY + metres(0.2), trav, stepMat);
    prism(m, subRect(f, outerU1, outerU1 + metres(0.55), entryV0, entryV1), footY, squareY + metres(0.1), trav, stepMat);
    const [landV0, landV1] = vSpan(stairSpan - metres(2.6), stairSpan);
    prism(m, subRect(f, recessU, outerU1, landV0, landV1), footY, midY, trav, stepMat);
    prism(m, subRect(f, outerU1 - metres(0.35), outerU1, landV0, landV1), midY, midY + metres(1.05), dress, dress);
    // Lower outer flight: 10 marble steps climbing from open entry landing (squareY + 0.2 m) inward to mid-landing (midY).
    const steps = 10, run0 = entrySpan, run1 = stairSpan - metres(2.6);
    for (let s = 0; s < steps; s++) {
      const d0 = run0 + ((run1 - run0) * s) / steps, d1 = run0 + ((run1 - run0) * (s + 1)) / steps;
      const [sv0, sv1] = vSpan(d0, d1), topY = squareY + metres(0.2) + ((midY - squareY - metres(0.2)) * (s + 1)) / steps;
      const openFoot = s < 2;
      prism(m, subRect(f, outerU0, openFoot ? outerU1 : outerU1 - metres(0.3), sv0, sv1), footY, topY, trav, stepMat);
      if (!openFoot) prism(m, subRect(f, outerU1 - metres(0.3), outerU1, sv0, sv1), footY, topY + metres(0.85), dress, dress);
    }
    // Upper inner flight: 10 marble steps returning from mid-landing (midY) outward to terrace (terraceH).
    for (let s = 0; s < steps; s++) {
      const d0 = run1 - ((run1 - run0) * (s + 1)) / steps, d1 = run1 - ((run1 - run0) * s) / steps;
      const [sv0, sv1] = vSpan(d0, d1), topY = midY + ((terraceH - midY) * (s + 1)) / steps;
      prism(m, subRect(f, innerU0, innerU1, sv0, sv1), footY, topY, shade, stepMat);
    }
  }

  // Travertine terrace retaining wing north of the NE corner aligned with innerU1 so the NE stair foot stays wide open.
  const wingLen = metres(22), wingBays = 5, wingDepth = metres(12);
  for (let i = 0; i < wingBays; i++) {
    const v1 = -f.halfV - (wingLen * i) / wingBays, v0 = -f.halfV - (wingLen * (i + 1)) / wingBays;
    const vm = (v0 + v1) * 0.5;
    let maxHillY = squareY + metres(1.8);
    if (map.hasTerrain) {
      for (const du of [recessU - wingDepth, recessU - wingDepth * 0.5, recessU, innerU1]) {
        const [hx, hz] = f.at(du, vm);
        const hy = GROUND_Y + map.groundOffset(hx, hz);
        if (hy > maxHillY) maxHillY = hy;
      }
    }
    const wallTop = Math.min(terraceH - metres(1.5), maxHillY + metres(0.9));
    prism(m, subRect(f, recessU - wingDepth, innerU1, v0, v1), footY, wallTop, trav, dress);
    prism(m, subRect(f, innerU1 - metres(0.2), innerU1 + metres(0.32), v0, v1), footY, squareY + metres(1.05), trav, dress);
    prism(m, subRect(f, innerU1 - metres(0.25), innerU1 + metres(0.25), v0, v1), wallTop - metres(0.55), wallTop + metres(0.25), dress, dress);
  }
}

/** Temple of Venus and Roma (Maxentian vaulted restoration): vast 134 x 90 m terrace enclosed by grey granite
 *  porticoes, central decastyle peripteral colonnade (10x20) under a full gilded bronze gabled roof, and
 *  back-to-back twin cellae with semicircular apses (Roma Aeterna west, Venus Felix east). */
export function drawTempleVenusRoma(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const terraceH = y0 + metres(4.5), portH = metres(9.8), portRoofH = metres(1.6);
  const crepH = terraceH + metres(2.2), colH = metres(16.2), eave = crepH + colH, entab = metres(2.2), rise = metres(5.6);
  const recessU = f.halfU - metres(2.55), bodyRing = subRect(f, -f.halfU, recessU, -f.halfV, f.halfV);

  retainingPlinth(m, map, bodyRing, y0, ancientPaint("limestone", "#d3c3ab"));
  prism(m, bodyRing, y0, terraceH, ancientPaint("limestone", "#d3c3ab"), L.marble);
  drawVenusRomaEastWall(m, map, f, terraceH);
  // West Forum end staircase descending toward the Velia ridge.
  for (let s = 0; s < 3; s++) {
    const u0 = -f.halfU * (1.03 - s * 0.03), u1 = -f.halfU * (0.94 + s * 0.03);
    prism(m, subRect(f, Math.min(u0, u1), Math.max(u0, u1), -f.halfV * 0.34, f.halfV * 0.34), y0, y0 + metres(4.5) * (1 - s * 0.25), L.marble, L.marble);
  }

  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-f.halfU * 0.92, side * f.halfV * 0.87), f.at(f.halfU * 0.92, side * f.halfV * 0.87), 22, terraceH, portH, metres(0.52), "corinthian", S.greyGranite, L.marble, f.yaw);
    const v0 = side > 0 ? f.halfV * 0.82 : -f.halfV * 0.96, v1 = side > 0 ? f.halfV * 0.96 : -f.halfV * 0.82;
    prism(m, subRect(f, -f.halfU * 0.96, f.halfU * 0.96, v0, v1), terraceH + portH, terraceH + portH + portRoofH, L.marble, L.roof);
  }
  for (const end of [-1, 1] as const) {
    for (const side of [-1, 1] as const) {
      ancientColumnRow(m, f.at(end * f.halfU * 0.91, side * f.halfV * 0.32), f.at(end * f.halfU * 0.91, side * f.halfV * 0.82), 5, terraceH, portH, metres(0.52), "corinthian", S.greyGranite, L.marble, f.yaw);
      const u0 = end > 0 ? f.halfU * 0.86 : -f.halfU * 0.96, u1 = end > 0 ? f.halfU * 0.96 : -f.halfU * 0.86;
      const v0 = side > 0 ? f.halfV * 0.28 : -f.halfV * 0.84, v1 = side > 0 ? f.halfV * 0.84 : -f.halfV * 0.28;
      prism(m, subRect(f, u0, u1, v0, v1), terraceH + portH, terraceH + portH + portRoofH, L.marble, L.roof);
    }
  }

  const styloU = f.halfU * 0.72, styloV = f.halfV * 0.56;
  prism(m, subRect(f, -styloU * 1.04, styloU * 1.04, -styloV * 1.04, styloV * 1.04), terraceH, terraceH + metres(1.1), L.marble, L.marble);
  prism(m, subRect(f, -styloU, styloU, -styloV, styloV), terraceH + metres(1.1), crepH, L.marble, L.marble);

  const cellaOuterU = styloU * 0.72, cellaV = styloV * 0.62, apseSpanU = styloU * 0.16;
  for (const end of [-1, 1] as const) {
    const uA = end * apseSpanU, uB = end * cellaOuterU;
    prism(m, subRect(f, Math.min(uA, uB), Math.max(uA, uB), -cellaV, cellaV), crepH, eave - metres(0.4), L.marble, L.marble);
    const [ax, az] = f.at(end * (apseSpanU * 0.55), 0);
    lathe(m, ax, az, [[cellaV * 0.68, crepH], [cellaV * 0.68, eave - metres(0.8)]], 12, S.stucco);
    const [dx, dz] = f.at(end * (cellaOuterU + metres(0.25)), 0);
    m.box(dx, crepH, dz, metres(0.6), colH * 0.68, metres(5.5), S.bronze, f.yaw);
  }
  prism(m, subRect(f, -metres(1.8), metres(1.8), -cellaV * 0.85, cellaV * 0.85), crepH, eave - metres(0.4), S.stuccoShade, L.marble);

  const colU = styloU * 0.92, colV = styloV * 0.9, colR = metres(0.68);
  for (const end of [-1, 1] as const) {
    ancientColumnRow(m, f.at(end * colU, -colV), f.at(end * colU, colV), 10, crepH, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  }
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-colU, side * colV), f.at(colU, side * colV), 20, crepH, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  }

  const fullRoof = subRect(f, -styloU * 0.98, styloU * 0.98, -styloV * 0.98, styloV * 0.98);
  prism(m, fullRoof, eave, eave + entab, L.marble, L.marble);
  ancientPedimentRoof(m, fullRoof, eave + entab, rise, {
    roof: S.giltBronze, rib: L.gold, gable: L.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });
  for (const end of [-1, 1] as const) {
    drawQuadriga(m, f, end * styloU * 0.92, 0, eave + entab + rise + metres(0.35), 1.0);
  }
  return y0 + TEMPLE_VENUS_ROMA_TOP;
}

/** Basilica Ulpia (158 x 54 m five-aisled marble basilica of Trajan's Forum): twin semicircular apses, three projecting
 *  giallo antico Forum porches crowned with gilded quadriga/bigae, gilded bronze roof, and 38 m Trajan's Column. */
export function drawBasilicaUlpia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const { f, y0 } = ancientBasilica(m, map, b, L, {
    podiumM: 2.2, aisleH: 13.5, naveH: 7.0, riseM: 4.5, stories: 2, order: "corinthian",
    roof: S.giltBronze, naveRoof: S.giltBronze,
  });
  const podium = y0 + metres(2.2), apseH = metres(13.5), apseR = Math.min(f.halfV * 0.78, metres(20.5));
  // Twin semicircular terminal apses (NW and SE, Atrium Libertatis) with marble entablature & gilded bronze half-domes.
  for (const end of [-1, 1] as const) {
    const [ax, az] = f.at(end * (f.halfU - metres(1.2)), 0);
    lathe(m, ax, az, [[apseR, y0], [apseR, podium]], 16, L.stone);
    lathe(m, ax, az, [[apseR * 0.98, podium], [apseR * 0.98, podium + apseH]], 16, L.marble);
    lathe(m, ax, az, [[apseR * 1.03, podium + apseH], [apseR * 1.03, podium + apseH + metres(1.2)]], 16, L.trim);
    lathe(m, ax, az, [[apseR * 1.03, podium + apseH + metres(1.2)], [apseR * 0.62, podium + apseH + metres(5.0)], [0, podium + apseH + metres(6.8)]], 16, S.giltBronze);
  }
  // Three projecting Forum-facing porches (central tetrastyle + 2 flanking) with giallo antico shafts, attics & gilt chariots.
  const porchV0 = f.halfV, porchV1 = f.halfV + metres(4.4);
  for (const [pu, hw, cols, isCenter] of [[0, metres(9.2), 4, true], [-f.halfU * 0.56, metres(5.6), 4, false], [f.halfU * 0.56, metres(5.6), 4, false]] as const) {
    prism(m, subRect(f, pu - hw, pu + hw, porchV0, porchV1), y0, podium, L.marble, L.marble);
    ancientColumnRow(m, f.at(pu - hw * 0.86, porchV1 - metres(0.6)), f.at(pu + hw * 0.86, porchV1 - metres(0.6)), cols, podium, metres(11.8), metres(0.56), "corinthian", S.gialloAntico, L.marble, f.yaw);
    const attY = podium + metres(11.8);
    prism(m, subRect(f, pu - hw * 1.04, pu + hw * 1.04, porchV0 - metres(0.2), porchV1 + metres(0.3)), attY, attY + metres(4.2), L.marble, L.trim);
    if (isCenter) {
      drawQuadriga(m, f, pu, porchV1 - metres(1.4), attY + metres(4.2), 1.05);
    } else {
      const [tx, tz] = f.at(pu, porchV1 - metres(1.4));
      m.box(tx, attY + metres(4.2), tz, metres(4.4), metres(2.4), metres(1.8), S.giltBronze, f.yaw);
    }
  }
  // Trajan's Column (38 m): cubic marble pedestal, Luna marble shaft with banded relief tone, Doric viewing abacus & gilt Trajan.
  const [colX, colZ] = f.at(-f.halfU * 0.15, -f.halfV - metres(7.0));
  m.box(colX, y0, colZ, metres(6.4), metres(5.6), metres(6.4), L.marble, f.yaw);
  m.box(colX, y0 + metres(5.6), colZ, metres(6.8), metres(0.7), metres(6.8), L.trim, f.yaw);
  lathe(m, colX, colZ, [
    [metres(2.4), y0 + metres(6.3)], [metres(2.05), y0 + metres(7.2)],
    [metres(1.85), y0 + metres(34.2)], [metres(2.2), y0 + metres(35.2)],
  ], 12, L.marble);
  m.box(colX, y0 + metres(35.2), colZ, metres(4.4), metres(0.95), metres(4.4), L.trim, f.yaw);
  lathe(m, colX, colZ, [[metres(1.4), y0 + metres(36.15)], [metres(1.3), y0 + metres(37.8)]], 10, L.marble);
  // Gilded bronze statue of Emperor Trajan atop the column drum.
  m.box(colX, y0 + metres(37.8), colZ, metres(1.05), metres(3.6), metres(1.05), S.giltBronze, f.yaw);
  m.box(colX + metres(0.6), y0 + metres(37.8), colZ, metres(0.18), metres(4.4), metres(0.18), S.giltBronze, f.yaw);
  return y0 + BASILICA_ULPIA_TOP;
}
