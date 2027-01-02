// Reusable ancient wall and floor painting types, stable surface interface, and safety/licence guards.
// Shared across ancient cities (Pompeii, Rome, Athens, later cities); per-city data stays separate.
import type { Point2 } from "../../../shared/layout/index.ts";
import type { Point3 } from "./street-path-types.ts";
import type { CityMap } from "./city-map-data.ts";

/** Layer indices in the shared 24-layer 256x256 mipmapped ancient-paintings.ktx2 2D texture array. */
export const PaintingAtlasLayer = {
  style1Incrustation: 0,
  style2Architectural: 1,
  style3Black: 2,
  style3Red: 3,
  style4RedYellow: 4,
  style4YellowWhite: 5,
  mosaicBwGeometric: 6,
  mosaicOpusSectile: 7,
  plasterNeutralDado: 8,
  floorCocciopesto: 9,
  artworkCaveCanem: 10,
  artworkIphigenia: 11,
  artworkAchillesBriseis: 12,
  artworkZeusHera: 13,
  artworkAdmetusAlcestis: 14,
  artworkChoregosMosaic: 15,
  artworkAlexanderMosaic: 16,
  artworkNileMosaic: 17,
  artworkTheatreMasks: 18,
  artworkStillLife: 19,
  artworkIsisPorticoPriest: 20,
  artworkIsisIoCanopus: 21,
  artworkIsisNavigium: 22,
  artworkIsisOsiris: 23,
} as const;

export type PaintingAtlasLayerId = (typeof PaintingAtlasLayer)[keyof typeof PaintingAtlasLayer];
export const PAINTING_ATLAS_LAYERS = 24;

export type PompeianStyle =
  | "first"
  | "second"
  | "third-black"
  | "third-red"
  | "fourth-red-yellow"
  | "fourth-yellow-white"
  | "neutral-dado";

export type FloorPaintingKind = "mosaic-bw" | "opus-sectile" | "cocciopesto" | "emblema";
export type InscriptionKind = "programmata" | "sign" | "graffito";
export type InscriptionPaint = "red_ochre_dipinto" | "black_dipinto" | "scratched_graffito";
export type ProvenanceStatus = "excavated" | "reconstructed" | "guessed";

/** Stable surface ID compatible with the ancient house kit: <plot>/<room>/floor, <plot>/<room>/wall/<edge>, <plot>/wall/<edge>, <plot>/<room>/<slot>. */
export type SurfaceId = string;

export interface SurfaceQuad {
  readonly surfaceId: SurfaceId;
  readonly kind: "wall" | "floor";
  // Four corners in counter-clockwise winding facing `normal` (BL, BR, TR, TL).
  readonly corners: readonly [Point3, Point3, Point3, Point3];
  readonly normal: Point3;
  // Physical width and height in scene units (1 unit = 2.4 m).
  readonly width: number;
  readonly height: number;
  readonly indoor: boolean;
  readonly shade: number;
}

export interface WallPaintingBinding {
  readonly surfaceId: SurfaceId;
  readonly roomCode?: string;
  readonly address: string;
  readonly style: PompeianStyle;
  readonly insetArtwork?: PaintingAtlasLayerId;
  readonly insetAspect?: number;
  readonly insetWidthFraction?: number;
  readonly status: ProvenanceStatus;
  readonly source: string;
  readonly notes: string;
}

export interface FloorPaintingBinding {
  readonly surfaceId: SurfaceId;
  readonly roomCode?: string;
  readonly address: string;
  readonly kind: FloorPaintingKind;
  readonly emblema?: PaintingAtlasLayerId;
  readonly emblemaScale?: number;
  // Optional local-metre center [x, z] and square side (metres) when binding onto housekit CitySolids.
  readonly emblemaCenter?: readonly [number, number];
  readonly emblemaSizeM?: number;
  readonly status: ProvenanceStatus;
  readonly source: string;
  readonly notes: string;
}

export interface InscriptionRecord {
  readonly id: string;
  readonly kind: InscriptionKind;
  readonly text: string;
  readonly translation: string;
  readonly address: string;
  readonly plodId: string;
  readonly lon: number;
  readonly lat: number;
  readonly wallFace: string;
  readonly paint: InscriptionPaint;
  readonly district: boolean;
  readonly source: string;
  readonly licence: string;
  readonly status: ProvenanceStatus;
  readonly buildingHint?: string;
}

export interface ShippedImageCredit {
  readonly layer: PaintingAtlasLayerId;
  readonly id: string;
  readonly subject: string;
  readonly origin: "open-image" | "procedural" | "repainted";
  readonly sourceFile?: string;
  readonly author: string;
  readonly licence: string;
  readonly licenceUrl?: string;
  readonly sourceUrl?: string;
  readonly changes?: string;
  readonly notes: string;
}

export interface RejectedImageRecord {
  readonly candidate: string;
  readonly reason: string;
}

