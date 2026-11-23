import { cityMesh } from "./city-mesh.js";
import { interiorMesh } from "./city-interiors.js";

export function placeBounds(p) {
  const { width, depth } = p.shell;
  return [p.x - width * 0.77, p.x + width * 0.77, p.z - depth * 0.77, p.z + depth * 0.77];
}

export function cutawayAmount(place, camera) {
  if (!place) return 0;
  const span =
    camera.scale * (Math.abs(camera.right[0]) * place.shell.width + Math.abs(camera.right[2]) * place.shell.depth);
  const start = Math.min(105, camera.w * 0.24),
    full = Math.min(235, camera.w * 0.53);
  const t = Math.max(0, Math.min(1, (span - start) / (full - start)));
  return t * t * (3 - 2 * t);
}

// Keep the part of each facade polygon below the sloping cut.
function clip(points, distance) {
  const result = [];
  let a = points.at(-1),
    da = distance(a);
  for (const b of points) {
    const db = distance(b);
    if (da > 0 !== db > 0) {
      const t = da / (da - db);
      result.push(a.map((v, i) => v + (b[i] - v) * t));
    }
    if (db <= 0) result.push(b);
    a = b;
    da = db;
  }
  return result;
}

export function cutawayBuilder(street) {
  let cachedFloor, cachedAngle, cachedAmount, overlay;
  function floorInWorld(place, index) {
    const { shell, x, z } = place;
    const local = interiorMesh(place, index, true);
    const sx = shell.width / (local.width + 0.32),
      sz = shell.depth / (local.depth + 0.32);
    const story = shell.height / place.plan.floors.length,
      base = shell.base + index * story + 0.014;
    const sy = Math.min(Math.sqrt(sx * sz), story / 2.3);
    const project = ([dx, y, dz]) => [x + dx * sx, base + y * sy, z + dz * sz];
    const faces = local.mesh.faces.map((f) => ({ ...f, points: f.points.map(project) }));
    const move = (n) => ({ ...n, at: project(n.at) });
    return {
      id: place.id,
      index,
      faces,
      base,
      story,
      sy,
      seats: local.seats.map(move),
      labels: local.labels.map(move),
    };
  }
  return (place, index, amount, yaw) => {
    if (!place || amount <= 0) return null;
    if (cachedFloor?.id !== place.id || cachedFloor.index !== index) {
      cachedFloor = floorInWorld(place, index);
      overlay = null;
    }
    if (overlay && cachedAmount === amount && cachedAngle === yaw) return overlay;
    const { shell } = place,
      floor = cachedFloor;
    const m = cityMesh(),
      owner = street.owners.get(place.id);
    const sx = Math.sin(yaw),
      sz = Math.cos(yaw),
      extent = Math.abs(sx) * shell.width + Math.abs(sz) * shell.depth;
    const top = owner.max[1] + 0.05,
      rise = Math.min(floor.story * 0.78, floor.sy * 2.2);
    const distance = ([x, y, z]) => {
      const near = ((x - place.x) * sx + (z - place.z) * sz) / extent;
      const sill = floor.base + 0.035 + rise * (0.5 - near);
      return y - (top + (sill - top) * amount);
    };
    for (const face of owner.faces) {
      const points = clip(face.points, distance);
      if (points.length >= 3) m.surface(points, face.paint, place.id);
    }
    for (const face of floor.faces) m.surface(face.points, face.paint, face.owner);
    cachedAngle = yaw;
    cachedAmount = amount;
    overlay = { id: place.id, mesh: m, first: shell.first, end: shell.end, inside: floor, amount };
    return overlay;
  };
}

// Pivoting on a new landmark must leave its current screen position unchanged.
export function pivotOn(camera, state, point) {
  const at = camera.project(point);
  state.orbitPan = { x: at.x - camera.w / 2, y: at.y - camera.h / 2 };
  state.cityAnchor = point;
}

export function zoomAt(state, next, camera, at) {
  const p = at || { x: camera.w / 2, y: camera.h / 2 };
  const ratio = next / state.zoom;
  state.orbitPan.x += (p.x - camera.w / 2 - state.orbitPan.x) * (1 - ratio);
  state.orbitPan.y += (p.y - camera.h / 2 - state.orbitPan.y) * (1 - ratio);
  state.zoom = next;
}
