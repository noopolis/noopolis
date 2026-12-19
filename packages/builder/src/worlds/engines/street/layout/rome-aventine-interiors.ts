// Bespoke cutaway interior fixtures for AD 320 Aventine, Emporium and Piscina Publica landmarks (pure CitySolids):
// Baths of Caracalla (Farnese Hercules/Bull/Flora), Emporium & Horrea (cranes, suspensurae, bronze modius, Dressel 20
// amphorae), Temples (Diana Aventina, Ceres Triad, Dolocenum), Mithraea (Santa Prisca & Caracalla), Domus Cilonis,
// Castra Cohortis IV Vigilum, Pyramid of Cestius, Aventine gates & Insula Emporii. Zero pews/desks/monitors/teal.
import {
  ancientPaint, citySolids, illuminated, inFootprint,
  type FloorFixtures, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { bathRoom } from "./ancient-baths.ts";
import { fortificationGateFixtures } from "./ancient-fortification-kit.ts";
import { insulaInteriorFixtures } from "./ancient-insula-kit.ts";
import { enthronedStatue, standingStatue } from "./ancient-statue-kit.ts";
import { lathe } from "./city-landmark-kit.ts";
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

/** Baths of Caracalla cutaway: opus sectile frigidarium, caldarium labrum, Farnese Hercules, Farnese Bull & Flora. */
export function caracallaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
  const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(8, maxX - minX - 1.2), spanZ = Math.max(6, maxZ - minZ - 1.2);
  const m = citySolids();
  const marble = ancientPaint("whiteMarble", L.marble), porphyry = ancientPaint("colouredMarble", S.porphyry);
  const giallo = ancientPaint("colouredMarble", S.gialloAntico), gilt = ancientPaint("bronze", S.giltBronze);
  const bronze = ancientPaint("bronze", S.bronze);

  m.ground(cx, cz, spanX, spanZ, FLOOR + 0.006, marble);
  if (fitsBox(frame.rings, cx, cz, spanX * 0.6, spanZ * 0.45)) {
    m.ground(cx, cz, spanX * 0.6, spanZ * 0.45, FLOOR + 0.012, porphyry);
  }
  // Central Frigidarium cold plunge basin & SW Caldarium heated pool (reusing ancient-baths.ts!).
  const frigW = Math.min(8.5, spanX * 0.24), frigL = Math.min(7.5, spanZ * 0.36);
  if (fitsBox(frame.rings, cx, cz, frigW / 2.4, frigL / 2.4)) {
    bathRoom(m, { kind: "frigidarium", centre: [cx, cz], width: frigW, length: frigL, yaw: 0 }, FLOOR, L);
  }
  const calX = cx - Math.min(4.2, spanX * 0.22);
  if (fitsBox(frame.rings, calX, cz, 2.2, 2.2)) {
    lathe(m, calX, cz, [[0.92, FLOOR], [0.92, FLOOR + 0.42], [0.78, FLOOR + 0.42]], 14, porphyry);
    m.oval(calX, FLOOR + 0.38, cz, 0.74, 0.74, B.water, 14);
  }
  // Colossal Farnese Hercules & Farnese Flora flanking the Frigidarium granite archways!
  const hercX = cx + Math.min(3.4, spanX * 0.16), hercZ = cz - Math.min(2.2, spanZ * 0.22);
  const floraZ = cz + Math.min(2.2, spanZ * 0.22);
  if (fitsBox(frame.rings, hercX, hercZ, 1.2, 1.2)) {
    standingStatue(m, {
      at: [hercX, hercZ], y: FLOOR, yaw: Math.PI, heightM: 3.17,
      pose: "athlete", attribute: "none", body: marble, accent: gilt, pedestalH: 0.9, pedestalStone: giallo,
    });
  }
  if (fitsBox(frame.rings, hercX, floraZ, 1.2, 1.2)) {
    standingStatue(m, {
      at: [hercX, floraZ], y: FLOOR, yaw: Math.PI, heightM: 3.42,
      pose: "draped", attribute: "scroll", body: marble, accent: gilt, pedestalH: 0.9, pedestalStone: giallo,
    });
  }
  // Colossal Farnese Bull sculptural group (Punishment of Dirce) in the East Palaestra courtyard (+x)!
  const bullX = maxX - Math.min(3.6, spanX * 0.16);
  if (fitsBox(frame.rings, bullX, cz, 2.2, 2.2)) {
    m.box(bullX, FLOOR, cz, 1.85, 0.56, 1.85, giallo);
    m.box(bullX, FLOOR + 0.56, cz, 1.25, 0.92, 0.72, marble);
    m.box(bullX + 0.42, FLOOR + 1.08, cz, 0.48, 0.58, 0.48, marble);
    m.box(bullX - 0.35, FLOOR + 0.56, cz + 0.52, 0.34, 1.12, 0.34, marble);
    m.box(bullX - 0.35, FLOOR + 0.56, cz - 0.52, 0.34, 1.12, 0.34, marble);
  }
  // Warm bronze heating braziers.
  for (const side of [-1, 1] as const) {
    const bz = cz + side * Math.min(1.8, spanZ * 0.2);
    if (fitsBox(frame.rings, cx - 1.8, bz, 0.5, 0.5)) {
      m.box(cx - 1.8, FLOOR, bz, 0.36, 0.62, 0.36, bronze);
      m.box(cx - 1.8, FLOOR + 0.62, bz, 0.24, 0.16, 0.24, illuminated("#ffba5a"));
    }
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Frigidarium Cold Plunge", at: [cx, 1.0, cz] },
      { name: "Caldarium Porphyry Labrum", at: [calX, 1.1, cz] },
      { name: "Farnese Hercules & Flora", at: [hercX, 1.6, hercZ] },
      { name: "Farnese Bull (East Palaestra)", at: [bullX, 1.7, cz] },
    ],
  }];
}

