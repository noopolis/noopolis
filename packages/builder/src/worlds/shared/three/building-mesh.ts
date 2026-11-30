import { mountEntranceName } from "./city-signs.ts";
import { appendFloorMesh, cityMesh } from "./city-mesh.ts";
import { floorFacing, floorWalls, moveWalls, staircase } from "./floor-architecture.ts";
import { chair, furnishWorkstation, furnishRobot, plant } from "./city-interiors.ts";
import type { BuildingLayout, BuildingRoom } from "../layout/building-layout.ts";
import type { Point } from "../layout/scene-camera.ts";
import type { CityMesh, MeshSink } from "./city-mesh.ts";
import type { Bounds4, DrawnSeat, Edge, FloorStairs, FloorWalls, LocalPassage, Point3, Pose } from "./interior-types.ts";
import { councilTable, headRadii, mindPod, robotHead } from "./robot-head-mesh.ts";

const colors = ["#6e9a96", "#b88160", "#8394ae", "#ac9666", "#9b8293", "#779680", "#ab8071", "#728e9f"];
const rooms = ["#b9cbbf", "#ddc6a4", "#bfccd2", "#ddd2a9", "#cfc1c9", "#c5ccad", "#e0c3ad", "#b8c9ce"];
const teamColors: Record<string, string> = { green: "#74987a", gold: "#b69a64", coral: "#bc8169", blue: "#7793a5" };
const roomSurface = .18;
const tone = (list: readonly string[], i: number): string => list[i % list.length] ?? "";

// A room's name tag, in the building's own metres.
export interface FloorLabel { room: BuildingRoom; at: Point3; color: string }
export interface BuiltFloor<M> {
  mesh: M;
  seats: (DrawnSeat & { room: string })[];
  labels: FloorLabel[];
  plenary: Point3 | null;
  stairs: FloorStairs | null;
  partitions: Edge[];
  walls: FloorWalls;
  hallZ: number;
  passages: LocalPassage[];
  aisle: Bounds4 | null;
}
interface FloorOptions { yaw?: number; plan?: boolean; embedded?: boolean }


function site(m: MeshSink, b: BuildingLayout): void {
  const { width: w, depth: d, summit } = b;
  const x = w / 2,
    z = d / 2;
  m.box(0, -0.8, 1.5, w + 6.7, 0.66, d + 8.4, "#776f63");
  m.box(0, -0.17, 1.5, w + 6.8, 0.24, d + 8.5, "#c9c6ad");
  m.ground(0, z + 4.35, w + 6.8, 2.7, 0.082, "#7c8985");
  m.box(0, 0.08, z + 2.96, w + 6.78, 0.16, 0.22, "#e3d9bf");
  for (let i = -x - 2.8; i < x + 2.8; i += 2.1) m.ground(i, z + 1.98, 0.033, 1.7, 0.081, "#a6a998");
  for (let i = -x - 2.1; i < x + 1.9; i += 4.4) m.ground(i, z + 4.36, 1.6, 0.075, 0.089, "#d6cfaf");
  const garden = (px: number, pz: number): void => {
    m.box(px, 0.08, pz, 1.65, 0.27, 1.65, "#d6c7a9");
    m.ground(px, pz, 1.47, 1.47, 0.36, "#899f79");
    m.box(px, 0.36, pz, 0.22, 1.2, 0.24, "#977a5f");
    m.crown(px, 1.02, pz, 1.13, 2.02, "#7ea184");
  };
  for (const px of [-x - 1.65, x + 1.65]) for (const pz of [-z * 0.72, z + 0.83]) garden(px, pz);
  for (const px of [-x * 0.63, x * 0.63]) {
    m.box(px, 0.12, z + 1.8, 1.66, 0.41, 0.42, "#75877c");
    m.box(px, 0.5, z + 1.8, 2.12, 0.15, 0.58, "#ac815c");
  }
  for (let i = 0; i < 3; i++)
    m.box(0, 0.08, z + 0.49 + i * 0.36, Math.min(w * 0.54, 5.8), 0.44 - i * 0.13, 0.52, "#e4d6b8");
  m.box(0, 0.08, 0, w + 0.63, 0.5, d + 0.61, summit ? "#bca380" : "#8d9b8e");
}

