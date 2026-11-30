// The shape of a live agent pose that the engines' live adapters read. live-layer.js builds them.
export type Point3 = readonly [number, number, number];

export interface LivePose {
  id: string;
  at: Point3;
  seated?: boolean;
  moving?: boolean;
  offstage?: boolean;
  inside?: { id?: string; floor: number } | null;
  footFlow?: string | undefined;
}

export interface LiveSprite {
  pose: LivePose;
  at: Point3;
  alpha: number;
}

export interface LiveView {
  w?: number;
  h?: number;
  worldAgents?: number;
  size?: number;
  project?: (point: Point3) => { x: number; y: number; depth?: number };
}

export interface LiveFrameAgent {
  [field: string]: unknown;
}

// liveLayer(canvas, project) in live-layer.js, as the adapters use it.
export interface LiveLayer {
  set(frame: unknown): void;
  poses(locate: unknown): LivePose[];
  paint(view: LiveView, sprites: LiveSprite[]): void;
  readonly frame: { agents: LiveFrameAgent[]; weather?: unknown } | null;
  readonly lighting: unknown;
  readonly motion: unknown;
  dispose(): void;
}

// A pose that sits in a seat a static figure already draws.
export const atSeat = (pose: LivePose): boolean => !!pose.seated && !pose.moving;
