// Attested AD 320 Imperial Rome monuments and the footprint helpers the Rome bake shares.
// All centres are WGS84 [lat, lon] projected via cityProjection at CITY_UNIT = 2.4 m/unit; dimensions follow
// published archaeological surveys (Forma Urbis Romae, Lanciani, LTUR, Digital Augustan Rome; docs/cities/rome/sources.md).
import type { CityProjection } from "@noopolis/model";
import { CITY_UNIT, type BuildingStatus, type BuildingUse, type RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { signedArea, type P } from "./city-map-geometry.ts";

export interface RawBuilding {
  rings: P[][];
  use: BuildingUse;
  roof: RoofShape;
  heightM: number;
  baseM?: number;
  year?: number;
  name?: string;
  status?: BuildingStatus;
  /** Stands in the map only to keep later buildings' indices: nothing is drawn for it (a district laid across it). */
  superseded?: true;
  /** Fabric only: the index of the district that laid it (0 Aventine, 1 Caelian); the base city has none. */
  stage?: number;
}

export const metres = (m: number): number => m / CITY_UNIT;
export const ccw = (pts: P[], outer = true): P[] => (signedArea(pts) > 0) === outer ? pts : [...pts].reverse();

/** Rotated rectangle in scene units centred at (cx, cz), width wM along bearingDeg (deg CW from East), depth dM. */
export function rectRing(cx: number, cz: number, wM: number, dM: number, bearingDeg = 0): P[] {
  const hw = metres(wM) / 2, hd = metres(dM) / 2, a = bearingDeg * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const pt = (u: number, v: number): P => [cx + u * c - v * s, cz + u * s + v * c];
  return ccw([pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)], true);
}

/** Rotated ellipse polygon in scene units. */
export function ellipseRing(cx: number, cz: number, rxM: number, rzM: number, bearingDeg = 0, sides = 32): P[] {
  const rx = metres(rxM), rz = metres(rzM), a = bearingDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts: P[] = [];
  for (let i = 0; i < sides; i++) {
    const t = (i * 2 * Math.PI) / sides, u = rx * Math.cos(t), v = rz * Math.sin(t);
    pts.push([cx + u * c - v * s, cz + u * s + v * c]);
  }
  return ccw(pts, true);
}

/** Courtyard rectangle (outer CCW, inner courtyard hole CW). */
export function courtyardRings(cx: number, cz: number, wM: number, dM: number, wingM: number, bearingDeg = 0): P[][] {
  const outer = rectRing(cx, cz, wM, dM, bearingDeg);
  const inner = ccw(rectRing(cx, cz, Math.max(4, wM - wingM * 2), Math.max(4, dM - wingM * 2), bearingDeg), false);
  return [outer, inner];
}

/** Semicircle (D-shaped theatre) polygon in scene units; flat scaena on +v side, curved cavea on -v side. */
export function theatreRing(cx: number, cz: number, radiusM: number, bearingDeg = 0, sides = 18): P[] {
  const r = metres(radiusM), a = bearingDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pt = (u: number, v: number): P => [cx + u * c - v * s, cz + u * s + v * c];
  const pts: P[] = [];
  for (let i = 0; i <= sides; i++) {
    const t = Math.PI + (Math.PI * i) / sides;
    pts.push(pt(r * Math.cos(t), r * Math.sin(t)));
  }
  pts.push(pt(r, r * 0.24), pt(-r, r * 0.24));
  return ccw(pts, true);
}

/** D-shaped theatre polygon whose vertex centroid sits exactly at (cx, cz). */
export function theatreRingAtCentroid(cx: number, cz: number, radiusM: number, bearingDeg = 0, sides = 18): P[] {
  const probe = theatreRing(0, 0, radiusM, bearingDeg, sides);
  let mx = 0, mz = 0;
  for (const [x, z] of probe) { mx += x; mz += z; }
  mx /= probe.length;
  mz /= probe.length;
  return theatreRing(cx - mx, cz - mz, radiusM, bearingDeg, sides);
}

