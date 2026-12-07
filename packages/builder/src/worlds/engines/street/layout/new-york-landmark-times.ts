// Times Square & Midtown civic/media landmarks drawn at real dimensions inside their OSM footprints:
// The New York Times Building (Renzo Piano, 2007; 319 m), One Times Square (133.6 m billboard tower & NYE ball),
// and Grand Central Terminal (Warren & Wetmore / Reed & Stem, 1913; 46 m Beaux-Arts concourse).
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { clock, edgesOf, lathe, onEdge, opening, pilaster, prism } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { landmarkFrame, nyMetres } from "./new-york-landmark-towers.ts";

const GLASS_BLUE = "#5b7c96";
const GLASS_COOL = "#7c9ab0";
const GLASS_DARK = "#364654";
const CERAMIC_WHITE = "#dfe3e6";
const STEEL_DARK = "#2d343b";
const MAST_WHITE = "#e6eaed";
const BEAUX_LIMESTONE = "#d9cfbc";
const BEAUX_CORNICE = "#e6dfd0";
const COPPER_GREEN = "#5e8c7a";
const BRASS_GOLD = "#d6b05c";
const CLOCK_DIAL = illuminated("#fff4cf");
const SIGN_CYAN = illuminated("#38e4ff");
const SIGN_AMBER = illuminated("#ffbe32");
const SIGN_MAGENTA = illuminated("#ff4499");
const SIGN_WHITE = illuminated("#fff6e4");
const SIGN_RED = illuminated("#ff3b30");
const SIGN_BLUE = illuminated("#3a86ff");

/** The New York Times Building (620 Eighth Avenue): glass curtain-wall skyscraper wrapped in Renzo Piano's
 *  pale ceramic-rod brise-soleil screen, open parapet crown, 4-storey newsroom podium and 319 m white steel spire. */
export function drawNytBuilding(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  // 4-storey transparent glass newsroom podium spanning the full 40th-41st St block.
  const podiumH = nyMetres(22);
  prism(m, outer, 0, podiumH, GLASS_BLUE, "#565e66");
  const [px, pz] = f.at(0, 0);
  m.box(px, podiumH - 0.3, pz, f.lenS * 0.99, 0.35, f.widT * 0.99, CERAMIC_WHITE, f.yaw);

  // Main 52-storey square-plan tower positioned on the Eighth Avenue (west) end of the footprint.
  // f.u runs roughly E-W; check sign of u[0] so the tower sits on the west (smaller x) half facing 8th Ave.
  const westSign = f.u[0] < 0 ? 1 : -1;
  const towerW = Math.min(f.lenS * 0.44, nyMetres(52));
  const towerD = f.widT * 0.92;
  const towerS = westSign * (f.lenS * 0.5 - towerW * 0.54);
  const [tx, tz] = f.at(towerS, 0);
  const coreTop = nyMetres(220), screenTop = nyMetres(228), spireTop = nyMetres(319);

  // Inner blue-grey glass curtain wall.
  m.box(tx, podiumH, tz, towerW, coreTop - podiumH, towerD, GLASS_BLUE, f.yaw);
  // Subtle structural steel corner notches (Piano's cruciform corner reveals).
  for (const su of [-1, 1]) {
    for (const sv of [-1, 1]) {
      const [kx, kz] = f.at(towerS + su * (towerW * 0.48), sv * (towerD * 0.48));
      m.box(kx, podiumH, kz, nyMetres(3.2), coreTop - podiumH, nyMetres(3.2), STEEL_DARK, f.yaw);
    }
  }

  // Signature pale ceramic-rod brise-soleil screen floating slightly outside the glass on all four faces,
  // extending 8 m above the roof slab as an airy translucent crown.
  // One rod band per storey, close enough that the tower reads pale from afar with the glass showing between.
  const screenBandCount = 48;
  for (let i = 0; i < screenBandCount; i++) {
    const y = podiumH + ((i + 0.5) / screenBandCount) * (screenTop - podiumH);
    const bandH = ((screenTop - podiumH) / screenBandCount) * 0.62;
    for (const side of [-1, 1]) {
      const [sx, sz] = f.at(towerS, side * (towerD / 2 + 0.12));
      m.box(sx, y, sz, towerW * 0.92, bandH, 0.1, CERAMIC_WHITE, f.yaw);
      const [ex, ez] = f.at(towerS + side * (towerW / 2 + 0.12), 0);
      m.box(ex, y, ez, 0.1, bandH, towerD * 0.92, CERAMIC_WHITE, f.yaw);
    }
  }
  // Open ceramic crown frame above the mechanical roof.
  for (const side of [-1, 1]) {
    const [sx, sz] = f.at(towerS, side * (towerD / 2 + 0.12));
    m.box(sx, coreTop, sz, towerW * 0.92, screenTop - coreTop, 0.16, CERAMIC_WHITE, f.yaw);
    const [ex, ez] = f.at(towerS + side * (towerW / 2 + 0.12), 0);
    m.box(ex, coreTop, ez, 0.16, screenTop - coreTop, towerD * 0.92, CERAMIC_WHITE, f.yaw);
  }
  // Dark-steel illuminated nameplate fascia facing Eighth Avenue.
  const [nx, nz] = f.at(towerS + westSign * (towerW / 2 + 0.22), 0);
  m.box(nx, nyMetres(26), nz, 0.22, nyMetres(4.5), towerD * 0.72, STEEL_DARK, f.yaw);
  m.box(nx, nyMetres(27.2), nz, 0.28, nyMetres(1.8), towerD * 0.62, SIGN_WHITE, f.yaw);

  // Rooftop mechanical penthouse and slender 91 m white steel mast reaching 319 m.
  m.box(tx, coreTop, tz, towerW * 0.42, nyMetres(7), towerD * 0.42, GLASS_COOL, f.yaw);
  lathe(m, tx, tz, [
    [nyMetres(1.6), coreTop + nyMetres(7)],
    [nyMetres(1.0), nyMetres(265)],
    [nyMetres(0.5), nyMetres(295)],
    [nyMetres(0.22), spireTop],
  ], 8, MAST_WHITE);
  m.box(tx, spireTop - 0.35, tz, 0.45, 0.5, 0.45, SIGN_RED);
  return spireTop;
}

