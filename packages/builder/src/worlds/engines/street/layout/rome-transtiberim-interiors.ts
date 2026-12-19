// Bespoke cutaway interior fixtures for AD 320 Transtiberim and Insula Tiberina landmarks (pure CitySolids):
// - Temple of Aesculapius: marble cella, standing Aesculapius with serpent staff, incubation couches & sacred well.
// - Sanctuary of the Syrian Gods (Lucus Furrinae, AD 320 Phase 2): sacred spring court, Antonine shrine with Jupiter
//   Heliopolitanus & flanking bulls + Atargatis, sacrificial altar & CIL VI 422 votive stelae (no AD 360 chapel).
// - Excubitorium Cohortis VII Vigilum: B&W marine mosaic court, hexagonal fountain, lararium, fire-pump & plunge bath.
// - Constantinian San Crisogono hall church, Balnea Ampelidis baths, workshops (tannery/watermill/wine-horrea),
//   fortified Aurelian gates, and multi-storey insulae. Zero pews, zero modern desks, zero modern monitors.
import {
  ancientPaint, citySolids, illuminated, inFootprint,
  type FloorFixtures, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { basilicaHallFixtures } from "./ancient-basilica-kit.ts";
import { bathRoom } from "./ancient-baths.ts";
import { fortificationGateFixtures } from "./ancient-fortification-kit.ts";
import { industryInteriorFixtures, type IndustryKind } from "./ancient-industry-kit.ts";
import { insulaInteriorFixtures } from "./ancient-insula-kit.ts";
import { enthronedStatue, standingStatue } from "./ancient-statue-kit.ts";
import { lathe } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const FLOOR = 0.136;
type Rings = readonly (readonly Point2[])[];

function fitsBox(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) =>
    inFootprint([x + dx, z + dz], rings));
}

function ringBounds(rings: Rings): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [rx, rz] of rings[0] ?? []) {
    if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
    if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz;
  }
  return { minX, maxX, minZ, maxZ };
}

/** Temple of Aesculapius cutaway: marble cella, Aesculapius cult statue with serpent staff, healing well & abaton couches. */
export function aesculapiusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(4, maxX - minX - 0.8), spanZ = Math.max(3, maxZ - minZ - 0.8);
  const m = citySolids();
  const marble = ancientPaint("whiteMarble", L.marble);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico);
  const trav = ancientPaint("limestone", L.stone);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const bronze = ancientPaint("bronze", S.bronze);
  const timber = ancientPaint("timber", L.timber);

  // Polished Luna marble cella pavement + giallo antico sacred border.
  m.ground(cx, cz, spanX, spanZ, FLOOR + 0.005, marble);
  if (fitsBox(frame.rings, cx, cz, spanX * 0.72, spanZ * 0.5)) {
    m.ground(cx, cz, spanX * 0.72, spanZ * 0.5, FLOOR + 0.01, giallo);
  }

  // Axial marble cult pedestal + standing Aesculapius holding serpent-entwined staff at rear (-x) of cella!
  const statueX = minX + Math.min(2.2, spanX * 0.22);
  if (fitsBox(frame.rings, statueX, cz, 1.4, 1.6)) {
    m.box(statueX, FLOOR, cz, 1.3, 0.42, 1.5, marble);
    standingStatue(m, {
      at: [statueX, cz], y: FLOOR + 0.42, yaw: 0, heightM: 3.1,
      pose: "draped", attribute: "serpent-staff", body: marble, accent: gilt, pedestalH: 0.65, pedestalStone: giallo,
    });
  }

  // Sacrificial marble altar & warm bronze tripod braziers + circular sacred healing wellhead in forecourt!
  const altarX = cx + spanX * 0.06;
  if (fitsBox(frame.rings, altarX, cz, 1.1, 1.1)) {
    m.box(altarX, FLOOR, cz, 0.88, 0.52, 0.88, marble);
    m.box(altarX, FLOOR + 0.52, cz, 1.0, 0.12, 1.0, giallo);
  }
  const wellX = maxX - Math.min(2.0, spanX * 0.2);
  if (fitsBox(frame.rings, wellX, cz, 1.2, 1.2)) {
    lathe(m, wellX, cz, [[0.52, FLOOR], [0.52, FLOOR + 0.48], [0.42, FLOOR + 0.48]], 12, trav);
    m.oval(wellX, FLOOR + 0.42, cz, 0.38, 0.38, ROME_BRICK_LOOK.water, 12);
  }
  for (const side of [-1, 1] as const) {
    const bz = cz + side * Math.min(1.4, spanZ * 0.22);
    if (fitsBox(frame.rings, altarX + 0.8, bz, 0.5, 0.5)) {
      m.box(altarX + 0.8, FLOOR, bz, 0.34, 0.58, 0.34, bronze);
      m.box(altarX + 0.8, FLOOR + 0.58, bz, 0.24, 0.14, 0.24, illuminated("#ffba5a"));
    }
    // Flanking abaton healing incubation couches (klinai with cream woollen mattresses, zero teal!).
    const couchZ = cz + side * Math.min(2.6, spanZ * 0.38);
    for (let i = -1; i <= 1; i++) {
      const kx = cx + i * Math.min(2.2, spanX * 0.22);
      if (fitsBox(frame.rings, kx, couchZ, 1.5, 0.72)) {
        m.box(kx, FLOOR, couchZ, 1.38, 0.3, 0.62, timber);
        m.box(kx, FLOOR + 0.3, couchZ, 1.28, 0.12, 0.54, "#e6dcc8");
      }
    }
  }

  return [{
    faces: m.faces,
    labels: [
      { name: "Statue of Aesculapius", at: [statueX, 1.6, cz] },
      { name: "Healing Incubation Couches", at: [cx, 0.9, cz + Math.min(2.6, spanZ * 0.38)] },
      { name: "Sacred Healing Well", at: [wellX, 0.9, cz] },
    ],
  }];
}