/** Emporium River Port & Horrea cutaway (Porticus Aemilia, Horrea Galbana, Horrea Lolliana, Emporium):
 *  suspensurae grain floors, marble quarry blocks, timber crane hoist, Dressel 20 amphora racks & bronze modius. */
export function emporiumHorreaFixtures(kind: "emporium" | "porticus" | "horrea"): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
    const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const spanX = Math.max(4, maxX - minX - 0.8), spanZ = Math.max(3, maxZ - minZ - 0.8);
    const m = citySolids();
    const coccio = ancientPaint("cocciopesto", "#bc7f66"), trav = ancientPaint("limestone", L.stone);
    const marble = ancientPaint("whiteMarble", L.marble), giallo = ancientPaint("colouredMarble", S.gialloAntico);
    const terra = ancientPaint("terracotta", B.roof), timber = ancientPaint("timber", L.timber);
    const bronze = ancientPaint("bronze", S.bronze), sack = "#d4c39e";

    m.ground(cx, cz, spanX, spanZ, FLOOR + 0.005, kind === "emporium" ? trav : coccio);

    if (kind === "emporium") {
      // Imported quarry blocks of Luna white marble & Numidian giallo antico + timber polyspaston hoist & steelyard!
      for (const side of [-1, 1] as const) {
        const bx = cx + side * Math.min(2.6, spanX * 0.24);
        if (fitsBox(frame.rings, bx, cz, 1.5, 1.2)) {
          m.box(bx, FLOOR, cz, 1.35, 0.72, 0.96, side < 0 ? marble : giallo);
        }
      }
      if (fitsBox(frame.rings, cx, cz, 1.2, 1.2)) {
        m.box(cx - 0.32, FLOOR, cz, 0.16, 1.65, 0.16, timber);
        m.box(cx + 0.32, FLOOR, cz, 0.16, 1.65, 0.16, timber);
        m.box(cx, FLOOR + 1.55, cz, 0.95, 0.14, 0.18, timber);
        m.box(cx, FLOOR, cz + 0.42, 0.34, 0.55, 0.34, bronze);
        m.box(cx, FLOOR + 0.55, cz + 0.42, 0.24, 0.14, 0.24, illuminated("#ffba5a"));
      }
      return [{
        faces: m.faces,
        labels: [
          { name: "Imported Marble Quarry Blocks", at: [cx - Math.min(2.6, spanX * 0.24), 1.0, cz] },
          { name: "Polyspaston Crane & Steelyard", at: [cx, 1.6, cz] },
        ],
      }];
    }

    // Horrea Galbana / Lolliana / Porticus Aemilia: raised suspensurae grain bays, grain sacks, amphora racks & modius!
    for (const side of [-1, 1] as const) {
      const rz = cz + side * Math.min(2.2, spanZ * 0.28);
      for (let i = -2; i <= 2; i++) {
        const rx = cx + i * Math.min(2.0, spanX * 0.16);
        if (!fitsBox(frame.rings, rx, rz, 1.2, 0.95)) continue;
        if (side < 0) {
          // Raised ventilated suspensurae brick bay stacked with Annona grain sacks.
          m.box(rx, FLOOR, rz, 1.12, 0.24, 0.86, trav);
          m.box(rx - 0.22, FLOOR + 0.24, rz, 0.46, 0.36, 0.62, sack);
          m.box(rx + 0.24, FLOOR + 0.24, rz, 0.44, 0.44, 0.56, sack);
        } else {
          // Timber Dressel 20 Baetican olive-oil amphora racks!
          m.box(rx, FLOOR, rz, 1.08, 0.28, 0.72, timber);
          for (const du of [-0.26, 0.26]) {
            lathe(m, rx + du, rz, [
              [0.06, FLOOR + 0.24], [0.19, FLOOR + 0.52], [0.16, FLOOR + 0.74], [0.07, FLOOR + 0.86],
            ], 8, terra);
          }
        }
      }
    }
    // Central Annona bronze modius official grain measure & Genius Horreorum shrine altar.
    if (fitsBox(frame.rings, cx, cz, 1.2, 1.2)) {
      m.box(cx, FLOOR, cz, 0.85, 0.45, 0.85, trav);
      lathe(m, cx, cz, [[0.22, FLOOR + 0.45], [0.24, FLOOR + 0.86], [0.2, FLOOR + 0.86]], 10, bronze);
      m.box(cx + 0.65, FLOOR, cz, 0.32, 0.56, 0.32, bronze);
      m.box(cx + 0.65, FLOOR + 0.56, cz, 0.22, 0.14, 0.22, illuminated("#ffba5a"));
    }
    return [{
      faces: m.faces,
      labels: [
        { name: "Suspensurae Annona Grain Bays", at: [cx, 0.9, cz - Math.min(2.2, spanZ * 0.28)] },
        { name: "Dressel 20 Olive-Oil Amphorae", at: [cx, 0.9, cz + Math.min(2.2, spanZ * 0.28)] },
        { name: "Official Bronze Modius & Genius Shrine", at: [cx, 1.2, cz] },
      ],
    }];
  };
}

