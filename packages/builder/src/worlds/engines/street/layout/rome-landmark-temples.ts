// Imperial Rome (AD 320) temples and Imperial Fora landmarks: Temple of Saturn, Temple of Jupiter Optimus Maximus,
// Temple of Mars Ultor (with Subura firewall), Temple of Venus and Roma (back-to-back apsed twin cellae, decastyle
// peripteral colonnade under gilded bronze roof, enclosing granite porticoes), and Basilica Ulpia with Trajan's Column.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import {
  band, colonnade, edgesOf, landmarkBaseY, landmarkFrame, lathe, onEdge, opening, prism, retainingPlinth, ridgeRoof, walls,
  type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const TEMPLE_SATURN_TOP = metres(23);
export const TEMPLE_JUPITER_TOP = metres(34);
export const TEMPLE_MARS_TOP = metres(34);
export const TEMPLE_VENUS_ROMA_TOP = metres(32);
export const BASILICA_ULPIA_TOP = metres(42);

function subRect(f: LandmarkFrame, u0: number, u1: number, v0: number, v1: number): Point2[] {
  return [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
}

/** Shared classical Roman podium temple: stepped podium, peripteral/pronaos columns, cella, entablature & gabled roof. */
function drawPodiumTemple(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  opts: { podiumM: number; colM: number; riseM: number; colsU: number; colsV: number; wall: string; marble: string; roof: string; gold?: boolean },
): { f: LandmarkFrame; y0: number } {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(opts.podiumM), colH = metres(opts.colM), eave = podium + colH, entab = metres(1.8), rise = metres(opts.riseM);
  retainingPlinth(m, map, outer, y0, opts.wall);
  prism(m, outer, y0, podium, opts.wall, opts.marble);
  for (let s = 0; s < 4; s++) {
    const stepU0 = f.halfU * (0.72 + s * 0.065), stepU1 = f.halfU * 1.04;
    prism(m, subRect(f, stepU0, stepU1, -f.halfV * 0.82, f.halfV * 0.82), y0, y0 + metres(opts.podiumM) * (1 - s * 0.22), opts.marble, opts.marble);
  }
  const cella = subRect(f, -f.halfU * 0.78, f.halfU * 0.22, -f.halfV * 0.66, f.halfV * 0.66);
  prism(m, cella, podium, eave, opts.marble, opts.marble);
  const [dx, dz] = f.at(f.halfU * 0.23, 0);
  m.box(dx, podium, dz, metres(0.5), colH * 0.65, metres(4.2), "#6e5032", f.yaw);
  const colW = metres(1.25);
  for (let i = 0; i < opts.colsV; i++) {
    const sv = -f.halfV * 0.86 + (f.halfV * 1.72 * i) / Math.max(1, opts.colsV - 1);
    const [fx, fz] = f.at(f.halfU * 0.78, sv);
    m.box(fx, podium, fz, colW, colH, colW, opts.marble, f.yaw);
    if (i === 0 || i === opts.colsV - 1) {
      for (let j = 1; j < opts.colsU; j++) {
        const su = f.halfU * 0.78 - (f.halfU * 1.6 * j) / Math.max(1, opts.colsU - 1);
        const [sx, sz] = f.at(su, sv);
        m.box(sx, podium, sz, colW, colH, colW, opts.marble, f.yaw);
      }
    }
  }
  const roofRing = subRect(f, -f.halfU * 0.88, f.halfU * 0.88, -f.halfV * 0.94, f.halfV * 0.94);
  prism(m, roofRing, eave, eave + entab, opts.marble, opts.marble);
  ridgeRoof(m, roofRing, eave + entab, rise, opts.roof, opts.marble, opts.gold ? "#dfb048" : opts.marble);
  if (opts.gold) {
    const [qx, qz] = f.at(f.halfU * 0.8, 0);
    m.box(qx, eave + entab + rise, qz, metres(3.2), metres(3.0), metres(4.8), "#dfb048", f.yaw);
  }
  return { f, y0 };
}

/** Temple of Saturn (Aerarium treasury): high travertine podium, hexastyle Ionic granite-and-marble pronaos. */
export function drawTempleSaturn(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK;
  const { y0 } = drawPodiumTemple(m, map, b, { podiumM: 5.5, colM: 11.0, riseM: 4.0, colsU: 6, colsV: 6, wall: L.stone, marble: L.marble, roof: L.roof });
  return y0 + TEMPLE_SATURN_TOP;
}

/** Temple of Jupiter Optimus Maximus on the Capitoline: colossal 62 x 53 m hexastyle marble temple with gilt quadriga. */
export function drawTempleJupiter(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  const { y0 } = drawPodiumTemple(m, map, b, { podiumM: 6.0, colM: 16.0, riseM: 6.8, colsU: 7, colsV: 6, wall: L.stone, marble: L.marble, roof: L.gold, gold: true });
  return y0 + TEMPLE_JUPITER_TOP;
}

/** Temple of Mars Ultor & the iconic 33 m dark peperino firewall separating the Forum of Augustus from the Subura. */
export function drawTempleMarsUltor(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  const { f, y0 } = drawPodiumTemple(m, map, b, { podiumM: 4.5, colM: 15.0, riseM: 5.0, colsU: 7, colsV: 8, wall: L.stone, marble: L.marble, roof: L.roof, gold: true });
  const fw = subRect(f, -f.halfU * 1.12, -f.halfU * 0.94, -f.halfV * 1.65, f.halfV * 1.65);
  retainingPlinth(m, map, fw, y0, ROME_TUFF_LOOK.wall);
  prism(m, fw, y0, y0 + metres(31), ROME_TUFF_LOOK.wall, ROME_TUFF_LOOK.stone);
  for (const e of edgesOf(fw)) {
    band(m, e, y0 + metres(10), metres(0.7), 0.1, L.stone);
    band(m, e, y0 + metres(21), metres(0.7), 0.1, L.stone);
  }
  return y0 + TEMPLE_MARS_TOP;
}

/** Temple of Venus and Roma (Maxentian vaulted restoration): vast 134 x 90 m terrace enclosed by grey granite
 *  porticoes, central decastyle peripteral colonnade (10x20) under a full gilded bronze gabled roof, and
 *  back-to-back twin cellae with semicircular apses (Roma Aeterna west, Venus Felix east). */
export function drawTempleVenusRoma(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const granite = "#7e7a74";
  const terraceH = y0 + metres(4.5), portH = metres(9.8), portRoofH = metres(1.6);
  const crepH = terraceH + metres(2.2), colH = metres(16.2), eave = crepH + colH, entab = metres(2.2), rise = metres(5.6);

  // Elevated travertine & marble precinct platform with retaining substructure and east/west approach stairs.
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, terraceH, L.stone, L.marble);
  for (const end of [-1, 1] as const) {
    for (let s = 0; s < 3; s++) {
      const u0 = end > 0 ? f.halfU * (0.94 + s * 0.03) : -f.halfU * (1.03 - s * 0.03);
      const u1 = end > 0 ? f.halfU * (1.03 - s * 0.0) : -f.halfU * (0.94 + s * 0.03);
      prism(m, subRect(f, Math.min(u0, u1), Math.max(u0, u1), -f.halfV * 0.34, f.halfV * 0.34), y0, y0 + metres(4.5) * (1 - s * 0.25), L.marble, L.marble);
    }
  }

  // Enclosing grey Egyptian granite porticoes around ALL FOUR sides of the precinct (N/S flanks + E/W propylaea wings).
  for (const side of [-1, 1] as const) {
    // North & South long granite colonnades (22 bays) + marble entablature & terracotta roof.
    for (let i = 0; i < 22; i++) {
      const su = -f.halfU * 0.92 + (f.halfU * 1.84 * i) / 21;
      const [cx, cz] = f.at(su, side * f.halfV * 0.87);
      m.box(cx, terraceH, cz, metres(1.05), portH, metres(1.05), granite, f.yaw);
      m.box(cx, terraceH + portH - metres(0.5), cz, metres(1.3), metres(0.55), metres(1.3), L.marble, f.yaw);
    }
    const v0 = side > 0 ? f.halfV * 0.82 : -f.halfV * 0.96, v1 = side > 0 ? f.halfV * 0.96 : -f.halfV * 0.82;
    prism(m, subRect(f, -f.halfU * 0.96, f.halfU * 0.96, v0, v1), terraceH + portH, terraceH + portH + portRoofH, L.marble, L.roof);
  }
  for (const end of [-1, 1] as const) {
    // East & West enclosing granite portico wings flanking the central axial propylaeum passage.
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 5; i++) {
        const sv = side * (f.halfV * 0.32 + (f.halfV * 0.50 * i) / 4);
        const [cx, cz] = f.at(end * f.halfU * 0.91, sv);
        m.box(cx, terraceH, cz, metres(1.05), portH, metres(1.05), granite, f.yaw);
        m.box(cx, terraceH + portH - metres(0.5), cz, metres(1.3), metres(0.55), metres(1.3), L.marble, f.yaw);
      }
      const u0 = end > 0 ? f.halfU * 0.86 : -f.halfU * 0.96, u1 = end > 0 ? f.halfU * 0.96 : -f.halfU * 0.86;
      const v0 = side > 0 ? f.halfV * 0.28 : -f.halfV * 0.84, v1 = side > 0 ? f.halfV * 0.84 : -f.halfV * 0.28;
      prism(m, subRect(f, u0, u1, v0, v1), terraceH + portH, terraceH + portH + portRoofH, L.marble, L.roof);
    }
  }

  // Central temple stepped marble crepidoma (stylobate platform for the decastyle peripteros).
  const styloU = f.halfU * 0.72, styloV = f.halfV * 0.56;
  prism(m, subRect(f, -styloU * 1.04, styloU * 1.04, -styloV * 1.04, styloV * 1.04), terraceH, terraceH + metres(1.1), L.marble, L.marble);
  prism(m, subRect(f, -styloU, styloU, -styloV, styloV), terraceH + metres(1.1), crepH, L.marble, L.marble);

  // Back-to-back twin cellae (Roma Aeterna west, Venus Felix east) with curved back-to-back apses meeting at u = 0.
  const cellaOuterU = styloU * 0.72, cellaV = styloV * 0.62, apseSpanU = styloU * 0.16;
  for (const end of [-1, 1] as const) {
    const uA = end * apseSpanU, uB = end * cellaOuterU;
    prism(m, subRect(f, Math.min(uA, uB), Math.max(uA, uB), -cellaV, cellaV), crepH, eave - metres(0.4), L.marble, L.marble);
    // Semicircular apse drum projecting inward at each cella's rear (back-to-back apses at u = ±apseSpanU).
    const [ax, az] = f.at(end * (apseSpanU * 0.55), 0);
    lathe(m, ax, az, [[cellaV * 0.68, crepH], [cellaV * 0.68, eave - metres(0.8)]], 12, L.brick);
    // Bronze sanctuary portal facing out into each end's decastyle pronaos.
    const [dx, dz] = f.at(end * (cellaOuterU + metres(0.25)), 0);
    m.box(dx, crepH, dz, metres(0.6), colH * 0.68, metres(5.5), "#6e5032", f.yaw);
  }
  // Central masonry spine joining the back-to-back apses.
  prism(m, subRect(f, -metres(1.8), metres(1.8), -cellaV * 0.85, cellaV * 0.85), crepH, eave - metres(0.4), L.brick, L.marble);

  // Decastyle peripteral colonnade: 10 Corinthian marble columns across BOTH E & W fronts, 20 along N & S flanks,
  // standing strictly UNDER the full temple entablature and gilded bronze roof.
  const colU = styloU * 0.92, colV = styloV * 0.90, colW = metres(1.35);
  for (let i = 0; i < 10; i++) {
    const sv = -colV + (2 * colV * i) / 9;
    for (const end of [-1, 1] as const) {
      const [cx, cz] = f.at(end * colU, sv);
      m.box(cx, crepH, cz, colW, colH, colW, L.marble, f.yaw);
      m.box(cx, eave - metres(1.1), cz, colW * 1.25, metres(1.1), colW * 1.25, L.trim, f.yaw);
    }
  }
  for (let j = 1; j < 19; j++) {
    const su = -colU + (2 * colU * j) / 19;
    for (const side of [-1, 1] as const) {
      const [cx, cz] = f.at(su, side * colV);
      m.box(cx, crepH, cz, colW, colH, colW, L.marble, f.yaw);
      m.box(cx, eave - metres(1.1), cz, colW * 1.25, metres(1.1), colW * 1.25, L.trim, f.yaw);
    }
  }

  // Full marble entablature and gilded bronze gabled roof spanning the ENTIRE decastyle peripteral temple.
  const fullRoof = subRect(f, -styloU * 0.98, styloU * 0.98, -styloV * 0.98, styloV * 0.98);
  prism(m, fullRoof, eave, eave + entab, L.marble, L.marble);
  ridgeRoof(m, fullRoof, eave + entab, rise, L.gold, L.marble, L.gold);
  for (const end of [-1, 1] as const) {
    const [qx, qz] = f.at(end * styloU * 0.92, 0);
    m.box(qx, eave + entab + rise, qz, metres(2.8), metres(2.6), metres(4.0), L.gold, f.yaw);
  }
  return y0 + TEMPLE_VENUS_ROMA_TOP;
}