/** Sanctuary of the Syrian Gods (Lucus Furrinae, AD 320 Antonine/Severan Phase 2) cutaway: central spring of Nymph
 *  Furrina, western Antonine shrine with Jupiter Heliopolitanus & bulls + Atargatis, and eastern sacrificial altar. */
export function lucusFurrinaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
  const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(4, maxX - minX - 0.8), spanZ = Math.max(3, maxZ - minZ - 0.8);
  const m = citySolids();
  const trav = ancientPaint("limestone", L.stone);
  const marble = ancientPaint("whiteMarble", L.marble);
  const bronze = ancientPaint("bronze", S.bronze);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const porphyry = ancientPaint("colouredMarble", S.porphyry);

  // Travertine temenos court pavement + central marble-rimmed sacred spring basin of Nymph Furrina.
  m.ground(cx, cz, spanX, spanZ, FLOOR + 0.004, trav);
  if (fitsBox(frame.rings, cx, cz, 2.2, 2.2)) {
    lathe(m, cx, cz, [[0.92, FLOOR], [0.92, FLOOR + 0.44], [0.76, FLOOR + 0.44]], 12, marble);
    m.oval(cx, FLOOR + 0.38, cz, 0.72, 0.72, B.water, 12);
  }

  // Western Antonine shrine dais (-x): enthroned Jupiter Heliopolitanus flanked by two marble bulls + Atargatis.
  const westX = minX + Math.min(2.4, spanX * 0.22);
  if (fitsBox(frame.rings, westX, cz, 2.0, 2.6)) {
    m.box(westX, FLOOR, cz, 1.75, 0.36, 2.4, porphyry);
    enthronedStatue(m, {
      at: [westX, cz], y: FLOOR + 0.36, yaw: 0, heightM: 2.9,
      body: marble, drapery: gilt, throne: marble, accent: gilt, headgear: "modius", pedestalH: 0.45, pedestalStone: trav,
    });
    for (const side of [-1, 1] as const) {
      const bz = cz + side * 0.82;
      m.box(westX + 0.28, FLOOR + 0.36, bz, 0.52, 0.46, 0.28, marble);
      m.box(westX + 0.48, FLOOR + 0.64, bz, 0.22, 0.24, 0.22, marble);
    }
    if (fitsBox(frame.rings, westX + 0.6, cz - 1.5, 0.8, 0.8)) {
      standingStatue(m, {
        at: [westX + 0.6, cz - 1.5], y: FLOOR, yaw: 0, heightM: 2.2,
        pose: "draped", attribute: "sceptre", headgear: "diadem", body: marble, accent: gilt, pedestalH: 0.5, pedestalStone: trav,
      });
    }
  }

  // Eastern temenos forecourt (+x): carved marble sacrificial altar, votive stelae (CIL VI 422) & warm bronze braziers.
  const eastX = maxX - Math.min(2.4, spanX * 0.22);
  if (fitsBox(frame.rings, eastX, cz, 2.2, 2.6)) {
    m.box(eastX, FLOOR, cz, 1.05, 0.62, 1.05, marble);
    m.box(eastX, FLOOR + 0.62, cz, 1.2, 0.14, 1.2, trav);
    for (const side of [-1, 1] as const) {
      m.box(eastX + 0.3, FLOOR, cz + side * 1.15, 0.36, 1.15, 0.22, marble);
      m.box(eastX - 0.45, FLOOR, cz + side * 0.92, 0.34, 0.64, 0.34, bronze);
      m.box(eastX - 0.45, FLOOR + 0.64, cz + side * 0.92, 0.22, 0.14, 0.22, illuminated("#ffba5a"));
    }
  }

  return [{
    faces: m.faces,
    labels: [
      { name: "Antonine Shrine of Jupiter Heliopolitanus", at: [westX, 1.5, cz] },
      { name: "Spring of Nymph Furrina", at: [cx, 0.9, cz] },
      { name: "Sacrificial Altar & Votive Stelae", at: [eastX, 1.2, cz] },
    ],
  }];
}