/** Aventine temple cutaways: Diana Aventina (xoanon + Lex Icilia), Ceres Triad (3 bronze statues), or Dolocenum. */
export function aventineTempleFixtures(kind: "diana" | "ceres" | "dolocenum" | "standard"): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const L = ROME_MARBLE_LOOK, S = ROME_STONES;
    const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const spanX = Math.max(4, maxX - minX - 0.8), spanZ = Math.max(3, maxZ - minZ - 0.8);
    const m = citySolids();
    const marble = ancientPaint("whiteMarble", L.marble), giallo = ancientPaint("colouredMarble", S.gialloAntico);
    const trav = ancientPaint("limestone", L.stone), gilt = ancientPaint("bronze", S.giltBronze);
    const bronze = ancientPaint("bronze", S.bronze), wood = ancientPaint("timber", "#8a5a36");

    m.ground(cx, cz, spanX, spanZ, FLOOR + 0.005, marble);
    if (fitsBox(frame.rings, cx, cz, spanX * 0.68, spanZ * 0.5)) {
      m.ground(cx, cz, spanX * 0.68, spanZ * 0.5, FLOOR + 0.01, giallo);
    }
    const sx = minX + Math.min(2.4, spanX * 0.22);
    if (kind === "diana" && fitsBox(frame.rings, sx, cz, 1.5, 1.8)) {
      m.box(sx, FLOOR, cz, 1.4, 0.44, 1.6, marble);
      standingStatue(m, {
        at: [sx, cz], y: FLOOR + 0.44, yaw: 0, heightM: 3.0,
        pose: "draped", attribute: "bow", headgear: "diadem", body: wood, drapery: gilt, accent: gilt, pedestalH: 0.6, pedestalStone: marble,
      });
      if (fitsBox(frame.rings, cx + 1.2, cz - 1.2, 0.6, 0.6)) m.box(cx + 1.2, FLOOR, cz - 1.2, 0.42, 1.35, 0.22, bronze);
    } else if (kind === "ceres" && fitsBox(frame.rings, sx, cz, 1.6, 3.0)) {
      m.box(sx, FLOOR, cz, 1.4, 0.42, 2.8, marble);
      enthronedStatue(m, {
        at: [sx, cz], y: FLOOR + 0.42, yaw: 0, heightM: 2.9,
        body: bronze, drapery: gilt, throne: marble, accent: gilt, headgear: "diadem", pedestalH: 0.5, pedestalStone: trav,
      });
      for (const side of [-1, 1] as const) {
        standingStatue(m, {
          at: [sx, cz + side * 1.15], y: FLOOR + 0.42, yaw: 0, heightM: 2.5,
          pose: "draped", attribute: side < 0 ? "sceptre" : "patera", body: bronze, accent: gilt, pedestalH: 0.45, pedestalStone: trav,
        });
      }
    } else if (kind === "dolocenum" && fitsBox(frame.rings, sx, cz, 1.6, 2.2)) {
      // Jupiter Dolichenus standing atop a carved marble bull + Juno Dolichena beside!
      m.box(sx, FLOOR, cz, 1.2, 0.46, 0.72, marble);
      m.box(sx + 0.35, FLOOR + 0.32, cz, 0.36, 0.32, 0.32, marble);
      standingStatue(m, {
        at: [sx, cz], y: FLOOR + 0.46, yaw: 0, heightM: 2.2,
        pose: "armed", attribute: "spear", headgear: "helmet", body: marble, accent: gilt, pedestalH: 0.2, pedestalStone: trav,
      });
      if (fitsBox(frame.rings, sx, cz + 1.1, 0.8, 0.8)) {
        standingStatue(m, {
          at: [sx, cz + 1.1], y: FLOOR, yaw: 0, heightM: 2.0,
          pose: "draped", attribute: "sceptre", headgear: "diadem", body: marble, accent: gilt, pedestalH: 0.45, pedestalStone: trav,
        });
      }
    } else if (fitsBox(frame.rings, sx, cz, 1.3, 1.3)) {
      standingStatue(m, {
        at: [sx, cz], y: FLOOR, yaw: 0, heightM: 2.8,
        pose: "draped", attribute: "sceptre", headgear: "diadem", body: marble, accent: gilt, pedestalH: 0.7, pedestalStone: trav,
      });
    }
    // Sacrificial marble altar & warm bronze braziers.
    const ax = cx + spanX * 0.1;
    if (fitsBox(frame.rings, ax, cz, 1.1, 1.1)) {
      m.box(ax, FLOOR, cz, 0.9, 0.56, 0.9, marble);
      m.box(ax, FLOOR + 0.56, cz, 1.02, 0.12, 1.02, giallo);
    }
    for (const side of [-1, 1] as const) {
      const bz = cz + side * Math.min(1.4, spanZ * 0.24);
      if (fitsBox(frame.rings, ax + 0.7, bz, 0.5, 0.5)) {
        m.box(ax + 0.7, FLOOR, bz, 0.34, 0.58, 0.34, bronze);
        m.box(ax + 0.7, FLOOR + 0.58, bz, 0.24, 0.14, 0.24, illuminated("#ffba5a"));
      }
    }
    const cultLabel = kind === "diana" ? "Ephesian Xoanon of Diana & Lex Icilia Stele"
      : kind === "ceres" ? "Cast-Bronze Aventine Triad (Ceres, Liber, Libera)"
      : kind === "dolocenum" ? "Jupiter Dolichenus on Bull & Juno Dolichena"
      : "Aventine Cult Statue & Altar";
    return [{ faces: m.faces, labels: [{ name: cultLabel, at: [sx, 1.6, cz] }, { name: "Sacrificial Altar", at: [ax, 0.9, cz] }] }];
  };
}

