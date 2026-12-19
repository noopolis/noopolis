// Generic vaulted Roman basilica and stepped lecture auditorium kit (layout layer: pure CitySolids, no city names).
// Complements ancient-building-kit.ts (colonnaded clerestory basilica) with three-bay groin-vaulted halls
// (e.g. Basilica Neptuni), parallel stepped marble auditoria (e.g. Athenaeum), and law-court interior fixtures.
import { citySolids, illuminated, inFootprint, type CitySolids, type FloorFixtures, type Material, type PlaceFrame } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect, type AncientLook } from "./ancient-building-kit.ts";
import { standingStatue } from "./ancient-statue-kit.ts";
import { band, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth, walls } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / M;

export interface VaultedBasilicaOptions {
  /** Exterior stuccoed ashlar concrete tone (defaults to look.wall). */
  stucco?: Material;
  /** Monolithic column shaft stone (e.g. giallo antico or grey granite). */
  columnStone?: Material;
  /** Frieze / entablature accent. */
  frieze?: Material;
  /** Optional statue material & attribute in the projecting central apse. */
  apseStatue?: { body: Material; accent: Material; attribute?: "trident" | "spear" | "sceptre" | "scroll" };
}

/** Three-bay groin-vaulted Roman concrete basilica with stepped buttresses, thermal clerestory windows and apse. */
export function ancientVaultedBasilica(
  m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook, opts: VaultedBasilicaOptions = {},
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const stucco = opts.stucco ?? look.wall;
  const colStone = opts.columnStone ?? look.marble;
  const frieze = opts.frieze ?? look.marble;
  const totalH = Math.max(m2u(18), b.top - b.base);
  const podH = m2u(1.8), lowerH = totalH * 0.56, vaultTop = y0 + podH + totalH * 0.84;
  const podium = y0 + podH;

  retainingPlinth(m, map, outer, y0, look.stone);
  prism(m, outer, y0, podium, look.stone, look.marble);

  // Main three-bay vaulted concrete body with horizontal ashlar stringcourse & deep buttress piers.
  const mainRing = subRect(f, -f.halfU * 0.96, f.halfU * 0.96, -f.halfV * 0.86, f.halfV * 0.86);
  walls(m, mainRing, podium, vaultTop, stucco);
  for (const e of edgesOf(mainRing)) {
    band(m, e, podium + lowerH, m2u(0.75), 0.14, frieze);
    band(m, e, vaultTop - m2u(0.9), m2u(0.9), 0.18, look.marble);
  }
  // Four pairs of external stepped spur buttresses framing the 3 vaulted bays + semicircular thermal clerestory windows.
  for (let i = 0; i <= 3; i++) {
    const bu = -f.halfU * 0.9 + (i / 3) * (f.halfU * 1.8);
    for (const side of [-1, 1] as const) {
      const [bx, bz] = f.at(bu, side * (f.halfV * 0.92));
      m.box(bx, podium, bz, m2u(2.1), vaultTop - podium - m2u(0.6), m2u(2.0), stucco, f.yaw);
      m.box(bx, podium, bz, m2u(2.3), m2u(0.8), m2u(2.2), look.marble, f.yaw);
    }
  }
  const longEdges = edgesOf(mainRing).filter((e) => e.length >= f.halfU * 1.4);
  for (const e of longEdges) {
    for (let bay = 0; bay < 3; bay++) {
      const at = ((bay + 0.5) * e.length) / 3;
      opening(m, e, {
        at, y: podium + lowerH + m2u(1.2), width: Math.min(m2u(7.0), e.length * 0.22),
        height: Math.max(m2u(3.2), vaultTop - podium - lowerH - m2u(2.5)),
        head: "round", glass: look.lamp ? illuminated(look.dark, false) : look.dark,
        frame: look.marble, mullions: 2, arcSteps: 6,
      });
    }
  }

  // Front/flank engaged monolithic columns on marble pedestals (e.g. fluted giallo antico).
  for (const side of [-1, 1] as const) {
    ancientColumnRow(
      m, f.at(-f.halfU * 0.78, side * (f.halfV * 0.94)), f.at(f.halfU * 0.78, side * (f.halfV * 0.94)),
      4, podium, lowerH, m2u(0.55), "corinthian", colStone, look.marble, f.yaw,
    );
  }

  // Projecting semicircular apse on the -v flank (with half-dome roof and optional colossal statue).
  const apseR = Math.min(f.halfU * 0.28, m2u(5.2));
  const [ax, az] = f.at(0, -f.halfV * 0.86);
  lathe(m, ax, az, [[apseR, podium], [apseR, podium + lowerH + m2u(2.0)]], 12, stucco);
  lathe(m, ax, az, [
    [apseR * 1.04, podium + lowerH + m2u(2.0)],
    [apseR * 0.72, podium + lowerH + m2u(3.8)],
    [0, podium + lowerH + m2u(5.0)],
  ], 12, look.roof);
  if (opts.apseStatue) {
    standingStatue(m, {
      at: f.at(0, f.halfV * 0.95), y: podium, yaw: f.yaw + Math.PI / 2, heightM: 4.0,
      pose: "standing", attribute: opts.apseStatue.attribute ?? "trident",
      body: opts.apseStatue.body, accent: opts.apseStatue.accent, pedestalH: 1.4, pedestalStone: look.marble,
    });
  }

  return ancientPedimentRoof(m, mainRing, vaultTop, m2u(3.8), {
    roof: look.roof, rib: look.roofRib, gable: look.marble, tympanum: look.stone, gold: look.gold,
  });
}