/** Excubitorium Cohortis VII Vigilum cutaway: B&W marine mosaic court, hexagonal fountain, lararium, fire-pump & plunge bath. */
export function excubitoriumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
  // Test against the outer shell rectangle so bridged courtyard rings never reject the central mosaic or fountain!
  const fitsRect = (x: number, z: number, w: number, d: number): boolean =>
    x - w / 2 >= minX + 0.1 && x + w / 2 <= maxX - 0.1 && z - d / 2 >= minZ + 0.1 && z + d / 2 <= maxZ - 0.1;
  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(4, maxX - minX - 0.8), spanZ = Math.max(3, maxZ - minZ - 0.8);
  const m = citySolids();
  const whiteTess = ancientPaint("tesserae", "#ebe5d7");
  const blackTess = ancientPaint("basalt", "#323130");
  const brick = ancientPaint("latericium", B.brick);
  const trav = ancientPaint("limestone", B.trim);
  const marble = ancientPaint("whiteMarble", L.marble);
  const bronze = ancientPaint("bronze", S.bronze);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const timber = ancientPaint("timber", B.timber);

  // Excavated black-and-white marine mosaic courtyard floor: white tessera ground, dark basalt frame & marine checker band.
  m.ground(cx, cz, spanX, spanZ, FLOOR + 0.004, whiteTess);
  const courtW = Math.min(5.6, spanX * 0.5), courtD = Math.min(4.6, spanZ * 0.48);
  if (fitsRect(cx, cz, courtW, courtD)) {
    // Dark outer border framing the marine mosaic carpet around the hexagonal fountain.
    m.ground(cx, cz - courtD * 0.46, courtW, 0.24, FLOOR + 0.009, blackTess);
    m.ground(cx, cz + courtD * 0.46, courtW, 0.24, FLOOR + 0.009, blackTess);
    m.ground(cx - courtW * 0.46, cz, 0.24, courtD, FLOOR + 0.009, blackTess);
    m.ground(cx + courtW * 0.46, cz, 0.24, courtD, FLOOR + 0.009, blackTess);
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        if (ix === 0 && iz === 0) continue;
        if (((ix + iz) & 1) !== 0) continue;
        const tx = cx + ix * 0.92, tz = cz + iz * 0.78;
        if (fitsRect(tx, tz, 0.68, 0.6)) m.ground(tx, tz, 0.62, 0.54, FLOOR + 0.011, blackTess);
      }
    }
    // Four corner brick courtyard arcade piers framing the open central impluvium court.
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        m.box(cx + sx * (courtW * 0.52), FLOOR, cz + sz * (courtD * 0.52), 0.34, 1.35, 0.34, brick);
      }
    }
  }
  // Central hexagonal marble-rimmed fountain basin filled with clear turquoise water!
  if (fitsRect(cx, cz, 2.0, 2.0)) {
    lathe(m, cx, cz, [[0.94, FLOOR], [0.94, FLOOR + 0.48], [0.76, FLOOR + 0.48]], 6, marble);
    m.oval(cx, FLOOR + 0.42, cz, 0.74, 0.74, B.water, 6);
    lathe(m, cx, cz, [[0.18, FLOOR + 0.42], [0.14, FLOOR + 0.72]], 6, trav);
  }
  // Brick-and-terracotta arched Lararium shrine with bronze Genius statue on west courtyard side.
  const larX = minX + Math.min(1.6, spanX * 0.16);
  if (fitsRect(larX, cz, 1.2, 1.6)) {
    m.box(larX, FLOOR, cz, 0.92, 1.25, 1.35, brick);
    m.box(larX, FLOOR + 1.25, cz, 1.05, 0.18, 1.48, marble);
    standingStatue(m, {
      at: [larX + 0.64, cz], y: FLOOR, yaw: 0, heightM: 1.7,
      pose: "draped", attribute: "patera", body: bronze, accent: gilt, pedestalH: 0.45, pedestalStone: trav,
    });
  }
  // Vigiles fire-fighting equipment rack: bronze force pump (sipho), pitch-lined water buckets (hamae) & watch lamp.
  const eqX = maxX - Math.min(1.8, spanX * 0.18);
  if (fitsRect(eqX, cz - spanZ * 0.22, 1.5, 0.9)) {
    m.box(eqX, FLOOR, cz - spanZ * 0.22, 1.15, 0.56, 0.56, bronze);
    m.box(eqX, FLOOR + 0.56, cz - spanZ * 0.22, 0.24, 0.42, 0.24, gilt);
    for (let k = -1; k <= 1; k++) {
      lathe(m, eqX + k * 0.36, cz + spanZ * 0.22, [[0.14, FLOOR], [0.16, FLOOR + 0.34]], 8, timber);
    }
  }
  // Small Vigiles plunge bath cleanly inside south guard wing (outside the central mosaic court).
  const bathZ = maxZ - Math.min(1.55, spanZ * 0.18);
  if (fitsRect(cx, bathZ, 2.1, 1.5)) {
    bathRoom(m, { kind: "frigidarium", centre: [cx, bathZ], width: 3.8, length: 2.6, yaw: 0 }, FLOOR, B);
  }

  return [{
    faces: m.faces,
    labels: [
      { name: "Marine Mosaic & Hexagonal Fountain", at: [cx, 0.9, cz] },
      { name: "Lararium of Cohort VII", at: [larX, 1.4, cz] },
      { name: "Bronze Sipho Pump & Hamae", at: [eqX, 1.0, cz - spanZ * 0.22] },
    ],
  }];
}

