// Surveyed plan constants, elliptical frame, elevation profile and walk-graph helpers for the
// Amphitheatre of Pompeii (II.6.1, c. 70 BC, AD 79 state).
// Sources:
// - Footprint, orientation, 80 upper gallery boxes and 6 external stair flights: P-LOD r2-i6-p1
//   (space-4, space-5..84, space-85..92; CC BY, p-lod.org).
// - Overall 135 x 104 m, arena 66.8 x 35.1 m, podium 2.18 m, 35 rows (5 ima + 12 media + 18 summa),
//   grey tuff seats, painted podium, velarium mast-rings: Mau 1899 Ch. XXX (PD); Golvin 1988; Bomgardner 2000 (facts).
import { ancientPaint, type Material } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const TAU = Math.PI * 2;
export const mToU = (metres: number): number => metres / M;

export interface CaveaTierSpec {
  readonly id: "ima" | "media" | "summa";
  readonly rows: number;
  /** Radial offset (metres) from the arena edge (0 = arena perimeter). */
  readonly rStartM: number;
  readonly rowDepthM: number;
  /** Elevation (metres above sunken arena floor) at the bottom of the first row. */
  readonly yStartM: number;
  readonly rowRiseM: number;
  readonly scalaeCount: number;
}

export interface AmphitheatrePlanSpec {
  /** Fitted center in Pompeii scene units from P-LOD r2-i6-p1-space-5..84. */
  readonly cx: number;
  readonly cz: number;
  /** Major axis unit vector (+u points SSE, bearing 150.06 deg; -u points NNW). */
  readonly ux: number;
  readonly uz: number;
  /** Minor axis unit vector (+v points WSW toward Piazzale & Palaestra; -v points ENE toward city wall). */
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly outerMajorM: number;
  readonly outerMinorM: number;
  readonly arenaMajorM: number;
  readonly arenaMinorM: number;
  readonly arenaElevationM: number;
  readonly exteriorDatumM: number;
  readonly arenaDepthBelowExtM: number;
  readonly podiumHeightM: number;
  readonly podiumWidthM: number;
  readonly lowerWallHeightM: number;
  readonly summaParapetTopAboveExtM: number;
  readonly bays: number;
  readonly totalRows: number;
  readonly tiers: readonly CaveaTierSpec[];
}

export const AMPHITHEATRE_PLAN: AmphitheatrePlanSpec = {
  cx: 231.681,
  cz: -12.928,
  ux: 0.49916,
  uz: 0.86651,
  vx: -0.86651,
  vz: 0.49916,
  yaw: Math.atan2(0.86651, 0.49916),
  outerMajorM: 135.0,
  outerMinorM: 104.0,
  arenaMajorM: 66.8,
  arenaMinorM: 35.1,
  arenaElevationM: 17.2,
  exteriorDatumM: 23.3,
  arenaDepthBelowExtM: 5.3,
  podiumHeightM: 2.18,
  podiumWidthM: 0.9,
  lowerWallHeightM: 8.6,
  summaParapetTopAboveExtM: 11.9,
  bays: 60,
  totalRows: 35,
  tiers: [
    // Ima cavea: 5 wide honour rows for magistrates/decurions (Mau 1899).
    { id: "ima", rows: 5, rStartM: 0.9, rowDepthM: 0.9, yStartM: 2.18, rowRiseM: 0.34, scalaeCount: 6 },
    // Lower praecinctio (r 5.4..7.0 m, balteus wall +1.02 m -> y = 4.90 m).
    // Media cavea: 12 rows (Mau 1899).
    { id: "media", rows: 12, rStartM: 7.0, rowDepthM: 0.8, yStartM: 4.9, rowRiseM: 0.33, scalaeCount: 12 },
    // Upper praecinctio (r 16.6..18.1 m, balteus wall +0.84 m -> y = 9.70 m).
    // Summa cavea: 18 rows reaching r = 29.8 m (126.4 x 94.7 m, matching P-LOD 80 box inner line), y = 14.38 m above arena.
    { id: "summa", rows: 18, rStartM: 18.1, rowDepthM: 0.65, yStartM: 9.7, rowRiseM: 0.26, scalaeCount: 20 },
  ],
};

