import { buildingMesh, upperFloor } from "../../../shared/canvas2d/building-mesh.js";
import { appendFloorMesh, cityMesh } from "../../../shared/canvas2d/city-mesh.js";
import { moveWalls } from "../../../shared/canvas2d/floor-architecture.js";
import { isometric } from "@noopolis/model";

export function roomCorners(label, b) {
  const [x, y, z] = label.center;
  return corners(x, z, b.rw * 0.61, b.rd * 0.64, y - 0.58, y + 2);
}
function corners(x, z, rx, rz, bottom, top) {
  const points = [];
  for (const dx of [-rx, rx])
    for (const dz of [-rz, rz]) for (const y of [bottom, top]) points.push([x + dx, y, z + dz]);
  return points;
}
export function frameOf(points) {
  const extent = (i) => {
    let lo = Infinity,
      hi = -Infinity;
    for (const p of points) {
      lo = Math.min(lo, p[i]);
      hi = Math.max(hi, p[i]);
    }
    return [lo, hi];
  };
  const [l, r] = extent(0),
    [bottom, top] = extent(1),
    [back, front] = extent(2);
  return {
    points,
    bounds: [l, r, back, front],
    height: top - bottom,
    center: [(l + r) / 2, (top + bottom) / 2, (back + front) / 2],
  };
}

// Separate physical storeys only for presentation. All rooms keep the original group and member IDs.
export function summitScene(b, yaw, plan, narrow) {
  const mesh = cityMesh(),
    labels = [],
    seats = [],
    decks = [],
    levels = [],
    points = [];
  const c = Math.SQRT1_2,
    pitch = isometric.tilt;
  const span = (b.width + b.depth + 6) * c,
    rise = span * Math.sin(pitch) + 3;
  const stride = narrow ? 1 : Math.max(1, Math.ceil(Math.sqrt(b.floors.length)));
  let plenary;
  b.floors.forEach((rooms, index) => {
    const base = index * b.story + 0.57;
    const col = index % stride,
      row = Math.floor(index / stride);
    const ax = plan ? col * (b.width + 6) : (col + (narrow ? 0 : row * 0.26)) * span * 0.98;
    const ay = plan ? row * (b.depth + 8) : -(row * (narrow ? 1.11 : 1.06) + col * 0.31) * rise;
    const travel = (ay + index * b.story * Math.cos(pitch)) / Math.sin(pitch);
    const dx = plan ? ax : (ax - travel) * c,
      dz = plan ? ay : (ax + travel) * c;
    const move = ([x, y, z]) => [x + dx, y, z + dz];
    const part = index === 0 ? buildingMesh(b, 0, yaw, plan) : { mesh: cityMesh() };
    if (index > 0) Object.assign(part, upperFloor(part.mesh, b, index, yaw, plan));
    const first = mesh.vertices.length / 6,
      faceStart = mesh.faces.length;
    appendFloorMesh(mesh, part.mesh, move);
    levels.push({
      layer: { mesh, first, faceStart, end: mesh.vertices.length / 6, faceEnd: mesh.faces.length },
      walls: moveWalls(part.walls, move),
      stairs: part.stairs && { ...part.stairs, at: move(part.stairs.at) },
    });
    for (const l of part.labels)
      labels.push({ ...l, at: move(l.at), center: move([l.room.x, base + 0.58, l.room.z]) });
    for (const seat of part.seats) seats.push({ ...seat, at: move(seat.at) });
    const label = move([-b.width * 0.5 - 0.65, base + 0.2, (narrow ? -1 : 1) * (b.depth * 0.5 + 0.45)]);
    decks.push({ key: "@floor/" + index, index, label });
    if (part.plenary) plenary = move(part.plenary);
    points.push(
      ...corners(
        dx,
        dz + (index ? 0 : 1.5),
        b.width / 2 + (index ? 0.45 : 3.55),
        b.depth / 2 + (index ? 0.6 : 4.4),
        base - (index ? 0.24 : 1.4),
        base + 2.85,
      ),
    );
  });
  const frame = frameOf(points);
  return {
    mesh,
    labels,
    seats,
    layout: [plan, narrow, b.floors.length].join("/"),
    decks: b.floors.length > 1 ? decks : [],
    levels,
    plenary,
    frame,
    ...frame,
  };
}
