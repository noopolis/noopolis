// Pompeii room-by-room painting and mosaic mappings keyed by P-LOD room code and housekit stable surface IDs.
// Uses exact surveyed surface IDs from housekit (r6-i8-p5 Tragic Poet; r7-i12-p18 & r7-i12-p20 Lupanar plain plaster).
import {
  PaintingAtlasLayer,
  type CityPaintingsData, type FloorPaintingBinding, type FloorPaintingKind,
  type PaintingAtlasLayerId, type PompeianStyle, type RoomPaintingMapping, type WallPaintingBinding,
} from "./ancient-paintings-types.ts";
import { POMPEII_PAINTING_CREDITS, POMPEII_PAINTING_REJECTED } from "./pompeii-paintings-credits.ts";
import { POMPEII_EXCLUDED_ADDRESSES, POMPEII_INSCRIPTIONS } from "./pompeii-paintings-inscriptions.ts";
import { ABBONDANZA_PILOT_ROOM_MAPPINGS } from "./pompeii-abbondanza-pilot.ts";

const TP_PLOT = "r6-i8-p5";
const TP_ADDR = "VI.8.3-5";
const TP_SRC = "P-LOD space.ttl (CC BY); Mau 1899; Bergmann 1994; housekit surfaces.json";

const LUP_PLOT = "r7-i12-p18";
const LUP_STAIR = "r7-i12-p20";
const LUP_ADDR = "VII.12.18";
const LUP_SRC = "P-LOD space.ttl (CC BY); Mau 1899; plain plaster policy";

interface TragicPoetSpec {
  code: string;
  fn: string;
  wall: PompeianStyle;
  wallEdges: readonly number[];
  artEdge?: number;
  art?: PaintingAtlasLayerId;
  art2Edge?: number;
  art2?: PaintingAtlasLayerId;
  floor: FloorPaintingKind;
  emblema?: PaintingAtlasLayerId;
  emblemaCenter?: readonly [number, number];
  emblemaSizeM?: number;
  slot?: string;
  notes: string;
}

