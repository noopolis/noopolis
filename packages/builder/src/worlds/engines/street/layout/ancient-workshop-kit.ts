// Generic Roman workshops, depots, markets and stables kit (layout layer: pure CitySolids, no city names).
// Models attested Roman commercial architecture from workshops-shops-horrea.json:
// - Fullonica (fullery with dwarf-walled treading stalls, sunken tubs, 3 stepped rinsing vats, screw press & drying rails)
// - Imperial Marble Yard / Marmorarii depot (river quay, timber A-frame treadwheel crane, quarry-marked polychrome blocks)
// - Multi-storey Horrea warehouse (vaulted brick bays, raised ventilated suspensurae floors, wheat sacks & amphora tiers)
// - Craft & Luxury Bazaar tabernae (blacksmith forge/anvil, bookseller scroll nidi & banker's mensa argentaria)
// - Chariot Faction Stables (four-colour faction wings, horse stalls, water troughs & lightweight racing chariots)
import {
  ancientPaint, citySolids, illuminated, inFootprint, type CitySolids, type FloorFixtures, type Material, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { subRect, type AncientLook } from "./ancient-building-kit.ts";
import { jar } from "./ancient-shop-kit.ts";
import { band, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth, walls } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / M;

export interface WorkshopPalette {
  brick: Material;
  tuff: Material;
  travertine: Material;
  marble: Material;
  coccio: Material;
  timber: Material;
  bronze: Material;
  terracotta: Material;
  water: Material;
  linen: Material;
  porphyry: Material;
  giallo: Material;
  granite: Material;
}

export function workshopPaletteFrom(look: AncientLook): WorkshopPalette {
  return {
    brick: ancientPaint("latericium", look.brick),
    tuff: ancientPaint("greyTuff", look.stone),
    travertine: ancientPaint("limestone", look.trim),
    marble: ancientPaint("whiteMarble", look.marble),
    coccio: ancientPaint("cocciopesto", "#bc7f66"),
    timber: ancientPaint("timber", look.timber),
    bronze: ancientPaint("bronze", look.gold),
    terracotta: ancientPaint("terracotta", look.roof),
    water: look.water,
    linen: "#f0e8d4",
    porphyry: ancientPaint("colouredMarble", "#6e323a"),
    giallo: ancientPaint("colouredMarble", "#d8b266"),
    granite: ancientPaint("limestone", "#7d7a74"),
  };
}

/** Fullonica (Roman fullery & wool-finishing workshop): open courtyard with 3 stepped rinsing vats, treading stalls,
 *  wooden screw clothes-press (prelum), sulphur-bleaching cage, street counter & drying terrace with hanging togas. */
export function drawFullonicaWorkshop(m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const P = workshopPaletteFrom(look);
  const wM = f.halfU * 2 * M, dM = f.halfV * 2 * M;
  const wallH = m2u(6.4), roofTop = y0 + wallH;
  retainingPlinth(m, map, outer, y0, P.tuff);
  prism(m, outer, y0, y0 + m2u(0.2), P.travertine, P.coccio);

  // U-shaped perimeter brick wings leaving an open-air wet courtyard & upper drying solarium visible from street/block zoom!
  const wingD = Math.min(f.halfV * 0.44, m2u(4.2));
  const rearRing = subRect(f, -f.halfU, f.halfU, -f.halfV, -f.halfV + wingD);
  const leftRing = subRect(f, -f.halfU, -f.halfU + wingD, -f.halfV + wingD, f.halfV);
  const rightRing = subRect(f, f.halfU - wingD, f.halfU, -f.halfV + wingD, f.halfV);
  for (const wing of [rearRing, leftRing, rightRing]) {
    walls(m, wing, y0 + m2u(0.2), roofTop, P.brick);
    prism(m, wing, roofTop, roofTop + m2u(0.22), P.travertine, P.terracotta);
  }
  // Street-front brick dwarf wall + open wide taberna archway on +v side.
  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.2), f.yaw);
  const halfW = wM * 0.5, halfD = dM * 0.5;
  for (const side of [-1, 1] as const) {
    fr.box(side * (halfW - 2.2), halfD - 0.3, 0, 3.6, 0.55, 4.2, P.brick);
  }
  fr.box(0, halfD - 0.3, 3.3, wM - 2.4, 0.55, 1.1, P.brick);
  // Street-side customer reception counter & stacked clay amphorae (urine/fuller's earth jars).
  fr.box(-2.2, halfD - 1.3, 0, 2.8, 0.65, 0.92, P.coccio);
  fr.box(-2.2, halfD - 1.3, 0.92, 2.88, 0.72, 0.08, P.marble);
  for (let i = 0; i < 4; i++) {
    const [ax, az] = fr.at(1.2 + i * 0.65, halfD - 1.1);
    lathe(m, ax, az, [[0.14 / M, y0 + 0.2 / M], [0.24 / M, y0 + 0.6 / M], [0.1 / M, y0 + 0.98 / M]], 8, P.terracotta);
  }

  // Three stepped hydraulic cocciopesto rinsing vats in the open central courtyard (classic Ostia/Pompeii/Rome layout).
  for (let i = 0; i < 3; i++) {
    const u = (i - 1) * 2.55;
    const vatH = 0.85 + i * 0.16;
    fr.box(u, 0.2, 0, 2.2, 2.35, vatH, P.coccio);
    fr.box(u, 0.2, vatH - 0.05, 1.82, 1.95, 0.08, P.water);
    // Masonry kerb rim.
    fr.box(u, 0.2, vatH, 2.24, 2.4, 0.08, P.travertine);
  }
  // Row of 4 dwarf-walled treading stalls (lacunae fullonicae) along west edge with sunken terracotta dolium tubs.
  for (let i = 0; i < 4; i++) {
    const v = -2.6 + i * 1.65;
    fr.box(-halfW + 4.8, v, 0, 1.25, 0.24, 1.15, P.coccio);
    const [tx, tz] = fr.at(-halfW + 4.8, v + 0.78);
    lathe(m, tx, tz, [[0.36 / M, y0 + 0.2 / M], [0.42 / M, y0 + 0.62 / M]], 10, P.terracotta);
  }
  // Wooden screw clothes-press (prelum) + wicker sulphur-bleaching cage over glowing brazier on east edge.
  fr.box(halfW - 4.9, -1.2, 0, 0.24, 0.24, 2.35, P.timber);
  fr.box(halfW - 4.9, 0.2, 0, 0.24, 0.24, 2.35, P.timber);
  fr.box(halfW - 4.9, -0.5, 2.15, 0.34, 1.7, 0.28, P.timber);
  fr.box(halfW - 4.9, -0.5, 0.9, 0.72, 1.15, 0.32, P.linen);
  const [bx, bz] = fr.at(halfW - 4.9, 1.6);
  lathe(m, bx, bz, [[0.52 / M, y0 + 0.2 / M], [0.44 / M, y0 + 1.05 / M], [0.1 / M, y0 + 1.35 / M]], 8, P.linen);
  fr.box(halfW - 4.9, 1.6, 0.06, 0.32, 0.32, 0.16, illuminated("#ff9b42"));

  // Upper drying terrace (solarium) timber drying rails draped with freshly scoured white woollen togas!
  for (let r = 0; r < 2; r++) {
    const rv = -halfD + 1.4 + r * 1.5;
    fr.box(0, rv, 6.62, wM * 0.74, 0.12, 0.12, P.timber);
    for (let k = -2; k <= 2; k++) {
      fr.box(k * 2.1, rv, 5.85, 1.25, 0.1, 0.85, P.linen);
    }
  }
  return roofTop + m2u(2.1);
}

