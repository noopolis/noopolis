// Excavated AD 79 P-LOD plan (urn:p-lod:id:r8-i7-p28, CC BY) and Mau 1899 measurements for the Temple of Isis
// (VIII.7.28, Pompeii): local metre frame, all 15 excavated spaces, excavated thresholds, wall splitting and reachability.
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

/** Origin of the Temple of Isis local metre frame in Pompeii scene units (center of space-1 stylobate hole). */
export const ISIS_ORIGIN: Point2 = [-10.6578, 83.4963];
/** Sanctuary longitudinal axis yaw (+u = ENE toward temple frontal stair & east portico, +v = SSE toward Large Theatre). */
export const ISIS_YAW = -0.53826;

const COS_Y = Math.cos(ISIS_YAW);
const SIN_Y = Math.sin(ISIS_YAW);

/** Converts sanctuary local metres (u, v) to Pompeii world scene coordinates [x, z]. */
export function isisPoint(uM: number, vM: number): Point2 {
  return [
    ISIS_ORIGIN[0] + (uM * COS_Y - vM * SIN_Y) / CITY_UNIT,
    ISIS_ORIGIN[1] + (uM * SIN_Y + vM * COS_Y) / CITY_UNIT,
  ];
}

/** Converts Pompeii world scene coordinates [x, z] back to sanctuary local metres (u, v). */
export function isisToUv([x, z]: Point2): Point2 {
  const dx = (x - ISIS_ORIGIN[0]) * CITY_UNIT;
  const dz = (z - ISIS_ORIGIN[1]) * CITY_UNIT;
  return [dx * COS_Y + dz * SIN_Y, -dx * SIN_Y + dz * COS_Y];
}

export type IsisFloorFinish = "cocciopesto" | "tesserae" | "whiteMarble" | "greyTuff";
export type IsisThresholdKind = "street-door" | "door" | "arch" | "stair" | "colonnade";

export interface IsisRoomDef {
  readonly id: string;
  readonly plodId: string;
  readonly name: string;
  readonly floor: IsisFloorFinish;
  /** Non-overlapping convex/simple polygons in sanctuary local metres (u, v). */
  readonly polygons: readonly (readonly Point2[])[];
  readonly labelAt: Point2;
  readonly floorYM?: number;
}

export interface IsisThresholdDef {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly axis: "u" | "v";
  /** Constant coordinate on the wall normal axis (metres). */
  readonly at: number;
  /** Opening clear span [lo, hi] along the wall tangent axis (metres). */
  readonly lo: number;
  readonly hi: number;
  readonly clearHeightM: number;
  readonly baseYM: number;
  readonly kind: IsisThresholdKind;
  readonly sillMaterial: "whiteMarble" | "limestone" | "greyTuff";
}

export interface IsisWallDef {
  readonly id: string;
  readonly axis: "u" | "v";
  readonly at: number;
  readonly lo: number;
  readonly hi: number;
  readonly thickM: number;
  readonly heightM: number;
  readonly baseYM: number;
  readonly kind: "perimeter" | "portico-inner" | "interior" | "cella" | "purgatorium";
  readonly cutoutMode?: "arch" | "rect";
}

export interface IsisSlantedWallDef {
  readonly id: string;
  readonly a: Point2;
  readonly b: Point2;
  readonly thickM: number;
  readonly heightM: number;
}

const rect = (u0: number, v0: number, u1: number, v1: number): readonly Point2[] => [
  [u0, v0], [u1, v0], [u1, v1], [u0, v1],
];

/** Exact 15-vertex outer perimeter in local metres (CCW in +x/+z), clear of Via del Tempio d'Iside, r8-i7-p26, Samnite Palaestra and Large Theatre. */
export const ISIS_OUTER_UV: readonly Point2[] = [
  [-19.35, -9.50],
  [-12.15, -9.50],
  [-12.15, -10.05],
  [11.95, -10.05],
  [11.95, 17.50],
  [8.55, 17.50],
  [8.55, 16.95],
  [4.65, 16.95],
  [-0.47, 13.30],
  [-6.32, 10.95],
  [-12.50, 10.10],
  [-19.35, 10.15],
  [-21.00, 10.30],
  [-21.00, 8.10],
  [-19.35, 8.10],
];

