// Bespoke interior fixtures for AD 320 Campus Martius landmarks: Pantheon polychrome opus sectile rotunda
// & planetary cult statues, imperial bath suites (reusing ancient-baths.ts), Saepta Julia luxury bazaar stalls,
// multi-storey insula cenacula (reusing ancient-insula-kit.ts), and workshops/horrea/stables (reusing ancient-workshop-kit.ts).
import {
  ancientPaint, citySolids, illuminated, inFootprint,
  type CitySolids, type FloorFixtures, type Material, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { basilicaHallFixtures } from "./ancient-basilica-kit.ts";
import { bathRoom } from "./ancient-baths.ts";
import { insulaInteriorFixtures } from "./ancient-insula-kit.ts";
import { enthronedStatue, standingStatue } from "./ancient-statue-kit.ts";
import { workshopInteriorFixtures, type WorkshopKind } from "./ancient-workshop-kit.ts";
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

function putBox(m: CitySolids, rings: Rings, x: number, y: number, z: number, w: number, h: number, d: number, mat: Material): void {
  if (fitsBox(rings, x, z, w, d)) m.box(x, y, z, w, h, d, mat);
}

/** Pantheon rotunda cutaway: polychrome opus sectile marble floor, central altar, 7 radial niches with Jupiter/Mars/Venus & braziers. */
export function pantheonFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const m = citySolids();
  const marble = ancientPaint("whiteMarble", L.marble);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico);
  const porphyry = ancientPaint("colouredMarble", S.porphyry);
  const granite = ancientPaint("limestone", S.greyGranite);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const bronze = ancientPaint("bronze", S.bronze);
  const slabs: readonly Material[] = [giallo, porphyry, marble, granite];

  // Opus sectile alternating square/roundel marble floor slabs under the oculus.
  for (let x = x0; x < x1 - 0.3; x += 1.4) {
    for (let z = z0 + 0.1, k = 0; z < z1 - 0.3; z += 1.4, k++) {
      const w = Math.min(1.34, x1 - x), d = Math.min(1.34, z1 - 0.1 - z);
      if (w > 0.3 && d > 0.3 && fitsBox(frame.rings, x + w / 2, z + d / 2, w, d)) {
        m.face([[x, FLOOR, z], [x + w, FLOOR, z], [x + w, FLOOR, z + d], [x, FLOOR, z + d]],
          slabs[(k + Math.round(Math.abs(x))) % slabs.length]!);
      }
    }
  }
  // Central main apse enthroned Jupiter + flanking Mars & Venus statues inside footprint.
  const apseX = x0 + Math.min(2.8, (x1 - x0) * 0.2);
  if (fitsBox(frame.rings, apseX, cz, 1.8, 1.8)) {
    enthronedStatue(m, {
      at: [apseX, cz], y: FLOOR, yaw: 0, heightM: 3.4, body: marble, throne: giallo, accent: gilt, pedestalH: 0.9,
    });
  }
  for (const [sz, pose, attr, head] of [
    [cz - 2.4, "armed" as const, "spear-shield" as const, "helmet" as const],
    [cz + 2.4, "draped" as const, "patera" as const, "diadem" as const],
  ] as const) {
    if (fitsBox(frame.rings, cx, sz, 1.1, 1.1)) {
      standingStatue(m, {
        at: [cx, sz], y: FLOOR, yaw: sz < cz ? Math.PI / 2 : -Math.PI / 2, heightM: 2.5,
        pose, attribute: attr, headgear: head, body: marble, accent: gilt, pedestalH: 0.9,
      });
    }
  }
  // Central sacrificial marble altar & twin glowing bronze tripod braziers.
  putBox(m, frame.rings, cx, FLOOR, cz, 1.1, 0.82, 1.1, marble);
  putBox(m, frame.rings, cx, FLOOR + 0.82, cz, 1.25, 0.12, 1.25, giallo);
  for (const side of [-1, 1] as const) {
    putBox(m, frame.rings, cx + 1.4, FLOOR, cz + side * 1.4, 0.42, 0.95, 0.42, bronze);
    putBox(m, frame.rings, cx + 1.4, FLOOR + 0.95, cz + side * 1.4, 0.34, 0.25, 0.34, illuminated(L.lamp));
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Opus Sectile Rotunda", at: [cx, 0.8, cz] },
      { name: "Main Apse of Jupiter", at: [apseX, 1.8, cz] },
      { name: "Altar of All Gods", at: [cx, 1.2, cz] },
    ],
  }];
}