/** Vaulted Mithraeum cutaway (Santa Prisca / Baths of Caracalla): reclined masonry podia, fossa sanguinis,
 *  flanking torchbearers Cautes & Cautopates, and backlit polychrome Mithras Tauroctony cult relief niche! */
export function mithraeumFixtures(hasFossa: boolean): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
    const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const spanX = Math.max(4, maxX - minX - 0.8), spanZ = Math.max(3, maxZ - minZ - 0.8);
    const m = citySolids();
    const brick = ancientPaint("latericium", B.brick), marble = ancientPaint("whiteMarble", L.marble);
    const porphyry = ancientPaint("colouredMarble", S.porphyry), gilt = ancientPaint("bronze", S.giltBronze);
    const bronze = ancientPaint("bronze", S.bronze);

    m.ground(cx, cz, spanX, spanZ, FLOOR + 0.005, ancientPaint("tesserae", "#dcd4c4"));
    // Twin masonry reclining banquet podia (clinai) flanking the central processional aisle!
    const podLen = Math.min(5.2, spanX * 0.58);
    for (const side of [-1, 1] as const) {
      const pz = cz + side * Math.min(1.55, spanZ * 0.34);
      if (fitsBox(frame.rings, cx + 0.3, pz, podLen, 0.95)) {
        m.box(cx + 0.3, FLOOR, pz, podLen, 0.52, 0.88, brick);
        m.box(cx + 0.3, FLOOR + 0.52, pz, podLen - 0.14, 0.08, 0.78, "#d4b48c");
      }
    }
    // Axial backlit Mithras Tauroctony relief niche (-x): white bull, Mithras in crimson/gilt cloak, Cautes & Cautopates!
    const nx = minX + Math.min(1.6, spanX * 0.18);
    if (fitsBox(frame.rings, nx, cz, 1.1, 2.2)) {
      m.box(nx, FLOOR, cz, 0.82, 0.64, 1.95, brick);
      m.box(nx - 0.14, FLOOR + 0.64, cz, 0.28, 1.18, 1.65, porphyry);
      // Sculpted white marble bull & kneeling Mithras relief centrepiece.
      m.box(nx + 0.06, FLOOR + 0.72, cz, 0.26, 0.48, 0.96, marble);
      m.box(nx + 0.08, FLOOR + 1.12, cz - 0.12, 0.24, 0.42, 0.42, gilt);
      m.box(nx + 0.08, FLOOR + 1.56, cz, 0.16, 0.16, 1.2, illuminated("#ffba5a"));
      // Flanking torchbearers Cautes (torch raised) and Cautopates (torch lowered).
      for (const side of [-1, 1] as const) {
        m.box(nx + 0.45, FLOOR, cz + side * 0.92, 0.28, 0.92, 0.28, marble);
        m.box(nx + 0.56, FLOOR + (side < 0 ? 0.84 : 0.22), cz + side * 0.92, 0.14, 0.16, 0.14, illuminated("#ffba5a"));
      }
    }
    // Central fossa sanguinis ritual floor pit (Caracalla) or sacrificial marble altar (Santa Prisca).
    if (fitsBox(frame.rings, cx, cz, 1.1, 1.1)) {
      if (hasFossa) {
        m.box(cx, FLOOR, cz, 1.05, 0.14, 0.95, marble);
        m.box(cx, FLOOR + 0.12, cz, 0.76, 0.04, 0.66, "#3a2e28");
      } else {
        m.box(cx, FLOOR, cz, 0.72, 0.62, 0.72, marble);
        m.box(cx, FLOOR + 0.62, cz, 0.26, 0.16, 0.26, illuminated("#ffba5a"));
      }
      m.box(cx + 1.2, FLOOR, cz, 0.3, 0.52, 0.3, bronze);
    }
    return [{
      faces: m.faces,
      labels: [
        { name: "Mithras Tauroctony & Cautes/Cautopates", at: [nx, 1.6, cz] },
        { name: "Reclining Banquet Podia", at: [cx, 0.9, cz - Math.min(1.55, spanZ * 0.34)] },
        { name: hasFossa ? "Fossa Sanguinis Ritual Pit" : "Mithraic Altar & Sol Torch", at: [cx, 0.9, cz] },
      ],
    }];
  };
}

