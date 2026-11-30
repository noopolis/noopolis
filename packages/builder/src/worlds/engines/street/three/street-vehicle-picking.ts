// @ts-nocheck
import { trafficPoint } from "../../../shared/layout/traffic-render.ts";

const blocks = new WeakMap();

// A ray only visits nearby groups of triangles. Each group keeps the original
// vertex ranges so removing a roof in the renderer removes it here as well.
function blocksOf(mesh) {
  if (blocks.has(mesh)) return blocks.get(mesh);
  const groups = [];
  let vertex = 0;
  for (let start = 0; start < mesh.faces.length; start += 32) {
    const end = Math.min(mesh.faces.length, start + 32), first = vertex;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = start; i < end; i++) {
      const pts = mesh.faces[i].points;
      for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
      vertex += (pts.length - 2) * 3;
    }
    groups.push({ first, last: vertex, start, end, at: lo.map((v, k) => (v + hi[k]) / 2),
      half: lo.map((v, k) => (hi[k] - v) / 2) });
  }
  blocks.set(mesh, groups);
  return groups;
}

export function streetFaceDepth(face, camera, x, y, instance) {
  let hit = -Infinity;
  const at = p => camera.project(instance ? trafficPoint(p, instance) : p);
  const a = at(face.points[0]);
  let b = at(face.points[1]);
  for (let i = 2; i < face.points.length; i++) {
    const c = at(face.points[i]);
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

function covers(mesh, camera, x, y, depth, first, end, hidden) {
  const span = (axis, half) => Math.abs(axis[0]) * half[0] + Math.abs(axis[1]) * half[1] + Math.abs(axis[2]) * half[2];
  for (const b of blocksOf(mesh)) {
    if (b.last <= first || b.first >= end) continue;
    const p = camera.project(b.at);
    if (p.depth + span(camera.front, b.half) < depth ||
        Math.abs(x - p.x) > camera.scale * span(camera.right, b.half) ||
        Math.abs(y - p.y) > camera.scale * span(camera.down, b.half)) continue;
    let vertex = b.first;
    for (let i = b.start; i < b.end; i++) {
      const f = mesh.faces[i];
      if (vertex >= first && vertex < end && !hidden?.has(f.figure) && streetFaceDepth(f, camera, x, y) >= depth) return true;
      vertex += (f.points.length - 2) * 3;
    }
  }
  return false;
}

export function streetOccludes(mesh, camera, x, y, depth, overlay) {
  if (!overlay) return covers(mesh, camera, x, y, depth, 0, Infinity);
  if (!overlay.replaceAll && (covers(mesh, camera, x, y, depth, 0, overlay.first) ||
      covers(mesh, camera, x, y, depth, overlay.end, Infinity))) return true;
  return overlay.layers.some(layer => layer.alpha >= .5 &&
    covers(layer.mesh, camera, x, y, depth, layer.first ?? 0, layer.end ?? Infinity, layer.hidden ?? overlay.hidden));
}

export function streetActorAt(mesh, camera, x, y, overlay, traffic, vehiclesOnly = false) {
  let hit, depth = -Infinity;
  for (const item of traffic) {
    const p = camera.project(item.at), radius = item.mesh.radius * item.scale;
    if (Math.abs(x - p.x) > radius * camera.scale || Math.abs(y - p.y) > radius * camera.scale || p.depth + radius < depth) continue;
    for (const face of item.mesh.faces) {
      const z = streetFaceDepth(face, camera, x, y, item);
      if (z > depth) { hit = item; depth = z; }
    }
  }
  const vehicle = hit?.vehicleId && (hit.service || (hit.driver && (hit.mode === "drive" || hit.mode === "cart")));
  if (!vehicle && (vehiclesOnly || !hit?.body)) return null;
  return streetOccludes(mesh, camera, x, y, depth, overlay) ? null : hit;
}

export function streetVehicleAt(mesh, camera, x, y, overlay, traffic) {
  return streetActorAt(mesh, camera, x, y, overlay, traffic, true);
}
