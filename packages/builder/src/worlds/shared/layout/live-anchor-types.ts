// The street scene and the anchors the live locators read and give back. Street scene objects are built
// by untyped code elsewhere, so only the fields the locators use are named here.
import type { Person } from "@noopolis/model";
import type { RollingChair } from "./chair-types.ts";
import type { RestTag } from "./home-place.ts";
import type { IndoorRouter, Pose4, WalkFloor, WalkPassage, WalkPoint, WalkPose } from "./indoor-walk.ts";
import type { StreetEdge } from "./street-paths-graph.ts";
import type { OutsideSpot, RoomSpot, VisitorArea, VisitorCity } from "./visitor-spaces.ts";
import type { CutawayPlace, PlacedBed, Point3 } from "./interior-types.ts";
import { headingToWorld, toWorld } from "./place-frame.ts";
import type { PlaceFrame } from "./place-frame.ts";

// A standing place in a park: a gravel tip and the walk to it.
export interface ParkSpot { at: Point3; parkPath: StreetEdge[] }
// A free standing place for a guest, and the places a room, a park or a plaza keeps for visitors.
export interface PlazaSpot { at: Point3; outside: true }
export type GuestSpot = RoomSpot | OutsideSpot | ParkSpot | PlazaSpot;
export type StandingSpot = OutsideSpot | PlazaSpot;
export const isStanding = (spot: GuestSpot): spot is StandingSpot => "outside" in spot;
export const guestPathOf = (spot: GuestSpot): Point3[] | undefined => "guestPath" in spot ? spot.guestPath : undefined;
// The way a guest at a venue's place faces and sits, turned into the world where its floor has a plan frame.
export function guestPose(spot: GuestSpot, frame: PlaceFrame | undefined): { heading: number; posture?: "seated" } | undefined {
  if (!("heading" in spot) || spot.heading === undefined) return undefined;
  return { heading: frame ? headingToWorld(frame, spot.heading) : spot.heading, ...("sits" in spot && spot.sits && { posture: "seated" as const }) };
}
// Where one serving a guest at a table stands and the walk there, its end turned into the world where its floor has a
// plan frame (the walk stays in the plan, as a guest's own does).
export function serveOf(spot: GuestSpot, frame: PlaceFrame | undefined, inside: { id: string; floor: number }): { serve: WalkPoint } | undefined {
  const path = "servePath" in spot ? spot.servePath : undefined, end = path?.at(-1);
  return path && end && { serve: { at: frame ? toWorld(frame, end) : end, inside, guestPath: path } };
}
export type GuestArea = VisitorArea<GuestSpot>;
export type GuestSpots = (area: GuestArea, id: string) => GuestSpot | undefined;

// A drawn floor with the places its guests can stand.
export type GuestFloor<F extends WalkFloor> = F & { guestArea(passage: WalkPassage): GuestArea };

// A walk along the stairs and halls of a building; a deck shift presents it shifted.
export interface IndoorFoot {
  (progress: number, streetScale?: number): WalkPose;
  legs?: readonly { span: number }[] | undefined;
  observed(at: Pose4, streetScale?: number, insideTrip?: boolean): WalkPose | undefined;
}

export interface Placed extends WalkPoint {
  offstage?: undefined;
  siteId?: string;
  door?: Point3 | undefined;
  mode?: string;
  heading?: number;
  household?: string;
  inside?: { id: string; floor: number };
  indoor?: IndoorRouter | ((from?: WalkPoint, to?: WalkPoint) => IndoorFoot);
  interiorScale?: number;
  /** At a table, where one serving this guest stands and the walk there. */
  serve?: WalkPoint | undefined;
  parkPath?: StreetEdge[];
  seated?: boolean;
  // A guest seated at a venue's table, bar or desk sits there as a walker (`seated` is a furnished seat).
  posture?: "seated" | undefined;
  outside?: boolean;
  // An office seat's rolling chair, floor surface and desk/seat measures, turned into the world.
  chair?: RollingChair | undefined;
  rest?: RestTag | undefined;
  floorY?: number | undefined;
}
// `pending`: not placed yet, since the guest places it needs are still worked out; ask again on a later frame.
export interface Offstage { offstage: true; at?: Point3; siteId?: string; door?: undefined; pending?: true }
// Where a key puts an agent: a spot with its door and walk, or nowhere on stage.
export type Anchor = Placed | Offstage;

// A person's row in a floor plan, whichever way the plan was drawn.
export interface PlanRoomShape { type?: string | undefined; people: readonly Person[]; staffOnly?: boolean | undefined }
export interface LocatedRoom extends PlanRoomShape { floor: number; key: string }

// A building of the street scene, with the fields the locators add to a cutaway place.
export type LocatedBuilding = CutawayPlace & {
  unitSites: readonly unknown[];
  entrance: Point3;
  // Parks only: the standing place, the gravel branches' tips and the side the gate faces.
  stay?: Point3;
  rest?: Point3[];
  serviceStops?: { stand: Point3; staff: Point3 };
  side?: number;
};
export interface LocatedSite { id: string; kind: string; floor: number; members: readonly Person[]; building: LocatedBuilding }
export interface StreetCity extends VisitorCity {
  memberships: ReadonlyMap<string, readonly LocatedSite[]>;
  places: ReadonlyMap<string, LocatedSite>;
  streetPaths: VisitorCity["streetPaths"] & {
    ports: ReadonlyMap<string, { walk: Point3 }>;
    gate?: Point3 | undefined;
  };
}
export interface ResolvedSite { site?: LocatedSite | undefined; room?: LocatedRoom | undefined; district?: { id: string } | null | undefined }
export type ResolveSite = (key: string, room?: string) => ResolvedSite;

export interface PlacedBedSite extends PlacedBed { inside: { id: string; floor: number } }
export type Located = (key: string | undefined, agentId: string) => Anchor;