/** Outer perimeter ring in Pompeii world scene units for MapLandmark.rings and cutaway framing. */
export const isisOuterRing = (): Point2[] => ISIS_OUTER_UV.map(([u, v]) => isisPoint(u, v));

/** Expanded world bounding box [minX, maxX, minZ, maxZ] covering the entire sanctuary complex. */
export function isisBounds(): readonly [number, number, number, number] {
  const pts = isisOuterRing();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return [minX - 0.3, maxX + 0.3, minZ - 0.3, maxZ + 0.3];
}

/** Excavated street entrance B on Via del Tempio d'Iside (north wall, u = +8.55..+10.95, v = -10.05). */
export const isisEntry = (): Point2 => isisPoint(9.75, -10.35);

/** All 15 excavated P-LOD spaces of urn:p-lod:id:r8-i7-p28 in sanctuary local metres. */
export const ISIS_ROOMS: readonly IsisRoomDef[] = [
  {
    id: "space-1", plodId: "urn:p-lod:id:r8-i7-p28-space-1", name: "Temenos Portico",
    floor: "cocciopesto", labelAt: [9.75, -8.1],
    polygons: [
      rect(-12.15, -10.05, 11.95, -6.32),
      rect(-12.15, 6.32, 11.95, 9.60),
      rect(-12.15, -6.32, -7.77, 6.32),
      rect(7.77, -6.32, 11.95, 6.32),
    ],
  },
  {
    id: "space-12", plodId: "urn:p-lod:id:r8-i7-p28-space-12", name: "East Sanctuary Court",
    floor: "cocciopesto", labelAt: [4.8, -1.6],
    polygons: [
      rect(-2.70, -6.32, 7.77, 3.00),
      rect(-2.70, 3.00, 4.05, 6.32),
      rect(7.35, 3.00, 7.77, 6.32),
      rect(4.05, 5.40, 7.35, 6.32),
    ],
  },
  {
    id: "space-3c", plodId: "urn:p-lod:id:r8-i7-p28-space-3c", name: "West Sanctuary Court",
    floor: "cocciopesto", labelAt: [-6.65, 0],
    polygons: [rect(-7.77, -6.32, -2.70, 6.32)],
  },
  {
    id: "space-2", plodId: "urn:p-lod:id:r8-i7-p28-space-2", name: "Pronaos of Isis",
    floor: "tesserae", labelAt: [-0.35, 0], floorYM: 2.15,
    polygons: [rect(-2.25, -3.15, 1.55, 3.15)],
  },
  {
    id: "space-3", plodId: "urn:p-lod:id:r8-i7-p28-space-3", name: "Cella of Isis",
    floor: "tesserae", labelAt: [-3.75, 0], floorYM: 2.15,
    polygons: [rect(-5.25, -2.30, -2.25, 2.30)],
  },
  {
    id: "space-4", plodId: "urn:p-lod:id:r8-i7-p28-space-4", name: "Purgatorium",
    floor: "whiteMarble", labelAt: [5.70, 4.20], floorYM: 0.18,
    polygons: [rect(5.35, 3.00, 7.35, 4.25)],
  },
  {
    id: "space-6", plodId: "urn:p-lod:id:r8-i7-p28-space-6", name: "Ekklesiasterion",
    floor: "tesserae", labelAt: [-15.75, -2.7],
    polygons: [rect(-19.35, -9.50, -12.15, 3.95)],
  },
  {
    id: "space-5", plodId: "urn:p-lod:id:r8-i7-p28-space-5", name: "Sacrarium",
    floor: "cocciopesto", labelAt: [-15.75, 6.8],
    polygons: [
      rect(-19.35, 3.95, -12.15, 9.15),
      rect(-19.35, 9.15, -14.50, 10.15),
    ],
  },
  {
    id: "space-14", plodId: "urn:p-lod:id:r8-i7-p28-space-14", name: "Sacrarium Annex",
    floor: "greyTuff", labelAt: [-20.18, 9.2],
    polygons: [rect(-21.00, 8.10, -19.35, 10.30)],
  },
  {
    id: "space-13", plodId: "urn:p-lod:id:r8-i7-p28-space-13", name: "South Corridor",
    floor: "greyTuff", labelAt: [-3.4, 10.8],
    polygons: [
      rect(-14.50, 9.15, -12.15, 10.10),
      [[-12.15, 9.60], [1.10, 9.60], [1.10, 12.75], [4.65, 12.75], [4.65, 16.95], [-0.47, 13.30], [-6.32, 10.95], [-12.50, 10.10]],
    ],
  },
  {
    id: "space-7", plodId: "urn:p-lod:id:r8-i7-p28-space-7", name: "Priests' Culina",
    floor: "cocciopesto", labelAt: [2.88, 11.18],
    polygons: [rect(1.10, 9.60, 4.65, 12.75)],
  },
  {
    id: "space-8", plodId: "urn:p-lod:id:r8-i7-p28-space-8", name: "Priests' Triclinium",
    floor: "cocciopesto", labelAt: [6.60, 12.40],
    polygons: [
      rect(4.65, 9.60, 8.55, 15.20),
      rect(8.55, 9.60, 11.95, 11.15),
    ],
  },
  {
    id: "space-9", plodId: "urn:p-lod:id:r8-i7-p28-space-9", name: "Priests' Stair Hall",
    floor: "greyTuff", labelAt: [10.25, 13.18],
    polygons: [rect(8.55, 11.15, 11.95, 15.20)],
  },
  {
    id: "space-10", plodId: "urn:p-lod:id:r8-i7-p28-space-10", name: "Priests' Cubiculum",
    floor: "cocciopesto", labelAt: [10.25, 16.35],
    polygons: [rect(8.55, 15.20, 11.95, 17.50)],
  },
  {
    id: "space-11", plodId: "urn:p-lod:id:r8-i7-p28-space-11", name: "Priests' Service Room",
    floor: "cocciopesto", labelAt: [6.60, 16.08],
    polygons: [rect(4.65, 15.20, 8.55, 16.95)],
  },
];

