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

// Each vertex's place: vertices within 1e-4 of each other share one. Rounded coordinates pack into one number while
// they fit (within 6.5 units of the origin, as every body does); a place beyond that falls back to a string key.
function placesOf(v: Float32Array | number[], count: number): { place: Int32Array; places: number } {
  const place = new Int32Array(count), ids = new Map<number | string, number>();
  for (let i = 0; i < count; i++) {
    const x = Math.round(v[i * 6]! * 1e4), y = Math.round(v[i * 6 + 1]! * 1e4), z = Math.round(v[i * 6 + 2]! * 1e4);
    const key = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 65536
      ? ((x + 65536) * 131072 + y + 65536) * 131072 + z + 65536 : x + "," + y + "," + z;
    let id = ids.get(key);
    if (id === undefined) ids.set(key, id = ids.size);
    place[i] = id;
  }
  return { place, places: ids.size };
}

/** Gives a finished look model smooth normals and per-vertex light; returns the same model. */
export function smoothLookMesh(mesh: CityMesh): CityMesh {
  const v = mesh.vertices, count = v.length / 6, triangles = count / 3;
  // Area-weighted face normals (a sliver adds little to its neighbours') and their unit lengths.
  const weighted = new Float64Array(triangles * 3), units = new Float64Array(triangles * 3);
  for (let t = 0; t < triangles; t++) {
    const a = t * 18, ux = v[a + 6]! - v[a]!, uy = v[a + 7]! - v[a + 1]!, uz = v[a + 8]! - v[a + 2]!;
    const wx = v[a + 12]! - v[a]!, wy = v[a + 13]! - v[a + 1]!, wz = v[a + 14]! - v[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
    weighted.set([nx, ny, nz], t * 3);
    units.set([nx / l, ny / l, nz / l], t * 3);
  }
  // The triangles meeting at each place, in triangle order, as one list cut by place.
  const { place, places } = placesOf(v, count), start = new Int32Array(places + 1);
  for (let i = 0; i < count; i++) start[place[i]! + 1]!++;
  for (let p = 0; p < places; p++) start[p + 1]! += start[p]!;
  const fill = start.slice(0, places), around = new Int32Array(count);
  for (let i = 0; i < count; i++) around[fill[place[i]!]!++] = Math.floor(i / 3);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = Math.floor(i / 3), ox = units[t * 3]!, oy = units[t * 3 + 1]!, oz = units[t * 3 + 2]!;
    let sx = 0, sy = 0, sz = 0;
    for (let at = start[place[i]!]!, end = start[place[i]! + 1]!; at < end; at++) {
      const other = around[at]! * 3;
      if (units[other]! * ox + units[other + 1]! * oy + units[other + 2]! * oz < creaseCos) continue;
      sx += weighted[other]!; sy += weighted[other + 1]!; sz += weighted[other + 2]!;
    }
    const own: Vec = [ox, oy, oz], n = Math.hypot(sx, sy, sz) > 0 ? unit([sx, sy, sz]) : own;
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