/** Material swatches per surface, tagged with procedural ancient finishes (ancient-finish-chunks.ts). */
export const AMPH_MAT: Readonly<Record<string, Material>> = {
  incertum: ancientPaint("incertum", "#8d8270"),
  incertumDark: ancientPaint("incertum", "#736959"),
  greyTuff: ancientPaint("greyTuff", "#9a8e7a"),
  greyTuffDark: ancientPaint("greyTuff", "#7e7361"),
  yellowTuff: ancientPaint("yellowTuff", "#baa073"),
  brick: ancientPaint("latericium", "#b46d50"),
  brickDark: ancientPaint("latericium", "#94553c"),
  sarno: ancientPaint("sarno", "#d2c7b1"),
  limestone: ancientPaint("limestone", "#dcd3bf"),
  plasterCream: ancientPaint("plaster", "#dfd4bc"),
  podiumRed: ancientPaint("plaster", "#9e3f2e"),
  podiumOchre: ancientPaint("plaster", "#cf9f55"),
  podiumDark: ancientPaint("plaster", "#3d3530"),
  arenaSand: ancientPaint("plaster", "#d2be94"),
  arenaSandInner: ancientPaint("plaster", "#c7b083"),
  timber: ancientPaint("timber", C.timber),
  bronze: ancientPaint("bronze", C.bronze),
  basalt: ancientPaint("basalt", C.basalt),
  aggerGrass: "#7e8254",
  aggerEarth: "#8e8264",
  shade: C.shade,
};

export interface AmphitheatreFrame {
  readonly cx: number;
  readonly cz: number;
  readonly ux: number;
  readonly uz: number;
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly arenaY: number;
  readonly extY: number;
  /** Converts local amphitheatre coordinates (u, v in metres) to world [x, z] in scene units. */
  at(uM: number, vM: number): Point2;
  /** Converts local (u, v in metres) and height (metres above sunken arena floor) to world Point3. */
  ptArena(uM: number, vM: number, hAboveArenaM: number): Point3;
  /** Converts local (u, v in metres) and height (metres above exterior datum) to world Point3. */
  ptExt(uM: number, vM: number, hAboveExtM: number): Point3;
  /** Point on an ellipse offset radially outward from the arena by `radialM` metres at angle `theta`. */
  ringAt(radialM: number, theta: number): Point2;
  /** Outward unit normal in world (x, z) for the ellipse at angle `theta`. */
  normalAt(theta: number): Point2;
  /** Local terrain world Y at (uM, vM). */
  groundY(uM: number, vM: number): number;
  /** Walkable tunnel floor world Y at (uM, vM), always seated slightly above terrain. */
  tunnelFloorY(uM: number, vM: number): number;
}

