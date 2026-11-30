// A floor of a building placed in the city: its furnishing projected into the shell, with seats, beds, labels and
// walking surfaces in world metres. Live anchors read it; the cutaway draws its faces.
import { projectRobotBodies } from "./city-solids.ts";
import type { MeshFace, MeshSink, SeatedBody } from "./city-solids.ts";
import type { Point } from "./scene-camera.ts";
import type { Bounds4, LocalPassage, WalkFloor } from "./indoor-walk.ts";
import { isBuildingLayout } from "./interior-types.ts";
import type { Bed, CutawayPlace, Edge, FloorStairs, InteriorSeat, PlacedBed, Point3 } from "./interior-types.ts";
import { walkable } from "./floor-architecture.ts";
import { projectBeds } from "./city-beds.ts";
import { hasBodies, interiorMesh } from "./city-interiors.ts";
import { buildingFloor } from "./building-floor.ts";
import { projectWalkFloor } from "./indoor-walk.ts";

const coord = (p: Point, axis: number): number => p[axis] ?? 0;

export function placeBounds(p: { x: number; z: number; shell: { width: number; depth: number } }): Bounds4 {
  const { width, depth } = p.shell;
  return [p.x - width * 0.77, p.x + width * 0.77, p.z - depth * 0.77, p.z + depth * 0.77];
}

export function roomBounds(place: { x: number; z: number; shell: { width: number; depth: number };
  plan: { width: number; depth: number; rw: number; rd: number } }, room: { x: number; z: number }): Bounds4 {
  const sx = place.shell.width / (place.plan.width + .32), sz = place.shell.depth / (place.plan.depth + .32);
  const x = place.x + room.x * sx, z = place.z + room.z * sz;
  const w = place.plan.rw * sx * .74, d = place.plan.rd * sz * .76;
  return [x - w, x + w, z - d, z + d];
}

// A floor's furnishing in the building's own metres, whichever way it was drawn.
export interface WorldLabel { name: string; at: Point3; id?: string; key?: string; shortLabel?: string | false | undefined }
type WorldSeat = InteriorSeat & { room?: string };
interface LocalModel {
  mesh: MeshSink;
  seats: WorldSeat[];
  beds?: Bed[];
  labels: WorldLabel[];
  partitions: Edge[];
  stairs: FloorStairs | null;
  hallZ: number;
  aisle?: Bounds4 | null;
  passages: LocalPassage[];
  width: number;
  depth: number;
}

function localFloor(place: CutawayPlace, index: number, mesh: MeshSink | undefined): LocalModel {
  const plan = place.plan;
  if (!place.childSkin || !isBuildingLayout(plan)) return interiorMesh(place, index, true, mesh);
  const floor = buildingFloor(plan, index, { embedded: true, mesh });
  const labels: WorldLabel[] = floor.labels.map(({ room, at }) => ({
    name: room.title, id: room.groupId, key: room.key,
    shortLabel: room.delegation && !room.office && room.shortLabel, at,
  }));
  if (floor.plenary) labels.push({ name: "Plenary", at: floor.plenary });
  return { ...floor, labels, width: plan.width, depth: plan.depth };
}

export interface WorldFloor extends WalkFloor {
  id: string;
  ceiling: number;
  faces: MeshFace[];
  robotBodies?: SeatedBody[];
  partitions: Edge[];
  seats: (WorldSeat & { at: Point3 })[];
  beds: PlacedBed[];
  labels: WorldLabel[];
}
export type FullWorldFloor = WorldFloor & { robotBodies: SeatedBody[] };

export function floorInWorld(place: CutawayPlace, index: number): FullWorldFloor;
export function floorInWorld(place: CutawayPlace, index: number, mesh: MeshSink | undefined): WorldFloor;
export function floorInWorld(place: CutawayPlace, index: number, mesh?: MeshSink): WorldFloor {
  const { shell, x, z } = place,
    local = localFloor(place, index, mesh);
  const sx = shell.width / (local.width + 0.32),
    sz = shell.depth / (local.depth + 0.32);
  const story = shell.height / place.plan.floors.length,
    base = shell.base + index * story + 0.014;
  const sy = Math.min(Math.sqrt(sx * sz), story / 2.3);
  const project = (p: Point): Point3 => [x + coord(p, 0) * sx, base + coord(p, 1) * sy, z + coord(p, 2) * sz];
  const move = <T extends { at: Point }>(node: T): T & { at: Point3 } => ({ ...node, at: project(node.at) });
  return {
    id: place.id,
    ...projectWalkFloor(walkable(local), index, base, sy, project),
    ceiling: base + story - 0.05,
    faces: local.mesh.faces.map((f) => ({ ...f, points: f.points.map(project) })),
    ...(hasBodies(local.mesh) && { robotBodies: projectRobotBodies(local.mesh.robotBodies, project, sx, sy, sz) }),
    partitions: local.partitions.map(([a, b]): Edge => [project(a), project(b)]),
    seats: local.seats.map(seat => ({ ...move(seat), aisleX: x + seat.aisleX * sx })),
    beds: projectBeds(local.beds || [], project, sx, sy, sz),
    labels: local.labels.map(move),
  };
}