function facade(m: MeshSink, b: BuildingLayout, level: number): void {
  const { width: w, depth: d, story: h, summit } = b,
    y = 0.57 + level * h;
  const wall = summit ? "#d7c3a0" : "#a6b9ae",
    frame = summit ? "#e8d7b6" : "#d3d8c9";
  m.box(0, y, 0, w, h - 0.12, d, wall);
  for (const side of [-1, 1])
    for (const east of [false, true]) {
      const span = east ? d : w,
        normal = (east ? w : d) * 0.5;
      const panel = (t: number, v: number, out: number, wide: number, high: number, thick: number, col: string): void => {
        const pos = side * (normal + out);
        m.box(east ? pos : t, y + v, east ? t : pos, east ? thick : wide, high, east ? wide : thick, col);
      };
      const count = Math.max(3, Math.round(span / 2.25)),
        bay = span / count;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) * bay - span / 2;
        const entry = level === 0 && !east && side === 1 && Math.abs(t) < 2.45;
        panel(t, entry ? 0.07 : 0.59, 0.034, bay - 0.21, entry ? 2.6 : 1.94, 0.085, "#587778");
        panel(
          t,
          entry ? 0.18 : 0.74,
          0.085,
          bay - 0.39,
          entry ? 2.32 : 1.57,
          0.055,
          i % 3 === 1 ? "#87a7a3" : "#91b2ad",
        );
        panel(t + bay * 0.22, 0.66, 0.124, 0.075, 1.88, 0.06, frame);
        if (summit) panel(t - bay * 0.44, 0.16, 0.15, 0.15, 2.8, 0.23, "#e5d5b8");
      }
    }
  m.box(0, y + h - 0.41, 0, w + 0.19, 0.25, d + 0.19, frame);
  m.box(0, y + h - 0.16, 0, w + 0.34, 0.16, d + 0.34, summit ? "#9b896d" : "#748d87");
}

function plenary(m: MeshSink, b: BuildingLayout): Bounds4 {
  const { width: w, hall } = b;
  m.ground(0, 0, w - 0.45, hall - 0.35, 0.145, "#d1b89a");
  const rx = Math.min(w * 0.32, 5.6),
    rz = 1.05;
  m.oval(0, 0.16, 0, rx + 1.75, 2.57, "#8aafa4", 36);
  m.oval(0, 0.17, 0, rx + 1.53, 2.43, "#c2d0b8", 36);
  for (const side of [-1, 1]) m.box(side * rx * 0.53, 0.2, 0, 0.58, 0.78, 1.17, "#947c5f");
  m.oval(0, 0.98, 0, rx, rz, "#846c53", 36);
  m.oval(0, 1.075, 0, rx, rz, "#d2ad78", 36);
  m.oval(0, 1.084, 0, rx * 0.7, rz * 0.38, "#85a294", 28);
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * rx * 0.47,
        z = side * 1.46;
      m.box(x, 0.2, z, 0.38, 0.45, 0.36, "#8a7964");
      m.box(x, 0.65, z, 0.72, 0.15, 0.65, "#587974");
      m.box(x, 0.76, z + side * 0.25, 0.72, 0.46, 0.12, "#698c83");
      m.box(x, 1.09, side * 0.77, 0.44, 0.035, 0.24, "#eee2bd");
      m.box(x + 0.32, 1.09, side * 0.68, 0.12, 0.12, 0.12, "#51635e");
    }
  if (w > 16) {
    const x = w / 2 - 2.65;
    m.box(x, 0.16, 0, 2.95, 0.18, 3.8, "#b19a77");
    m.box(x, 0.34, 0, 0.68, 0.91, 0.81, "#795f4c");
    m.box(x, 1.21, 0, 0.98, 0.13, 0.96, "#c3a277");
    m.box(x - 0.11, 1.34, 0, 0.18, 0.25, 0.12, "#566963");
    for (const side of [-1, 1]) plant(m, x + 0.72, side * 1.28, 0.34, 0.86);
  }
  // Walkers can circulate between the furniture and the four edges of the hall.
  return [-w / 2 + .55, w / 2 - .55, -hall / 2 + .55, hall / 2 - .55];
}

function perimeter(local: MeshSink, { width: w, depth: d, summit }: BuildingLayout, yaw: number, plan: boolean): void {
  const { frontX, frontZ } = floorFacing(yaw, plan);
  for (const side of [-1, 1])
    for (const east of [false, true]) {
      const span = east ? d : w,
        edge = (east ? w : d) / 2;
      const back = !plan && side !== (east ? frontX : frontZ),
        high = back ? (summit ? 2.45 : 2.1) : 0.27;
      local.box(
        east ? side * edge : 0,
        0.15,
        east ? 0 : side * edge,
        east ? 0.17 : span,
        high,
        east ? span : 0.17,
        "#e3d7bb",
      );
      if (!back) continue;
      const edgeAt = side * edge;
      local.box(
        east ? edgeAt : 0,
        high + 0.11,
        east ? 0 : edgeAt,
        east ? 0.27 : span + 0.21,
        0.13,
        east ? span + 0.21 : 0.27,
        "#ad9d83",
      );
      const count = Math.max(2, Math.round(span / 2.7));
      for (let i = 0; i < count; i++) {
        const t = ((i + 0.5) * span) / count - span / 2,
          normal = side * (edge - 0.099);
        local.box(
          east ? normal : t,
          0.72,
          east ? t : normal,
          east ? 0.04 : span / count - 0.34,
          high - 1.02,
          east ? span / count - 0.34 : 0.04,
          "#a5c0b6",
        );
      }
    }
}