/** Pantheon keyhole polygon: 55.2 m circular outer rotunda centred at (rx, rz) fused with 34 m north pronaos. */
export function pantheonRing(rx: number, rz: number, arcSteps = 22): P[] {
  const r = metres(27.6), pw = metres(17.0);
  const joinDZ = -Math.sqrt(r * r - pw * pw);
  const frontDZ = -metres(44.2);
  const aWest = Math.atan2(joinDZ, -pw);
  const aEast = Math.atan2(joinDZ, pw) - Math.PI * 2;
  const pts: P[] = [
    [rx - pw, rz + frontDZ],
    [rx - pw, rz + joinDZ],
  ];
  for (let i = 1; i < arcSteps; i++) {
    const a = aWest + ((aEast - aWest) * i) / arcSteps;
    pts.push([rx + r * Math.cos(a), rz + r * Math.sin(a)]);
  }
  pts.push([rx + pw, rz + joinDZ], [rx + pw, rz + frontDZ]);
  return ccw(pts, true);
}

/** Stadium/circus U-shape: flat carceres end at -u, semicircular sphendone at +u. */
export function circusRing(cx: number, cz: number, lengthM: number, widthM: number, bearingDeg = 0): P[] {
  const hl = metres(lengthM) / 2, hw = metres(widthM) / 2, a = bearingDeg * Math.PI / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const pt = (u: number, v: number): P => [cx + u * c - v * s, cz + u * s + v * c];
  const straight = hl - hw;
  const pts: P[] = [];
  for (let i = 0; i <= 4; i++) pts.push(pt(-hl + (straight + hl) * (i / 4), -hw));
  for (let i = 1; i < 6; i++) {
    const t = -Math.PI / 2 + (Math.PI * i) / 6;
    pts.push(pt(straight + hw * Math.cos(t), hw * Math.sin(t)));
  }
  for (let i = 0; i <= 4; i++) pts.push(pt(straight - (straight + hl) * (i / 4), hw));
  for (let i = 1; i < 6; i++) pts.push(pt(-hl, hw - (2 * hw * i) / 6));
  return ccw(pts, true);
}

