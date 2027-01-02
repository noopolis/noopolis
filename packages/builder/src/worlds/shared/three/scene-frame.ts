// What the scene renderer draws in one frame for the street and building engines, in draw order: the
// backdrop, the base model with its seated bodies, district outlines and titles, moving bodies, the cutaway sections
// (each at an opacity, with the robots seated in it) and the weather. The view builds it from the scene
// meshes; the renderer only uploads and draws it.
import type { Camera, Object3D, RawShaderMaterial, WebGLRenderer } from "three";
import type { CityPlates } from "@noopolis/model";
import type { Figure, Library } from "./library/frame.ts";
import type { AxisView, Vec3 } from "./axis-camera.ts";
import type { OwnDraw } from "./carved-stone.ts";
import type { LightMap, MapTile } from "./map-tiles.ts";
import type { PaintingAtlasSpec } from "./ancient-inscriptions-atlas.ts";
import type { PhotoFacadeAtlasSpec } from "./photo-facade-types.ts";
import type { TreeFrame } from "./tree-field.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import type { RemadeVertices } from "./remade-vertices.ts";
import type { BodyGait, Palette, PersonCharacterDraw, SkyFrame, SkyLight, MoonLight, SunLight } from "../layout/index.ts";

// Six floats per vertex: x, y, z, then r, g, b. A negative blue marks a lamp, a negative red asks
// for the body's paint (sceneInkShader). The same array object means the same model on the GPU.
export type Vertices = Float32Array;
// Vertices to draw, or those the page lets go of once they are on the GPU.
export type DrawnVertices = Vertices | RemadeVertices;
// A vertex range [from, to) of a model.
export type Span = readonly [number, number];

// One robot or walker: its model drawn at a place, size, heading, stride, paint and breathing.
export interface BodyInstance {
  cabin?: boolean | undefined;
  shape: Vertices;
  // Place, heading (cos and sin), paint and squash: the first three, two, three and three numbers are read.
  at: readonly number[];
  scale: number;
  turn: readonly number[];
  step: number;
  ink: readonly number[];
  roomLight?: number | undefined;
  deformation: readonly number[] | null;
  // The look's gait (body-gait.ts); the robot walk when unset.
  gait?: BodyGait | undefined;
  // The look's own colours, eight packed 24-bit integers (look-kit.ts); unset for robots and vehicles.
  palette?: Palette | undefined;
  // An idle look model's own frame (scale, dx, dy, leg height; body-idle-pose.ts); the model's own when unset.
  frame?: readonly number[] | undefined;
  // The model's smooth normals, three floats per vertex, for a close-up body (look-smooth.ts); lit flat when unset.
  normals?: Float32Array | undefined;
  surface?: Float32Array | undefined;
  triangleIndices?: Uint16Array | Uint32Array | undefined;
  // A posed person: the model's two bones a vertex (body-skeleton.ts bakeBones) and this body's bone matrices.
  bones?: Float32Array | undefined;
  pose?: Float32Array | undefined;
  // A person who wears an authored character, drawn as it once it is in (person-glb-layer.ts).
  character?: PersonCharacterDraw | undefined;
}

// A model drawn through its visible spans, with the detailed bodies that replace figures in it.
export interface LayerDraw {
  vertices: DrawnVertices;
  cutHeight?: number;
  spans: readonly Span[];
  // Off-screen spans of the same model that still cast sun shadows into the camera view.
  shadowSpans?: readonly Span[];
  alpha: number;
  bodies: readonly BodyInstance[];
  indoor?: boolean;
  fade?: number;
  // Throws no sun shadow.
  shadeless?: boolean;
  // Changes when the model is another one, so the sun's shadows are drawn again.
  version?: number;
}

export interface BodyBatch {
  alpha: number;
  bodies: readonly BodyInstance[];
  indoor?: boolean;
  fade?: number;
}

// Flat packed far-walker dot instances (DOT_INSTANCE_FLOATS per dot) drawn in one instanced call.
export interface DotDraw {
  readonly ids?: readonly string[] | undefined;
  readonly data: Float32Array;
  readonly count: number;
}

// A weather stream: seven floats per vertex (x, y, z, r, g, b, coverage), the first `count` active.
// `version` changes when the stream is rewritten. `indices` (relative to a batch's base) order the
// blended particles back to front.
export interface AirSlot {
  data?: Float32Array | undefined;
  count: number;
  version: number;
  step: number;
  closed?: boolean;
  solid: boolean;
  transparent: boolean;
  air: boolean;
  indices: Uint16Array;
}

export interface AirBatch {
  slot: AirSlot;
  base: number;
  index: number;
  count: number;
}

export interface Atmosphere {
  slots: readonly AirSlot[];
  batches: readonly AirBatch[];
  // Clouds, their shadows, haze and wet ground (sky-draws.ts).
  sky?: SkyFrame | null | undefined;
}

