// Imperial Rome (AD 320) temples and Imperial Fora landmarks: Temple of Saturn, Temple of Jupiter Optimus Maximus,
// Temple of Mars Ultor (with Subura firewall), Temple of Venus and Roma (back-to-back apsed twin cellae, decastyle
// peripteral colonnade under gilded bronze roof, enclosing granite porticoes), and Basilica Ulpia with Trajan's Column.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import {
  ancientBasilica, ancientColumnRow, ancientPedimentRoof, ancientPodiumTemple, subRect,
} from "./ancient-building-kit.ts";
import {
  band, colonnade, edgesOf, landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const TEMPLE_SATURN_TOP = metres(23);
export const TEMPLE_JUPITER_TOP = metres(34);
export const TEMPLE_MARS_TOP = metres(34);
export const TEMPLE_VENUS_ROMA_TOP = metres(32);
export const BASILICA_ULPIA_TOP = metres(42);

/** Temple of Saturn (Aerarium treasury): high travertine podium, hexastyle Ionic granite-and-marble pronaos. */
export function drawTempleSaturn(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { y0 } = ancientPodiumTemple(m, map, b, ROME_TRAVERTINE_LOOK, {
    podiumM: 5.5, colM: 11.0, riseM: 4.0, colsFront: 6, colsFlank: 6, order: "ionic",
  });
  return y0 + TEMPLE_SATURN_TOP;
}

/** Temple of Jupiter Optimus Maximus on the Capitoline: colossal 62 x 53 m hexastyle marble temple with gilt quadriga. */
export function drawTempleJupiter(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  const { y0 } = ancientPodiumTemple(m, map, b, L, {
    podiumM: 6.0, colM: 16.0, riseM: 6.8, colsFront: 6, colsFlank: 7, order: "corinthian",
    peripteral: true, roof: L.gold, goldAcroteria: true, quadriga: true,
  });
  return y0 + TEMPLE_JUPITER_TOP;
}

/** Temple of Mars Ultor & the iconic 33 m dark peperino firewall separating the Forum of Augustus from the Subura. */
export function drawTempleMarsUltor(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  const { f, y0 } = ancientPodiumTemple(m, map, b, L, {
    podiumM: 4.5, colM: 15.0, riseM: 5.0, colsFront: 8, colsFlank: 7, order: "corinthian",
    peripteral: true, goldAcroteria: true,
  });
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

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, terraceH, L.stone, L.marble);
  for (const end of [-1, 1] as const) {
    for (let s = 0; s < 3; s++) {
      const u0 = end > 0 ? f.halfU * (0.94 + s * 0.03) : -f.halfU * (1.03 - s * 0.03);
      const u1 = end > 0 ? f.halfU * 1.03 : -f.halfU * (0.94 + s * 0.03);
      prism(m, subRect(f, Math.min(u0, u1), Math.max(u0, u1), -f.halfV * 0.34, f.halfV * 0.34), y0, y0 + metres(4.5) * (1 - s * 0.25), L.marble, L.marble);
    }
  }

  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-f.halfU * 0.92, side * f.halfV * 0.87), f.at(f.halfU * 0.92, side * f.halfV * 0.87), 22, terraceH, portH, metres(0.52), "corinthian", granite, L.marble, f.yaw);
    const v0 = side > 0 ? f.halfV * 0.82 : -f.halfV * 0.96, v1 = side > 0 ? f.halfV * 0.96 : -f.halfV * 0.82;
    prism(m, subRect(f, -f.halfU * 0.96, f.halfU * 0.96, v0, v1), terraceH + portH, terraceH + portH + portRoofH, L.marble, L.roof);
  }
  for (const end of [-1, 1] as const) {
    for (const side of [-1, 1] as const) {
      ancientColumnRow(m, f.at(end * f.halfU * 0.91, side * f.halfV * 0.32), f.at(end * f.halfU * 0.91, side * f.halfV * 0.82), 5, terraceH, portH, metres(0.52), "corinthian", granite, L.marble, f.yaw);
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
    lathe(m, ax, az, [[cellaV * 0.68, crepH], [cellaV * 0.68, eave - metres(0.8)]], 12, L.brick);
    const [dx, dz] = f.at(end * (cellaOuterU + metres(0.25)), 0);
    m.box(dx, crepH, dz, metres(0.6), colH * 0.68, metres(5.5), "#6e5032", f.yaw);
  }
  prism(m, subRect(f, -metres(1.8), metres(1.8), -cellaV * 0.85, cellaV * 0.85), crepH, eave - metres(0.4), L.brick, L.marble);

  const colU = styloU * 0.92, colV = styloV * 0.90, colR = metres(0.68);
  for (const end of [-1, 1] as const) {
    ancientColumnRow(m, f.at(end * colU, -colV), f.at(end * colU, colV), 10, crepH, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  }
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-colU, side * colV), f.at(colU, side * colV), 20, crepH, colH, colR, "corinthian", L.marble, L.trim, f.yaw);
  }

  const fullRoof = subRect(f, -styloU * 0.98, styloU * 0.98, -styloV * 0.98, styloV * 0.98);
  prism(m, fullRoof, eave, eave + entab, L.marble, L.marble);
  ancientPedimentRoof(m, fullRoof, eave + entab, rise, {
    roof: L.gold, rib: L.gold, gable: L.marble, tympanum: L.stone, gold: L.gold, acroteria: true,
  });
  for (const end of [-1, 1] as const) {
    const [qx, qz] = f.at(end * styloU * 0.92, 0);
    m.box(qx, eave + entab + rise + metres(0.35), qz, metres(2.8), metres(2.6), metres(4.0), L.gold, f.yaw);
  }
  return y0 + TEMPLE_VENUS_ROMA_TOP;
}

/** Basilica Ulpia (158 x 54 m five-aisled marble basilica of Trajan's Forum) + 38 m Trajan's Column beside it. */
export function drawBasilicaUlpia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  const { f, y0 } = ancientBasilica(m, map, b, L, {
    podiumM: 2.2, aisleH: 13.5, naveH: 7.0, riseM: 4.5, stories: 2, order: "corinthian",
    roof: L.gold, naveRoof: L.gold,
  });
  const [colX, colZ] = f.at(-f.halfU * 0.15, -f.halfV - metres(6.5));
  m.box(colX, y0, colZ, metres(6.2), metres(5.8), metres(6.2), L.marble, f.yaw);
  lathe(m, colX, colZ, [[metres(2.1), y0 + metres(5.8)], [metres(1.85), y0 + metres(35.0)], [metres(2.4), y0 + metres(36.2)], [metres(1.4), y0 + metres(37.5)]], 12, L.marble);
  colonnade(m, colX, colZ, metres(0.9), 4, y0 + metres(37.5), metres(3.5), metres(0.75), L.gold);
  return y0 + BASILICA_ULPIA_TOP;
}
