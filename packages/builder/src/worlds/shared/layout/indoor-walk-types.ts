// Shared types for indoor floor passages, stairs, lift legs and pedestrian routes.
import type { Point3, Pose4 } from "../../core/index.ts";
import type { HomePlace } from "./home-place.ts";
import type { PlaceFrame } from "./place-frame.ts";
import type { WalkLift } from "./vertical-links.ts";
import type { StairStep } from "./stair-steps.ts";

export type Bounds4 = [number, number, number, number];
export type { Pose4 };
// A door out of a room, the room's floor area, the spot where guests gather (x, z and a depth), and how far in from
// the door the clear strip runs that a seat's aisle meets (by default 15% of the room's depth).
// Where one guest stands or sits in a room (venue-kit.ts lays them out), and the way they face. A seated guest's `at`
// is the body's foot point on the seat, so the body sits on it.
export interface GuestPlace { unit?: number; at: Point3; heading: number; seated?: true | undefined }
// A room's guest places, in the same metres, come first when guests are shown in.
// `room` is the room's index in its floor's plan: a floor may list its passages in another order (the street door's
// room last), so a plan room is found by it (`passageOf`), never by its place in the list.
export interface LocalPassage {
  door: Point3; bounds: Bounds4; gather?: [number, number, number] | undefined; apron?: number | undefined;
  homePlaces?: readonly HomePlace[] | undefined; guests?: readonly GuestPlace[] | undefined; room?: number | undefined; staffOnly?: boolean | undefined;
}
// `path`: a stairwell's climb from `foot` to the floor above (stairwell.ts), y from this floor's walk level.
export interface LocalStairs { at: Point3; foot: Point3; top: Point3; path?: readonly StairStep[] | undefined }
export interface LocalFloor {
  hallZ: number;
  aisle?: Bounds4 | undefined;
  passages: LocalPassage[];
  stairs?: LocalStairs | undefined;
  lifts?: WalkLift[] | undefined;
}
export interface WalkPassage {
  via?: WalkPassage; balconies?: HomePlace[]; door: Point3; bounds: Bounds4; gather?: [number, number, number]; apron?: number;
  homePlaces?: readonly HomePlace[] | undefined; guests?: readonly GuestPlace[]; room?: number; staffOnly?: boolean;
}
export interface StairAisle { left: number; right: number; z: number }
export interface WalkFloor {
  index: number;
  base: number;
  sy: number;
  stairAisle: StairAisle | undefined;
  hallZ: number;
  aisle: Bounds4 | undefined;
  passages: WalkPassage[];
  stairs: LocalStairs | undefined;
  lifts?: WalkLift[] | undefined;
  // A floor laid out in its building's plan frame rather than in the world.
  frame?: PlaceFrame | undefined;
}
export interface SeatSpot { at: Point3; aisleX?: number | undefined }
export interface SeatedFloor extends WalkFloor { seats: SeatSpot[] }

export interface WalkPoint {
  at: Point3;
  approach?: Point3 | undefined;
  inside?: { id?: string | undefined; floor?: number | undefined } | null | undefined;
  aisleX?: number | undefined;
  guestPath?: Point3[] | undefined;
}
// `riser`: on a flight, the height of its risers, so a walk between two such nodes goes up tread by tread.
export interface WalkNode { at: Point3; floor: number; scale: number; surface: string; facadeOpening?: Point3; opening?: Point3; riser?: number }
export interface WalkLeg {
  a: WalkNode;
  b: WalkNode;
  span: number;
  heading: number;
  start: number;
  rideSeconds?: number | undefined;
  capacity?: number | undefined;
  liftId?: string | undefined;
  liftStops?: readonly { floor: number; at: Point3; rideSeconds: number }[] | undefined;
}
export interface WalkPose {
  at: Point3;
  mode: "walk";
  heading: number;
  stride: number;
  scale: number;
  surface?: string | undefined;
  inside: { id: string; floor: number };
}
export interface IndoorRoute {
  (progress: number, streetScale?: number): WalkPose;
  legs: WalkLeg[];
  observed(at: Pose4, streetScale?: number, insideTrip?: boolean): WalkPose | undefined;
}
export type IndoorRouter = (from?: WalkPoint, to?: WalkPoint) => IndoorRoute;
