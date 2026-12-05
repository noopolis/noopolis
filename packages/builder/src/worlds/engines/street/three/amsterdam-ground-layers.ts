// The layers the Amsterdam ground draws in, lowest first, and what each surface is made of. The renderer draws every
// tile's first layer, then every tile's second, and so on, each over the last whatever its depth: so a carriageway
// cuts through the sidewalks it crosses, a kerb runs on round a corner over its neighbour's sidewalk, and two pieces
// of one surface overlapping at a junction look like one, the shader drawing their bricks from the world position.
import type { CoverKind } from "../layout/amsterdam-map-format.ts";
import { AMSTERDAM_WATER } from "../layout/skin-amsterdam.ts";
import { Surface, type SurfaceId } from "../../../shared/three/ground-shader.ts";
import { rgb, type Rgb } from "./amsterdam-backdrop-sink.ts";

export const Layer = {
  // The land under everything, then the canals with the shadow of their quay walls.
  land: 0, water: 1,
  // Land cover (squares, grass, gardens...), then the stone coping along every quay.
  cover: 2, quay: 3,
  // Footpaths and cycle tracks, the sidewalks beside the streets, tree pits, then the kerbs.
  path: 4, sidewalk: 5, pit: 6, kerb: 7,
  // Bridge decks and the lesser carriageways, then main roads and bus lanes over them.
  minor: 8, main: 9,
  // Cycle lanes on the carriageway, tram track, then paint and rails.
  lane: 10, track: 11, paint: 12,
} as const;
export const LAYERS = 13;

export interface Look { color: Rgb; surface: SurfaceId }
const look = (hex: string, surface: SurfaceId): Look => ({ color: rgb(hex), surface });

export const LAND = look("#8b7f73", Surface.plain);
export const WATER = look(AMSTERDAM_WATER, Surface.water);
export const QUAY_SHADOW = look("#2a3533", Surface.water);
export const COPING = look("#a19c93", Surface.coping);
export const COVER: Record<CoverKind, Look> = {
  square: look("#a39789", Surface.setts),
  parking: look("#5d5956", Surface.asphalt),
  grass: look("#62803f", Surface.grass),
  garden: look("#5a7a3c", Surface.grass),
  trees: look("#4f6b3a", Surface.woods),
  flowerbed: look("#5e4936", Surface.bed),
  playground: look("#b8a27c", Surface.gravel),
  pitch: look("#4f8a43", Surface.grass),
  platform: look("#958f87", Surface.slabs),
  pier: look("#7a5f45", Surface.planks),
  bridge: look("#86705f", Surface.clinker),
  construction: look("#958667", Surface.gravel),
};
export const SIDEWALK = look("#a3988c", Surface.tiles);
export const KERB = look("#b4b0a7", Surface.kerb);
export const FOOTWAY = look("#9c958c", Surface.tiles);
export const PARK_PATH = look("#ad9f86", Surface.gravel);
export const STEPS = look("#8f8a83", Surface.slabs);
export const CYCLE = look("#9c4436", Surface.cycle);
export const CLINKER = look("#7c5546", Surface.clinker);
export const SERVICE = look("#735a4d", Surface.clinker);
export const PEDESTRIAN = look("#9d8c7c", Surface.setts);
export const ASPHALT = look("#4f4b49", Surface.asphalt);
export const BUSWAY = look("#59524e", Surface.asphalt);
export const DECK = look("#86705f", Surface.clinker);
export const TRAM_BED = look("#7c7771", Surface.slabs);
export const BALLAST = look("#776f66", Surface.gravel);
export const PIT = look("#4b3a2b", Surface.pit);
export const PAINT = look("#e6e2d6", Surface.paint);
export const STEEL = look("#b2b4b3", Surface.steel);
export const GROOVE = look("#2a2725", Surface.paint);