/** Parallel vaulted stepped lecture/recital auditoria (e.g. Athenaeum of Hadrian, Imperial Libraries). */
export function ancientAuditoriumComplex(
  m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook, halls = 3,
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + m2u(1.4), wallTop = podium + m2u(11.5);
  retainingPlinth(m, map, outer, y0, look.stone);
  prism(m, outer, y0, podium, look.stone, look.marble);

  const count = Math.max(2, Math.min(3, halls));
  const gap = m2u(1.6), hallSpanU = (f.halfU * 1.9 - gap * (count - 1)) / count;
  let peak = wallTop;
  for (let i = 0; i < count; i++) {
    const u0 = -f.halfU * 0.95 + i * (hallSpanU + gap);
    const u1 = u0 + hallSpanU;
    const ring = subRect(f, u0, u1, -f.halfV * 0.9, f.halfV * 0.9);
    walls(m, ring, podium, wallTop, look.wall);
    for (const e of edgesOf(ring)) {
      band(m, e, wallTop - m2u(0.7), m2u(0.7), 0.12, look.marble);
      if (e.length > m2u(8)) {
        for (let k = 0; k < 3; k++) {
          opening(m, e, {
            at: ((k + 0.5) * e.length) / 3, y: podium + m2u(5.8), width: m2u(2.2), height: m2u(3.6),
            head: "round", glass: look.lamp && k === 1 ? illuminated(look.dark, false) : look.dark,
            frame: look.marble, arcSteps: 4,
          });
        }
      }
    }
    const top = ancientPedimentRoof(m, ring, wallTop, m2u(2.8), {
      roof: look.roof, rib: look.roofRib, gable: look.marble, tympanum: look.stone,
    });
    if (top > peak) peak = top;
  }
  // Front colonnaded vestibule linking the parallel lecture halls.
  ancientColumnRow(
    m, f.at(-f.halfU * 0.92, f.halfV * 0.96), f.at(f.halfU * 0.92, f.halfV * 0.96),
    Math.max(6, count * 3), podium, m2u(6.8), m2u(0.36), "corinthian", look.marble, look.trim, f.yaw,
  );
  return peak;
}

const FLOOR = 0.136;
type Rings = readonly (readonly Point2[])[];
function fitsBox(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) =>
    inFootprint([x + dx, z + dz], rings));
}
function putBox(m: CitySolids, rings: Rings, x: number, y: number, z: number, w: number, h: number, d: number, color: Material): void {
  if (fitsBox(rings, x, z, w, d)) m.box(x, y, z, w, h, d, color);
}