// Both views furnish the same floor at local ground level. The city supplies its own outside walls.
export function buildingFloor(b: BuildingLayout, index: number, options?: FloorOptions & { mesh?: undefined }): BuiltFloor<CityMesh>;
export function buildingFloor(b: BuildingLayout, index: number, options: FloorOptions & { mesh?: MeshSink | undefined }): BuiltFloor<MeshSink>;
export function buildingFloor(b: BuildingLayout, index: number,
  { yaw = 0, plan = false, embedded = false, mesh: local = cityMesh() }: FloorOptions & { mesh?: MeshSink | undefined } = {}): BuiltFloor<MeshSink> {
  const { width: w, depth: d, rw, rd, hall, summit } = b;
  const seats: (DrawnSeat & { room: string })[] = [],
    labels: FloorLabel[] = [],
    partitions: Edge[] = [], passages: LocalPassage[] = [];
  // The council table and the mind pods name a built mesh, but also answer for the anchors-only sink,
  // which skips every polygon and still reports where visitors gather.
  const full = local as CityMesh;
  local.tag(b.root.id);
  local.box(0, -0.02, 0, w + 0.3, 0.16, d + 0.3, summit ? "#b4a488" : "#9cafa3");
  local.ground(0, 0, w, d, 0.142, summit ? "#e6d9bc" : "#d5d5bc");
  const plenaryAt: Point3 | null = summit && index === 0 ? [0, 1.13, 0] : null;
  const aisle = plenaryAt ? plenary(local, b) : null;
  if (!plenaryAt) {
    local.ground(0, 0, w - 0.1, hall - 0.13, 0.15, "#c5af8d");
    for (let i = -w / 2 + 0.45; i < w / 2; i += 1.1) local.ground(i, 0, 0.036, hall - 0.24, 0.155, "#b6a386");
  }
  if (!embedded && !b.mind) perimeter(local, b, yaw, plan);
  for (const [i, r] of (b.floors[index] ?? []).entries()) {
    const tint = tone(colors, i),
      { x, z, side } = r;
    const owner = embedded ? b.root.id : r.key;
    local.tag(owner);
    local.ground(x, z, rw - 0.21, rd - 0.19, roomSurface, tone(rooms, i));
    const door = (side * hall) / 2;
    const passage: LocalPassage = { door: [x, 0, door], bounds: [x - rw / 2, x + rw / 2, z - rd / 2, z + rd / 2] };
    passages.push(passage);
    for (const sign of [-1, 1]) {
      const mid = x + sign * (rw / 4 + 0.34),
        span = rw / 2 - 0.7;
      local.box(mid, 0.18, door, span, 0.48, 0.15, "#ecdfc2");
      partitions.push([
        [mid - span / 2, 0.66, door],
        [mid + span / 2, 0.66, door],
      ]);
    }
    local.box(x + rw / 2 - 0.12, 0.18, z, 0.15, 0.74, rd - 0.16, "#e8ddc2");
    const sideX = x + rw / 2 - 0.12;
    if (sideX < w / 2 - 0.2)
      partitions.push([
        [sideX, 0.92, z - (rd - 0.16) / 2],
        [sideX, 0.92, z + (rd - 0.16) / 2],
      ]);
    local.box(x - rw * 0.28, 0.68, door, 1.28, 0.13, 0.16, tint);
    if (r.delegation) {
      local.oval(x, 0.19, z, rw * 0.33, rd * 0.33, tint, 18);
      local.box(x, 0.2, z, 0.45, 0.69, 0.42, "#8b7963");
      local.oval(x, 0.91, z, 1.23, 0.73, "#d2b184", 20);
      local.box(x, 0.925, z + 0.12, 0.47, 0.055, 0.28, "#f4e6c5");
      const outer = z + side * (rd / 2 - 0.3);
      local.box(x - rw * 0.29, 0.19, outer, 0.1, 1.9, 0.1, "#9d8664");
      local.box(x - rw * 0.29 + 0.29, 1.45, outer, 0.57, 0.54, 0.06, tint);
    }
    // A mind's council chamber: visitors gather in a ring around its round table.
    if (r.chamber) passage.gather = councilTable(full, x, z, tint);
    r.people.forEach((p, k) => {
      local.tag(p.id);
      let sx: number, sz: number, aisleX: number, heading: number | undefined;
      let pose: Pose = { seated: true };
      if (r.delegation) {
        const a = ((k % 4) / 4) * Math.PI * 2 + (r.people.length === 1 ? 0 : Math.PI / 4);
        sx = x + Math.sin(a) * (k >= 4 ? 2.06 : 1.4);
        sz = z - Math.cos(a) * (k >= 4 ? 1.87 : 1.17);
        aisleX = x + (Math.sign(sx - x) || 1) * rw * .35;
        heading = Math.atan2(z - sz, x - sx);
        chair(local, sx, sz, tint, heading);
      } else {
        const cols = Math.min(4, Math.max(2, Math.ceil(r.people.length / 2)));
        const pitch = Math.min(1.85, (rw - 0.32) / cols);
        sx = x + ((k % cols) - (cols - 1) / 2) * pitch;
        aisleX = sx + (Math.sign(x - sx) || 1) * pitch / 2;
        const dz = z + (Math.floor(k / cols) - 0.5) * 2.44 + 0.3;
        if (b.mind) {
          // Compartments hold one pod per occupant, facing the hall and the face beyond it.
          heading = Math.PI / 2;
          sz = z - side * 0.2;
          mindPod(full, sx, sz, tint, p, heading);
        } else {
          pose = furnishWorkstation(local, sx, dz, r, p);
          sz = dz - 0.74;
        }
      }
      const seat: DrawnSeat = { p, x: sx, z: sz, aisleX, at: [sx, 0, sz], ...pose };
      furnishRobot(local, seat, heading, roomSurface);
      seats.push({ ...seat, room: r.key });
    });
    local.tag(owner);
    if (!b.mind) plant(local, x + rw / 2 - 0.54, z + side * (rd / 2 - 0.61), 0.17, 0.84);
    labels.push({ room: r, at: [x, 0.4, door + side * 0.51], color: teamColors[r.color] || tint });
  }
  local.tag(b.root.id);
  const stairs = staircase(local, b.root.id, -w / 2 + 1.35, 0.16, 0, index, b.floors.length);
  const { frontX, frontZ } = floorFacing(yaw, plan);
  const walls = floorWalls(0, 0, w, d, 0.42, summit ? 2.6 : 2.25, partitions, frontX, frontZ);
  return { mesh: local, seats, labels, plenary: plenaryAt, stairs, partitions, walls, hallZ: 0, passages, aisle };
}