/** One Times Square: narrow Broadway/7th Ave wedge wrapped in stacked glowing LED billboards + rooftop NYE Ball mast. */
export function drawOneTimesSquare(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const [cx, cz] = f.at(0, 0);
  const roofH = nyMetres(111), mastTop = nyMetres(133.6);
  prism(m, outer, 0, roofH, STEEL_DARK, "#3a4046");

  // Stacked glowing billboards wrapping all four sides from 12 m to 108 m.
  const colors = [SIGN_CYAN, SIGN_RED, SIGN_AMBER, SIGN_WHITE, SIGN_MAGENTA, SIGN_BLUE];
  const bands = 7;
  const bandStep = nyMetres(94) / bands;
  for (let i = 0; i < bands; i++) {
    const y = nyMetres(12) + i * bandStep;
    const h = bandStep * 0.84;
    const c1 = colors[i % colors.length]!;
    const c2 = colors[(i + 2) % colors.length]!;
    for (const side of [-1, 1]) {
      const [sx, sz] = f.at(0, side * (f.widT * 0.5 + 0.14));
      m.box(sx, y, sz, f.lenS * 0.90, h, 0.16, c1, f.yaw);
      const [ex, ez] = f.at(side * (f.lenS * 0.5 + 0.14), 0);
      m.box(ex, y, ez, 0.16, h, f.widT * 0.90, c2, f.yaw);
    }
  }

  // Rooftop flagpole mast and glowing Times Square New Year's Eve crystal ball.
  lathe(m, cx, cz, [
    [nyMetres(0.7), roofH],
    [nyMetres(0.35), mastTop],
  ], 8, MAST_WHITE);
  const ballY = mastTop - nyMetres(4.5);
  lathe(m, cx, cz, [
    [0.05, ballY - nyMetres(1.8)],
    [nyMetres(1.9), ballY],
    [0.05, ballY + nyMetres(1.8)],
  ], 10, SIGN_WHITE);
  return mastTop;
}

/** Grand Central Terminal: Beaux-Arts limestone concourse on 42nd Street with triple arched windows, paired Corinthian
 *  piers, overhanging cornice, sculptural clock pediment and green copper mansard roof. */
export function drawGrandCentral(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const [cx, cz] = f.at(0, 0);
  const plinthH = nyMetres(8), corniceH = nyMetres(32), mansardH = nyMetres(44);
  prism(m, outer, 0, plinthH, "#b8b0a0", "#b8b0a0");
  prism(m, outer, plinthH, corniceH, BEAUX_LIMESTONE, COPPER_GREEN);

  // Green copper hipped/mansard roof crown over the Main Concourse.
  m.box(cx, corniceH, cz, f.lenS * 0.90, nyMetres(3.5), f.widT * 0.88, BEAUX_CORNICE, f.yaw);
  m.box(cx, corniceH + nyMetres(3.5), cz, f.lenS * 0.78, mansardH - corniceH - nyMetres(3.5), f.widT * 0.72, COPPER_GREEN, f.yaw);
  m.box(cx, mansardH - 0.2, cz, f.lenS * 0.74, 0.35, f.widT * 0.68, BRASS_GOLD, f.yaw);

  // Beaux-Arts triple arched windows & paired piers on the long facades, plus the iconic south-facing Tiffany clock.
  const longEdges = edgesOf(outer, 10).sort((a, b) => b.length - a.length).slice(0, 2);
  for (const e of longEdges) {
    const span = e.length;
    const arches = 3;
    for (let i = 0; i < arches; i++) {
      const s = span * (0.24 + i * 0.26);
      opening(m, e, { at: s, y: nyMetres(10), width: nyMetres(8.5), height: nyMetres(18), head: "round", glass: GLASS_DARK, frame: BEAUX_CORNICE, mullions: 2, transoms: 3 });
    }
    for (let i = 0; i <= arches; i++) {
      const s = span * (0.11 + i * 0.26);
      pilaster(m, e, s - 0.55, plinthH, corniceH, 0.7, 0.35, BEAUX_CORNICE);
      pilaster(m, e, s + 0.55, plinthH, corniceH, 0.7, 0.35, BEAUX_CORNICE);
    }
    // South facade (42nd Street, positive z normal) carries the iconic sculptural pediment & illuminated Tiffany clock.
    if (e.n[1] > 0.3) {
      const [px, pz] = onEdge(e, span / 2, 0.45);
      const eyaw = Math.atan2(e.u[1], e.u[0]);
      m.box(px, corniceH, pz, nyMetres(16), nyMetres(9), nyMetres(2.2), BEAUX_CORNICE, eyaw);
      m.box(px, corniceH + nyMetres(9), pz, nyMetres(10), nyMetres(4.5), nyMetres(2.0), BEAUX_LIMESTONE, eyaw);
      clock(m, px + e.n[0] * 0.52, corniceH + nyMetres(4.6), pz + e.n[1] * 0.52, e.n, nyMetres(2.2), CLOCK_DIAL, STEEL_DARK);
    }
  }
  return nyMetres(46);
}
