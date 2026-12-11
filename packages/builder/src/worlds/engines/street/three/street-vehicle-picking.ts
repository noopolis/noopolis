import type { Point, SceneCamera } from "../../../shared/layout/index.ts";
import { cutAt, type Sightline, trafficPoint } from "../../../shared/layout/index.ts";
import { cityMesh, type CityMesh, type MeshFace } from "../../../shared/three/index.ts";
import type { SeatedRider, Overlay, TrafficItem } from "../../../shared/three/index.ts";

// A moving body the picker can hit: a person, or a vehicle with its driver and service.
export interface StreetActor extends TrafficItem {
  id?: string | undefined;
  vehicleId?: string | undefined;
  service?: unknown;
  driver?: unknown;
  mode?: string | undefined;
  body?: unknown;
  riders?: readonly SeatedRider[] | undefined;
}
type Vec3 = [number, number, number];
// A group of 32 faces: its vertex range, face range and bounding box.
interface FaceBlock { first: number; last: number; start: number; end: number; at: Vec3; half: Vec3 }

const blocks = new WeakMap<CityMesh, FaceBlock[]>();
let riderHitMesh: CityMesh | undefined;

// Bounding prism covering both the distant seated robot and the detailed seated helmet and torso.
function seatedRiderMesh(): CityMesh {
  if (!riderHitMesh) {
    const sink = cityMesh();
    sink.box(.02, 0, 0, .42, 1.14, .50, "#000000");
    sink.radius = 1.25;
    riderHitMesh = sink;
  }
  return riderHitMesh;
}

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

function covers(mesh: CityMesh, camera: SceneCamera, x: number, y: number, depth: number, first: number, end: number, sightline?: Sightline, hidden?: ReadonlySet<string> | null): boolean {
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
      if (vertex >= first && vertex < end && !(f.figure !== undefined && hidden?.has(f.figure))) {
        const hit = streetFaceDepth(f, camera, x, y);
        if (hit >= depth && (!sightline || !cutAt(sightline, camera, x, y, hit))) return true;
      }
      vertex += (f.points.length - 2) * 3;
    }
  }
  return false;
}

export function streetOccludes(mesh: CityMesh, camera: SceneCamera, x: number, y: number, depth: number, overlay?: Overlay | null, sightline?: Sightline): boolean {
  if (!overlay) return covers(mesh, camera, x, y, depth, 0, Infinity, sightline);
  if (!overlay.replaceAll) {
    const holes: (readonly [number, number])[] = [];
    if ((overlay.end ?? Infinity) > (overlay.first ?? 0)) holes.push([overlay.first ?? 0, overlay.end ?? Infinity]);
    if (overlay.ghostSpans?.length) holes.push(...overlay.ghostSpans);
    holes.sort((a, b) => a[0] - b[0]);
    let at = 0;
    for (const [from, to] of holes) {
      if (from > at && covers(mesh, camera, x, y, depth, at, from, sightline)) return true;
      at = Math.max(at, to);
    }
    if (at < Infinity && covers(mesh, camera, x, y, depth, at, Infinity, sightline)) return true;
  }
  return overlay.layers.some(layer => layer.alpha >= .5 &&
    covers(layer.mesh, camera, x, y, depth, layer.first ?? 0, layer.end ?? Infinity, layer.scenery ? sightline : undefined, layer.hidden ?? overlay.hidden));
}

export function streetActorAt(mesh: CityMesh, camera: SceneCamera, x: number, y: number, overlay: Overlay | null | undefined, traffic: readonly StreetActor[], vehiclesOnly = false, sightline?: Sightline): StreetActor | null {
  let hit: StreetActor | undefined, depth = -Infinity;
  let riderHit: StreetActor | undefined, riderOwner: StreetActor | undefined, riderDepth = -Infinity;
  const riderMesh = !vehiclesOnly ? seatedRiderMesh() : undefined;
  for (const item of traffic) {
    const p = camera.project(item.at), radius = (item.mesh.radius ?? NaN) * item.scale;
    if (Math.abs(x - p.x) <= radius * camera.scale && Math.abs(y - p.y) <= radius * camera.scale && p.depth + radius >= depth) {
      for (const face of item.mesh.faces) {
        const z = streetFaceDepth(face, camera, x, y, item);
        if (z > depth) { hit = item; depth = z; }
      }
    }
    if (!riderMesh || item.alpha === 0 || !item.riders?.length) continue;
    for (const rider of item.riders) {
      const rp = camera.project(rider.at), rRadius = (riderMesh.radius ?? NaN) * rider.scale;
      if (Math.abs(x - rp.x) > rRadius * camera.scale || Math.abs(y - rp.y) > rRadius * camera.scale || rp.depth + rRadius < riderDepth) continue;
      const turn = rider.heading === undefined ? item.turn : [Math.cos(rider.heading), Math.sin(rider.heading)];
      const candidate: StreetActor = { id: rider.id, mesh: riderMesh, at: rider.at, scale: rider.scale, turn, step: 0, ink: rider.ink, body: rider };
      for (const face of riderMesh.faces) {
        const z = streetFaceDepth(face, camera, x, y, candidate);
        if (z > riderDepth) { riderHit = candidate; riderOwner = item; riderDepth = z; }
      }
    }
  }
  if (riderHit && (!hit || hit === riderOwner || riderDepth >= depth)) {
    return streetOccludes(mesh, camera, x, y, riderDepth, overlay, sightline) ? null : riderHit;
  }
  const vehicle = hit?.vehicleId && (hit.service || (hit.driver && (hit.mode === "drive" || hit.mode === "cart" || hit.mode === "cycle")));
  if (!vehicle && (vehiclesOnly || !hit?.body)) return null;
  return streetOccludes(mesh, camera, x, y, depth, overlay, sightline) ? null : hit ?? null;
}

export function streetVehicleAt(mesh: CityMesh, camera: SceneCamera, x: number, y: number, overlay: Overlay | null | undefined, traffic: readonly StreetActor[], sightline?: Sightline): StreetActor | null {
  return streetActorAt(mesh, camera, x, y, overlay, traffic, true, sightline);
}