/** Excavated doorway, arch, colonnade and stair thresholds connecting street and all 15 rooms. */
export const ISIS_THRESHOLDS: readonly IsisThresholdDef[] = [
  // Street entrance B on Via del Tempio d'Iside
  { id: "street-B", from: "street", to: "space-1", axis: "v", at: -10.05, lo: 8.55, hi: 10.95, clearHeightM: 3.10, baseYM: 0, kind: "street-door", sillMaterial: "limestone" },
  // Portico colonnade axial bay into east courtyard
  { id: "portico-east-axial", from: "space-1", to: "space-12", axis: "u", at: 7.58, lo: -1.60, hi: 1.60, clearHeightM: 3.35, baseYM: 0, kind: "colonnade", sillMaterial: "whiteMarble" },
  // Open courtyard passages north & south of temple podium
  { id: "court-north", from: "space-12", to: "space-3c", axis: "u", at: -2.70, lo: -6.00, hi: -4.25, clearHeightM: 5.0, baseYM: 0, kind: "colonnade", sillMaterial: "greyTuff" },
  { id: "court-south", from: "space-12", to: "space-3c", axis: "u", at: -2.70, lo: 4.25, hi: 6.00, clearHeightM: 5.0, baseYM: 0, kind: "colonnade", sillMaterial: "greyTuff" },
  // Temple frontal marble stair -> Pronaos -> Cella main doorway
  { id: "temple-stair", from: "space-12", to: "space-2", axis: "u", at: 1.55, lo: -1.42, hi: 1.42, clearHeightM: 3.40, baseYM: 2.15, kind: "stair", sillMaterial: "whiteMarble" },
  { id: "cella-main", from: "space-2", to: "space-3", axis: "u", at: -2.25, lo: -1.10, hi: 1.10, clearHeightM: 3.05, baseYM: 2.15, kind: "door", sillMaterial: "whiteMarble" },
  // South exterior priest stair -> south cella door
  { id: "cella-south", from: "space-3c", to: "space-3", axis: "v", at: 2.30, lo: -3.15, hi: -2.45, clearHeightM: 2.35, baseYM: 2.15, kind: "door", sillMaterial: "whiteMarble" },
  // Purgatorium north doorway
  { id: "purgatorium-north", from: "space-12", to: "space-4", axis: "v", at: 3.00, lo: 5.38, hi: 6.18, clearHeightM: 2.15, baseYM: 0.18, kind: "door", sillMaterial: "whiteMarble" },
  // Ekklesiasterion 5 excavated arched openings from West portico (space-1 <-> space-6)
  { id: "ekkles-arch-1", from: "space-1", to: "space-6", axis: "u", at: -12.15, lo: -8.45, hi: -7.15, clearHeightM: 2.95, baseYM: 0, kind: "arch", sillMaterial: "whiteMarble" },
  { id: "ekkles-arch-2", from: "space-1", to: "space-6", axis: "u", at: -12.15, lo: -6.10, hi: -4.90, clearHeightM: 2.95, baseYM: 0, kind: "arch", sillMaterial: "whiteMarble" },
  { id: "ekkles-arch-3", from: "space-1", to: "space-6", axis: "u", at: -12.15, lo: -4.05, hi: -1.35, clearHeightM: 3.25, baseYM: 0, kind: "arch", sillMaterial: "whiteMarble" },
  { id: "ekkles-arch-4", from: "space-1", to: "space-6", axis: "u", at: -12.15, lo: -0.45, hi: 0.85, clearHeightM: 2.95, baseYM: 0, kind: "arch", sillMaterial: "whiteMarble" },
  { id: "ekkles-arch-5", from: "space-1", to: "space-6", axis: "u", at: -12.15, lo: 1.85, hi: 3.15, clearHeightM: 2.95, baseYM: 0, kind: "arch", sillMaterial: "whiteMarble" },
  // Sacrarium doors (portico -> space-5, space-5 -> space-14, space-5 -> space-13)
  { id: "sacrarium-portico", from: "space-1", to: "space-5", axis: "u", at: -12.15, lo: 6.75, hi: 7.65, clearHeightM: 2.35, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  { id: "sacrarium-annex", from: "space-5", to: "space-14", axis: "u", at: -19.35, lo: 8.25, hi: 9.55, clearHeightM: 2.30, baseYM: 0, kind: "door", sillMaterial: "greyTuff" },
  { id: "sacrarium-corridor", from: "space-5", to: "space-13", axis: "v", at: 9.15, lo: -14.20, hi: -12.60, clearHeightM: 2.30, baseYM: 0, kind: "door", sillMaterial: "greyTuff" },
  // South portico -> curved corridor (space-13)
  { id: "portico-corridor", from: "space-1", to: "space-13", axis: "v", at: 9.60, lo: -4.20, hi: -2.90, clearHeightM: 2.35, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  // South portico -> Priests' Wing (space-7, space-8) & internal Priests' doorways (8->9->10->11)
  { id: "portico-culina", from: "space-1", to: "space-7", axis: "v", at: 9.60, lo: 2.00, hi: 3.10, clearHeightM: 2.30, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  { id: "portico-triclinium-w", from: "space-1", to: "space-8", axis: "v", at: 9.60, lo: 5.80, hi: 7.05, clearHeightM: 2.35, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  { id: "portico-triclinium-e", from: "space-1", to: "space-8", axis: "v", at: 9.60, lo: 9.60, hi: 10.75, clearHeightM: 2.35, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  { id: "triclinium-stair-n", from: "space-8", to: "space-9", axis: "v", at: 11.15, lo: 9.65, hi: 11.20, clearHeightM: 2.30, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  { id: "triclinium-stair-w", from: "space-8", to: "space-9", axis: "u", at: 8.55, lo: 12.50, hi: 13.40, clearHeightM: 2.30, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  { id: "stair-cubiculum", from: "space-9", to: "space-10", axis: "v", at: 15.20, lo: 9.95, hi: 11.35, clearHeightM: 2.30, baseYM: 0, kind: "door", sillMaterial: "limestone" },
  { id: "cubiculum-service", from: "space-10", to: "space-11", axis: "u", at: 8.55, lo: 15.40, hi: 16.25, clearHeightM: 2.25, baseYM: 0, kind: "door", sillMaterial: "greyTuff" },
];

/** Axis-aligned masonry walls; every wall intersecting a threshold is automatically split around the clear opening. */
export const ISIS_WALLS: readonly IsisWallDef[] = [
  // North facade along Via del Tempio d'Iside & Ekklesiasterion north wall
  { id: "north-portico", axis: "v", at: -10.05, lo: -12.15, hi: 11.95, thickM: 0.36, heightM: 4.55, baseYM: 0, kind: "perimeter" },
  { id: "north-ekkles", axis: "v", at: -9.50, lo: -19.35, hi: -12.15, thickM: 0.36, heightM: 4.55, baseYM: 0, kind: "perimeter" },
  // East perimeter wall (portico + Priests' wing)
  { id: "east-perimeter", axis: "u", at: 11.95, lo: -10.05, hi: 17.50, thickM: 0.36, heightM: 4.35, baseYM: 0, kind: "perimeter" },
  // West perimeter walls (Ekklesiasterion, Sacrarium, Annex space-14)
  { id: "west-ekkles-sacr", axis: "u", at: -19.35, lo: -9.50, hi: 10.15, thickM: 0.36, heightM: 4.45, baseYM: 0, kind: "perimeter" },
  { id: "annex-north", axis: "v", at: 8.10, lo: -21.00, hi: -19.35, thickM: 0.32, heightM: 3.85, baseYM: 0, kind: "perimeter" },
  { id: "annex-west", axis: "u", at: -21.00, lo: 8.10, hi: 10.30, thickM: 0.32, heightM: 3.85, baseYM: 0, kind: "perimeter" },
  { id: "annex-south", axis: "v", at: 10.30, lo: -21.00, hi: -19.35, thickM: 0.32, heightM: 3.85, baseYM: 0, kind: "perimeter" },
  // West portico inner wall (5 Ekklesiasterion arches + Sacrarium door)
  { id: "west-portico-wall", axis: "u", at: -12.15, lo: -10.05, hi: 9.60, thickM: 0.38, heightM: 4.45, baseYM: 0, kind: "portico-inner", cutoutMode: "arch" },
  // Partition between Ekklesiasterion (space-6) and Sacrarium (space-5)
  { id: "ekkles-sacr-div", axis: "v", at: 3.95, lo: -19.35, hi: -12.15, thickM: 0.34, heightM: 4.25, baseYM: 0, kind: "interior" },
  // Partition between Sacrarium (space-5) and South Corridor (space-13)
  { id: "sacr-corr-div", axis: "v", at: 9.15, lo: -14.50, hi: -12.15, thickM: 0.32, heightM: 3.65, baseYM: 0, kind: "interior" },
  { id: "sacr-south-west", axis: "v", at: 10.15, lo: -19.35, hi: -14.50, thickM: 0.36, heightM: 3.85, baseYM: 0, kind: "perimeter" },
  { id: "sacr-corr-step", axis: "u", at: -14.50, lo: 9.15, hi: 10.15, thickM: 0.32, heightM: 3.65, baseYM: 0, kind: "interior" },
  // South portico wall separating space-1 from corridor (space-13) and Priests' wing (space-7, space-8)
  { id: "south-portico-wall", axis: "v", at: 9.60, lo: -12.15, hi: 11.95, thickM: 0.36, heightM: 4.25, baseYM: 0, kind: "portico-inner" },
  // Priests' wing internal partitions and south walls
  { id: "culina-west", axis: "u", at: 1.10, lo: 9.60, hi: 12.75, thickM: 0.32, heightM: 3.90, baseYM: 0, kind: "interior" },
  { id: "culina-south", axis: "v", at: 12.75, lo: 1.10, hi: 4.65, thickM: 0.32, heightM: 3.90, baseYM: 0, kind: "interior" },
  { id: "priests-west-div", axis: "u", at: 4.65, lo: 9.60, hi: 16.95, thickM: 0.34, heightM: 4.05, baseYM: 0, kind: "interior" },
  { id: "priests-mid-div", axis: "u", at: 8.55, lo: 11.15, hi: 17.50, thickM: 0.32, heightM: 4.05, baseYM: 0, kind: "interior" },
  { id: "priests-stair-n", axis: "v", at: 11.15, lo: 8.55, hi: 11.95, thickM: 0.32, heightM: 4.05, baseYM: 0, kind: "interior" },
  { id: "priests-south-div", axis: "v", at: 15.20, lo: 4.65, hi: 11.95, thickM: 0.32, heightM: 4.05, baseYM: 0, kind: "interior" },
  { id: "priests-south-e", axis: "v", at: 17.50, lo: 8.55, hi: 11.95, thickM: 0.36, heightM: 4.05, baseYM: 0, kind: "perimeter" },
  { id: "priests-south-w", axis: "v", at: 16.95, lo: 4.65, hi: 8.55, thickM: 0.36, heightM: 4.05, baseYM: 0, kind: "perimeter" },
  // Temple cella walls standing on podium (baseYM = 2.15, heightM = 3.55 -> eave 5.70 m)
  { id: "cella-east", axis: "u", at: -2.25, lo: -2.55, hi: 2.55, thickM: 0.42, heightM: 3.55, baseYM: 2.15, kind: "cella" },
  { id: "cella-west", axis: "u", at: -5.45, lo: -2.55, hi: 2.55, thickM: 0.44, heightM: 3.55, baseYM: 2.15, kind: "cella" },
  { id: "cella-north", axis: "v", at: -2.35, lo: -5.45, hi: -2.25, thickM: 0.40, heightM: 3.55, baseYM: 2.15, kind: "cella" },
  { id: "cella-south", axis: "v", at: 2.35, lo: -5.45, hi: -2.25, thickM: 0.40, heightM: 3.55, baseYM: 2.15, kind: "cella" },
  // Purgatorium (space-4) stuccoed enclosure walls around descending Nile water stair
  { id: "purg-north", axis: "v", at: 3.00, lo: 4.05, hi: 7.35, thickM: 0.34, heightM: 2.85, baseYM: 0.18, kind: "purgatorium" },
  { id: "purg-south", axis: "v", at: 5.40, lo: 4.05, hi: 7.35, thickM: 0.34, heightM: 2.85, baseYM: 0.18, kind: "purgatorium" },
  { id: "purg-west", axis: "u", at: 4.05, lo: 3.00, hi: 5.40, thickM: 0.34, heightM: 2.85, baseYM: 0.18, kind: "purgatorium" },
  { id: "purg-east", axis: "u", at: 7.35, lo: 3.00, hi: 5.40, thickM: 0.34, heightM: 2.85, baseYM: 0.18, kind: "purgatorium" },
];

/** Curved south perimeter wall segments of space-13 hugging north of the Large Theatre exterior rim. */
export const ISIS_CURVED_SOUTH_WALLS: readonly IsisSlantedWallDef[] = [
  { id: "corr-curve-0", a: [-14.50, 10.12], b: [-12.50, 10.10], thickM: 0.36, heightM: 3.65 },
  { id: "corr-curve-1", a: [-12.50, 10.10], b: [-6.32, 10.95], thickM: 0.36, heightM: 3.65 },
  { id: "corr-curve-2", a: [-6.32, 10.95], b: [-0.47, 13.30], thickM: 0.36, heightM: 3.65 },
  { id: "corr-curve-3", a: [-0.47, 13.30], b: [4.65, 16.95], thickM: 0.36, heightM: 3.65 },
];

export interface WallSpan {
  readonly lo: number;
  readonly hi: number;
  readonly opening?: IsisThresholdDef;
}

/** Splits a wall along its tangent axis into solid piers and threshold openings from ISIS_THRESHOLDS. */
export function splitWallAtThresholds(wall: IsisWallDef, thresholds: readonly IsisThresholdDef[] = ISIS_THRESHOLDS): WallSpan[] {
  const hits = thresholds
    .filter((t) => t.axis === wall.axis && Math.abs(t.at - wall.at) <= 0.12 && t.hi > wall.lo + 0.02 && t.lo < wall.hi - 0.02)
    .sort((a, b) => a.lo - b.lo);
  const out: WallSpan[] = [];
  let cursor = wall.lo;
  for (const t of hits) {
    const a = Math.max(wall.lo, t.lo), b = Math.min(wall.hi, t.hi);
    if (a > cursor + 0.04) out.push({ lo: cursor, hi: a });
    if (b > a + 0.04) out.push({ lo: a, hi: b, opening: t });
    cursor = Math.max(cursor, b);
  }
  if (wall.hi > cursor + 0.04) out.push({ lo: cursor, hi: wall.hi });
  return out;
}

/** Computes all room IDs reachable from "street" by traversing excavated thresholds in ISIS_THRESHOLDS. */
export function isisReachableRooms(thresholds: readonly IsisThresholdDef[] = ISIS_THRESHOLDS): Set<string> {
  const adj = new Map<string, string[]>();
  for (const t of thresholds) {
    adj.set(t.from, [...adj.get(t.from) ?? [], t.to]);
    adj.set(t.to, [...adj.get(t.to) ?? [], t.from]);
  }
  const seen = new Set<string>(["street"]);
  const queue = ["street"];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  seen.delete("street");
  return seen;
}
