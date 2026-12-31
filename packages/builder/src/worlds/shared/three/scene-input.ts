// What a street or building view hands the scene painter: the built meshes, cutaway layers at an opacity,
// traffic bodies and the street's district titles. The three.js and software painters both read these.
import type { OpenFlat, Palette, PersonCharacterDraw, Point, VehicleRig } from "../layout/index.ts";
import type { Pool } from "./scene-frame.ts";
import type { BackdropFocus, CityMesh, MeshFace } from "./city-mesh.ts";

export type SceneMesh = CityMesh;
export type SceneFace = MeshFace;

// A drawn model at an opacity, optionally one vertex range (and the matching face range) of it.
export interface MeshLayer {
  mesh: SceneMesh;
  alpha: number;
  first?: number;
  end?: number;
  faceStart?: number;
  faceEnd?: number;
  hidden?: ReadonlySet<string>;
  // A room's inside (an opened floor): lit by the daylight through its windows, not the sky's shadow.
  indoor?: boolean;
}

// A body the shared robot and traffic code places: its model, place, size, heading, stride and paint.
export interface TrafficItem {
  damage?: import("../layout/index.ts").CrashAppearance;
  tow?: import("../layout/index.ts").RecoveryGear;
  cabin?: boolean;
  mesh: SceneMesh;
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  ink: readonly number[];
  // A body look's own colours (look-palette.ts).
  palette?: Palette | undefined;
  roomLight?: number | undefined;
  // The map building whose window a figure stands at: it is left out while that building draws as a ghost.
  standsOn?: number | undefined;
  deformation?: readonly number[] | null | undefined;
  alpha?: number | undefined;
  // A vehicle part's rig (vehicle-rig.ts), in place of a body's idle signals and gait.
  rig?: VehicleRig | undefined;
  // A posed person's bone matrices (body-pose.ts skinMatrices), for a model that has a skin.
  pose?: Float32Array | undefined;
  // The authored character a person part stands for (person-glb-layer.ts).
  character?: PersonCharacterDraw | undefined;
}

// The cutaway over a scene: its layers, the figures hidden in them, the building it opens (`id`), that building's
// vertex span of the base model, and its open floor, which the backdrop's buildings in front of it leave visible.
export interface Overlay {
  flat?: OpenFlat | undefined;
  replaceAll?: boolean; layers: MeshLayer[]; hidden?: ReadonlySet<string> | null; id?: string | null | undefined; first?: number; end?: number;
  ghostSpans?: readonly (readonly [number, number])[] | undefined;
  ghostIds?: ReadonlySet<string> | undefined;
  focus?: BackdropFocus | null | undefined;
  groundCut?: { cavity: SceneMesh; cap?: SceneMesh | null | undefined; pool?: Pool | undefined } | null | undefined;
}

// Street district names and the hovered district's outline, as the street's district view prepares them.
// alpha below 1 blends the title over the city while it fades in or out.
export interface DistrictTitle { mesh: SceneMesh; accent: SceneMesh; matrix: readonly number[]; id: string; alpha?: number | undefined }
export interface DistrictScene {
  titles: readonly DistrictTitle[];
  highlight: { wash: SceneMesh; line: SceneMesh; alpha: number; title?: DistrictTitle } | null;
  // The L1 reach every district drawing stays within, fixed so a hover never changes the depth range.
  extent: number;
}
