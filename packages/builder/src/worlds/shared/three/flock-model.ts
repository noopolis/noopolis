import type { GlbMesh } from "./body-glb.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { creatureFile, drawCreaturePart } from "./creature-parts.ts";
import { smoothLookMesh } from "./look-smooth.ts";
import { finishTintedMesh } from "./robot-body-geometry.ts";

const flock = new WeakMap<GlbMesh, CityMesh>();

export function flockModel(key: string, near: boolean): CityMesh | undefined {
  const file = creatureFile("birds", near), source = file?.meshes.get(key);
  if (!file || !source) return undefined;
  let mesh = flock.get(source);
  if (!mesh) {
    mesh = cityMesh();
    drawCreaturePart(mesh, file, key);
    finishTintedMesh(mesh, .86);
    if (near) smoothLookMesh(mesh);
    flock.set(source, mesh);
  }
  return mesh;
}
