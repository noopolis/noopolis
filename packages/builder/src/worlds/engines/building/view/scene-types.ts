// The shapes the building view reads from the scene builders it still shares with the street engine
// (cityMesh, buildingMesh and the robot code in shared/canvas2d). Only what the view uses is named.
import type { Person } from "@noopolis/model";
import type { BuildingRoom } from "../../../shared/layout/building-layout.ts";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import type { SceneFrame } from "../layout/summit-frames.ts";

export interface SceneFace { points: Point[] }

// A cityMesh: polygons by owner, six floats per triangle vertex, and the vertex spans of each figure.
export interface SceneMesh {
  vertices: number[];
  faces: SceneFace[];
  figures: Map<string, [number, number][]>;
  radius?: number;
}

export interface Walls { perimeter: Point[]; contours: { exterior: boolean; corners: Point[] }[] }
export interface Stairs { index: number; at: Point }
export interface RoomLabel { room: BuildingRoom; at: Point; center?: Point; color?: string }
export interface Seat { p: Person; at: Point; room: string; station?: string }

// What one drawn floor (buildingMesh) or the summit hall gives the view.
interface DrawnScene {
  mesh: SceneMesh;
  labels: RoomLabel[];
  seats: Seat[];
  plenary?: Point | null | undefined;
  height: number;
  bounds: readonly number[];
}

export interface FloorScene extends DrawnScene {
  floor: number;
  coverFirst: number;
  coverFace: number;
  stairs: Stairs | null;
  walls: Walls;
}

export interface Deck { key: string; index: number; label: Point }
// A part of the summit mesh: one deck between vertices first and end.
export interface DeckLayer { mesh: SceneMesh; first: number; faceStart: number; end: number; faceEnd: number }
export interface Level { layer: DeckLayer; walls: Walls; stairs: Stairs | null }

export interface SummitScene extends DrawnScene, Omit<SceneFrame, "bounds"> {
  bounds: SceneFrame["bounds"];
  layout: string;
  decks: Deck[];
  levels: Level[];
  frame: SceneFrame;
}

export type BuildingScene = FloorScene | SummitScene;

// A drawn model at an opacity, optionally one vertex range (and the matching face range) of it.
export interface MeshLayer {
  mesh: SceneMesh;
  alpha: number;
  first?: number;
  end?: number;
  faceStart?: number;
  faceEnd?: number;
  hidden?: ReadonlySet<string>;
}
