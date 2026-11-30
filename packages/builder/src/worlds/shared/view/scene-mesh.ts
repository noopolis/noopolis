// The shapes the scene painter reads from a built scene mesh (cityMesh): polygons by owner, six floats
// per triangle vertex, the vertex spans of each figure, and a model drawn at an opacity.
import type { Point } from "../layout/scene-camera.ts";
import type { PickMesh } from "./scene-picking.ts";

export interface SceneFace { points: Point[] }

export interface SceneMesh extends PickMesh {
  vertices: number[];
  faces: SceneFace[];
  figures: Map<string, [number, number][]>;
  radius?: number;
}

// A drawn model at an opacity, optionally one vertex range (and the matching face range) of it.
export interface MeshLayer {
  mesh: SceneMesh;
  alpha: number;
  first?: number;
  end?: number;
  faceStart?: number;
  faceEnd?: number;
  hidden?: ReadonlySet<string>;
}
