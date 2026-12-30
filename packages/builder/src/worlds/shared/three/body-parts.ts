import type { BedMotion, SitMotion, BodyActivity, Palette, PersonCharacterDraw, Point, RestTag, RobotHardware, VehicleRig } from "../layout/index.ts";
import type { LookModel } from "./body-look-models.ts";
import type { CityMesh, Posture } from "./city-mesh.ts";
import type { Tray } from "./worn-look.ts";

// A robot drawn as a detailed body: a seated furnishing, or the rider or walker of a traffic item.
export interface RobotBody {
  waiting?: boolean | undefined;
  passing?: number | undefined;
  /** The way walked so far, world units (library/figure.ts). */
  stride?: number | undefined;
  id?: string | undefined;
  hardware: RobotHardware;
  posture: Posture;
  idle?: boolean | undefined;
  // A standing body's visible activity while it stays put.
  activity?: BodyActivity | undefined;
  at?: Point | undefined;
  scale?: number | undefined;
  heading?: number | undefined;
  ink?: readonly number[] | undefined;
  guide?: boolean | undefined;
  // A crowd walker fading into a marker shares the distant silhouette while keeping the colours of their clothes.
  distant?: boolean | undefined;
  carrierMesh?: CityMesh | undefined;
  // A body look other than the robot: its own models replace the robot's (body-look-models.ts).
  look?: LookModel | undefined;
  // What it rests on at home (home-place.ts), which its acting poses it for.
  bed?: BedMotion | undefined;
  rest?: RestTag | undefined;
  // Sitting down onto a seat measured to its floor, or standing up from it (home walks).
  sit?: SitMotion | undefined;
  // A tray it carries (worn-look.ts momentLook).
  tray?: Tray | undefined;
}

// A seated agent rendered inside an open-cabin vehicle, with a lightweight mesh when distant.
export interface SeatedRider extends RobotBody {
  id: string;
  at: Point;
  scale: number;
  ink: readonly number[];
  fallbackMesh: CityMesh;
  /** The seat mesh already holds a fitted driving or passenger pose. */
  fitted?: boolean;
  roomLight?: number | undefined;
}

// A translucent glass/roof shell drawn over an open-cabin vehicle after its seated riders.
export interface BodyCanopy {
  mesh: CityMesh;
  alpha: number;
}

// A moving model the painters draw, and the body that replaces it when it is close enough.
export interface BodyTraffic {
  mesh: CityMesh;
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  ink: readonly number[];
  palette?: Palette | undefined;
  roomLight?: number | undefined;
  standsOn?: number | undefined;
  deformation?: readonly number[] | null | undefined;
  alpha?: number | undefined;
  id?: string | undefined;
  heading?: number | undefined;
  driver?: string | undefined;
  body?: RobotBody | undefined;
  riders?: readonly SeatedRider[] | undefined;
  canopy?: BodyCanopy | undefined;
  // A walker inside a building, where an umbrella stays furled.
  indoors?: boolean | undefined;
  // A vehicle's body on its springs, how far its wheels have rolled and how its rider pedals (traffic-rig.ts).
  rig?: VehicleRig | undefined;
  travel?: number | undefined;
  riderRig?: VehicleRig | undefined;
}

// One detailed part of a body, placed like a traffic item.
export interface BodyPart {
  cabin?: boolean;
  mesh: CityMesh;
  id: string;
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  ink: readonly number[];
  palette?: Palette | undefined;
  roomLight?: number | undefined;
  deformation?: readonly number[] | undefined;
  alpha?: number | undefined;
  rig?: VehicleRig | undefined;
  // Its bone matrices, when the body is posed at rest (body-acting.ts).
  pose?: Float32Array | undefined;
  // The authored character this part of a person stands for (person-glb-layer.ts).
  character?: PersonCharacterDraw | undefined;
}
