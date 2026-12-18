// Pompeii room-by-room painting and mosaic mappings keyed by P-LOD room code and house kit stable surface IDs.
// Covers all 20 spaces of the House of the Tragic Poet (VI.8.3-5, r6-i8-p5) and neutral plaster for Lupanar (VII.12.18-20).
import {
  PaintingAtlasLayer,
  type CityPaintingsData, type FloorPaintingBinding, type FloorPaintingKind,
  type PaintingAtlasLayerId, type PompeianStyle, type RoomPaintingMapping, type WallPaintingBinding,
} from "./ancient-paintings-types.ts";
import { POMPEII_PAINTING_CREDITS, POMPEII_PAINTING_REJECTED } from "./pompeii-paintings-credits.ts";
import { POMPEII_EXCLUDED_ADDRESSES, POMPEII_INSCRIPTIONS } from "./pompeii-paintings-inscriptions.ts";

const TP_PLOT = "r6-i8-p5";
const TP_ADDR = "VI.8.3-5";
const TP_SRC = "P-LOD space.ttl (CC BY); Mau 1899; Bergmann 1994";

const LUP_PLOT = "r7-i12-p18";
const LUP_ADDR = "VII.12.18";
const LUP_SRC = "P-LOD space.ttl (CC BY); Mau 1899; neutral plaster policy";

function roomSurfaces(plot: string, code: string, extra?: string): string[] {
  const ids = [
    `${plot}/${code}/floor`,
    `${plot}/${code}/wall/0`,
    `${plot}/${code}/wall/1`,
    `${plot}/${code}/wall/2`,
    `${plot}/${code}/wall/3`,
  ];
  if (extra) ids.unshift(extra);
  return ids;
}

interface TragicPoetSpec {
  code: string;
  fn: string;
  wall: PompeianStyle;
  art?: PaintingAtlasLayerId;
  art2?: PaintingAtlasLayerId;
  floor: FloorPaintingKind;
  emblema?: PaintingAtlasLayerId;
  slot?: string;
  notes: string;
}

const TRAGIC_POET_SPECS: readonly TragicPoetSpec[] = [
  { code: "1", fn: "fauces", wall: "fourth-red-yellow", floor: "emblema", emblema: PaintingAtlasLayer.artworkCaveCanem, slot: `${TP_PLOT}/1/cave-canem`, notes: "Cave Canem repainted mosaic at entrance threshold; Fourth Style red/yellow walls." },
  { code: "2a", fn: "taberna_west", wall: "neutral-dado", floor: "cocciopesto", notes: "West street shop VI.8.3: coarse lime plaster with red lower dado and cocciopesto floor." },
  { code: "2b", fn: "taberna_east", wall: "neutral-dado", floor: "cocciopesto", notes: "East street shop VI.8.5: coarse lime plaster with red lower dado and cocciopesto floor." },
  { code: "3", fn: "atrium", wall: "fourth-red-yellow", art: PaintingAtlasLayer.artworkAchillesBriseis, art2: PaintingAtlasLayer.artworkZeusHera, floor: "mosaic-bw", notes: "Iliadic fresco cycle (Achilles surrendering Briseis; Wedding of Zeus and Hera) over B&W geometric mosaic." },
  { code: "4", fn: "scala_stairwell", wall: "neutral-dado", floor: "cocciopesto", notes: "Stairwell to upper cenaculum: plain white/red plaster and cocciopesto." },
  { code: "5", fn: "cubiculum_w1", wall: "fourth-yellow-white", floor: "mosaic-bw", notes: "West atrium bedroom: Fourth Style yellow/white panels and B&W mosaic." },
  { code: "6a", fn: "cubiculum_w2", wall: "fourth-red-yellow", floor: "mosaic-bw", notes: "West atrium bedroom: Fourth Style mythological vignette panels and B&W mosaic." },
  { code: "6b", fn: "cubiculum_w3", wall: "fourth-yellow-white", floor: "mosaic-bw", notes: "West atrium bedroom: Fourth Style white/red wall scheme and B&W mosaic." },
  { code: "6c", fn: "ala_west", wall: "fourth-red-yellow", floor: "mosaic-bw", notes: "Atrium wing beside tablinum: Fourth Style yellow/red panels and geometric mosaic." },
  { code: "6d", fn: "cubiculum_e1", wall: "fourth-red-yellow", floor: "mosaic-bw", notes: "East atrium bedroom: Fourth Style red and ochre panels and B&W mosaic." },
  { code: "7", fn: "cubiculum_e2", wall: "fourth-yellow-white", floor: "mosaic-bw", notes: "East atrium bedroom: Fourth Style decorative panels and B&W mosaic." },
  { code: "8", fn: "tablinum", wall: "fourth-red-yellow", art: PaintingAtlasLayer.artworkAdmetusAlcestis, floor: "emblema", emblema: PaintingAtlasLayer.artworkChoregosMosaic, notes: "Theatrical Rehearsal (Choragus) emblema mosaic in B&W border; Admetus and Alcestis wall fresco." },
  { code: "9", fn: "andron", wall: "neutral-dado", floor: "cocciopesto", notes: "Corridor linking atrium to peristyle: red dado with white upper zone and cocciopesto." },
  { code: "10", fn: "peristylium", wall: "fourth-red-yellow", art: PaintingAtlasLayer.artworkIphigenia, floor: "mosaic-bw", notes: "NE peristyle portico wall holds Sacrifice of Iphigenia fresco (MANN 9112); portico pavement." },
  { code: "12", fn: "cubiculum_rear_e", wall: "fourth-red-yellow", floor: "cocciopesto", notes: "Rear east cubiculum off peristyle: Fourth Style yellow and red panels." },
  { code: "13", fn: "cubiculum_rear_ne", wall: "fourth-yellow-white", floor: "cocciopesto", notes: "Rear NE room near oecus: Fourth Style panels and cocciopesto." },
  { code: "14", fn: "culina", wall: "neutral-dado", floor: "cocciopesto", notes: "Kitchen and service space off NW peristyle: unpainted lime plaster and earthen/tile floor." },
  { code: "15", fn: "oecus_triclinium", wall: "fourth-yellow-white", art: PaintingAtlasLayer.artworkStillLife, floor: "mosaic-bw", notes: "Grand dining hall: Fourth Style yellow-ground panels with still-life/mythological vignettes over B&W mosaic." },
  { code: "16", fn: "posticum_vestibule", wall: "neutral-dado", floor: "cocciopesto", notes: "Rear entrance VI.8.3 onto Vicolo della Fullonica: plain plaster and lavapesta/cocciopesto." },
  { code: "17", fn: "service_storeroom", wall: "neutral-dado", floor: "cocciopesto", notes: "Rear storage room: plain white plaster and cocciopesto." },
];

