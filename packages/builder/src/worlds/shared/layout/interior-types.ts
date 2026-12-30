// The shapes the interior builders produce and read. Street scene objects (places, districts, sites) are
// untyped where they are made, so only the fields these files use are named here.
import type { Person } from "@noopolis/model";
import type { Steps } from "../../core/index.ts";
import type { BuildingLayout } from "./building-layout.ts";
import type { RollingChair } from "./chair-types.ts";
import type { RestTag } from "./home-place.ts";
import type { Bounds4, LocalPassage, LocalStairs } from "./indoor-walk.ts";
import type { PlaceFrame } from "./place-frame.ts";
import type { Point3 } from "./street-turns.ts";

export type { Bounds4, LocalPassage, Point3 };

export interface FloorStairs extends LocalStairs { index: number }
export interface Contour { exterior: boolean; corners: Point3[] }
export interface FloorWalls { perimeter: Point3[]; contours: Contour[] }
export type Edge = [Point3, Point3];

// What a furnished workstation tells the robot standing at it.
export interface Pose { seated?: boolean; station?: string; seatTop?: number; seatOffset?: number | undefined; rest?: RestTag | undefined }

// A seat before and after its robot is furnished. The head anchor `at` is set when the robot is drawn.
export interface InteriorSeat {
  p: Person;
  x: number;
  z: number;
  aisleX: number;
  at: Point3;
  seated?: boolean;
  seatTop?: number;
  station?: string | undefined;
  // What the person does here (writing, editing), shown under their name while they sit at it.
  doing?: string | undefined;
  child?: boolean | undefined;
  // The way the robot faces, where not toward the door side (+z).
  heading?: number | undefined;
  // A rolling office chair whose rest copy the room draws under `<chair.id>/off`.
  chair?: RollingChair | undefined;
  // What the sitter rests on here (floor under seat, desk top over seat).
  rest?: RestTag | undefined;
}
export interface DrawnSeat extends Pose { p: Person; x: number; z: number; aisleX: number; at: Point3; chair?: RollingChair | undefined; rest?: RestTag | undefined }

// Dimensions travel with the pillow through every floor projection. Offset is across the mattress.
export interface BedCover { clearance?: number; edge: number; id: string; width: number; offset: number; length: number; height: number; color?: string }
// A bed's sleeper in the local floor, with the room it has around its pillow.
export interface Bed {
  cover: BedCover;
  id: string;
  at: Point3;
  heading: number;
  scale: number;
  lane: number;
  headroom: number;
  footroom: number;
}
export interface PlacedBed { cover: BedCover; id: string; at: Point3; heading: number; scale: number }

export interface BedRoom { people: readonly Person[]; sleepers?: readonly Person[] | undefined; child?: boolean | undefined }
// A room of a house, school or office floor plan; bedrooms may keep their own sleepers. A building layout's
// rooms fit it too, with no type.
export interface PlanRoom {
  type?: string | undefined;
  name: string;
  people: Person[];
  child?: boolean | undefined;
  sleepers?: Person[] | undefined;
  // A back room only its staff use (a bakehouse, a stockroom): visitors are shown into the other rooms.
  staffOnly?: boolean | undefined;
  // Its share of a footprint floor's area: by default one, and a quarter more for each person.
  share?: number | undefined;
  // A small room (a WC, a shower room) carved from the hall-side corner of the next room on its floor, with a door of
  // its own onto the hall, instead of a cell of its own.
  closet?: boolean | undefined;
  // Opens onto the room beside it toward the street through wide sliding doors: rooms en suite.
  suite?: boolean | undefined;
  // Which of its type's furniture sets the room takes ("front": a hearth, "dining": a long table), where its type has
  // more than one.
  set?: string | undefined;
}

// What a skin dresses a building's interior in: looks only, nothing anyone stands on or walks around.
export interface InteriorFinish {
  // Floor colour by room type, and of the halls above the ground floor ("hall").
  floors?: Readonly<Record<string, string>> | undefined;
  // The seams of wide plank floors, in rooms with wooden floors.
  planks?: string | undefined;
  // A hall paved in two colours of stone, as a chequerboard.
  hall?: readonly [string, string] | undefined;
  // Wall tiles behind a kitchen's counter and in wet rooms, and the timber of beams and trusses.
  tiles?: string | undefined;
  beams?: string | undefined;
  // What a city's homes keep that others do not: a bidet by the toilet, a gas water heater (calefón) in the kitchen,
  // the glazed tiles of a tall tiled stove in the front room (a Berlin Altbau's Kachelofen) and the veneer of a wall
  // unit along the living room's side wall (a Plattenbau's Schrankwand).
  bidet?: boolean | undefined;
  calefon?: boolean | undefined;
  stove?: string | undefined;
  wallUnit?: string | undefined;
}

export interface PlanLabel { name: string; at: Point3 }

export interface Shell { width: number; depth: number; height: number; base: number; first: number; end: number }

// What the interior builders read from a street building.
export interface InteriorPlace {
  id: string;
  name?: string | undefined;
  kind: string;
  use: string;
  cityArchitecture?: string | undefined;
  unitSites: readonly { cityArchitecture?: string | undefined }[];
  plan: { floors: readonly (readonly PlanRoom[])[] };
  finish?: InteriorFinish | undefined;
}
// A building placed in the street: a household or venue plan, or (with a child skin) a nested building layout.
export interface CutawayPlace extends InteriorPlace {
  x: number;
  z: number;
  shell: Shell;
  childSkin?: string | null | undefined;
  // A building at an angle on a real footprint lays its floors out in this frame.
  frame?: PlaceFrame | undefined;
  // Plans its floors in steps where they are planned on first read (a real footprint) and nothing has yet.
  planning?: (() => Steps<void>) | undefined;
}
export const isBuildingLayout = (plan: CutawayPlace["plan"]): plan is BuildingLayout => "hall" in plan && "rw" in plan;