export function amphitheatreFrame(map: CityMap, b?: MapBuilding): AmphitheatreFrame {
  const P = AMPHITHEATRE_PLAN;
  const at = (uM: number, vM: number): Point2 => [
    P.cx + (P.ux * uM + P.vx * vM) / M,
    P.cz + (P.uz * uM + P.vz * vM) / M,
  ];
  const groundY = (uM: number, vM: number): number => {
    const [x, z] = at(uM, vM);
    return map.hasTerrain ? GROUND_Y + map.groundOffset(x, z) : GROUND_Y + (b?.base ?? 0);
  };
  const arenaY = map.hasTerrain
    ? GROUND_Y + (P.arenaElevationM + 1.0) / M
    : GROUND_Y + (b?.base ?? 0) + 0.08;
  const extY = map.hasTerrain
    ? GROUND_Y + P.exteriorDatumM / M
    : GROUND_Y + (b?.base ?? 0) + mToU(P.arenaDepthBelowExtM);
  const a0 = P.arenaMajorM / 2, b0 = P.arenaMinorM / 2;
  return {
    cx: P.cx, cz: P.cz, ux: P.ux, uz: P.uz, vx: P.vx, vz: P.vz, yaw: P.yaw,
    arenaY, extY, at, groundY,
    ptArena: (uM, vM, hM): Point3 => {
      const [x, z] = at(uM, vM);
      return [x, arenaY + mToU(hM), z];
    },
    ptExt: (uM, vM, hM): Point3 => {
      const [x, z] = at(uM, vM);
      return [x, extY + mToU(hM), z];
    },
    ringAt: (radialM, theta): Point2 => at((a0 + radialM) * Math.cos(theta), (b0 + radialM) * Math.sin(theta)),
    normalAt: (theta): Point2 => {
      const nu = Math.cos(theta) / (P.outerMajorM / 2);
      const nv = Math.sin(theta) / (P.outerMinorM / 2);
      const nx = P.ux * nu + P.vx * nv, nz = P.uz * nu + P.vz * nv;
      const len = Math.hypot(nx, nz) || 1;
      return [nx / len, nz / len];
    },
    tunnelFloorY: (uM, vM): number => Math.max(arenaY, groundY(uM, vM) + 0.22),
  };
}

/** Lighting multiplier from outward 2D normal so elliptical curvature shades smoothly in daylight. */
export const bayLight = (n: Point2): number => 0.8 + 0.1 * n[1] + 0.08 * n[0];

/** Bay angular span for bay index `i` in `0..bays-1` (bay 0 centered on +u SSE, bay 30 on -u NNW, bay 15 on +v WSW). */
export const bayAngles = (i: number, bays = AMPHITHEATRE_PLAN.bays): readonly [number, number, number] => {
  const step = TAU / bays;
  const mid = i * step;
  return [mid - step / 2, mid, mid + step / 2];
};

/** True when bay `i` is on the ENE/SE city-wall embankment side (between Torre VI and Torre IV). */
export function isCityWallBay(i: number, bays = AMPHITHEATRE_PLAN.bays): boolean {
  const deg = (((i * 360) / bays) + 540) % 360 - 180; // -180..+180
  return deg >= -132 && deg <= 24;
}

/** Returns the trimmed angular interval [a0, a1] for bay `i` after cutting exact arena gate openings, or null if fully cut. */
export function clipBayForGate(i: number, a0: number, a1: number, radialM: number, hM: number): readonly [number, number] | null {
  const b = AMPHITHEATRE_PLAN.bays;
  const idx = ((i % b) + b) % b;
  const bRad = AMPHITHEATRE_PLAN.arenaMinorM / 2 + radialM;
  // North (around pi) & South (around 0) axial tunnels: 4.4 m clear width (|v| < 2.20 m) across r < 9.65 m, h < 6.4 m.
  if (radialM < 9.65 && hM < 6.4) {
    const cutAng = Math.asin(Math.min(0.95, 2.2 / bRad));
    if (idx === 0 || idx === 30) return null;
    if (idx === 1) return cutAng >= a1 ? null : [Math.max(a0, cutAng), a1];
    if (idx === b - 1) return -cutAng <= a0 ? null : [a0, Math.min(a1, -cutAng)];
    if (idx === 29) return Math.PI - cutAng <= a0 ? null : [a0, Math.min(a1, Math.PI - cutAng)];
    if (idx === 31) return Math.PI + cutAng >= a1 ? null : [Math.max(a0, Math.PI + cutAng), a1];
  }
  // West narrow passage (porta Libitinensis, bay 15 centered on pi/2): 2.0 m clear width (|u| < 1.0 m) across r < 7.05 m.
  if (idx === 15 && radialM < 7.05 && hM < 4.85) return null;
  return [a0, a1];
}

