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

function brazier(m: ReturnType<typeof citySolids>, x: number, z: number, s: number, bronze: ReturnType<typeof ancientPaint>): void {
  m.box(x, FLOOR, z, 0.36 * s, 0.58 * s, 0.36 * s, bronze);
  m.box(x, FLOOR + 0.58 * s, z, 0.24 * s, 0.15 * s, 0.24 * s, illuminated("#ffba5a"));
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
  if (fitsBox(frame.rings, cx, cz, spanX * 0.68, spanZ * 0.56)) {
    m.ground(cx, cz, spanX * 0.68, spanZ * 0.56, FLOOR + 0.012, porphyry);
  }
  // Monumental Frigidarium plunge hall, NE Natatio pool & SW Caldarium heated porphyry basin scaled to the bath block!
  const frigW = Math.min(22, spanX * 0.34), frigL = Math.min(14, spanZ * 0.36);
  if (fitsBox(frame.rings, cx, cz, frigW * 0.45, frigL * 0.45)) {
    bathRoom(m, { kind: "frigidarium", centre: [cx, cz], width: frigW, length: frigL, yaw: 0 }, FLOOR, L);
  }
  const natZ = cz - spanZ * 0.28, natW = Math.min(18, spanX * 0.28), natD = Math.min(7.5, spanZ * 0.2);
  if (fitsBox(frame.rings, cx, natZ, natW, natD)) {
    m.box(cx, FLOOR, natZ, natW, 0.36, natD, marble);
    m.ground(cx, natZ, natW - 0.8, natD - 0.8, FLOOR + 0.38, B.water);
  }
  const calZ = cz + spanZ * 0.28, calR = Math.min(4.6, spanZ * 0.14);
  if (fitsBox(frame.rings, cx, calZ, calR * 2.1, calR * 2.1)) {
    lathe(m, cx, calZ, [[calR, FLOOR], [calR, FLOOR + 0.52], [calR * 0.86, FLOOR + 0.52]], 16, porphyry);
    m.oval(cx, FLOOR + 0.46, calZ, calR * 0.82, calR * 0.82, B.water, 16);
  }
  // Twin palaestra marble colonnade plinths & Colossal Farnese Hercules, Flora & Farnese Bull!
  const hercX = cx + spanX * 0.17, hercZ = cz - spanZ * 0.14, floraZ = cz + spanZ * 0.14;
  if (fitsBox(frame.rings, hercX, hercZ, 1.4, 1.4)) {
    standingStatue(m, {
      at: [hercX, hercZ], y: FLOOR, yaw: Math.PI, heightM: 3.17,
      pose: "athlete", attribute: "none", body: marble, accent: gilt, pedestalH: 0.9, pedestalStone: giallo,
    });
  }
  if (fitsBox(frame.rings, hercX, floraZ, 1.4, 1.4)) {
    standingStatue(m, {
      at: [hercX, floraZ], y: FLOOR, yaw: Math.PI, heightM: 3.42,
      pose: "draped", attribute: "scroll", body: marble, accent: gilt, pedestalH: 0.9, pedestalStone: giallo,
    });
  }
  const bullX = maxX - spanX * 0.16, westX = minX + spanX * 0.16;
  for (const px of [westX, bullX]) {
    if (fitsBox(frame.rings, px, cz, spanX * 0.18, spanZ * 0.55)) {
      m.ground(px, cz, spanX * 0.18, spanZ * 0.55, FLOOR + 0.015, giallo);
    }
  }
  if (fitsBox(frame.rings, bullX, cz, 3.2, 3.2)) {
    m.box(bullX, FLOOR, cz, 2.8, 0.72, 2.8, giallo);
    m.box(bullX, FLOOR + 0.72, cz, 1.85, 1.28, 1.05, marble);
    m.box(bullX + 0.62, FLOOR + 1.42, cz, 0.72, 0.82, 0.72, marble);
    m.box(bullX - 0.52, FLOOR + 0.72, cz + 0.78, 0.48, 1.56, 0.48, marble);
    m.box(bullX - 0.52, FLOOR + 0.72, cz - 0.78, 0.48, 1.56, 0.48, marble);
  }
  for (const side of [-1, 1] as const) {
    const bz = cz + side * spanZ * 0.18;
    if (fitsBox(frame.rings, cx - spanX * 0.17, bz, 0.8, 0.8)) brazier(m, cx - spanX * 0.17, bz, 1.45, bronze);
  }
  return [{ faces: m.faces, labels: [
    { name: "Frigidarium Cold Plunge", at: [cx, 1.0, cz] },
    { name: "Caldarium Porphyry Labrum", at: [cx, 1.1, calZ] },
    { name: "Farnese Hercules & Flora", at: [hercX, 1.6, hercZ] },
    { name: "Farnese Bull (East Palaestra)", at: [bullX, 1.7, cz] },
  ] }];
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
      // Imported quarry blocks of Luna white marble & Numidian giallo antico + 3 timber polyspaston cranes along the quay!
      for (let i = -3; i <= 3; i++) {
        const bx = cx + i * spanX * 0.13;
        if (fitsBox(frame.rings, bx, cz + spanZ * 0.16, 2.2, 1.6)) {
          m.box(bx, FLOOR, cz + spanZ * 0.16, 1.9, 0.92, 1.35, i % 2 === 0 ? marble : giallo);
        }
        if (i % 2 === 0 && fitsBox(frame.rings, bx, cz - spanZ * 0.18, 1.8, 1.6)) {
          m.box(bx - 0.48, FLOOR, cz - spanZ * 0.18, 0.22, 2.2, 0.22, timber);
          m.box(bx + 0.48, FLOOR, cz - spanZ * 0.18, 0.22, 2.2, 0.22, timber);
          m.box(bx, FLOOR + 2.08, cz - spanZ * 0.18, 1.4, 0.2, 0.24, timber);
          brazier(m, bx, cz - spanZ * 0.18 + 0.65, 1.15, bronze);
        }
      }
      return [{ faces: m.faces, labels: [
        { name: "Imported Marble Quarry Blocks", at: [cx - spanX * 0.26, 1.1, cz + spanZ * 0.16] },
        { name: "Polyspaston Crane & Steelyard", at: [cx, 2.0, cz - spanZ * 0.18] },
      ] }];
    }

    // Horrea Galbana / Lolliana / Porticus Aemilia: courtyard pavement, raised suspensurae grain bays, amphora racks & modius!
    if (fitsBox(frame.rings, cx, cz, spanX * 0.72, spanZ * 0.42)) {
      m.ground(cx, cz, spanX * 0.72, spanZ * 0.42, FLOOR + 0.01, trav);
    }
    const bayStep = Math.max(2.4, spanX * 0.14), bayW = Math.min(4.2, bayStep * 0.65), bayD = Math.min(3.2, spanZ * 0.16);
    for (const side of [-1, 1] as const) {
      const rz = cz + side * spanZ * 0.31;
      for (let i = -3; i <= 3; i++) {
        const rx = cx + i * bayStep;
        if (!fitsBox(frame.rings, rx, rz, bayW + 0.2, bayD + 0.2)) continue;
        if (side < 0) {
          m.box(rx, FLOOR, rz, bayW, 0.34, bayD, trav);
          m.box(rx - bayW * 0.22, FLOOR + 0.34, rz, bayW * 0.42, 0.56, bayD * 0.72, sack);
          m.box(rx + bayW * 0.22, FLOOR + 0.34, rz, bayW * 0.42, 0.68, bayD * 0.66, sack);
        } else {
          m.box(rx, FLOOR, rz, bayW * 0.92, 0.36, bayD * 0.76, timber);
          for (const du of [-bayW * 0.24, bayW * 0.24]) {
            lathe(m, rx + du, rz, [
              [0.12, FLOOR + 0.32], [0.34, FLOOR + 0.74], [0.28, FLOOR + 1.06], [0.13, FLOOR + 1.24],
            ], 8, terra);
          }
        }
      }
    }
    if (fitsBox(frame.rings, cx, cz, 2.2, 2.2)) {
      m.box(cx, FLOOR, cz, 1.5, 0.62, 1.5, trav);
      lathe(m, cx, cz, [[0.38, FLOOR + 0.62], [0.42, FLOOR + 1.24], [0.34, FLOOR + 1.24]], 10, bronze);
      brazier(m, cx + 1.15, cz, 1.35, bronze);
    }
    return [{ faces: m.faces, labels: [
      { name: "Suspensurae Annona Grain Bays", at: [cx, 1.0, cz - spanZ * 0.31] },
      { name: "Dressel 20 Olive-Oil Amphorae", at: [cx, 1.0, cz + spanZ * 0.31] },
      { name: "Official Bronze Modius & Genius Shrine", at: [cx, 1.4, cz] },
    ] }];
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
      if (fitsBox(frame.rings, ax + 0.7, bz, 0.5, 0.5)) brazier(m, ax + 0.7, bz, 1.0, bronze);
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
      const w = Math.min(2.6, spanX * 0.5), d = Math.min(1.8, spanZ * 0.5);
      m.ground(cx, cz, w, d, FLOOR + 0.008, marble);
      m.box(cx, FLOOR, cz, 0.9, 0.48, 0.62, marble);
      brazier(m, cx + 0.55, cz, 0.9, bronze);
      return [{ faces: m.faces, labels: [{ name: "Frescoed Burial Chamber (CIL VI 1374)", at: [cx, 1.1, cz] }] }];
    }
    if (kind === "domus-cilonis") {
      m.ground(cx, cz, spanX, spanZ, FLOOR + 0.006, marble);
      if (fitsBox(frame.rings, cx, cz, spanX * 0.55, spanZ * 0.45)) m.ground(cx, cz, spanX * 0.55, spanZ * 0.45, FLOOR + 0.012, porphyry);
      const ax = minX + Math.min(2.4, spanX * 0.22);
      if (fitsBox(frame.rings, ax, cz, 1.8, 2.2)) {
        for (const s of [-1, 1] as const) {
          m.box(ax, FLOOR, cz + s * 0.72, 1.35, 0.34, 0.52, timber);
          m.box(ax, FLOOR + 0.34, cz + s * 0.72, 1.25, 0.12, 0.46, "#e6dcc8");
        }
        m.box(ax + 0.42, FLOOR, cz, 0.72, 0.36, 0.72, marble);
      }
      return [{ faces: m.faces, labels: [
        { name: "Severan Apsed Reception Aula & Stibadium", at: [ax, 1.1, cz] },
        { name: "Peristyle Garden", at: [cx, 0.9, cz] },
      ] }];
    }
    m.ground(cx, cz, spanX, spanZ, FLOOR + 0.006, trav);
    if (fitsBox(frame.rings, cx, cz, spanX * 0.56, spanZ * 0.52)) {
      m.ground(cx, cz, spanX * 0.56, spanZ * 0.52, FLOOR + 0.012, ancientPaint("tesserae", "#ebe5d7"));
    }
    const cisR = Math.min(1.6, spanZ * 0.18);
    if (fitsBox(frame.rings, cx, cz, cisR * 2.2, cisR * 2.2)) {
      lathe(m, cx, cz, [[cisR, FLOOR], [cisR, FLOOR + 0.52], [cisR * 0.82, FLOOR + 0.52]], 6, marble);
      m.oval(cx, FLOOR + 0.46, cz, cisR * 0.78, cisR * 0.78, B.water, 6);
    }
    const lx = minX + spanX * 0.18;
    if (fitsBox(frame.rings, lx, cz, 1.8, 2.0)) {
      m.box(lx, FLOOR, cz, 1.2, 0.95, 1.4, marble);
      brazier(m, lx + 0.95, cz, 1.25, bronze);
    }
    for (const side of [-1, 1] as const) {
      const bz = cz + side * spanZ * 0.32;
      for (const du of [-spanX * 0.22, 0, spanX * 0.22]) {
        if (fitsBox(frame.rings, cx + du, bz, 1.6, 0.9)) {
          m.box(cx + du, FLOOR, bz, 1.4, 0.36, 0.72, timber);
          m.box(cx + du, FLOOR + 0.36, bz, 1.28, 0.14, 0.62, "#d4c39e");
        }
      }
    }
    return [{ faces: m.faces, labels: [
      { name: "Cohort IV Cistern & Fire-Watch Court", at: [cx, 0.9, cz] },
      { name: "Vigiles Lararium & Bronze Siphones", at: [lx, 1.2, cz] },
    ] }];
  };
}

/** Fortified Aventine gate cutaway & 4-storey Insula Emporii interior wrappers. */
export const aventineGateFixtures = (frame: PlaceFrame): FloorFixtures[] =>
  fortificationGateFixtures(frame, ROME_BRICK_LOOK);

export const aventineInsulaFixtures = (storeys: number) => (frame: PlaceFrame): FloorFixtures[] =>
  insulaInteriorFixtures(frame, ROME_BRICK_LOOK, storeys);
