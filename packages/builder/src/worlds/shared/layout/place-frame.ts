// A building that stands at an angle on a real map lays its floors out in its own frame: the plan axes run along
// and across its footprint. Floors, walks and guest places are computed in that plan frame, axis-aligned like any
// grid building, and turned into the world only where they leave it. A place with no frame is its own plan.
import type { MeshFace } from "./city-solids.ts";
import type { Point2 } from "./footprint-geometry.ts";
import type { Point3 } from "./street-turns.ts";
import type { VerticalLink } from "./vertical-links.ts";

// What a floor holds besides its rooms (a station's platforms and tracks, the stairs up to them): faces and labels
// about the plan origin, heights above the floor.
export interface FloorFixtures {
  balconies?: { door: Point2; out: Point2; depth: number; y: number }[];
  // True when `faces` and `labels` supply the entire floor architecture (e.g. surveyed Roman house plans),
  // replacing generic footprint slabs, partition walls, and kit furniture in the cutaway.
  replacesFloor?: boolean;
  // Optional lazy face supplier built only when a cutaway opens, avoiding startup mesh work for live anchors.
  cutawayFaces?: () => MeshFace[];
  faces: MeshFace[]; labels: { name: string; at: Point3 }[] }

// How a footprint's floors are laid out, fixed for the whole stack so stairs and halls line up.
export interface FootprintLayout {
  // World units per interior metre the floor is planned at: its rooms, hall and walls, the same in every room.
  scale: number;
  // World units per interior metre of what stands in the rooms when it differs from the plan's: furniture, stairs and
  // people (a real map's true metre), so the rooms keep their plan while the bodies in them keep their size.
  body?: number;
  // The width and depth a room is cut to, in interior metres.
  room: [number, number];
  // How many columns of rooms each band (behind the hall, then before it) is cut into; without them each room is one
  // strip of its band (footprint-cells.ts).
  columns?: number[];
  // A family flat may need an extra room. Other floors can keep the original bays.
  homeColumns?: number[];
  // One row of rooms beside the hall, or two rows either side of it.
  rows: 1 | 2;
  // The hall's band across the plan (back and front z) and the run of its centre line inside the footprint.
  hall: [number, number];
  hallRun: [number, number];
  // The centre of the stairs on the hall line.
  stairX: number;
}

/** Metadata for a subterranean cutaway structure (e.g. an underground rapid-transit station). */
export interface UndergroundCutSpec {
  readonly stationId: string;
  readonly hubId: string;
  readonly lineIds: readonly string[];
  /** Deepest excavation floor below `surfaceY`, in scene units (positive). */
  readonly depth: number;
  /** Street surface elevation in scene units. */
  readonly surfaceY: number;
  /** Real platform centres/elevations for placing waiting riders inside the open cutaway. */
  readonly platforms: readonly {
    readonly id: string;
    readonly lineId: string;
    readonly depthMetres: number;
    readonly center: Point2;
    readonly yaw: number;
    readonly length: number;
    readonly width: number;
    readonly surfaceY: number;
    readonly railY: number;
  }[];
  /** Mezzanine floor elevation in scene units for placing circulating riders. */
  readonly mezzanineY: number;
  /** World-space centre, span and yaw of the mezzanine concourse slab for circulating riders. */
  readonly mezzanineBox?: { readonly center: Point2; readonly spanU: number; readonly spanV: number; readonly yaw: number } | undefined;
  /** Street-level entrance positions in world [x, z] units. */
  readonly entrances: readonly Point2[];
}

// A hall open through several storeys (a parliament's chamber, an atrium, a light well): its plan rectangle about the
// origin (left, right, back, front), the floor it stands on and the highest floor it opens through. The floors above
// its own leave the rectangle open, look down onto what stands in it and walk round its rim.
export interface OpenWell {
  rect: readonly [number, number, number, number];
  from: number;
  to: number;
  // The colours of its own floor seen from above and of the rail round its rim.
  floor?: string | undefined;
  rail?: string | undefined;
}