/** Imperial Campus Martius Baths cutaway (Thermae Agrippae & Alexandrinae): frigidarium, tepidarium & caldarium via ancient-baths.ts. */
export function campusThermaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_BRICK_LOOK;
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const spanX = Math.max(4, x1 - x0 - 1.2), spanZ = Math.max(3, z1 - z0 - 0.8);
  const m = citySolids();
  const cellW = Math.min(7.5, (spanX / 3) * M), cellL = Math.min(8.5, spanZ * M);
  const kinds = ["frigidarium", "tepidarium", "caldarium"] as const;
  for (let i = 0; i < kinds.length; i++) {
    const rx = cx + (i - 1) * (spanX * 0.31);
    if (fitsBox(frame.rings, rx, cz, cellW / M * 0.8, cellL / M * 0.8)) {
      bathRoom(m, { kind: kinds[i]!, centre: [rx, cz], width: cellW, length: cellL, yaw: 0 }, FLOOR, L);
    }
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Frigidarium Pool", at: [cx - spanX * 0.31, 1.2, cz] },
      { name: "Tepidarium Brazier", at: [cx, 1.2, cz] },
      { name: "Caldarium Labrum", at: [cx + spanX * 0.31, 1.2, cz] },
    ],
  }];
}

/** Saepta Julia luxury bazaar cutaway: marble stalls, bookseller scroll racks, argentarii desks & marble statues. */
export function saeptaBazaarFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const m = citySolids();
  const marble = ancientPaint("whiteMarble", L.marble);
  const wood = ancientPaint("timber", L.timber);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const bronze = ancientPaint("bronze", S.bronze);
  const count = Math.max(3, Math.min(8, Math.round((x1 - x0) / 3.4)));
  for (let i = 0; i < count; i++) {
    const sx = x0 + 1.2 + ((x1 - x0 - 2.4) * i) / Math.max(1, count - 1);
    for (const side of [-1, 1] as const) {
      const sz = cz + side * Math.min(2.2, (z1 - z0) * 0.34);
      putBox(m, frame.rings, sx, FLOOR, sz, 1.3, 0.44, 0.56, i % 2 === 0 ? marble : wood);
      putBox(m, frame.rings, sx, FLOOR + 0.44, sz, 0.35, 0.22, 0.3, i % 3 === 0 ? gilt : bronze);
    }
  }
  if (fitsBox(frame.rings, cx, cz, 1.0, 1.0)) {
    standingStatue(m, {
      at: [cx, cz], y: FLOOR, yaw: 0, heightM: 2.3, pose: "draped", attribute: "scroll", body: marble, pedestalH: 0.9,
    });
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Argentarii Luxury Stalls", at: [cx, 1.0, cz - 1.2] },
      { name: "Porticus Argonautarum", at: [cx, 1.0, cz + 1.2] },
    ],
  }];
}

/** Multi-storey Campus Martius insula cutaway (ground taberna, piano nobile triclinium, upper cenacula flats). */
export const campusInsulaFixtures = (storeys: number) => (frame: PlaceFrame): FloorFixtures[] =>
  insulaInteriorFixtures(frame, ROME_BRICK_LOOK, storeys);

/** Campus Martius workshop/depot/stables cutaway (Fullonica, Tor di Nona Marble Yards, Horrea, Faction Stables). */
export const campusWorkshopFixtures = (kind: WorkshopKind) => (frame: PlaceFrame): FloorFixtures[] =>
  workshopInteriorFixtures(frame, ROME_BRICK_LOOK, kind);

/** Vaulted imperial hall cutaway (Basilica of Neptune, Athenaeum of Hadrian). */
export const campusBasilicaFixtures = (frame: PlaceFrame): FloorFixtures[] =>
  basilicaHallFixtures(frame, ROME_MARBLE_LOOK);
