// What the scene renderer draws in one frame for the street and building engines, in draw order: the
// backdrop, the base model with its seated bodies, district outlines and titles, moving bodies, the cutaway sections
// (each at an opacity, with the robots seated in it) and the weather. The view builds it from the scene
// meshes; the renderer only uploads and draws it.
import type { AxisView, Vec3 } from "./axis-camera.ts";
import type { Backdrop, BackdropHole } from "./city-mesh.ts";
import type { DetailDraw } from "./detail-tiles.ts";
import type { SkyFrame } from "../layout/city-weather-sky.ts";

export type { DetailDraw } from "./detail-tiles.ts";

// Six floats per vertex: x, y, z, then r, g, b. A negative blue marks a lamp, a negative red asks
// for the body's paint (sceneInkShader). The same array object means the same model on the GPU.
export type Vertices = Float32Array;
// A vertex range [from, to) of a model.
export type Span = readonly [number, number];

// One robot or walker: its model drawn at a place, size, heading, stride, paint and breathing.
export interface BodyInstance {
  shape: Vertices;
  at: Vec3;
  scale: number;
  // cos and sin of the heading.
  turn: readonly [number, number];
  step: number;
  ink: Vec3;
  deformation: Vec3 | null;
}

// A model drawn through its visible spans, with the detailed bodies that replace figures in it.
export interface LayerDraw {
  vertices: Vertices;
  spans: readonly Span[];
  alpha: number;
  bodies: readonly BodyInstance[];
}

export interface BodyBatch {
  alpha: number;
  bodies: readonly BodyInstance[];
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

export interface SceneLighting {
  gain: Vec3;
  glow: number;
}

// A street district's title: letters cast in their own local frame, placed by a column-major 4x4 matrix
// (three axes and the origin), with the accent bar under the hovered one.
export interface TitleDraw {
  letters: Vertices;
  accent: Vertices | null;
  matrix: readonly number[];
}

// District names over the city and the outline of the hovered district: a wash blended at `alpha`, then
// its line, both on the ground.
export interface DistrictDraw {
  highlight: { wash: Vertices; line: Vertices; alpha: number } | null;
  titles: readonly TitleDraw[];
}

export interface SceneFrame {
  view: AxisView;
  // The L1 radius around the origin that holds everything drawn; it sets the depth range.
  reach: number;
  // Device pixels per CSS pixel.
  ratio: number;
  lighting: SceneLighting;
  // A static model drawn solid before everything else (a real map around the scene).
  backdrop: Backdrop | null;
  // The backdrop's vertices left undrawn: a building opened in the cutaway, which draws it instead.
  backdropHole?: BackdropHole | null;
  // Around a building opened in the cutaway, the city lowered to its open floor: x, z, radius and height.
  lowered?: readonly number[] | null;
  // The backdrop's near-camera detail tiles, drawn solid after it, and the tile arrays whose buffers can go.
  detail: DetailDraw | null;
  base: LayerDraw | null;
  districts: DistrictDraw | null;
  traffic: readonly BodyBatch[];
  layers: readonly LayerDraw[];
  atmosphere: Atmosphere | null;
}