/** Domus Cilonis, Castra Cohortis IV Vigilum & Pyramid of Cestius cutaways (zero modern desks/pews). */
export function aventineCivicFixtures(kind: "domus-cilonis" | "castra-iv" | "pyramid"): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
    const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
    const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
    const spanX = Math.max(3, maxX - minX - 0.8), spanZ = Math.max(3, maxZ - minZ - 0.8);
    const m = citySolids();
    const marble = ancientPaint("whiteMarble", L.marble), porphyry = ancientPaint("colouredMarble", S.porphyry);
    const trav = ancientPaint("limestone", L.stone), timber = ancientPaint("timber", L.timber);
    const bronze = ancientPaint("bronze", S.bronze);

    if (kind === "pyramid") {
      // Vaulted 5.95 x 4.10 m Pompeian Third Style burial chamber with white stucco panels & bronze lamp!
      const w = Math.min(2.6, spanX * 0.5), d = Math.min(1.8, spanZ * 0.5);
      m.ground(cx, cz, w, d, FLOOR + 0.008, marble);
      m.box(cx, FLOOR, cz, 0.9, 0.48, 0.62, marble);
      m.box(cx + 0.55, FLOOR, cz, 0.24, 0.62, 0.24, bronze);
      m.box(cx + 0.55, FLOOR + 0.62, cz, 0.16, 0.12, 0.16, illuminated("#ffba5a"));
      return [{ faces: m.faces, labels: [{ name: "Frescoed Burial Chamber (CIL VI 1374)", at: [cx, 1.1, cz] }] }];
    }

    if (kind === "domus-cilonis") {
      // Severan apsed reception aula with opus sectile pavement, semicircular stibadium dining couch & warm braziers!
      m.ground(cx, cz, spanX, spanZ, FLOOR + 0.006, marble);
      if (fitsBox(frame.rings, cx, cz, spanX * 0.55, spanZ * 0.45)) m.ground(cx, cz, spanX * 0.55, spanZ * 0.45, FLOOR + 0.012, porphyry);
      const ax = minX + Math.min(2.4, spanX * 0.22);
      if (fitsBox(frame.rings, ax, cz, 1.8, 2.2)) {
        m.box(ax, FLOOR, cz - 0.72, 1.35, 0.34, 0.52, timber);
        m.box(ax, FLOOR + 0.34, cz - 0.72, 1.25, 0.12, 0.46, "#e6dcc8");
        m.box(ax, FLOOR, cz + 0.72, 1.35, 0.34, 0.52, timber);
        m.box(ax, FLOOR + 0.34, cz + 0.72, 1.25, 0.12, 0.46, "#e6dcc8");
        m.box(ax + 0.42, FLOOR, cz, 0.72, 0.36, 0.72, marble);
      }
      return [{
        faces: m.faces,
        labels: [
          { name: "Severan Apsed Reception Aula & Stibadium", at: [ax, 1.1, cz] },
          { name: "Peristyle Garden", at: [cx, 0.9, cz] },
        ],
      }];
    }

    // Castra Cohortis IV Vigilum: brick fire-watch courtyard, cistern fountain, lararium & bronze siphones pump!
    m.ground(cx, cz, spanX, spanZ, FLOOR + 0.006, trav);
    if (fitsBox(frame.rings, cx, cz, 1.8, 1.8)) {
      lathe(m, cx, cz, [[0.82, FLOOR], [0.82, FLOOR + 0.42], [0.68, FLOOR + 0.42]], 6, marble);
      m.oval(cx, FLOOR + 0.36, cz, 0.64, 0.64, B.water, 6);
    }
    const lx = minX + Math.min(2.2, spanX * 0.22);
    if (fitsBox(frame.rings, lx, cz, 1.2, 1.4)) {
      m.box(lx, FLOOR, cz, 0.85, 0.82, 1.05, marble);
      m.box(lx + 0.65, FLOOR, cz, 0.42, 0.56, 0.42, bronze);
      m.box(lx + 0.65, FLOOR + 0.56, cz, 0.24, 0.14, 0.24, illuminated("#ffba5a"));
    }
    return [{
      faces: m.faces,
      labels: [
        { name: "Cohort IV Cistern & Fire-Watch Court", at: [cx, 0.9, cz] },
        { name: "Vigiles Lararium & Bronze Siphones", at: [lx, 1.2, cz] },
      ],
    }];
  };
}

/** Fortified Aventine gate cutaway & 4-storey Insula Emporii interior wrappers. */
export const aventineGateFixtures = (frame: PlaceFrame): FloorFixtures[] =>
  fortificationGateFixtures(frame, ROME_BRICK_LOOK);

export const aventineInsulaFixtures = (storeys: number) => (frame: PlaceFrame): FloorFixtures[] =>
  insulaInteriorFixtures(frame, ROME_BRICK_LOOK, storeys);