/** Detailed law-court / library / auditorium interior fixtures: opus sectile nave, tribunal dais, benches, scroll armaria. */
export function basilicaHallFixtures(
  frame: PlaceFrame, look: AncientLook, opts: { auditorium?: boolean; statue?: boolean; accent?: Material } = {},
): FloorFixtures[] {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(2.4, x1 - x0 - 1.4), spanZ = Math.max(1.8, z1 - z0);
  const m = citySolids();
  const accent = opts.accent ?? look.gold;

  // Polychrome opus sectile floor panels.
  const step = 1.3;
  for (let x = x0; x < x1 - 0.2; x += step) {
    for (let z = z0 + 0.08, k = 0; z < z1 - 0.2; z += step, k++) {
      const w = Math.min(step - 0.04, x1 - x), d = Math.min(step - 0.04, z1 - 0.08 - z);
      if (w > 0.2 && d > 0.2 && fitsBox(frame.rings, x + w / 2, z + d / 2, w, d)) {
        const slab = (k + Math.round(Math.abs(x))) % 3 === 0 ? accent : k % 2 ? look.marble : look.trim;
        m.face([[x, FLOOR, z], [x + w, FLOOR, z], [x + w, FLOOR, z + d], [x, FLOOR, z + d]], slab);
      }
    }
  }

  if (opts.auditorium) {
    // Stepped marble lecture benches facing central opus sectile floor (Athenaeum of Hadrian) + cedar scroll armaria.
    for (const side of [-1, 1] as const) {
      for (let tier = 0; tier < 3; tier++) {
        const bz = cz + side * (spanZ * 0.24 + tier * 0.34);
        putBox(m, frame.rings, cx, FLOOR, bz, spanX * 0.72, 0.22 + tier * 0.2, 0.3, tier % 2 ? look.marble : look.trim);
      }
    }
    putBox(m, frame.rings, x0 + 0.6, FLOOR, cz, 0.55, 1.35, Math.min(2.0, spanZ * 0.4), look.timber);
  } else {
    // Monolithic marble colonnades + raised tribunal dais + chancel screens (cancelli) + notaries' writing desks.
    const cols = Math.max(3, Math.min(8, Math.round(spanX / 3.2)));
    for (let i = 0; i < cols; i++) {
      const x = x0 + 0.9 + ((x1 - x0 - 1.8) * i) / Math.max(1, cols - 1);
      for (const z of [z0 + 0.36, z1 - 0.36]) {
        putBox(m, frame.rings, x, FLOOR, z, 0.48, 0.22, 0.48, look.stone);
        putBox(m, frame.rings, x, FLOOR + 0.22, z, 0.34, 2.45, 0.34, accent);
      }
    }
    const tx = x1 - Math.min(2.1, spanX * 0.16);
    putBox(m, frame.rings, tx, FLOOR, cz, 1.8, 0.5, Math.min(3.2, spanZ * 0.52), look.marble);
    putBox(m, frame.rings, tx - 0.95, FLOOR, cz, 0.12, 0.52, Math.min(2.8, spanZ * 0.44), look.trim);
    putBox(m, frame.rings, tx - 0.15, FLOOR + 0.5, cz, 0.45, 0.42, 0.52, look.timber);
    // Advocates' benches (subsellia) & notaries' tables with wax-tablet chests (scrinia).
    for (const side of [-1, 1] as const) {
      putBox(m, frame.rings, cx - 0.4, FLOOR, cz + side * Math.min(0.95, spanZ * 0.22), 1.4, 0.42, 0.42, look.timber);
    }
    putBox(m, frame.rings, cx + 0.85, FLOOR, cz, 0.68, 0.56, 0.92, look.timber);
    // Warm tripod bronze brazier.
    if (fitsBox(frame.rings, cx - 1.3, cz, 0.5, 0.5)) {
      m.box(cx - 1.3, FLOOR, cz, 0.36, 0.56, 0.36, look.gold);
      m.box(cx - 1.3, FLOOR + 0.56, cz, 0.24, 0.1, 0.24, illuminated("#ffae48"));
    }
  }
  if (opts.statue && fitsBox(frame.rings, x1 - 1.2, cz, 0.9, 0.9)) {
    standingStatue(m, {
      at: [x1 - 1.2, cz], y: FLOOR + 0.5, yaw: Math.PI, heightM: 3.4, pose: "standing",
      attribute: "trident", body: look.marble, accent: look.gold,
    });
  }
  return [{
    faces: m.faces,
    labels: [
      { name: opts.auditorium ? "Stepped Marble Auditorium" : "Opus Sectile Nave", at: [cx, 0.9, cz] },
      { name: opts.auditorium ? "Scroll Armaria" : "Tribunal & Cancelli", at: [x1 - 1.4, 1.3, cz] },
    ],
  }];
}
