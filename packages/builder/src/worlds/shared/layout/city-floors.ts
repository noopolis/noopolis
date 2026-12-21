// A floor of a building placed in the city: its furnishing projected into the shell, with seats, beds, labels and
// walking surfaces in world metres. Live anchors read it; the cutaway draws its faces.
import { projectRobotBodies } from "./city-solids.ts";
import type { MeshFace, MeshSink, PlacedFixture, SeatedBody } from "./city-solids.ts";
import type { Point } from "./scene-camera.ts";
import type { Bounds4, LocalPassage, WalkFloor } from "./indoor-walk.ts";
import { isBuildingLayout } from "./interior-types.ts";
import type { Bed, CutawayPlace, Edge, FloorStairs, InteriorSeat, PlacedBed, Point3 } from "./interior-types.ts";
import { walkable } from "./floor-architecture.ts";
import { projectBeds } from "./city-beds.ts";
import { scaleRest } from "./home-place.ts";
import { hasBodies, interiorMesh } from "./city-interiors.ts";
import { buildingFloor } from "./building-floor.ts";
import { projectWalkFloor } from "./indoor-walk.ts";
import { footprintFloor, footprintFloorInSteps, isFramed } from "./footprint-floor.ts";
import { finishSteps, inOneStep, type WorkSteps } from "../../core/index.ts";
import { frameBox, headingToWorld, toWorld } from "./place-frame.ts";
import type { PlaceFrame } from "./place-frame.ts";

const coord = (p: Point, axis: number): number => p[axis] ?? 0;

export function placeBounds(p: { x: number; z: number; shell: { width: number; depth: number }; frame?: PlaceFrame | undefined }): Bounds4 {
  if (p.frame) {
    // A footprint at an angle frames the box it stands in, with the same margin.
    const [l, r, n, f] = frameBox(p.frame), x = (l + r) / 2, z = (n + f) / 2, w = (r - l) * .77, d = (f - n) * .77;
    return [x - w, x + w, z - d, z + d];
  }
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
  frame?: PlaceFrame | undefined;
  ceiling: number;
  faces: MeshFace[];
  robotBodies?: SeatedBody[];
  partitions: Edge[];
  seats: (WorldSeat & { at: Point3 })[];
  beds: PlacedBed[];
  labels: WorldLabel[];
  // The interior kit's fixtures, where people use them (interior-kit.ts `fixtureContact`).
  fixtures?: PlacedFixture[];
}
export type FullWorldFloor = WorldFloor & { robotBodies: SeatedBody[] };

// The same floor in steps: a footprint's room a step, any other at once. Unless `lit`, home rooms skip their baked light.
export function floorInPlanInSteps(place: CutawayPlace, index: number, mesh: MeshSink | undefined, lit = true): WorkSteps<WorldFloor> {
  return isFramed(place) ? footprintFloorInSteps(place, index, mesh, lit) : inOneStep(() => floorInPlan(place, index, mesh));
}

// A floor in its building's plan: the world itself for a grid building, the footprint's frame for one at an angle.
// Walking, seating and guest places are worked out here.
export function floorInPlan(place: CutawayPlace, index: number): FullWorldFloor;
export function floorInPlan(place: CutawayPlace, index: number, mesh: MeshSink | undefined): WorldFloor;
export function floorInPlan(place: CutawayPlace, index: number, mesh?: MeshSink): WorldFloor {
  if (isFramed(place)) return footprintFloor(place, index, mesh);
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
    seats: local.seats.map(seat => ({ ...move(seat), aisleX: x + seat.aisleX * sx,
      ...(seat.rest && { rest: scaleRest(seat.rest, sy) }),
      ...(seat.chair && { chair: { ...seat.chair, at: project(seat.chair.at),
        scale: [seat.chair.scale[0] * sx, seat.chair.scale[1] * sy, seat.chair.scale[2] * sz] as const,
        out: seat.chair.out * Math.sqrt(sx * sz), cushion: seat.chair.cushion * sy,
        travel: [seat.chair.travel[0] * sy, seat.chair.travel[1] * sy] as const, back: seat.chair.back * Math.sqrt(sx * sz),
        ...(seat.chair.height !== undefined && { height: seat.chair.height * sy }) } }) })),
    beds: projectBeds(local.beds || [], project, sx, sy, sz),
    labels: local.labels.map(move),
    ...(hasBodies(local.mesh) && local.mesh.fixtures.length && {
      fixtures: local.mesh.fixtures.map((f) => ({ ...f, at: project(f.at),
        scale: f.scale.map((n, i) => n * (i === 0 ? sx : i === 2 ? sz : sy)) })) }),
  };
}

// A plan floor turned into the world for drawing: its faces, robots, walls, seats, beds, labels and stairs. Its
// walk fields stay in the plan, which `frame` places.
function* turned(floor: WorldFloor, frame: PlaceFrame): WorkSteps<WorldFloor> {
  const at = (p: readonly number[]): Point3 => toWorld(frame, p);
  const posed = <T extends { at: Point; heading: number }>(item: T): T & { at: Point3 } =>
    ({ ...item, at: at(item.at), heading: headingToWorld(frame, item.heading) });
  const faces: MeshFace[] = [];
  for (const face of floor.faces) {
    faces.push({ ...face, points: face.points.map(at) });
    if (faces.length % 256 === 0) yield;
  }
  return {
    ...floor,
    faces,
    ...(floor.robotBodies && { robotBodies: floor.robotBodies.map(posed) }),
    partitions: floor.partitions.map(([a, b]): Edge => [at(a), at(b)]),
    seats: floor.seats.map((seat) => ({ ...seat, at: at(seat.at), ...(seat.chair && { chair: posed(seat.chair) }) })),
    beds: floor.beds.map(posed),
    labels: floor.labels.map((label) => ({ ...label, at: at(label.at) })),
    ...(floor.fixtures && { fixtures: floor.fixtures.map(posed) }),
    stairs: floor.stairs && { ...floor.stairs, at: at(floor.stairs.at), foot: at(floor.stairs.foot), top: at(floor.stairs.top),
      ...(floor.stairs.path && { path: floor.stairs.path.map((step) => ({ ...step, at: at(step.at) })) }) },
  };
}

// The same floor in steps, a room a step: a view opens a big floor (a hall of eighty studios) over a few frames.
export function* floorInWorldInSteps(place: CutawayPlace, index: number): WorkSteps<FullWorldFloor> {
  const floor = yield* floorInPlanInSteps(place, index, undefined), world = floor.frame ? yield* turned(floor, floor.frame) : floor;
  return { ...world, robotBodies: world.robotBodies ?? [] };
}

/** A floor's faces in the world without a home room's baked light, for what reads only where they stand (the solids a
 *  street camera's sight runs into): the bake is most of a big floor's cost. */
export function floorFacesInWorld(place: CutawayPlace, index: number): readonly MeshFace[] {
  const { faces, frame } = finishSteps(floorInPlanInSteps(place, index, undefined, false));
  return frame ? faces.map((face) => ({ ...face, points: face.points.map((p) => toWorld(frame, p)) })) : faces;
}

export function floorInWorld(place: CutawayPlace, index: number): FullWorldFloor;
export function floorInWorld(place: CutawayPlace, index: number, mesh: MeshSink | undefined): WorldFloor;
export function floorInWorld(place: CutawayPlace, index: number, mesh?: MeshSink): WorldFloor {
  const floor = floorInPlan(place, index, mesh);
  return floor.frame ? finishSteps(turned(floor, floor.frame)) : floor;
}