/** Imperial Marble Landing and Stonecutters' Yards (Marmorarii, e.g. Tor di Nona): stepped travertine river quay,
 *  timber A-frame treadwheel crane (polyspaston), stacks of rough polychrome marble blocks & column drums, carving sheds. */
export function drawMarbleYard(m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const P = workshopPaletteFrom(look);
  const wM = f.halfU * 2 * M, dM = f.halfV * 2 * M;
  retainingPlinth(m, map, outer, y0, P.tuff);
  prism(m, outer, y0, y0 + m2u(0.32), P.travertine, look.sand);

  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.32), f.yaw);
  const halfW = wM * 0.5, halfD = dM * 0.5;

  // Low perimeter stone wall + stepped travertine quay ledge along northern riverfront edge (-v).
  fr.box(0, -halfD + 1.8, 0, wM - 0.8, 3.4, 0.85, P.travertine);
  for (let i = -3; i <= 3; i++) fr.box(i * (wM * 0.12), -halfD + 0.5, 0.45, 0.55, 0.55, 0.45, P.bronze);
  // Two lean-to wooden carving & sawing sheds along south edge (+v).
  for (const su of [-halfW * 0.48, halfW * 0.45]) {
    const sw = Math.min(18, wM * 0.34), sd = Math.min(9.5, dM * 0.24);
    for (const px of [-sw * 0.46, 0, sw * 0.46]) {
      for (const pz of [-sd * 0.45, sd * 0.45]) {
        fr.box(su + px, halfD - sd * 0.55 + pz, 0, 0.36, 0.36, 4.4, P.timber);
      }
    }
    fr.box(su, halfD - sd * 0.55, 4.4, sw + 0.8, sd + 0.8, 0.42, P.terracotta);
    // Stonecutters' workbenches and marble slabs under each shed.
    fr.box(su - 2.4, halfD - sd * 0.55, 0, 3.6, 1.4, 0.95, P.marble);
    fr.box(su + 2.4, halfD - sd * 0.55, 0, 3.2, 1.5, 1.05, P.giallo);
  }

  // Tall timber A-frame treadwheel crane (polyspaston) with hoisting wheel & hanging marble block!
  const craneU = -halfW * 0.1, craneV = -halfD * 0.2;
  fr.box(craneU - 2.4, craneV, 0, 0.42, 0.42, 11.2, P.timber);
  fr.box(craneU + 2.4, craneV, 0, 0.42, 0.42, 11.2, P.timber);
  fr.box(craneU, craneV, 10.6, 5.6, 0.48, 0.48, P.timber);
  fr.box(craneU, craneV - 2.4, 11.0, 0.42, 6.2, 0.42, P.timber);
  // Treadwheel drum on base.
  const [wx, wz] = fr.at(craneU + 2.9, craneV + 1.4);
  lathe(m, wx, wz, [[1.7 / M, y0 + 0.5 / M], [1.7 / M, y0 + 2.6 / M]], 12, P.timber);
  // Suspended white Luna marble block hanging from hoist rope.
  fr.box(craneU, craneV - 4.6, 3.6, 0.12, 0.12, 7.4, P.linen);
  fr.box(craneU, craneV - 4.6, 2.2, 2.2, 1.5, 1.45, P.marble);

  // Rows of quarry-inscribed rough marble blocks & monolithic Egyptian granite column drums across the yard!
  const stones = [P.marble, P.giallo, P.porphyry, P.granite, P.travertine] as const;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      const u = -halfW * 0.65 + col * (wM * 0.16);
      const v = -halfD * 0.05 + row * (dM * 0.18);
      if (Math.hypot(u - craneU, v - craneV) < 6) continue;
      const mat = stones[(row * 3 + col) % stones.length]!;
      if ((row + col) % 3 === 0) {
        const [cx, cz] = fr.at(u, v);
        lathe(m, cx, cz, [[0.85 / M, y0 + 0.35 / M], [0.85 / M, y0 + 3.2 / M]], 10, mat);
      } else {
        fr.box(u, v, 0, 3.4, 2.1, 1.65 + ((row + col) % 2) * 0.55, mat);
      }
    }
  }
  // Night watch brazier at yard entrance.
  fr.box(0, halfD - 2.2, 0, 0.55, 0.55, 0.85, P.bronze);
  fr.box(0, halfD - 2.2, 0.85, 0.36, 0.36, 0.22, illuminated("#ffaa48"));
  return y0 + m2u(12.2);
}

