// Smooth shading for a close-up body model: each vertex gets the average normal of the faces that meet at its place
// without a crease between them, and its baked light follows that normal instead of its face's. The renderer lights
// the model by these normals (body-draws.ts), so a rounded shell reads as rounded skin or cloth, not as facets; boxes
// and folds keep their edges. Looks only: the shape and its colours' slots stay as they were.
import type { CityMesh } from "./city-mesh.ts";

type Vec = [number, number, number];

// Faces whose normals part by more than this (cosine of about 55 degrees) keep a crease between them.
const creaseCos = .57;

// The light a face of this normal bakes in (robot-body-geometry.ts surfaceLight), for the same winding.
export const bakedLight = ([x, y, z]: Vec): number => Math.min(1.12, Math.max(.55, .81 - .27 * (x * .47 + y * .77 - z * .38)));

const unit = (v: Vec): Vec => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Gives a finished look model smooth normals and per-vertex light; returns the same model. */
export function smoothLookMesh(mesh: CityMesh): CityMesh {
  const v = mesh.vertices, count = v.length / 6, triangles = count / 3;
  const faceNormals: Vec[] = [], byPlace = new Map<string, number[]>();
  const key = (i: number): string => Math.round(v[i * 6]! * 1e4) + "," + Math.round(v[i * 6 + 1]! * 1e4) + "," + Math.round(v[i * 6 + 2]! * 1e4);
  for (let t = 0; t < triangles; t++) {
    const a = t * 18, ux = v[a + 6]! - v[a]!, uy = v[a + 7]! - v[a + 1]!, uz = v[a + 8]! - v[a + 2]!;
    const wx = v[a + 12]! - v[a]!, wy = v[a + 13]! - v[a + 1]!, wz = v[a + 14]! - v[a + 2]!;
    // Area-weighted: a sliver adds little to its neighbours' normal.
    faceNormals.push([uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]);
    for (let c = 0; c < 3; c++) {
      const k = key(t * 3 + c), list = byPlace.get(k);
      if (list) list.push(t);
      else byPlace.set(k, [t]);
    }
  }
  const units = faceNormals.map(unit), normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = Math.floor(i / 3), own = units[t]!, sum: Vec = [0, 0, 0];
    for (const other of byPlace.get(key(i)) ?? [t]) {
      const n = units[other]!, w = faceNormals[other]!;
      if (n[0] * own[0] + n[1] * own[1] + n[2] * own[2] < creaseCos) continue;
      sum[0] += w[0]; sum[1] += w[1]; sum[2] += w[2];
    }
    const n = Math.hypot(...sum) > 0 ? unit(sum) : own;
    normals.set(n, i * 3);
    // The vertex colour carries its face's light (a palette slot's in green, an instance paint's in red, a plain
    // colour in all three); scale it to the light of the smooth normal. Lamps keep their own.
    const at = i * 6 + 3, r = v[at]!, g = v[at + 1]!, b = v[at + 2]!;
    if (b < 0) continue;
    const k = bakedLight(n) / bakedLight(own);
    if (g < 0) v[at + 1] = g * k;
    else if (r < 0) v[at] = r * k;
    else { v[at] = Math.min(1, r * k); v[at + 1] = Math.min(1, g * k); v[at + 2] = Math.min(1, b * k); }
  }
  mesh.normals = normals;
  return mesh;
}
