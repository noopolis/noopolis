// The carved stones of the Colosseum for near eyes, from colosseum-carvings-data.ts: read once, and drawn with the light
// of each corner's own direction, so that a round leaf or a beast's back looks round.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { CARVINGS } from "./colosseum-carvings-data.ts";
import type { Point3 } from "./street-path-types.ts";

export type Carving = keyof typeof CARVINGS;
interface Stone { readonly corners: readonly Point3[]; readonly normals: readonly Point3[]; readonly triangles: readonly (readonly [number, number, number])[] }
const stones = new Map<Carving, Stone>();

function stoneOf(name: Carving): Stone {
  const hit = stones.get(name);
  if (hit) return hit;
  const bytes = (text: string): DataView => new DataView(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer), c = bytes(CARVINGS[name].corners), t = bytes(CARVINGS[name].triangles);
  const corners = Array.from({ length: c.byteLength / 6 }, (_, i): Point3 => [c.getInt16(i * 6, true) / 4096, c.getInt16(i * 6 + 2, true) / 4096, c.getInt16(i * 6 + 4, true) / 4096]);
  const triangles = Array.from({ length: t.byteLength / 6 }, (_, i) => [t.getUint16(i * 6, true), t.getUint16(i * 6 + 2, true), t.getUint16(i * 6 + 4, true)] as const);
  const normals = corners.map((): [number, number, number] => [0, 0, 0]);
  for (const [i, j, k] of triangles) {
    const a = corners[i]!, b = corners[j]!, d = corners[k]!, p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, q = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    for (const corner of [i, j, k]) n.forEach((x, axis) => { normals[corner]![axis]! += x; });
  }
  const made: Stone = { corners, triangles, normals: normals.map(([x, y, z]): Point3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }) };
  stones.set(name, made);
  return made;
}

/** Draws a stone with its foot at `at`, in world units, looking along `[fx, fz]`, `size` times its own size. */
export function drawCarving(m: CitySolids, name: Carving, [x, y, z]: Point3, [fx, fz]: readonly [number, number], size: number, paint: Material): void {
  const { corners, normals, triangles } = stoneOf(name), s = size / CITY_UNIT;
  const put = corners.map(([u, v, h]): Point3 => [x + (fx * u - fz * v) * s, y + h * s, z + (fz * u + fx * v) * s]);
  const light = normals.map(([u, v, h]) => { const side = facing([fx * u - fz * v, fz * u + fx * v]); return side + (h > 0 ? 1 - side : side - .5) * h; });
  for (const [i, j, k] of triangles) m.face([put[i]!, put[j]!, put[k]!], paint, 1, [light[i]!, light[j]!, light[k]!]);
}