/** Multi-storey brick Horrea warehouse (e.g. San Paolo alla Regola / Santa Maria in Via Lata): thick opus latericium
 *  vaulted storage bays with travertine piers, slit ventilation windows, loading courtyard & optional upper apartments. */
export function drawHorreaWarehouse(
  m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook, upperFlats = false,
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const P = workshopPaletteFrom(look);
  const totalH = Math.max(m2u(13), b.top - b.base);
  const horreaH = upperFlats ? totalH * 0.58 : totalH * 0.88;
  const topY = y0 + totalH;
  retainingPlinth(m, map, outer, y0, P.tuff);
  prism(m, outer, y0, y0 + m2u(0.25), P.travertine, P.travertine);

  walls(m, outer, y0 + m2u(0.25), topY, P.brick);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + horreaH, m2u(0.42), 0.16, P.travertine);
    band(m, e, topY - m2u(0.45), m2u(0.45), 0.2, P.travertine);
    const bays = Math.max(3, Math.round(e.length / m2u(5.2)));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      // Ground-floor wide vaulted storage bay / loading arch with travertine imposts.
      opening(m, e, {
        at, y: y0 + m2u(0.3), width: Math.min(m2u(3.2), (e.length / bays) * 0.62), height: m2u(4.4),
        head: "round", glass: i % 2 === 0 ? illuminated(look.dark, false) : look.dark, frame: P.travertine, arcSteps: 4,
      });
      // High narrow splayed ventilation slits on warehouse mezzanine (preventing theft while ventilating grain).
      opening(m, e, {
        at, y: y0 + m2u(5.6), width: m2u(0.55), height: m2u(1.4), head: "square", glass: look.dark, frame: P.travertine,
      });
      if (upperFlats) {
        opening(m, e, {
          at, y: y0 + horreaH + m2u(1.2), width: m2u(1.45), height: m2u(1.85), head: "square",
          glass: i % 3 === 0 ? illuminated(look.dark) : look.dark, frame: P.timber,
        });
      }
    }
  }
  // Low-pitched terracotta roof.
  const rise = Math.min(m2u(2.8), f.halfV * 0.2);
  const eaveRing = subRect(f, -f.halfU * 1.02, f.halfU * 1.02, -f.halfV * 1.02, f.halfV * 1.02);
  prism(m, eaveRing, topY, topY + m2u(0.2), P.timber, P.terracotta);
  for (const side of [-1, 1] as const) {
    const p0 = f.at(-f.halfU * 1.02, side * f.halfV * 1.02), p1 = f.at(f.halfU * 1.02, side * f.halfV * 1.02);
    const r0 = f.at(-f.halfU * 1.02, 0), r1 = f.at(f.halfU * 1.02, 0);
    m.face([[p0[0], topY + m2u(0.2), p0[1]], [p1[0], topY + m2u(0.2), p1[1]],
      [r1[0], topY + rise, r1[1]], [r0[0], topY + rise, r0[1]]], P.terracotta, side > 0 ? 0.95 : 0.85);
  }
  return topY + rise + m2u(0.25);
}