/** All attested AD 320 monumental buildings (landmarks + secondary temples/fora/horrea). */
export function buildMonuments(proj: CityProjection): RawBuilding[] {
  const at = (lat: number, lon: number): P => proj.project(lat, lon);
  const rect = (
    lat: number, lon: number, w: number, d: number, deg: number, use: BuildingUse, roof: RoofShape, heightM: number,
    name: string, status: BuildingStatus = "excavated",
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: [rectRing(x, z, w, d, deg)], use, roof, heightM, year: 320, name, status };
  };
  const court = (
    lat: number, lon: number, w: number, d: number, wing: number, deg: number, use: BuildingUse, roof: RoofShape,
    heightM: number, name: string, status: BuildingStatus = "excavated",
  ): RawBuilding => {
    const [x, z] = at(lat, lon);
    return { rings: courtyardRings(x, z, w, d, wing, deg), use, roof, heightM, year: 320, name, status };
  };
  const [colX, colZ] = at(41.8902, 12.4922);
  const [cmX, cmZ] = at(41.8859, 12.4856);
  const [tmX, tmZ] = at(41.89195, 12.47965);
  const [vestaX, vestaZ] = at(41.89175, 12.48645);
  const [hercX, hercZ] = at(41.8886, 12.4807);

  return [
    // --- Forum Romanum & Capitoline (Regio VIII) ---
    rect(41.89295, 12.4854, 27, 18, 28, "civic", "gabled", 21, "Curia Julia"),
    rect(41.8920, 12.4848, 100, 48, 28, "civic", "gabled", 22, "Basilica Julia"),
    rect(41.89265, 12.48615, 92, 28, 28, "civic", "gabled", 22, "Basilica Aemilia"),
    rect(41.89255, 12.48415, 40, 22.5, 28, "church", "gabled", 18, "Temple of Saturn"),
    rect(41.89172, 12.48575, 48, 28, 28, "church", "gabled", 22, "Temple of Castor and Pollux"),
    { rings: [ellipseRing(vestaX, vestaZ, 8.5, 8.5, 0, 16)], use: "church", roof: "dome", heightM: 14, year: 320, name: "Temple of Vesta", status: "excavated" },
    court(41.8915, 12.48685, 62, 34, 8, 28, "civic", "hipped", 11, "Atrium Vestae"),
    rect(41.8929, 12.4834, 73, 42, 28, "civic", "gabled", 24, "Tabularium"),
    rect(41.8921, 12.4819, 62, 53, 22, "church", "gabled", 28, "Temple of Jupiter Optimus Maximus"),
    rect(41.89375, 12.4831, 40, 24, 18, "church", "gabled", 20, "Temple of Juno Moneta"),
    // --- Imperial Fora ---
    rect(41.8958, 12.4847, 158, 54, 34, "civic", "gabled", 24, "Basilica Ulpia"),
    rect(41.89555, 12.4862, 76, 30, 34, "shop", "hipped", 19, "Mercatus Traiani"),
    rect(41.8943, 12.4869, 44, 30, -56, "church", "gabled", 24, "Temple of Mars Ultor"),
    rect(41.8940, 12.4847, 34, 20, 34, "church", "gabled", 19, "Temple of Venus Genetrix"),
    court(41.8928, 12.4876, 98, 86, 12, 32, "civic", "hipped", 15, "Templum Pacis"),
    // --- Velia & Subura civic anchors ---
    rect(41.8917, 12.4883, 100, 65, 28, "civic", "gabled", 35, "Basilica Maxentii"),
    rect(41.8908, 12.4897, 134, 90, 22, "church", "gabled", 28, "Temple of Venus and Roma"),
    court(41.8945, 12.4906, 42, 34, 9, 18, "civic", "hipped", 12, "Statio Vigilum Subura"),
    court(41.8955, 12.4922, 48, 38, 9, 12, "shop", "hipped", 11, "Macellum Suburae"),
    rect(41.8949, 12.4894, 24, 18, 18, "shop", "hipped", 13, "Fullonica Clivi Suburani"),
    rect(41.8937, 12.4888, 26, 18, 24, "shop", "hipped", 13, "Pistrinum Argileti"),
    // --- Colosseum, Oppian & Caelian Aqueduct (Regio III) ---
    { rings: [ellipseRing(colX, colZ, 94.5, 78, 12, 32)], use: "civic", roof: "flat", heightM: 48.5, year: 320, name: "Amphitheatrum Flavium", status: "excavated" },
    // Pedestal of the Colossus of Sol, where Hadrian moved it (Pleiades 527986452; outline kept in the 1936 paving).
    rect(41.89087, 12.49099, 16.4, 13.7, 20.5, "ruin", "flat", 6, "Colossus Solis"),
    court(41.8899, 12.4949, 76, 60, 14, 12, "civic", "hipped", 14, "Ludus Magnus"),
    // Main block of the Baths of Trajan midway between the excavated west and east exedrae (C, docs/cities/rome/streets.md).
    rect(41.8927, 12.4960, 185, 135, 30, "civic", "dome", 29, "Thermae Traiani"),
    rect(41.8915, 12.4928, 92, 66, 22, "civic", "dome", 22, "Thermae Titi"),
    // Arcus Neroniani (Aqua Claudia branch running along the Caelian ridge south of Temple of Claudius toward Palatine).
    rect(41.8868, 12.4945, 520, 7.5, -4, "civic", "flat", 16.5, "Arcus Neroniani"),
    // Temple of Divus Claudius on its Caelian platform south of the Colosseum (Pleiades 645216382).
    court(41.88759, 12.49337, 112, 82, 12, -8, "church", "hipped", 18, "Templum Divi Claudii"),
    // --- Palatine, Circus Maximus, Forum Boarium & Tiber (Regio X & XI) ---
    // Domus Flavia, Domus Augustana and the Stadium as one palace block, centred on their three Pleiades points.
    rect(41.8882, 12.4870, 220, 150, 26, "civic", "hipped", 25, "Domus Augustana"),
    court(41.8906, 12.4856, 118, 96, 18, 26, "civic", "hipped", 20, "Domus Tiberiana"),
    rect(41.88555, 12.4885, 88, 16, 28, "civic", "flat", 28, "Septizodium"), // Pleiades 705506085
    { rings: [circusRing(cmX, cmZ, 590, 134, 31)], use: "civic", roof: "flat", heightM: 22, year: 320, name: "Circus Maximus", status: "excavated" },
    { rings: [theatreRingAtCentroid(tmX, tmZ, 65, -24, 18)], use: "civic", roof: "flat", heightM: 32, year: 320, name: "Theatre of Marcellus", status: "excavated" },
    court(41.89268, 12.47857, 112, 104, 11, -24, "civic", "hipped", 14, "Porticus Octaviae", "excavated"),
    { rings: [ellipseRing(hercX, hercZ, 9.5, 9.5, 0, 16)], use: "church", roof: "dome", heightM: 13, year: 320, name: "Temple of Hercules Victor", status: "excavated" },
    rect(41.8892, 12.4809, 20, 11, -18, "church", "gabled", 12, "Temple of Portunus"),
    rect(41.8874, 12.4808, 72, 34, 8, "works", "hipped", 13, "Horrea Portus Tiberini"),
  ];
}