export interface PlaceFrame {
  stairHall?: Point2[];
  // The plan origin in the world, and the world heading of the plan's +x axis.
  x: number;
  z: number;
  yaw: number;
  // The footprint about the origin, its long side along +x and its door toward -x: one ring counter-clockwise,
  // its courtyards joined in by bridges (keyhole in footprint-geometry.ts).
  rings: Point2[][];
  // The base of each floor above the ground, then the eave the top floor ends at.
  levels: number[];
  // Optional per-floor ceiling heights when a tall shaft separates floors (e.g. a tower's base pavilion and sphere).
  ceilings?: readonly number[] | undefined;
  // True when `levels` were authored explicitly rather than divided evenly under an eave.
  customLevels?: boolean | undefined;
  // Optional human-readable names per floor for the floor navigation stepper.
  levelNames?: readonly string[] | undefined;
  // Present when this place extends below ground and cuts the map surface open.
  underground?: UndergroundCutSpec | undefined;
  // Halls open through several storeys.
  wells?: readonly OpenWell[] | undefined;
  // Floors laid out open: their rooms share one space, with no walls between them (a café round a tower's core).
  openFloors?: readonly number[] | undefined;
  // When true, suppresses generic cutaway outer wall stubs (used by landmarks drawing their own doorway-split walls).
  noStubs?: boolean | undefined;
  // Generic vertical links (lifts) serving subsets of floors in this building.
  lifts?: readonly VerticalLink[] | undefined;
  // Default destination floor for visitors/guests who are not assigned to a specific room (defaults to 0).
  guestFloor?: number | undefined;
  // The middle of each window column its facade draws (the street's city-map-places.ts windowColumns).
  windows?: readonly Point2[] | undefined;
  // Outer walls shared with the next flat, where no window opens: a flat planned in part of a larger building.
  party?: readonly (readonly [Point2, Point2])[] | undefined;
  layout: FootprintLayout;
  // Fixtures by floor.
  fixtures?: FloorFixtures[] | undefined;
}

/** A plan point (the frame's origin plus an offset along its axes) in the world. */
export function toWorld(frame: PlaceFrame, [x, y, z]: readonly number[]): Point3 {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw), dx = (x ?? 0) - frame.x, dz = (z ?? 0) - frame.z;
  return [frame.x + c * dx - s * dz, y ?? 0, frame.z + s * dx + c * dz];
}

/** A world point in the plan. */
export function toPlan(frame: Pick<PlaceFrame, "x" | "z" | "yaw">, [x, y, z]: readonly number[]): Point3 {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw), dx = (x ?? 0) - frame.x, dz = (z ?? 0) - frame.z;
  return [frame.x + c * dx + s * dz, y ?? 0, frame.z - s * dx + c * dz];
}

// Headings are atan2(z, x) angles, so the plan turns them by its yaw.
export const headingToWorld = (frame: PlaceFrame, heading: number): number => heading + frame.yaw;

/** A plan footprint point (about the origin) in plan coordinates. */
export const fromOrigin = (frame: PlaceFrame, [x, z]: Point2, y = 0): Point3 => [frame.x + x, y, frame.z + z];

/** The world box the footprint stands in: left, right, back and front. */
export function frameBox(frame: PlaceFrame): [number, number, number, number] {
  const box: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of frame.rings[0] ?? []) {
    const [x, , z] = toWorld(frame, fromOrigin(frame, p));
    box[0] = Math.min(box[0], x);
    box[1] = Math.max(box[1], x);
    box[2] = Math.min(box[2], z);
    box[3] = Math.max(box[3], z);
  }
  return box;
}

/** World units per interior metre of a floor's furniture, stairs and people. */
export const bodyScale = (layout: Pick<FootprintLayout, "scale" | "body">): number => layout.body ?? layout.scale;