/** Chariot Faction Stables (Stabula Quattuor Factionum): four-colour faction courtyard wings, vaulted horse stalls,
 *  water troughs and lightweight wooden racing chariots parked in the training court. */
export function drawChariotStables(m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const P = workshopPaletteFrom(look);
  const h = m2u(8.8), eave = y0 + h;
  retainingPlinth(m, map, outer, y0, P.tuff);
  for (const ring of b.rings) walls(m, ring, y0, eave, P.brick);
  for (const e of edgesOf(outer)) {
    band(m, e, eave - m2u(0.45), m2u(0.45), 0.16, P.travertine);
    const bays = Math.max(4, Math.round(e.length / m2u(5.0)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays, y: y0 + m2u(0.3), width: m2u(2.6), height: m2u(3.4),
        head: "round", glass: look.dark, frame: P.travertine, arcSteps: 4,
      });
    }
  }
  // Courtyard sand exercise yard, four faction banners (Red, White, Blue, Green) & parked racing chariots.
  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.15), f.yaw);
  const cw = f.halfU * 1.15 * M, cd = f.halfV * 1.15 * M;
  fr.box(0, 0, 0, cw, cd, 0.14, look.sand);
  const factions = ["#a83228", "#f0eae0", "#2f5b8c", "#3a7a42"] as const;
  for (let i = 0; i < 4; i++) {
    const cu = (i - 1.5) * (cw * 0.21);
    const banner = factions[i]!;
    // Faction stall banner & stone horse water trough.
    fr.box(cu, -cd * 0.42, 2.2, 2.6, 0.16, 1.4, banner);
    fr.box(cu, -cd * 0.34, 0, 2.4, 0.72, 0.68, P.travertine);
    fr.box(cu, -cd * 0.34, 0.62, 2.0, 0.46, 0.08, P.water);
    // Lightweight two-wheeled chariot (biga) box + axle + wheels + pole.
    fr.box(cu, cd * 0.12, 0.55, 1.3, 1.4, 0.85, banner);
    fr.box(cu, cd * 0.12, 0.48, 2.1, 0.14, 0.14, P.timber);
    for (const side of [-1, 1] as const) fr.box(cu + side * 1.0, cd * 0.12, 0.1, 0.14, 0.95, 0.95, P.timber);
    fr.box(cu, cd * 0.24, 0.55, 0.12, 2.6, 0.12, P.timber);
  }
  prism(m, outer, eave, eave + m2u(0.3), P.travertine, P.terracotta);
  return eave + m2u(0.4);
}

