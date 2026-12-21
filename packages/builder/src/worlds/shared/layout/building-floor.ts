// One floor of a standalone building, furnished at local ground level: seats, labels, stairs, walls and
// passages for walking, and the solids that furnish it. The building view draws them; the live session reads them.
import { citySolids } from "./city-solids.ts";
import type { CitySolids, MeshSink } from "./city-solids.ts";
import { floorFacing, floorWalls, staircase } from "./floor-architecture.ts";
import { chair, furnishWorkstation, furnishRobot, plant } from "./city-interiors.ts";
import { deskSpec } from "./furniture.ts";
import type { BuildingLayout, BuildingRoom } from "./building-layout.ts";
import type { Bounds4, DrawnSeat, Edge, FloorStairs, FloorWalls, LocalPassage, Point3, Pose } from "./interior-types.ts";
import { councilTable, mindPod } from "./mind-furniture.ts";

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
export interface FloorOptions { yaw?: number; plan?: boolean; embedded?: boolean }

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
export function buildingFloor(b: BuildingLayout, index: number, options?: FloorOptions & { mesh?: undefined }): BuiltFloor<CitySolids>;
export function buildingFloor(b: BuildingLayout, index: number, options: FloorOptions & { mesh?: MeshSink | undefined }): BuiltFloor<MeshSink>;
export function buildingFloor(b: BuildingLayout, index: number,
  { yaw = 0, plan = false, embedded = false, mesh: local = citySolids() }: FloorOptions & { mesh?: MeshSink | undefined } = {}): BuiltFloor<MeshSink> {
  const { width: w, depth: d, rw, rd, hall, summit } = b;
  const seats: (DrawnSeat & { room: string })[] = [],
    labels: FloorLabel[] = [],
    partitions: Edge[] = [], passages: LocalPassage[] = [];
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
    if (r.chamber) passage.gather = councilTable(local, x, z, tint);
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
          mindPod(local, sx, sz, tint, p, heading);
        } else {
          // Keep the room grid's seat origin at `dz - 0.74` (exact to 1e-3 for indoor navigation) and bring the metric desk to it.
          const shift = r.cityArchitecture === "roman" || r.kind === "school" ? 0 : 0.74 - deskSpec(false, false).seatOffset;
          pose = furnishWorkstation(local, sx, dz - shift, r, p);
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