export const TRAGIC_POET_ROOM_MAPPINGS: readonly RoomPaintingMapping[] = TRAGIC_POET_SPECS.map((s) => ({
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
  surfaceIds: roomSurfaces(TP_PLOT, s.code, s.slot),
  status: "excavated",
  source: TP_SRC,
  notes: s.notes,
}));

const LUPANAR_CODES = ["1", "a", "b", "c", "d", "e", "f", "h", "upper-1", "upper-a", "upper-b", "upper-c", "upper-d", "upper-e", "upper-f"] as const;

/** Neutral-plaster-only mapping for Lupanar (VII.12.18-20): strictly excludes erotic paintings and explicit graffiti. */
export const LUPANAR_ROOM_MAPPINGS: readonly RoomPaintingMapping[] = LUPANAR_CODES.map((code) => ({
  plotId: LUP_PLOT,
  address: LUP_ADDR,
  roomCode: code,
  plodSpaceId: code.startsWith("upper-") ? "urn:p-lod:id:r7-i12-p20" : `urn:p-lod:id:${LUP_PLOT}-space-${code}`,
  roomFunction: code.endsWith("a") ? "central_corridor" : code.endsWith("1") || code === "h" ? "vestibule" : "cella",
  wallStyle: "neutral-dado",
  floorKind: "cocciopesto",
  surfaceIds: roomSurfaces(LUP_PLOT, code),
  status: code.startsWith("upper-") ? "reconstructed" : "excavated",
  source: LUP_SRC,
  notes: "Plain lime plaster with neutral red-ochre lower dado; erotic panels and explicit graffiti excluded per policy.",
}));

export const POMPEII_ROOM_MAPPINGS: readonly RoomPaintingMapping[] = [
  ...TRAGIC_POET_ROOM_MAPPINGS,
  ...LUPANAR_ROOM_MAPPINGS,
];

function buildBindings(mappings: readonly RoomPaintingMapping[]): { walls: WallPaintingBinding[]; floors: FloorPaintingBinding[] } {
  const walls: WallPaintingBinding[] = [];
  const floors: FloorPaintingBinding[] = [];
  for (const m of mappings) {
    if (m.reservedSlotId && m.floorEmblema !== undefined) {
      floors.push({
        surfaceId: m.reservedSlotId,
        roomCode: m.roomCode,
        address: m.address,
        kind: "emblema",
        emblema: m.floorEmblema,
        emblemaScale: 1,
        status: m.status,
        source: m.source,
        notes: m.notes,
      });
    }
    floors.push({
      surfaceId: `${m.plotId}/${m.roomCode}/floor`,
      roomCode: m.roomCode,
      address: m.address,
      kind: m.reservedSlotId ? "mosaic-bw" : m.floorKind,
      ...(!m.reservedSlotId && m.floorEmblema !== undefined && { emblema: m.floorEmblema, emblemaScale: 0.62 }),
      status: m.status,
      source: m.source,
      notes: m.notes,
    });
    for (let edge = 0; edge < 4; edge++) {
      const insetArtwork = edge === 0 ? m.wallArtwork : edge === 2 ? m.secondaryWallArtwork : undefined;
      walls.push({
        surfaceId: `${m.plotId}/${m.roomCode}/wall/${edge}`,
        roomCode: m.roomCode,
        address: m.address,
        style: m.wallStyle,
        ...(insetArtwork !== undefined && { insetArtwork, insetAspect: 0.92, insetWidthFraction: 0.48 }),
        status: m.status,
        source: m.source,
        notes: m.notes,
      });
    }
  }
  return { walls, floors };
}

const { walls: POMPEII_WALL_BINDINGS, floors: POMPEII_FLOOR_BINDINGS } = buildBindings(POMPEII_ROOM_MAPPINGS);

export const POMPEII_PAINTINGS_DATA: CityPaintingsData = {
  cityId: "pompeii",
  inscriptions: POMPEII_INSCRIPTIONS,
  roomMappings: POMPEII_ROOM_MAPPINGS,
  wallBindings: POMPEII_WALL_BINDINGS,
  floorBindings: POMPEII_FLOOR_BINDINGS,
  credits: POMPEII_PAINTING_CREDITS,
  rejected: POMPEII_PAINTING_REJECTED,
  excludedAddresses: POMPEII_EXCLUDED_ADDRESSES,
};