// Exact surveyed wall edge IDs verified against housekit surfaces.json for r6-i8-p5 (all 20 rooms).
const TRAGIC_POET_SPECS: readonly TragicPoetSpec[] = [
  { code: "1", fn: "fauces", wall: "fourth-red-yellow", wallEdges: [2, 4], floor: "emblema", emblema: PaintingAtlasLayer.artworkCaveCanem, slot: `${TP_PLOT}/1/cave-canem`, notes: "Cave Canem repainted mosaic inside housekit threshold border; Fourth Style red/yellow fauces walls." },
  { code: "2a", fn: "taberna_west", wall: "neutral-dado", wallEdges: [], floor: "cocciopesto", notes: "West street shop VI.8.3: plain lime plaster with red dado and cocciopesto floor." },
  { code: "2b", fn: "taberna_east", wall: "neutral-dado", wallEdges: [], floor: "cocciopesto", notes: "East street shop VI.8.5: plain lime plaster with red dado and cocciopesto floor." },
  { code: "3", fn: "atrium", wall: "fourth-red-yellow", wallEdges: [4, 5, 7, 8, 9, 11], artEdge: 5, art: PaintingAtlasLayer.artworkZeusHera, art2Edge: 8, art2: PaintingAtlasLayer.artworkAchillesBriseis, floor: "mosaic-bw", notes: "Iliadic fresco cycle (Wedding of Zeus & Hera on wall/5; Achilles surrendering Briseis on wall/8) over B&W mosaic." },
  { code: "4", fn: "scala_stairwell", wall: "neutral-dado", wallEdges: [], floor: "cocciopesto", notes: "Stairwell to upper floor: plain plaster and cocciopesto." },
  { code: "5", fn: "cubiculum_w1", wall: "fourth-yellow-white", wallEdges: [1, 2, 3], floor: "mosaic-bw", notes: "West atrium cubiculum: Fourth Style yellow/white panels and B&W mosaic." },
  { code: "6a", fn: "cubiculum_w2", wall: "fourth-red-yellow", wallEdges: [0, 1, 2, 3, 4], floor: "mosaic-bw", notes: "West atrium cubiculum: Fourth Style red/yellow panels and B&W mosaic." },
  { code: "6b", fn: "cubiculum_w3", wall: "fourth-yellow-white", wallEdges: [0, 1, 2, 3], floor: "mosaic-bw", notes: "West atrium cubiculum: Fourth Style yellow/white panels and B&W mosaic." },
  { code: "6c", fn: "store_west", wall: "fourth-red-yellow", wallEdges: [2, 3, 4], floor: "mosaic-bw", notes: "West room beside tablinum: Fourth Style red/yellow panels and geometric mosaic." },
  { code: "6d", fn: "cubiculum_e1", wall: "fourth-red-yellow", wallEdges: [0, 5, 6, 7], floor: "mosaic-bw", notes: "East atrium cubiculum: Fourth Style red/yellow panels and B&W mosaic." },
  { code: "7", fn: "ala_east", wall: "fourth-yellow-white", wallEdges: [0, 1, 2], floor: "mosaic-bw", notes: "East atrium ala: Fourth Style yellow/white panels and B&W mosaic." },
  { code: "8", fn: "tablinum", wall: "fourth-red-yellow", wallEdges: [0, 6], artEdge: 6, art: PaintingAtlasLayer.artworkAdmetusAlcestis, floor: "emblema", emblema: PaintingAtlasLayer.artworkChoregosMosaic, emblemaCenter: [-1.35, 3.04], emblemaSizeM: 1.75, notes: "Theatrical Rehearsal (Choragus) mosaic inside r6-i8-p5/8/border; Admetus & Alcestis on wall/6." },
  { code: "9", fn: "andron", wall: "neutral-dado", wallEdges: [], floor: "cocciopesto", notes: "Corridor linking atrium to peristyle: plain plaster and cocciopesto." },
  { code: "10", fn: "peristylium", wall: "fourth-red-yellow", wallEdges: [3, 7, 9, 10, 11, 12, 14, 17, 18, 19], artEdge: 17, art: PaintingAtlasLayer.artworkIphigenia, floor: "mosaic-bw", notes: "NE peristyle portico wall/17 holds Sacrifice of Iphigenia (MANN 9112); B&W mosaic portico walkways." },
  { code: "12", fn: "cubiculum_rear_e", wall: "fourth-red-yellow", wallEdges: [5, 6, 7], floor: "cocciopesto", notes: "Rear east cubiculum off peristyle: Fourth Style red/yellow panels and cocciopesto." },
  { code: "13", fn: "culina", wall: "neutral-dado", wallEdges: [], floor: "cocciopesto", notes: "Kitchen off east peristyle: plain unpainted plaster and cocciopesto." },
  { code: "14", fn: "cubiculum_rear_w", wall: "fourth-yellow-white", wallEdges: [4, 5, 6, 7], floor: "mosaic-bw", notes: "Rear west cubiculum off peristyle: Fourth Style yellow/white panels and B&W mosaic." },
  { code: "15", fn: "oecus_triclinium", wall: "fourth-yellow-white", wallEdges: [0, 1, 5, 6, 7], artEdge: 7, art: PaintingAtlasLayer.artworkStillLife, floor: "mosaic-bw", notes: "Main dining hall (triclinium): Fourth Style yellow/white with Still Life panel on east wall/7 and B&W mosaic." },
  { code: "16", fn: "posticum_corridor", wall: "neutral-dado", wallEdges: [], floor: "cocciopesto", notes: "Posticum rear street corridor: plain plaster and cocciopesto." },
  { code: "17", fn: "rear_store", wall: "neutral-dado", wallEdges: [], floor: "cocciopesto", notes: "Rear west service store: plain plaster and cocciopesto." },
];

const LUPANAR_ROOMS: readonly { plot: string; code: string }[] = [
  ...["1", "a", "b", "c", "d", "e", "f", "h", "upper-1", "upper-a", "upper-b", "upper-c", "upper-d", "upper-e", "upper-f"].map((code) => ({ plot: LUP_PLOT, code })),
  { plot: LUP_STAIR, code: "g" },
];