/** Light a vehicle throws on the road: from its room or its lamps. It stands from `from` to `to` along its way, in units, `side` to each hand. */
/** A lit lamp itself, white before a vehicle and red behind it: `at` is its middle and `turn` the way it shines. */
export type LampKind = "front" | "rear";
export interface RoadGlow {
  readonly at: readonly number[]; readonly turn: readonly number[]; readonly from: number; readonly to: number; readonly side: number;
  readonly kind: "cabin" | "head" | "tail" | LampKind; readonly power?: number;
}

export interface SceneLighting {
  // What the vehicles of the frame throw on the road after dusk, in the Detailed look (road-glow.ts).
  glows?: RoadGlow[];
  // Two nearest light bars. Each has xyz, inverse radius squared, RGB and a spare channel.
  beacons?: Float32Array;
  gain: Vec3;
  glow: number;
  sun?: SunLight | undefined;
  moon?: MoonLight | undefined;
  // The day of the year it lights (1 to 366), which the trees' leaves follow.
  day?: number | undefined;
  // The minute after midnight it lights.
  minute?: number | undefined;
  // The sky behind the scene and the city's air (sky-light.ts), with a real sun.
  sky?: SkyLight | undefined;
}

// A street district's title: letters cast in their own local frame, placed by a column-major 4x4 matrix
// (three axes and the origin), with the accent bar under the hovered one.
export interface TitleDraw {
  letters: Vertices;
  accent: Vertices | null;
  matrix: readonly number[];
  // Below 1 the title blends over what is drawn (it is fading in or out).
  alpha?: number | undefined;
}

// District names over the city and the outline of the hovered district: a wash blended at `alpha`, then
// its line, both on the ground.
export interface DistrictDraw {
  highlight: { wash: Vertices; line: Vertices; alpha: number } | null;
  titles: readonly TitleDraw[];
}

// A backdrop tile drawn around the vertex spans (in order, apart) left out of its flats and facades.
export interface TileDraw {
  tile: MapTile;
  // A tile crossfading between levels of detail draws this lodFade share of its pixels (map-tiles-fade.ts).
  fade?: number | undefined;
  sections?: { height: number; span: readonly [number, number, number, number] }[];
  flats: readonly Span[];
  facades: readonly Span[];
}

// Far regional horizon terrain (ten-float terrainGroundLayout) plus optional six-float countryside structures
// drawn before the city with its own clip reach and perspective-matched horizon camera.
export interface HorizonDraw {
  readonly vertices: RemadeVertices;
  readonly structures?: Vertices;
  readonly reach: number;
}

// Roman, Attic and Pompeian materials share one texture.
export type AncientMaterial = 1 | 2 | 3;

// The backdrop's tiles in view, those dropped since the last frame, and the buildings drawn as ghosts after the
// scene: their spans of their tiles, faint, and their contours as line segments.
export interface BackdropDraw {
  tiles: readonly TileDraw[];
  shadowTiles?: readonly TileDraw[];
  // The map's baked night light, once there is one.
  light?: LightMap | null;
  released: readonly MapTile[];
  ghosts: { tiles: readonly TileDraw[]; lines: Vertices | null } | null;
  hasTerrain?: boolean;
  sunken?: SunkenWater;
  facadeMode?: number;
  ancientMaterial?: AncientMaterial;
  streetSurface?: StreetSurface;
  readonly trafficCity?: string;
  // The windows standing open this frame, whose panes the facade shader leaves out.
  openWindows?: OpenWindows | null;
  horizon?: HorizonDraw | null;
  // The trees it draws as instances this frame (tree-field.ts).
  trees?: TreeFrame | null;
  paintings?: PaintingAtlasSpec;
  amsterdamSurface?: boolean;
  plates?: CityPlates | undefined;
  photoFacades?: PhotoFacadeAtlasSpec;
  // The zones whose picture is on the graphics card: the renderer keeps it, the painter swaps built houses by it.
  photoReady?: Set<string>;
  // Adds a city's own paving to the detailed ground shader.
  groundPatch?: ((source: string) => string) | undefined;
  houseColors?: HouseColorSpec;
  shopFronts?: ShopFrontSpec;
  // The finished models of its venues, and the building that stands open.
  venue?: VenueSpec & { readonly opened: string | null };
  roofPhotos?: RoofPhotoSpec;
  // Building indices hidden this frame (opened cutaway and its ghosts), so building-owned instanced props hide too.
  hidden?: ReadonlySet<number>;
}

/** The finished models of a city's venues: opened once per renderer. `spans` holds the vertices of each plain venue in the
 *  scene's own mesh by its map building, for the models that take its place. */
export interface VenueSpec {
  readonly open: (renderer: WebGLRenderer) => VenueScene;
  spans?: ReadonlyMap<number, Span> | undefined;
}
/** What a frame still draws of the plain city where the finished models stand. `bare`: none of its trees and street things. */
export interface PlainRest { readonly tiles: readonly TileDraw[]; readonly base: LayerDraw | null | undefined; readonly bare: boolean }
/** Draws the finished models (doral-scene.ts), loaded with their city only. */
export interface VenueScene {
  readonly roofTiles?: string;
  readonly villaWindow?: string;
  hold(view: AxisView): boolean;
  begin(frame: SceneFrame): PlainRest;
  /** Adds the models lit by the scene; answers with everything that holds street cars. */
  emit(frame: SceneFrame, list: Object3D[]): readonly CarHolder[];
  drawSky(frame: SceneFrame, view: AxisView): void;
  draw(frame: SceneFrame, view: AxisView, cars: ReadonlySet<StreetCarPlacement> | undefined): void;
  pending(): boolean;
  dispose(): void;
}
/** Anything that holds street cars: a map tile, or a venue that places its own. */
export interface CarHolder { readonly tile: { readonly cars?: readonly StreetCarPlacement[] } }