/** Returns true when bay `i` is fully cut open for an axial or west arena gate. */
export function isArenaGateCutout(i: number, radialM: number, hM: number): boolean {
  const [a0, , a1] = bayAngles(i);
  return clipBayForGate(i, a0, a1, radialM, hM) === null;
}

export interface AmphitheatreRoute {
  readonly id: string;
  readonly kind: "tunnel" | "stair";
  readonly points: readonly Point3[];
}

/** Logical 3D access routes (street -> tunnels -> arena; street -> external stairs -> upper seats) for walk-graph guards. */
export function amphitheatreAccessRoutes(map: CityMap, b?: MapBuilding): AmphitheatreRoute[] {
  const f = amphitheatreFrame(map, b);
  const ptT = (uM: number, vM: number): Point3 => {
    const [x, z] = f.at(uM, vM);
    return [x, f.tunnelFloorY(uM, vM), z];
  };
  const ptE = (uM: number, vM: number, hM: number): Point3 => f.ptExt(uM, vM, hM);
  const upperH = AMPHITHEATRE_PLAN.lowerWallHeightM;
  return [
    // North straight sloped tunnel: Piazzale street -> outer portal -> sloped vault -> north arena gate -> arena center
    { id: "north-tunnel", kind: "tunnel", points: [ptT(-74, 0), ptT(-67.5, 0), ptT(-59, 0), ptT(-50, 0), ptT(-43, 0), ptT(-33.4, 0), ptT(0, 0)] },
    // South dogleg sloped tunnel: South Piazzale -> Bay 7 outer portal -> bend -> south arena gate -> arena center
    { id: "south-tunnel", kind: "tunnel", points: [ptT(54.5, 39.5), ptT(50.2, 34.6), ptT(48.9, 33.4), ptT(50.0, 25.0), ptT(50.8, 18.0), ptT(49.8, 9.0), ptT(48.8, 0.0), ptT(43.0, 0.0), ptT(33.4, 0), ptT(0, 0)] },
    // Narrow west side passage (porta Libitinensis): West Piazzale -> west arch -> arena west gate -> arena center
    { id: "west-passage", kind: "tunnel", points: [ptT(0, 56), ptT(0, 52), ptT(0, 44), ptT(0, 36), ptT(0, 29), ptT(0, 24), ptT(0, 17.55), ptT(0, 0)] },
    // WNW double projecting staircase (P-LOD space-88 & space-89) -> upper walkway & summa cavea
    { id: "stair-wnw-north", kind: "stair", points: [ptE(-67.5, 26.5, 0), ptE(-58.5, 38.0, upperH), ptE(-53.5, 34.5, upperH)] },
    { id: "stair-wnw-south", kind: "stair", points: [ptE(-46.5, 46.8, 0), ptE(-56.5, 39.8, upperH), ptE(-53.5, 34.5, upperH)] },
    // WSW double projecting staircase (P-LOD space-90 & space-91) -> upper walkway & summa cavea
    { id: "stair-wsw-north", kind: "stair", points: [ptE(-6.0, 54.0, 0), ptE(7.5, 54.0, upperH), ptE(7.5, 48.5, upperH)] },
    { id: "stair-wsw-south", kind: "stair", points: [ptE(22.0, 53.5, 0), ptE(7.5, 54.0, upperH), ptE(7.5, 48.5, upperH)] },
    // NNE single projecting staircase (P-LOD space-87 beside Torre VI) -> upper walkway
    { id: "stair-nne-single", kind: "stair", points: [ptE(-62.0, -34.0, 0), ptE(-53.0, -42.0, upperH), ptE(-50.5, -38.5, upperH)] },
    // SSE single projecting staircase (P-LOD space-92 beside Torre IV) -> upper walkway
    { id: "stair-sse-single", kind: "stair", points: [ptE(60.5, 35.5, 0), ptE(67.0, 27.5, upperH), ptE(61.5, 25.5, upperH)] },
  ];
}