export const POMPEII_ROOM_MAPPINGS: readonly RoomPaintingMapping[] = [
  ...TRAGIC_POET_SPECS.map((s): RoomPaintingMapping => ({
    plotId: TP_PLOT,
    address: TP_ADDR,
    roomCode: s.code,
    plodSpaceId: `urn:p-lod:id:${TP_PLOT}-space-${s.code}`,
    roomFunction: s.fn,
    wallStyle: s.wall,
    ...(s.art !== undefined && { wallArtwork: s.art }),
    ...(s.art2 !== undefined && { secondaryWallArtwork: s.art2 }),
    floorKind: s.floor,
    ...(s.emblema !== undefined && { floorEmblema: s.emblema }),
    ...(s.slot && { reservedSlotId: s.slot }),
    surfaceIds: [
      ...(s.slot ? [s.slot] : []),
      `${TP_PLOT}/${s.code}/floor`,
      ...s.wallEdges.map((e) => `${TP_PLOT}/${s.code}/wall/${e}`),
    ],
    status: "excavated",
    source: TP_SRC,
    notes: s.notes,
  })),
  ...LUPANAR_ROOMS.map(({ plot, code }): RoomPaintingMapping => ({
    plotId: plot,
    address: plot === LUP_STAIR ? "VII.12.20" : LUP_ADDR,
    roomCode: code,
    plodSpaceId: `urn:p-lod:id:${plot}-space-${code}`,
    roomFunction: code.includes("a") || code.includes("1") || code === "h" ? "corridor" : code === "g" ? "stairs" : "cubiculum",
    wallStyle: "neutral-dado",
    floorKind: "cocciopesto",
    surfaceIds: [`${plot}/${code}/floor`, `${plot}/${code}/wall/0`],
    status: "excavated",
    source: LUP_SRC,
    notes: "Plain neutral lime plaster only (no artworks or graffiti).",
  })),
  ...ABBONDANZA_PILOT_ROOM_MAPPINGS,
];

function buildTragicPoetBindings(): { walls: WallPaintingBinding[]; floors: FloorPaintingBinding[] } {
  const walls: WallPaintingBinding[] = [];
  const floors: FloorPaintingBinding[] = [];
  for (const s of TRAGIC_POET_SPECS) {
    if (s.slot && s.emblema !== undefined) {
      floors.push({
        surfaceId: s.slot, roomCode: s.code, address: TP_ADDR, kind: "emblema",
        emblema: s.emblema, emblemaScale: 1, status: "excavated", source: TP_SRC, notes: s.notes,
      });
    }
    floors.push({
      surfaceId: `${TP_PLOT}/${s.code}/floor`, roomCode: s.code, address: TP_ADDR,
      kind: s.slot ? "mosaic-bw" : s.floor,
      ...(!s.slot && s.emblema !== undefined && {
        emblema: s.emblema,
        emblemaScale: 0.62,
        ...(s.emblemaCenter && { emblemaCenter: s.emblemaCenter }),
        ...(s.emblemaSizeM !== undefined && { emblemaSizeM: s.emblemaSizeM }),
      }),
      status: "excavated", source: TP_SRC, notes: s.notes,
    });
    for (const edge of s.wallEdges) {
      const insetArtwork = edge === s.artEdge ? s.art : edge === s.art2Edge ? s.art2 : undefined;
      walls.push({
        surfaceId: `${TP_PLOT}/${s.code}/wall/${edge}`, roomCode: s.code, address: TP_ADDR,
        style: s.wall,
        ...(insetArtwork !== undefined && { insetArtwork, insetAspect: 0.92, insetWidthFraction: 0.56 }),
        status: "excavated", source: TP_SRC, notes: s.notes,
      });
    }
  }
  return { walls, floors };
}

export const { walls: TRAGIC_POET_WALL_BINDINGS, floors: TRAGIC_POET_FLOOR_BINDINGS } = buildTragicPoetBindings();

// Lupanar keeps plain housekit plaster (zero decorative panels); bindings exist only as neutral safety fixtures.
export const LUPANAR_NEUTRAL_BINDINGS: readonly WallPaintingBinding[] = LUPANAR_ROOMS.map(({ plot, code }) => ({
  surfaceId: `${plot}/${code}/wall/0`, roomCode: code, address: plot === LUP_STAIR ? "VII.12.20" : LUP_ADDR,
  style: "neutral-dado", status: "excavated", source: LUP_SRC, notes: "Plain neutral lime plaster only.",
}));

export const POMPEII_PAINTINGS_DATA: CityPaintingsData = {
  cityId: "pompeii",
  inscriptions: POMPEII_INSCRIPTIONS,
  roomMappings: POMPEII_ROOM_MAPPINGS,
  wallBindings: [...TRAGIC_POET_WALL_BINDINGS, ...LUPANAR_NEUTRAL_BINDINGS],
  floorBindings: TRAGIC_POET_FLOOR_BINDINGS,
  credits: POMPEII_PAINTING_CREDITS,
  rejected: POMPEII_PAINTING_REJECTED,
  excludedAddresses: POMPEII_EXCLUDED_ADDRESSES,
};
