// The meshes the scene painter draws: a built cityMesh, and a model drawn at an opacity.
import type { CityMesh, MeshFace } from "../three/city-mesh.ts";

export type SceneMesh = CityMesh;
export type SceneFace = MeshFace;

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
