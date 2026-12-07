// The layers the Amsterdam ground draws in, lowest first, and what each surface is made of. The renderer draws every
// tile's first layer, then every tile's second, and so on, each over the last whatever its depth: so a carriageway
// cuts through the sidewalks it crosses, a kerb runs on round a corner over its neighbour's sidewalk, and two pieces
// of one surface overlapping at a junction look like one, the shader drawing their bricks from the world position.
import type { CoverKind } from "../layout/city-map-format.ts";
import { AMSTERDAM_WATER } from "../layout/skin-amsterdam.ts";
import { PARIS_ROAD, PARIS_WALK, PARIS_WATER, PARIS_WATER_DEEP } from "../layout/skin-paris.ts";
import { Surface, type SurfaceId } from "../../../shared/three/ground-shader.ts";
import { rgb, type Rgb } from "./city-backdrop-sink.ts";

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

/** Per-city ground surface palette; Amsterdam keeps its exact constants. */
export interface GroundPalette {
  land: Look; water: Look; quayShadow: Look; coping: Look; cover: Readonly<Record<CoverKind, Look>>;
  sidewalk: Look; kerb: Look; footway: Look; parkPath: Look; steps: Look; cycle: Look;
  clinker: Look; service: Look; pedestrian: Look; asphalt: Look; busway: Look; deck: Look;
  tramBed: Look; ballast: Look; pit: Look; paint: Look; steel: Look; groove: Look;
}

export const AMSTERDAM_GROUND: GroundPalette = {
  land: LAND, water: WATER, quayShadow: QUAY_SHADOW, coping: COPING, cover: COVER,
  sidewalk: SIDEWALK, kerb: KERB, footway: FOOTWAY, parkPath: PARK_PATH, steps: STEPS, cycle: CYCLE,
  clinker: CLINKER, service: SERVICE, pedestrian: PEDESTRIAN, asphalt: ASPHALT, busway: BUSWAY, deck: DECK,
  tramBed: TRAM_BED, ballast: BALLAST, pit: PIT, paint: PAINT, steel: STEEL, groove: GROOVE,
};

// Florence ground palette measured from references/colours.md: lastrico stone streets, olive-green Arno,
// warm pietra forte bridges and coping, Tuscan cypress/garden greens, high-contrast travertine SMN platforms.
export const FLORENCE_GROUND: GroundPalette = {
  land: look("#8c8173", Surface.plain),
  water: look("#5d6552", Surface.water),
  quayShadow: look("#2c3227", Surface.water),
  coping: look("#a49784", Surface.coping),
  cover: {
    square: look("#86827c", Surface.setts),
    parking: look("#5c5956", Surface.asphalt),
    grass: look("#567241", Surface.grass),
    garden: look("#4d693c", Surface.grass),
    trees: look("#3d5734", Surface.woods),
    flowerbed: look("#5c4a39", Surface.bed),
    playground: look("#b8a484", Surface.gravel),
    pitch: look("#4f7f42", Surface.grass),
    platform: look("#b8afa0", Surface.slabs),
    pier: look("#8a7862", Surface.planks),
    bridge: look("#8d7e6b", Surface.setts),
    construction: look("#9a8a6f", Surface.gravel),
  },
  sidewalk: look("#948d80", Surface.slabs),
  kerb: look("#a8a296", Surface.kerb),
  footway: look("#8b857a", Surface.slabs),
  parkPath: look("#b3a389", Surface.gravel),
  steps: look("#8d877e", Surface.slabs),
  cycle: look("#877a6c", Surface.asphalt),
  clinker: look("#706d72", Surface.setts),
  service: look("#6c696d", Surface.setts),
  pedestrian: look("#7e7b7b", Surface.setts),
  asphalt: look("#525050", Surface.asphalt),
  busway: look("#5b5856", Surface.asphalt),
  deck: look("#8b7c68", Surface.setts),
  tramBed: look("#7e7a74", Surface.slabs),
  ballast: look("#766e64", Surface.gravel),
  pit: look("#524436", Surface.pit),
  paint: PAINT,
  steel: STEEL,
  groove: GROOVE,
};

