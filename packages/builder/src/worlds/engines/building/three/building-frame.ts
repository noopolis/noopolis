// What the building renderer draws in one frame, in draw order: the base model, moving bodies, the
// floor sections (each at an opacity, with the robots seated in it) and the weather. The view builds it
// from the cutaway meshes; the renderer only uploads and draws it.
import type { AxisView, Vec3 } from "../../../shared/three/axis-camera.ts";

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
}

export interface SceneLighting {
  gain: Vec3;
  glow: number;
}

export interface BuildingFrame {
  view: AxisView;
  // The L1 radius around the origin that holds everything drawn; it sets the depth range.
  reach: number;
  // Device pixels per CSS pixel.
  ratio: number;
  lighting: SceneLighting;
  base: LayerDraw | null;
  traffic: readonly BodyBatch[];
  layers: readonly LayerDraw[];
  atmosphere: Atmosphere | null;
}
