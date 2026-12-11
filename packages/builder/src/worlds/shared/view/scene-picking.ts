// Picking in the street and building scenes: the owner of the nearest visible triangle under a canvas
// pixel, by its interpolated depth, through the same axis camera the renderer draws with.
import { cutAt, type Point, type SceneCamera, type Sightline } from "../layout/index.ts";

export interface OwnedFace { points: Point[]; owner: string | null; figure?: string | undefined }
export interface Owner { min: Point; max: Point; faces: OwnedFace[] }
export interface PickMesh { owners: Map<string, Owner> }
export interface PickLayer { scenery?: boolean | undefined; mesh: PickMesh; alpha: number; hidden?: ReadonlySet<string> | null | undefined }
export interface PickOverlay {
  id?: string | null | undefined;
  ghostIds?: ReadonlySet<string> | undefined;
  layers: readonly PickLayer[];
  hidden?: ReadonlySet<string> | null | undefined;
}

export function placeAt(mesh: PickMesh, camera: SceneCamera, x: number, y: number, overlay?: PickOverlay | null, sightline?: Sightline): string | null {
  let best = -Infinity, owner: string | null = null;
  const sources: { mesh: PickMesh; scenery?: boolean | undefined; hidden?: ReadonlySet<string> | null | undefined }[] =
    [{ mesh, scenery: true }, ...(overlay?.layers.filter((layer) => layer.alpha >= 0.5) ?? [])];
  for (const { mesh: source, scenery, hidden = overlay?.hidden } of sources)
    for (const [id, item] of source.owners) {
      if (source === mesh && (id === overlay?.id || overlay?.ghostIds?.has(id))) continue;
      const corners = [];
      for (const xx of [item.min[0] ?? 0, item.max[0] ?? 0])
        for (const yy of [item.min[1] ?? 0, item.max[1] ?? 0])
          for (const zz of [item.min[2] ?? 0, item.max[2] ?? 0]) corners.push(camera.project([xx, yy, zz]));
      if (corners.every((p) => p.x < x) || corners.every((p) => p.x > x) || corners.every((p) => p.y < y) || corners.every((p) => p.y > y))
        continue;
      for (const face of item.faces) {
        if (face.figure && hidden?.has(face.figure)) continue;
        const points = face.points.map(camera.project), a = points[0];
        if (!a) continue;
        for (let i = 1; i + 1 < points.length; i++) {
          const b = points[i], c = points[i + 1];
          if (!b || !c) continue;
          const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
          if (Math.abs(det) < 0.001) continue;
          const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / det, v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = a.depth * u + b.depth * v + c.depth * (1 - u - v);
          if (z > best && (!scenery || !sightline || !cutAt(sightline, camera, x, y, z))) {
            best = z;
            owner = face.owner;
          }
        }
      }
    }
  return owner;
}