// Paris ground palette measured from docs/cities/paris/colours.md: asphalt boulevards, blue-green Seine,
// limestone embankments, gravel park paths and granite setts.
export const PARIS_GROUND: GroundPalette = {
  land: look("#8c867c", Surface.plain),
  water: look(PARIS_WATER, Surface.water),
  quayShadow: look(PARIS_WATER_DEEP, Surface.water),
  coping: look("#a69b8a", Surface.coping),
  cover: {
    square: look("#9b958b", Surface.setts),
    parking: look("#5f6367", Surface.asphalt),
    grass: look("#4e6934", Surface.grass),
    garden: look("#4b6633", Surface.grass),
    trees: look("#455e31", Surface.woods),
    flowerbed: look("#5a4736", Surface.bed),
    playground: look("#c5b699", Surface.gravel),
    pitch: look("#4e7a3f", Surface.grass),
    platform: look("#9d9890", Surface.slabs),
    pier: look("#7a654f", Surface.planks),
    bridge: look("#8f877b", Surface.setts),
    construction: look("#a89a7e", Surface.gravel),
  },
  sidewalk: look(PARIS_WALK, Surface.asphalt),
  kerb: look("#b8b2a6", Surface.kerb),
  footway: look(PARIS_WALK, Surface.asphalt),
  parkPath: look("#c5b699", Surface.gravel),
  steps: look("#a69b8a", Surface.slabs),
  cycle: look("#5d6d68", Surface.cycle),
  clinker: look("#75736e", Surface.setts),
  service: look("#6e6d69", Surface.setts),
  pedestrian: look("#8c877f", Surface.setts),
  asphalt: look(PARIS_ROAD, Surface.asphalt),
  busway: look("#585d62", Surface.asphalt),
  deck: look("#8f877b", Surface.setts),
  tramBed: look("#7d7b76", Surface.slabs),
  ballast: look("#77716a", Surface.gravel),
  pit: look("#4b4036", Surface.pit),
  paint: look("#edeae2", Surface.paint),
  steel: STEEL,
  groove: GROOVE,
};

// Berlin ground palette measured from docs/cities/berlin/colours.md: Berliner Gehwegplatten, grey asphalt,
// granite cobble plazas, deeper Spree green-teal water, Tiergarten linden/chestnut greens and pale granite platforms.
export const BERLIN_GROUND: GroundPalette = {
  land: look("#8d8c88", Surface.plain),
  water: look("#34565a", Surface.water),
  quayShadow: look("#1e3033", Surface.water),
  coping: look("#9e998e", Surface.coping),
  cover: {
    square: look("#b8b3a8", Surface.setts),
    parking: look("#5f6469", Surface.asphalt),
    grass: look("#5d7f46", Surface.grass),
    garden: look("#557842", Surface.grass),
    trees: look("#48673a", Surface.woods),
    flowerbed: look("#5e4b3a", Surface.bed),
    playground: look("#c4b28e", Surface.gravel),
    pitch: look("#4f8a43", Surface.grass),
    platform: look("#c8c4bc", Surface.slabs),
    pier: look("#7d6854", Surface.planks),
    bridge: look("#9c9589", Surface.slabs),
    construction: look("#7e807d", Surface.gravel),
  },
  sidewalk: look("#cfc9bc", Surface.slabs),
  kerb: look("#b8b4aa", Surface.kerb),
  footway: look("#c4beb2", Surface.slabs),
  parkPath: look("#bfb299", Surface.gravel),
  steps: look("#a8a399", Surface.slabs),
  cycle: look("#a14c3e", Surface.cycle),
  clinker: look("#787672", Surface.setts),
  service: look("#72706d", Surface.setts),
  pedestrian: look("#b5afa4", Surface.setts),
  asphalt: look("#5e646a", Surface.asphalt),
  busway: look("#666b70", Surface.asphalt),
  deck: look("#948e84", Surface.slabs),
  tramBed: look("#85817a", Surface.slabs),
  ballast: look("#7a736b", Surface.gravel),
  pit: look("#4c3e30", Surface.pit),
  paint: PAINT,
  steel: STEEL,
  groove: GROOVE,
};