// Per-house measured wall and trim colours loaded lazily in Detailed look (house-colors.ts).
export interface HouseColorSpec {
  readonly city: string;
  readonly bounds: readonly [number, number, number, number];
  // The balconies have iron rails, which keep their own paint.
  readonly ironRails?: boolean;
  readonly polygons: () => readonly { readonly index: number; readonly rings: readonly (readonly (readonly [number, number])[])[] }[];
}

// The shops along the fronts of a city, loaded lazily in the Detailed look (shop-surface.ts).
export interface ShopFrontSpec {
  readonly city: string;
  readonly bounds: readonly [number, number, number, number];
}

// Streamed aerial roof photos and 3D roof bodies loaded lazily in Detailed look (roof-photos.ts).
export interface RoofPhotoSpec {
  readonly city: string;
}

// Modern street finishes and the plane reflecting the mapped facades.
export interface StreetSurface {
  readonly waterY: number;
  readonly waterLayer: number;
  readonly quayGreen: number;
  readonly dutchBrick: boolean;
  readonly planarWater?: boolean;
}

/** Windows standing open (someone leaning out): a square grid of `size` cells `cell` wide from `origin` (x, z), each
 * cell's four bytes one bit a storey (bit k - 1 for storey k, up to 32), set where an opened pane lies. `key` names it. */
export interface OpenWindows { key: string; origin: readonly [number, number]; cell: number; size: number; bits: Uint8Array }

// Water lying below the street (a flat map's canals under their quays): its ground layer, and how far up it lifts to
// open at street level.
export interface SunkenWater {
  readonly layer: number;
  readonly lift: number;
}

// Stencil mask cutting a hole in the map's ground for an underground cutaway: `cavity` opens the hole
// (stencil = 1), `cap` restores any intact street slab overhanging the far side of the cut (stencil = 0).
export interface GroundCut {
  cavity: Vertices;
  cap?: Vertices | null | undefined;
  pool?: Pool | undefined;
}
/** Water in a hole of the ground: a sheet in the corners of a hilly ground, how far it is moved up or down, and how much of its bed an eye straight above sees (0 to 1). */
export interface Pool { readonly vertices: Vertices; readonly lift: number; readonly clear?: number }

// What the water shows of the moment: its clock in seconds (its ripples drift by it) and the boats on it, four floats
// each (x, z and the way it heads, x and z), whose wakes it draws.
export interface WaterFrame {
  readonly clock: number;
  readonly wakes: Float32Array;
}

/** One authored landmark GLB instance requested for this frame (landmark-glb-layer.ts). */
export interface LandmarkGlbDraw {
  readonly id: string;
  readonly owner: string;
  readonly at: readonly [number, number, number];
  readonly yaw: number;
  readonly scale: number;
  /** A closed hall: drawn after the vehicles and people, which its glass covers. People stand in its dimmer light with the eye inside. */
  readonly hall?: boolean | undefined;
  readonly hideGroups?: readonly string[] | undefined;
  /** Optional world-space 6-float-per-vertex stencil cavity cutting the flat city ground inside open interior wells. */
  readonly groundCavity?: Vertices | undefined;
}

export interface SceneFrame {
  flat?: {
    mask(id: string, holder: Object3D): void;
    emit(list: Object3D[], base: RawShaderMaterial, renderer: WebGLRenderer): void;
    prime?(renderer: WebGLRenderer, camera: Camera): void;
  } | undefined;
  view: AxisView;
  // The L1 radius around the origin that holds everything drawn; it sets the depth range.
  reach: number;
  // Device pixels per CSS pixel.
  ratio: number;
  lighting: SceneLighting;
  // The real map around the scene, drawn solid before everything else, and its tiles whose buffers can go.
  backdrop: BackdropDraw | null;
  groundCut?: GroundCut | null | undefined;
  base: LayerDraw | null;
  districts: DistrictDraw | null;
  traffic: readonly BodyBatch[];
  dots?: DotDraw | null | undefined;
  // People drawn from the library (library/crowd.ts), and the clock of their small movements in seconds.
  people?: { readonly library: Library; readonly figures: readonly Figure[]; readonly seconds: number; moving?: boolean } | undefined;
  layers: readonly LayerDraw[];
  atmosphere: Atmosphere | null;
  water?: WaterFrame | null | undefined;
  landmarkModels?: readonly LandmarkGlbDraw[] | undefined;
  // Draws itself in the city's light, such as carved stones (carved-stone.ts).
  own?: OwnDraw | undefined;
}
