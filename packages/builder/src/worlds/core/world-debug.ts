// What a world view tells the debug pointer (`?debug`, workbench/debug): where its camera stands, what is drawn under a
// point, and how to put a camera, cutaway and floor back. A view builds it only when asked, so normal pages pay nothing.

// A canvas pixel, as world-engine.ts WorldPoint (not imported: that file names this one).
interface WorldPoint { x: number; y: number }

export type WorldVec = readonly [number, number, number];
// Plain values only, so a probe prints and copies as text.
export type WorldFacts = Readonly<Record<string, string | number | boolean>>;

// One thing drawn in the world: a person, robot, animal, vehicle, building, fixture, tree, street piece or district.
export interface WorldProbe {
  kind: string;
  id: string;
  name?: string | undefined;
  // The place, building or room it is in.
  place?: string | undefined;
  // The clicked surface point, or the object position for a lookup by id.
  at?: WorldVec | undefined;
  // A moving object's position when picked, so the marker follows it with the same offset.
  origin?: WorldVec | undefined;
  // What draws it: the scene, a cutaway floor, the map backdrop and its tile.
  layer?: string | undefined;
  // A body's look and pose.
  look?: WorldFacts | undefined;
  pose?: WorldFacts | undefined;
}

// The view state that frames a picture: the camera pose, the scope it is framed on and the open cutaway and floor.
export interface WorldPose {
  focus: string;
  yaw: number;
  tilt: number;
  zoom: number;
  pan: readonly [number, number];
  anchor?: WorldVec | null | undefined;
  plan?: boolean | undefined;
  // The building a cutaway opens, the building whose floor is chosen, that floor and the room.
  cutaway?: string | null | undefined;
  floorPlace?: string | null | undefined;
  floor?: number | undefined;
  room?: string | null | undefined;
}

// The camera as drawn, for reading: pixels per world unit, the ground point under the middle and, for a street eye,
// where the eye stands.
export interface WorldCamera extends WorldPose {
  width: number;
  height: number;
  scale: number;
  heading: number;
  pitch: number;
  target: WorldVec | null;
  eye?: WorldVec | undefined;
  // The open cutaway as drawn (data-cutaway) and how far it is open.
  open?: string | undefined;
  openFloor?: number | undefined;
}

export interface WorldDebug {
  // The real city whose map the world is laid out on, if any.
  readonly city: string | null;
  camera(): WorldCamera | null;
  // The ground point under a canvas pixel, in world units.
  ground(point: WorldPoint): WorldVec | null;
  // Latitude and longitude of a ground point on a real city's map; null elsewhere.
  geo(x: number, z: number): readonly [number, number] | null;
  // The canvas pixel a world point is drawn at.
  screen(at: WorldVec): WorldPoint | null;
  probe(point: WorldPoint): WorldProbe | null;
  // A probed thing found again by its id, wherever it is now, and just where it stands (cheap enough for every frame).
  find(id: string): WorldProbe | null;
  where(id: string): WorldVec | null;
  // Puts a camera, cutaway and floor back and draws.
  restore(pose: WorldPose): void;
}

// The plain fields of a record as facts: strings, finite numbers (to 3 decimals) and booleans; nested values left out.
export function plainFacts(source: unknown, skip: readonly string[] = []): WorldFacts {
  const out: Record<string, string | number | boolean> = {};
  if (!source || typeof source !== "object") return out;
  for (const [key, value] of Object.entries(source)) {
    if (skip.includes(key)) continue;
    if (typeof value === "string" || typeof value === "boolean") out[key] = value;
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = Math.round(value * 1000) / 1000;
  }
  return out;
}