/** Pure-geometry textured painting quad emitted by layout for streaming into the WebGL painting pass. */
export interface PaintingQuad {
  readonly corners: readonly [Point3, Point3, Point3, Point3];
  readonly normal: Point3;
  readonly uv: readonly [number, number, number, number];
  // Optional per-corner UVs for irregular surveyed floor triangles (when tl === tr, packs as one 3-vertex triangle).
  readonly cornerUvs?: readonly [Point2, Point2, Point2, Point2];
  // Non-negative: KTX2 2D texture array layer. Negative: inscription atlas slot (-1 - slotIndex).
  readonly layer: number;
  readonly indoor: boolean;
  readonly alphaBlend: boolean;
  readonly graffito: boolean;
  readonly tiling: boolean;
  readonly fadeDist: number;
  readonly shade: number;
  readonly buildingIndex: number;
  readonly tier: "street" | "room";
  readonly address: string;
  readonly recordId: string;
}

export interface RoomPaintingMapping {
  readonly plotId: string;
  readonly address: string;
  readonly roomCode: string;
  readonly plodSpaceId: string;
  readonly roomFunction: string;
  readonly wallStyle: PompeianStyle;
  readonly wallArtwork?: PaintingAtlasLayerId;
  readonly secondaryWallArtwork?: PaintingAtlasLayerId;
  readonly floorKind: FloorPaintingKind;
  readonly floorEmblema?: PaintingAtlasLayerId;
  readonly reservedSlotId?: SurfaceId;
  readonly surfaceIds: readonly SurfaceId[];
  readonly status: ProvenanceStatus;
  readonly source: string;
  readonly notes: string;
}

export interface CityPaintingsData {
  readonly cityId: string;
  readonly inscriptions: readonly InscriptionRecord[];
  readonly roomMappings: readonly RoomPaintingMapping[];
  readonly wallBindings: readonly WallPaintingBinding[];
  readonly floorBindings: readonly FloorPaintingBinding[];
  readonly credits: readonly ShippedImageCredit[];
  readonly rejected: readonly RejectedImageRecord[];
  readonly excludedAddresses: ReadonlySet<string>;
}

const FORBIDDEN_SEXUAL_RE = /\b(priapus|phall(?:us|ic)|erotic|pornograph\w*|pedic\w*|fellat\w*|futu\w*|brothel\s+panel|lupanar\s+(?:panel|fresco|graffit\w*))\b/i;
const OPEN_IMAGE_LICENCE_RE = /^(public\s+domain\s+mark\s+1\.0|cc0\s+1\.0|cc\s+by(?:-sa)?\s+\d+\.\d+)$/i;
const ORIGINAL_LICENCE_RE = /^original\s+(procedural|repainted)$/i;
const FORBIDDEN_LICENCE_RE = /(by-nc|by-nd|noncommercial|noderiv|all\s*rights\s*reserved|restricted|google)/i;
const HTTPS_URL_RE = /^https:\/\/\S+$/i;

/** Returns false for any sexual/erotic record or prohibited Lupanar artwork/inscription. */
export function isSafePaintingText(text: string): boolean {
  return !FORBIDDEN_SEXUAL_RE.test(text);
}

/** Validates an inscription record against the strict no-sexual-content and excluded-address policy. */
export function isSafeInscription(record: InscriptionRecord, excludedAddresses: ReadonlySet<string>): boolean {
  const addr = record.address.trim().toUpperCase();
  if (excludedAddresses.has(addr)) return false;
  const combined = `${record.id} ${record.text} ${record.translation} ${record.wallFace} ${record.source}`;
  return isSafePaintingText(combined);
}

/** Validates a shipped atlas credit record: open images require a versioned PD/CC0/CC BY/CC BY-SA licence, HTTPS source and licence URLs, and changes. */
export function isValidShippedCredit(credit: ShippedImageCredit): boolean {
  if (!credit.id || !credit.subject || !credit.author || !credit.licence) return false;
  if (!isSafePaintingText(`${credit.id} ${credit.subject} ${credit.notes}`)) return false;
  if (FORBIDDEN_LICENCE_RE.test(credit.licence)) return false;
  const licence = credit.licence.trim();
  if (credit.origin === "open-image") {
    if (!OPEN_IMAGE_LICENCE_RE.test(licence)) return false;
    if (!credit.sourceFile || !credit.sourceUrl || !HTTPS_URL_RE.test(credit.sourceUrl)) return false;
    if (!credit.licenceUrl || !HTTPS_URL_RE.test(credit.licenceUrl)) return false;
    if (!credit.changes || !credit.changes.trim()) return false;
    return true;
  }
  return ORIGINAL_LICENCE_RE.test(licence);
}

export interface PlacedInscription {
  readonly record: InscriptionRecord; readonly slotIndex: number; readonly buildingIndex: number;
  readonly buildingName: string; readonly worldPos: readonly [number, number]; readonly quad: PaintingQuad;
}
export interface PlacedCityPaintings {
  readonly quads: readonly PaintingQuad[]; readonly inscriptions: readonly PlacedInscription[]; readonly tragicPoetBuildingIndex: number | null;
}

export interface AncientPaintingKit {
  data: CityPaintingsData;
  resolve(map: CityMap): PlacedCityPaintings;
  tier(map: CityMap, tier: "street" | "room"): readonly PaintingQuad[];
}
