import type { Point, SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { trafficPoint } from "../../../shared/layout/traffic-render.ts";
import type { CityMesh, MeshFace } from "../../../shared/three/city-mesh.ts";
import type { Overlay, TrafficItem } from "../../../shared/three/scene-input.ts";

// A moving body the picker can hit: a person, or a vehicle with its driver and service.
export interface StreetActor extends TrafficItem {
  vehicleId?: string | undefined;
  service?: unknown;
  driver?: unknown;
  mode?: string | undefined;
  body?: unknown;
}
type Vec3 = [number, number, number];
// A group of 32 faces: its vertex range, face range and bounding box.
interface FaceBlock { first: number; last: number; start: number; end: number; at: Vec3; half: Vec3 }

const blocks = new WeakMap<CityMesh, FaceBlock[]>();

// A ray only visits nearby groups of triangles. Each group keeps the original
// vertex ranges so removing a roof in the renderer removes it here as well.
function blocksOf(mesh: CityMesh): FaceBlock[] {
  const known = blocks.get(mesh);
  if (known) return known;
  const groups: FaceBlock[] = [];
  let vertex = 0;
  for (let start = 0; start < mesh.faces.length; start += 32) {
    const end = Math.min(mesh.faces.length, start + 32), first = vertex;
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = start; i < end; i++) {
      const pts = mesh.faces[i]!.points;
      for (const p of pts) for (const k of [0, 1, 2] as const) { lo[k] = Math.min(lo[k], p[k]!); hi[k] = Math.max(hi[k], p[k]!); }
      vertex += (pts.length - 2) * 3;
    }
    groups.push({ first, last: vertex, start, end, at: lo.map((v, k) => (v + hi[k]!) / 2) as Vec3,
      half: lo.map((v, k) => (hi[k]! - v) / 2) as Vec3 });
  }
  blocks.set(mesh, groups);
  return groups;
}

export function streetFaceDepth(face: MeshFace, camera: Pick<SceneCamera, "project">, x: number, y: number, instance?: TrafficItem): number {
  let hit = -Infinity;
  const at = (p: Point) => camera.project(instance ? trafficPoint(p, instance) : p);
  const a = at(face.points[0]!);
  let b = at(face.points[1]!);
  for (let i = 2; i < face.points.length; i++) {
    const c = at(face.points[i]!);
    const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(det) > .00001) {
      const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / det;
      const v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / det;
      if (u >= 0 && v >= 0 && u + v <= 1) hit = Math.max(hit, a.depth * u + b.depth * v + c.depth * (1 - u - v));
    }
    b = c;
  }
  return hit;
}

function covers(mesh: CityMesh, camera: SceneCamera, x: number, y: number, depth: number, first: number, end: number, hidden?: ReadonlySet<string> | null): boolean {
  const span = (axis: readonly number[], half: Vec3): number => Math.abs(axis[0]!) * half[0] + Math.abs(axis[1]!) * half[1] + Math.abs(axis[2]!) * half[2];
  for (const b of blocksOf(mesh)) {
    if (b.last <= first || b.first >= end) continue;
    const p = camera.project(b.at);
    if (p.depth + span(camera.front, b.half) < depth ||
        Math.abs(x - p.x) > camera.scale * span(camera.right, b.half) ||
        Math.abs(y - p.y) > camera.scale * span(camera.down, b.half)) continue;
    let vertex = b.first;
    for (let i = b.start; i < b.end; i++) {
      const f = mesh.faces[i]!;
      if (vertex >= first && vertex < end && !(f.figure !== undefined && hidden?.has(f.figure)) && streetFaceDepth(f, camera, x, y) >= depth) return true;
      vertex += (f.points.length - 2) * 3;
    }
  }
  return false;
}

export function streetOccludes(mesh: CityMesh, camera: SceneCamera, x: number, y: number, depth: number, overlay?: Overlay | null): boolean {
  if (!overlay) return covers(mesh, camera, x, y, depth, 0, Infinity);
  if (!overlay.replaceAll && (covers(mesh, camera, x, y, depth, 0, overlay.first ?? 0) ||
      covers(mesh, camera, x, y, depth, overlay.end ?? Infinity, Infinity))) return true;
  return overlay.layers.some(layer => layer.alpha >= .5 &&
    covers(layer.mesh, camera, x, y, depth, layer.first ?? 0, layer.end ?? Infinity, layer.hidden ?? overlay.hidden));
}

export function streetActorAt(mesh: CityMesh, camera: SceneCamera, x: number, y: number, overlay: Overlay | null | undefined, traffic: readonly StreetActor[], vehiclesOnly = false): StreetActor | null {
  let hit: StreetActor | undefined, depth = -Infinity;
  for (const item of traffic) {
    const p = camera.project(item.at), radius = (item.mesh.radius ?? NaN) * item.scale;
    if (Math.abs(x - p.x) > radius * camera.scale || Math.abs(y - p.y) > radius * camera.scale || p.depth + radius < depth) continue;
    for (const face of item.mesh.faces) {
      const z = streetFaceDepth(face, camera, x, y, item);
      if (z > depth) { hit = item; depth = z; }
    }
  }
  const vehicle = hit?.vehicleId && (hit.service || (hit.driver && (hit.mode === "drive" || hit.mode === "cart")));
  if (!vehicle && (vehiclesOnly || !hit?.body)) return null;
  return streetOccludes(mesh, camera, x, y, depth, overlay) ? null : hit ?? null;
}

export function streetVehicleAt(mesh: CityMesh, camera: SceneCamera, x: number, y: number, overlay: Overlay | null | undefined, traffic: readonly StreetActor[]): StreetActor | null {
  return streetActorAt(mesh, camera, x, y, overlay, traffic, true);
}