/** Basilica Ulpia (158 x 54 m five-aisled marble basilica of Trajan's Forum) + 38 m Trajan's Column beside it. */
export function drawBasilicaUlpia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(2.2), aisleTop = y0 + metres(15.5), naveTop = y0 + metres(22.5), rise = metres(4.5);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, podium, L.marble, L.marble);
  prism(m, outer, podium, aisleTop, L.wall, L.gold);
  for (const e of edgesOf(outer)) {
    band(m, e, aisleTop - metres(1.0), metres(1.0), 0.16, L.marble);
    const bays = Math.max(5, Math.round(e.length / metres(6.8)));
    for (let i = 0; i < bays; i++) {
      const [cx, cz] = onEdge(e, (i + 0.5) * e.length / bays, 0.14);
      m.box(cx, podium, cz, metres(0.95), aisleTop - podium - metres(1.0), metres(0.95), L.marble, f.yaw);
    }
    opening(m, e, { at: e.length * 0.5, y: podium, width: metres(6.5), height: metres(8.5), head: "square", glass: "#6e5032", frame: L.marble });
  }
  const nave = subRect(f, -f.halfU * 0.72, f.halfU * 0.72, -f.halfV * 0.46, f.halfV * 0.46);
  walls(m, nave, aisleTop, naveTop, L.marble);
  for (const e of edgesOf(nave)) {
    const bays = Math.max(3, Math.round(e.length / metres(8.5)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: aisleTop + metres(1.4), width: metres(3.0), height: metres(3.8), head: "round",
        glass: illuminated(L.lamp, i % 2 === 0), frame: L.trim, arcSteps: 4 });
    }
  }
  ridgeRoof(m, nave, naveTop, rise, L.gold, L.marble, L.gold);
  const [colX, colZ] = f.at(-f.halfU * 0.15, -f.halfV - metres(6.5));
  m.box(colX, y0, colZ, metres(6.2), metres(5.8), metres(6.2), L.marble, f.yaw);
  lathe(m, colX, colZ, [[metres(2.1), y0 + metres(5.8)], [metres(1.85), y0 + metres(35.0)], [metres(2.4), y0 + metres(36.2)], [metres(1.4), y0 + metres(37.5)]], 12, L.marble);
  colonnade(m, colX, colZ, metres(0.9), 4, y0 + metres(37.5), metres(3.5), metres(0.75), L.gold);
  return y0 + BASILICA_ULPIA_TOP;
}