/** Balnea Ampelidis, Prisci et Dianae cutaway: frigidarium, tepidarium, domed caldarium & marble Diana niche. */
export function balneaAmpelidisFixtures(frame: PlaceFrame): FloorFixtures[] {
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(4, maxX - minX - 1.0), spanZ = Math.max(3, maxZ - minZ - 0.8);
  const m = citySolids();
  const cellW = Math.min(6.4, (spanX / 3) * M), cellL = Math.min(7.0, spanZ * M);
  const kinds = ["frigidarium", "tepidarium", "caldarium"] as const;
  for (let i = 0; i < kinds.length; i++) {
    const rx = cx + (i - 1) * (spanX * 0.3);
    if (fitsBox(frame.rings, rx, cz, (cellW / M) * 0.78, (cellL / M) * 0.78)) {
      bathRoom(m, { kind: kinds[i]!, centre: [rx, cz], width: cellW, length: cellL, yaw: 0 }, FLOOR, B);
    }
  }
  const dianaX = minX + Math.min(1.4, spanX * 0.14);
  if (fitsBox(frame.rings, dianaX, cz, 0.9, 0.9)) {
    standingStatue(m, {
      at: [dianaX, cz], y: FLOOR, yaw: 0, heightM: 2.0,
      pose: "draped", attribute: "bow", headgear: "diadem",
      body: ancientPaint("whiteMarble", L.marble), accent: ancientPaint("bronze", S.giltBronze),
      pedestalH: 0.55, pedestalStone: ancientPaint("limestone", L.stone),
    });
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Diana Vestibule & Frigidarium", at: [cx - spanX * 0.3, 1.1, cz] },
      { name: "Tepidarium Vault", at: [cx, 1.1, cz] },
      { name: "Domed Caldarium Alveus", at: [cx + spanX * 0.3, 1.1, cz] },
    ],
  }];
}

/** Constantinian Titulus San Crisogono single-nave hall cutaway (opus sectile floor, west presbytery dais, marble cancelli). */
export const sanCrisogonoFixtures = (frame: PlaceFrame): FloorFixtures[] =>
  basilicaHallFixtures(frame, ROME_MARBLE_LOOK);

/** Transtiberim industrial cutaways (Coriaria tannery, Janiculum watermills, Cellae Vinariae wine warehouse). */
export const transtiberimIndustryFixtures = (kind: IndustryKind) => (frame: PlaceFrame): FloorFixtures[] =>
  industryInteriorFixtures(frame, ROME_BRICK_LOOK, kind);

/** Transtiberim Aurelian Wall gatehouse cutaway (basalt carriage arch, portcullis, watch braziers). */
export const transtiberimGateFixtures = (frame: PlaceFrame): FloorFixtures[] =>
  fortificationGateFixtures(frame, ROME_BRICK_LOOK);

/** Transtiberim flagship multi-storey brick insula cutaway (ground tabernae, piano nobile triclinium, upper cenacula). */
export const transtiberimInsulaFixtures = (storeys: number) => (frame: PlaceFrame): FloorFixtures[] =>
  insulaInteriorFixtures(frame, ROME_BRICK_LOOK, storeys);