// Tokyo ground palette measured from docs/cities/tokyo/colours.md: dark charcoal asphalt, granite moat coping,
// deep moat green water, pale Marunouchi stone paving, concrete grey sidewalks and high-contrast white paint.
export const TOKYO_GROUND: GroundPalette = {
  land: look("#7c7e80", Surface.plain),
  water: look("#3a4f42", Surface.water),
  quayShadow: look("#1e2b24", Surface.water),
  coping: look("#696560", Surface.coping),
  cover: {
    square: look("#c8c6c0", Surface.slabs),
    parking: look("#4c4f53", Surface.asphalt),
    grass: look("#4e6a3d", Surface.grass),
    garden: look("#476238", Surface.grass),
    trees: look("#364b36", Surface.woods),
    flowerbed: look("#52463a", Surface.bed),
    playground: look("#b2aa9c", Surface.gravel),
    pitch: look("#48753f", Surface.grass),
    platform: look("#8f9296", Surface.slabs),
    pier: look("#7b7268", Surface.planks),
    bridge: look("#8c8782", Surface.slabs),
    construction: look("#8c8578", Surface.gravel),
  },
  sidewalk: look("#91908e", Surface.tiles),
  kerb: look("#a8a7a4", Surface.kerb),
  footway: look("#8f8e8b", Surface.tiles),
  parkPath: look("#b8b0a1", Surface.gravel),
  steps: look("#8a8986", Surface.slabs),
  cycle: look("#4c5d6c", Surface.asphalt),
  clinker: look("#46494e", Surface.asphalt),
  service: look("#52555a", Surface.asphalt),
  pedestrian: look("#605e5d", Surface.setts),
  asphalt: look("#404347", Surface.asphalt),
  busway: look("#474a4f", Surface.asphalt),
  deck: look("#787571", Surface.slabs),
  tramBed: look("#6d7074", Surface.slabs),
  ballast: look("#68635d", Surface.gravel),
  pit: look("#49443e", Surface.pit),
  paint: look("#eceee8", Surface.paint),
  steel: look("#b2b5b8", Surface.steel),
  groove: look("#282a2c", Surface.paint),
};

// Imperial Rome (AD 320) ground palette: dark basalt selce streets, warm travertine plazas and sidewalks,
// olive-ochre Flavus Tiberis river, packed earth alleys, and Mediterranean stone-pine/cypress groves.
export const ROME_GROUND: GroundPalette = {
  land: look("#a6967e", Surface.plain),
  water: look("#5a6b54", Surface.water),
  quayShadow: look("#344030", Surface.water),
  coping: look("#d6cab2", Surface.coping),
  cover: {
    square: look("#d4c7ae", Surface.slabs),
    parking: look("#7d7468", Surface.gravel),
    grass: look("#556e3e", Surface.grass),
    garden: look("#4c6638", Surface.grass),
    trees: look("#3a532f", Surface.woods),
    flowerbed: look("#68523e", Surface.bed),
    playground: look("#c4b18e", Surface.gravel),
    pitch: look("#527440", Surface.grass),
    platform: look("#d8cdb8", Surface.slabs),
    pier: look("#8c7356", Surface.planks),
    bridge: look("#cfc1a6", Surface.setts),
    construction: look("#b8a688", Surface.gravel),
  },
  sidewalk: look("#cbbda4", Surface.slabs),
  kerb: look("#dfd5c0", Surface.kerb),
  footway: look("#b8a88e", Surface.gravel),
  parkPath: look("#c4b496", Surface.gravel),
  steps: look("#d4c8b2", Surface.slabs),
  cycle: look("#8f7f68", Surface.gravel),
  clinker: look("#625d58", Surface.setts),
  service: look("#786d60", Surface.setts),
  pedestrian: look("#c6b89e", Surface.setts),
  asphalt: look("#585450", Surface.setts),
  busway: look("#615c56", Surface.setts),
  deck: look("#cfc1a6", Surface.setts),
  tramBed: look("#8f867a", Surface.slabs),
  ballast: look("#867c6e", Surface.gravel),
  pit: look("#5c4a38", Surface.pit),
  paint: look("#dfd5c0", Surface.slabs),
  steel: STEEL,
  groove: GROOVE,
};

const PALETTES: Readonly<Record<string, GroundPalette>> = {
  amsterdam: AMSTERDAM_GROUND,
  florence: FLORENCE_GROUND,
  paris: PARIS_GROUND,
  berlin: BERLIN_GROUND,
  tokyo: TOKYO_GROUND,
  rome: ROME_GROUND,
};

/** The ground palette for a real city, defaulting to Amsterdam's. */
export const groundPalette = (city?: string): GroundPalette => (city && PALETTES[city]) || AMSTERDAM_GROUND;
