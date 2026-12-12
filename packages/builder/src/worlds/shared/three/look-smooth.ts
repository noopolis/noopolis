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

/** Gives a finished look model smooth normals and per-vertex light; returns the same model. A close body's model is
 *  built the first time one comes into view, inside a drawn frame, so this keeps to typed arrays and one sort: vertices
 *  that share a place are found by sorting them by position, not by a map of position strings. */
export function smoothLookMesh(mesh: CityMesh): CityMesh {
  const v = mesh.vertices, count = v.length / 6, triangles = count / 3;
  const face = new Float64Array(triangles * 3), units = new Float64Array(triangles * 3);
  for (let t = 0; t < triangles; t++) {
    const a = t * 18, ux = v[a + 6]! - v[a]!, uy = v[a + 7]! - v[a + 1]!, uz = v[a + 8]! - v[a + 2]!;
    const wx = v[a + 12]! - v[a]!, wy = v[a + 13]! - v[a + 1]!, wz = v[a + 14]! - v[a + 2]!;
    // Area-weighted: a sliver adds little to its neighbours' normal.
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    face[t * 3] = x; face[t * 3 + 1] = y; face[t * 3 + 2] = z;
    units[t * 3] = x / l; units[t * 3 + 1] = y / l; units[t * 3 + 2] = z / l;
  }
  // Vertices at one place (to a tenth of a millimetre), in index order within each place.
  const place = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) place[i * 3 + c] = Math.round(v[i * 6 + c]! * 1e4);
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) =>
    place[a * 3]! - place[b * 3]! || place[a * 3 + 1]! - place[b * 3 + 1]! || place[a * 3 + 2]! - place[b * 3 + 2]! || a - b);
  const normals = new Float32Array(count * 3), own: Vec = [0, 0, 0], sum: Vec = [0, 0, 0];
  for (let from = 0; from < count;) {
    let to = from + 1;
    const first = order[from]! * 3;
    while (to < count && place[order[to]! * 3] === place[first] && place[order[to]! * 3 + 1] === place[first + 1] && place[order[to]! * 3 + 2] === place[first + 2]) to++;
    for (let m = from; m < to; m++) {
      const i = order[m]!, t = Math.floor(i / 3);
      own[0] = units[t * 3]!; own[1] = units[t * 3 + 1]!; own[2] = units[t * 3 + 2]!;
      sum[0] = sum[1] = sum[2] = 0;
      for (let o = from; o < to; o++) {
        const other = Math.floor(order[o]! / 3) * 3;
        if (units[other]! * own[0] + units[other + 1]! * own[1] + units[other + 2]! * own[2] < creaseCos) continue;
        sum[0] += face[other]!; sum[1] += face[other + 1]!; sum[2] += face[other + 2]!;
      }
      const n = Math.hypot(...sum) > 0 ? unit(sum) : [...own] as Vec;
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
    from = to;
  }
  mesh.normals = normals;
  return mesh;
}