const FLOOR = 0.136;
type Rings = readonly (readonly Point2[])[];
function fitsBox(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], rings));
}

export type WorkshopKind = "fullonica" | "marble-yard" | "horrea" | "craft" | "stables";

/** Workshop cutaway interior fixtures (fullonica vats, marble yard blocks/saw, horrea grain modius & amphorae,
 *  blacksmith forge/anvil, or luxury bookseller scroll racks & banker's counting table). */
export function workshopInteriorFixtures(
  frame: PlaceFrame, look: AncientLook, kind: WorkshopKind,
): FloorFixtures[] {
  const P = workshopPaletteFrom(look);
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spanX = Math.max(2.0, x1 - x0 - 0.8), spanZ = Math.max(1.4, z1 - z0);
  const m = citySolids();
  if (fitsBox(frame.rings, cx, cz, spanX, spanZ)) m.ground(cx, cz, spanX, spanZ, FLOOR, kind === "fullonica" ? P.coccio : P.travertine);

  if (kind === "fullonica") {
    for (let i = -1; i <= 1; i++) {
      const vx = cx + i * 1.15;
      if (!fitsBox(frame.rings, vx, cz, 0.9, 1.0)) continue;
      m.box(vx, FLOOR, cz, 0.86, 0.42 + (i + 1) * 0.08, 0.92, P.coccio);
      m.box(vx, FLOOR + 0.4 + (i + 1) * 0.08, cz, 0.68, 0.04, 0.72, P.water);
    }
    if (fitsBox(frame.rings, cx, cz - 0.85, 1.8, 0.35)) m.box(cx, FLOOR, cz - 0.85, 1.6, 0.95, 0.14, P.linen);
    return [{ faces: m.faces, labels: [{ name: "Stepped Rinsing Vats", at: [cx, 0.9, cz] }, { name: "Wool Drying Rail", at: [cx, 1.1, cz - 0.85] }] }];
  }
  if (kind === "marble-yard") {
    // Full open imperial marble yard cutaway: stepped travertine Tiber quay, timber A-frame treadwheel crane
    // (polyspaston) hoisting a marble block, two marmorarii carving sheds with sawhorses & tools, rough polychrome
    // quarry blocks (porphyry, giallo antico, granite, Luna marble) and monolithic column drums on timber rollers.
    const ring = frame.rings[0] ?? [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [rx, rz] of ring) { if (rx < minX) minX = rx; if (rx > maxX) maxX = rx; if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz; }
    const yW = Math.max(4, maxX - minX - 0.6), yD = Math.max(3, maxZ - minZ - 0.6);
    const ycx = (minX + maxX) * 0.5, ycz = (minZ + maxZ) * 0.5, quayZ = minZ + 1.1;
    m.ground(ycx, ycz, yW, yD, FLOOR + 0.004, look.sand);
    m.box(ycx, FLOOR, quayZ, yW, 0.03, 1.6, P.travertine); // The quay is the floor the workers walk on.
    for (let i = -3; i <= 3; i++) m.box(ycx + i * (yW * 0.13), FLOOR + 0.03, quayZ - 0.45, 0.32, 0.36, 0.32, P.bronze);
    const crX = ycx - yW * 0.12, crZ = quayZ + 2.2;
    for (const sx of [-1.1, 1.1]) m.box(crX + sx, FLOOR, crZ, 0.24, 5.2, 0.24, P.timber);
    m.box(crX, FLOOR + 4.9, crZ, 2.7, 0.28, 0.28, P.timber);
    m.box(crX, FLOOR + 5.1, crZ - 1.1, 0.26, 0.28, 3.4, P.timber);
    lathe(m, crX + 1.45, crZ + 0.65, [[0.85, FLOOR + 0.2], [0.85, FLOOR + 1.25]], 12, P.timber);
    m.box(crX, FLOOR + 1.5, crZ - 2.3, 0.08, 3.6, 0.08, P.linen);
    m.box(crX, FLOOR + 0.9, crZ - 2.3, 1.25, 0.85, 0.92, P.marble);
    const shedZ = maxZ - 2.2;
    for (const sx of [ycx - yW * 0.28, ycx + yW * 0.26]) {
      const sw = Math.min(7.2, yW * 0.34), sd = Math.min(3.4, yD * 0.26);
      for (const px of [-sw * 0.44, 0, sw * 0.44]) for (const pz of [-sd * 0.42, sd * 0.42]) m.box(sx + px, FLOOR, shedZ + pz, 0.2, 2.1, 0.2, P.timber);
      m.box(sx - sw * 0.22, FLOOR, shedZ, 1.65, 0.68, 0.82, P.timber);
      m.box(sx - sw * 0.22, FLOOR + 0.68, shedZ, 1.35, 0.48, 0.66, P.marble);
      m.box(sx + sw * 0.22, FLOOR, shedZ, 1.45, 0.68, 0.78, P.timber);
      m.box(sx + sw * 0.22, FLOOR + 0.68, shedZ, 1.18, 0.44, 0.62, P.giallo);
      m.box(sx, FLOOR, shedZ + sd * 0.2, 0.62, 0.42, 0.42, P.bronze);
    }
    const mats = [P.marble, P.giallo, P.porphyry, P.granite, P.travertine] as const;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 5; col++) {
        const bx = ycx - yW * 0.36 + col * (yW * 0.18), bz = ycz - 0.6 + row * 2.1;
        if (Math.hypot(bx - crX, bz - crZ) < 2.6) continue;
        const mat = mats[(row * 3 + col) % mats.length]!;
        for (const dz of [-0.32, 0.32]) m.box(bx, FLOOR, bz + dz, 1.45, 0.12, 0.14, P.timber);
        if ((row + col) % 3 === 0) lathe(m, bx, bz, [[0.44, FLOOR + 0.12], [0.44, FLOOR + 1.48]], 10, mat);
        else m.box(bx, FLOOR + 0.12, bz, 1.55, 0.82 + ((row + col) % 2) * 0.32, 0.96, mat);
      }
    }
    return [{ faces: m.faces, labels: [
      { name: "Tiber Marble Quay & Bollards", at: [ycx, 0.9, quayZ] },
      { name: "Polyspaston Treadwheel Crane", at: [crX, 2.4, crZ] },
      { name: "Marmorarii Carving Sheds", at: [ycx, 1.2, shedZ] },
    ] }];
  }
  if (kind === "horrea") {
    // Raised suspensurae grain bays, amphora rows & bronze modius measuring drum.
    for (let i = -1; i <= 1; i++) {
      const bx = cx + i * 1.1;
      if (!fitsBox(frame.rings, bx, cz, 0.85, 1.1)) continue;
      m.box(bx, FLOOR, cz - 0.25, 0.78, 0.28, 0.72, P.brick);
      m.box(bx, FLOOR + 0.28, cz - 0.25, 0.64, 0.34, 0.56, P.linen);
      const sub = citySolids();
      jar(sub, 0, 0, 0, 0.2, "#b7653d");
      for (const face of sub.faces) {
        m.faces.push({
          ...face,
          points: face.points.map(([px = 0, py = 0, pz = 0]) => [bx + px / M, FLOOR + py / M, cz + 0.42 + pz / M]),
        });
      }
    }
    return [{ faces: m.faces, labels: [{ name: "Ventilated Grain Bays", at: [cx, 0.9, cz] }] }];
  }
  // Craft / luxury taberna: brick forge with glowing coals & iron anvil, or banker's counting desk & scroll nidi.
  if (fitsBox(frame.rings, cx - 0.55, cz, 0.85, 0.75)) {
    m.box(cx - 0.55, FLOOR, cz, 0.78, 0.58, 0.62, P.brick);
    m.box(cx - 0.55, FLOOR + 0.58, cz, 0.42, 0.08, 0.36, illuminated("#ff8c38"));
  }
  if (fitsBox(frame.rings, cx + 0.55, cz, 0.9, 0.75)) {
    m.box(cx + 0.55, FLOOR, cz, 0.75, 0.46, 0.52, P.timber);
    m.box(cx + 0.55, FLOOR + 0.46, cz, 0.28, 0.16, 0.22, P.bronze);
  }
  return [{ faces: m.faces, labels: [{ name: kind === "stables" ? "Chariot Stalls & Forge" : "Artisan Forge & Bench", at: [cx, 0.9, cz] }] }];
}
