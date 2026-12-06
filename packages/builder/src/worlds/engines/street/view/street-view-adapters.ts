// Where the street view meets shared types that are looser or stricter than the fields it reads: a pose as the
// live layer reports it, a vehicle as the finder indexes it, the open floor as the labels take it and a room's plan.
import type { Point, SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { sceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { FullWorldFloor } from "../../../shared/layout/city-floors.ts";
import type { LabelInside } from "../../../shared/view/city-labels.ts";
import type { TrafficPose } from "../../../shared/three/traffic-models.ts";
import type { Bounds4 } from "../../../shared/layout/indoor-walk.ts";
import { roomBounds } from "../../../shared/layout/city-floors.ts";
import { levelHeightAt } from "../../../shared/layout/vertical-links.ts";
import type { TrackedVehicle } from "../layout/street-place-index.ts";
import type { StreetBuilding, StreetPlan } from "../layout/street-scene.ts";
import type { StreetActor } from "../three/street-vehicle-picking.ts";
import type { ActorPose, StreetUi } from "./street-view-types.ts";
import type { NavRoom } from "../../../shared/layout/street-site-navigation.ts";

// An element the pane must have, or the world cannot mount.
export const required = <T extends Element>(found: T | null | undefined, what: string): T => {
  if (!found) throw new Error("The street world has no " + what);
  return found;
};

const isInside = (value: unknown): value is { id: string; floor: number } =>
  typeof value === "object" && value !== null && "id" in value && typeof value.id === "string" && "floor" in value && typeof value.floor === "number";

// The fields of a pose the view reads, from any of the shapes the live layer tracks.
interface PoseSource {
  at?: readonly number[] | undefined;
  offstage?: unknown;
  scale?: unknown;
  interiorScale?: unknown;
  posture?: unknown;
  inside?: unknown;
}

export function actorPose(pose: PoseSource | null | undefined): ActorPose | undefined {
  if (!pose) return undefined;
  const { at, offstage, scale, interiorScale, posture, inside } = pose;
  return {
    ...(at && { at }),
    ...(typeof offstage === "boolean" && { offstage }),
    ...(typeof scale === "number" && { scale }),
    ...(typeof interiorScale === "number" && { interiorScale }),
    ...(typeof posture === "string" && { posture }),
    ...(isInside(inside) && { inside }),
  };
}

// The vehicles of the live frame that carry a travel mode and a place, which the finder can list.
export function trackedVehicles(fleet: ReadonlyMap<string, TrafficPose>): ReadonlyMap<string, TrackedVehicle> {
  const tracked = (pose: TrafficPose): pose is TrafficPose & TrackedVehicle => typeof pose.mode === "string" && Array.isArray(pose.at);
  return new Map([...fleet].filter((entry): entry is [string, TrafficPose & TrackedVehicle] => tracked(entry[1])));
}

// The id a picked body answers to: its vehicle, or its own.
export function actorId(actor: StreetActor | null): string | undefined {
  if (!actor) return undefined;
  return actor.vehicleId || ("id" in actor && typeof actor.id === "string" ? actor.id : undefined);
}

// The open floor as the labels read it: a room name without a short form has none, not `false`.
export function labelInside(floor: FullWorldFloor | null): LabelInside | null {
  return floor && { id: floor.id, index: floor.index, seats: floor.seats, beds: floor.beds,
    labels: floor.labels.map(label => ({ ...label, shortLabel: label.shortLabel || undefined, key: label.key ?? "" })) };
}

// A nested building's plan names its width and depth and the size of a room; a plain one does not.
type RoomPlan = StreetPlan & { width: number; depth: number; rw: number; rd: number };
const hasRoomPlan = (plan: StreetPlan): plan is RoomPlan =>
  "width" in plan && typeof plan.width === "number" && "depth" in plan && typeof plan.depth === "number" &&
  "rw" in plan && typeof plan.rw === "number" && "rd" in plan && typeof plan.rd === "number";

// A room of a nested plan sits at a place in its building.
const isPlaced = (room: NavRoom): room is NavRoom & { x: number; z: number } =>
  "x" in room && typeof room.x === "number" && "z" in room && typeof room.z === "number";

// The ground a room takes in its building, or undefined when the building has no room plan.
export function roomFocus(target: StreetBuilding, room: NavRoom): Bounds4 | undefined {
  return hasRoomPlan(target.plan) && isPlaced(room) ? roomBounds({ x: target.x, z: target.z, shell: target.shell, plan: target.plan }, room) : undefined;
}

// A camera framing the floor of an open building: its box above and below the floor's height.
export function floorCamera(target: StreetBuilding, level: number, bounds: Bounds4, height: number, state: StreetUi, w: number, h: number,
  anchor: Point | null | undefined): SceneCamera {
  const { shell, frame: placeFrame } = target;
  const y = placeFrame?.customLevels
    ? levelHeightAt(placeFrame.levels, level, placeFrame.ceilings)
    : shell.base + shell.height / target.plan.floors.length * (level + .38);
  const [l, r, near, far] = bounds;
  const pivot = anchor || [(l + r) / 2, y, (near + far) / 2];
  const frame: Point[] = [];
  for (const xx of [l, r]) for (const zz of [near, far])
    for (const yy of [y - 1.2, y + 1.2]) frame.push([xx, yy, zz]);
  return sceneCamera(bounds, height, state, w, h, state.cityPlan, pivot, frame);
}