export function upperFloor(m: CityMesh, b: BuildingLayout, index: number, yaw: number, plan: boolean) {
  const floor = buildingFloor(b, index, { yaw, plan });
  const y = 0.57 + index * b.story;
  const raise = (p: Point): Point3 => [p[0] ?? 0, y + (p[1] ?? 0), p[2] ?? 0];
  const move = <T extends { at: Point }>(node: T): T & { at: Point3 } => ({ ...node, at: raise(node.at) });
  appendFloorMesh(m, floor.mesh, raise);
  return {
    seats: floor.seats.map(move),
    labels: floor.labels.map(move),
    plenary: floor.plenary && raise(floor.plenary),
    stairs: floor.stairs && move(floor.stairs),
    walls: moveWalls(floor.walls, raise),
  };
}

export function buildingMesh(b: BuildingLayout, floor: number, yaw: number, plan = false) {
  const mesh = cityMesh();
  mesh.tag(b.root.id);
  if (b.mind) robotHead(mesh, b);
  else {
    site(mesh, b);
    mountEntranceName(mesh, b);
  }
  let coverFirst = 0,
    coverFace = 0;
  for (let i = 0; i < floor; i++) {
    coverFirst = mesh.vertices.length / 6;
    coverFace = mesh.faces.length;
    facade(mesh, b, i);
  }
  const upper = upperFloor(mesh, b, floor, yaw, plan);
  return {
    mesh,
    coverFirst,
    coverFace,
    ...upper,
    floor,
    height: 0.57 + floor * b.story + (b.mind ? 6 : 2.35),
    bounds: b.mind ? mindBounds(b) : [-b.width / 2 - 3.4, b.width / 2 + 3.4, -b.depth / 2 - 2.7, b.depth / 2 + 5.72],
  };
}

function mindBounds(b: BuildingLayout): number[] {
  const [a, c] = headRadii(b);
  // Framing reaches below the cut so the face, neck and shoulders stay in view.
  return [-a - 2.6, a + 2.6, -c - 1.5, c + 9.5];
}
