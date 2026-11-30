// @ts-nocheck
import { cityMesh, projectRobotBodies } from "./city-mesh.ts";
import { floorFacing, floorWalls } from "./floor-architecture.ts";
import { projectBeds } from "./city-beds.ts";
import { interiorMesh } from "./city-interiors.ts";
import { buildingFloor } from "./building-mesh.ts";
import { projectWalkFloor } from "../layout/indoor-walk.ts";

export function placeBounds(p) {
  const { width, depth } = p.shell;
  return [p.x - width * 0.77, p.x + width * 0.77, p.z - depth * 0.77, p.z + depth * 0.77];
}

export function roomBounds(place, room) {
  const sx = place.shell.width / (place.plan.width + .32), sz = place.shell.depth / (place.plan.depth + .32);
  const x = place.x + room.x * sx, z = place.z + room.z * sz;
  const w = place.plan.rw * sx * .74, d = place.plan.rd * sz * .76;
  return [x - w, x + w, z - d, z + d];
}

export function cutawayAmount(place, camera, streetScale = 0) {
  if (!place || place.kind === "park") return 0;
  const width = Math.abs(camera.right[0]) * place.shell.width + Math.abs(camera.right[2]) * place.shell.depth;
  const span = camera.scale * width;
  const start = Math.max(streetScale * width, Math.min(105, camera.w * 0.24, camera.h * 0.27));
  const full = Math.max(start * 1.65, Math.min(235, camera.w * 0.53, camera.h * 0.6));
  const t = Math.max(0, Math.min(1, (span - start) / (full - start)));
  return t * t * (3 - 2 * t);
}

// Split a facade at an actual storey boundary. Each piece keeps its authored paint.
function splitAt(points, y) {
  if (points.every((p) => p[1] <= y)) return [points, []];
  if (points.every((p) => p[1] >= y)) return [[], points];
  const below = [],
    above = [];
  let a = points.at(-1);
  for (const b of points) {
    if ((a[1] < y && b[1] > y) || (a[1] > y && b[1] < y)) {
      const t = (y - a[1]) / (b[1] - a[1]);
      const cross = [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t];
      below.push(cross);
      above.push(cross);
    }
    if (b[1] <= y) below.push(b);
    if (b[1] >= y) above.push(b);
    a = b;
  }
  return [below, above];
}

function localFloor(place, index, mesh) {
  if (!place.childSkin) return interiorMesh(place, index, true, mesh);
  const plan = place.plan;
  const floor = buildingFloor(plan, index, { embedded: true, mesh });
  const labels = floor.labels.map(({ room, at }) => ({
    name: room.title, id: room.groupId, key: room.key,
    shortLabel: room.delegation && !room.office && room.shortLabel, at,
  }));
  if (floor.plenary) labels.push({ name: "Plenary", at: floor.plenary });
  return { ...floor, labels, width: plan.width, depth: plan.depth };
}

export function floorInWorld(place, index, mesh) {
  const { shell, x, z } = place,
    local = localFloor(place, index, mesh);
  const sx = shell.width / (local.width + 0.32),
    sz = shell.depth / (local.depth + 0.32);
  const story = shell.height / place.plan.floors.length,
    base = shell.base + index * story + 0.014;
  const sy = Math.min(Math.sqrt(sx * sz), story / 2.3);
  const project = ([dx, y, dz]) => [x + dx * sx, base + y * sy, z + dz * sz];
  const move = (node) => ({ ...node, at: project(node.at) });
  return {
    id: place.id,
    ...projectWalkFloor(local, index, base, sy, project),
    ceiling: base + story - 0.05,
    faces: local.mesh.faces.map((f) => ({ ...f, points: f.points.map(project) })),
    ...(local.mesh.robotBodies && { robotBodies: projectRobotBodies(local.mesh.robotBodies, project, sx, sy, sz) }),
    partitions: local.partitions.map((edge) => edge.map(project)),
    seats: local.seats.map(seat => ({ ...move(seat), aisleX: x + seat.aisleX * sx })),
    beds: projectBeds(local.beds || [], project, sx, sy, sz),
    labels: local.labels.map(move),
  };
}

function section(place, floor, owner, frontX, frontZ) {
  const { shell, x, z } = place,
    { base, ceiling } = floor;
  const open = cityMesh(),
    front = cityMesh(),
    roof = cityMesh();
  const halfW = shell.width / 2,
    halfD = shell.depth / 2,
    sill = base + 0.12 * floor.sy;
  const walls = floorWalls(x, z, shell.width, shell.depth, sill, ceiling, floor.partitions, frontX, frontZ);
  for (const face of owner.faces) {
    const [wall, above] = splitAt(face.points, ceiling);
    if (above.length >= 3) roof.surface(above, face.paint, place.id);
    if (wall.length < 3) continue;
    const near =
      (frontX && wall.every((p) => frontX * (p[0] - x) >= halfW - 0.16)) ||
      (frontZ && wall.every((p) => frontZ * (p[2] - z) >= halfD - 0.16));
    if (near) {
      const [lower, upper] = splitAt(wall, sill);
      if (lower.length >= 3) open.surface(lower, face.paint, place.id);
      if (upper.length >= 3) front.surface(upper, face.paint, place.id);
    } else open.surface(wall, face.paint, place.id);
  }
  for (const f of floor.faces) open.surface(f.points, f.paint, f.owner, f.figure);
  open.robotBodies.push(...floor.robotBodies);
  return {
    mesh: open,
    front,
    roof,
    ...walls,
    stairs: floor.stairs,
    id: place.id,
    first: shell.first,
    end: shell.end,
    inside: floor,
  };
}

export function cutawayBuilder(street) {
  let building, sides;
  const floors = new Map(),
    models = new Map();
  return (place, index, amount, yaw, plan = false) => {
    if (!place || amount <= 0) return null;
    const { frontX, frontZ } = floorFacing(yaw, plan);
    const key = frontX + "/" + frontZ;
    if (building !== place) {
      floors.clear();
      models.clear();
      building = place;
    }
    if (sides !== key) {
      models.clear();
      sides = key;
    }
    if (!floors.has(index)) floors.set(index, floorInWorld(place, index));
    if (!models.has(index))
      models.set(index, section(place, floors.get(index), street.owners.get(place.id), frontX, frontZ));
    const model = models.get(index);
    // First remove the ceiling, then let the near facades give way to their outline.
    const roofAlpha = Math.max(0, 1 - amount / 0.5),
      frontAlpha = Math.min(1, 2 * (1 - amount));
    return {
      ...model,
      amount,
      outlineOpacity: 1 - frontAlpha,
      layers: [
        { mesh: model.mesh, alpha: 1, floor: index },
        { mesh: model.front, alpha: frontAlpha },
        { mesh: model.roof, alpha: roofAlpha },
      ],
    };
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
