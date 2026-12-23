// Surveyed plan constants, elliptical frame, elevation profile and walk-graph helpers for the
// Amphitheatre of Pompeii (II.6.1, c. 70 BC, AD 79 state).
// Sources:
// - Footprint, orientation, 80 upper gallery boxes and 6 external stair flights: P-LOD r2-i6-p1
//   (space-4, space-5..84, space-85..92; CC BY, p-lod.org).
// - Overall 135 x 104 m, arena 66.8 x 35.1 m, podium 2.18 m, 35 rows (5 ima + 12 media + 18 summa),
//   grey tuff seats, painted podium, velarium mast-rings: Mau 1899 Ch. XXIX (PD); Golvin 1988; Bomgardner 2000 (facts).
import { ancientPaint, type Material } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y, WALK_Y } from "./city-map-levels.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const TAU = Math.PI * 2;
export const mToU = (metres: number): number => metres / M;

/**
 * Walking-surface datum on terrain maps: 0.005 units (1.2 cm) below street-walker feet (WALK_Y + 0.06)
 * so walkers stand visibly on top of the sunken arena sand and basalt tunnel ramps without sinking or floating.
 */
export const WALKER_GROUND_Y = WALK_Y + 0.055;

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

export interface StairFlightSpec {
  readonly id: string;
  readonly spaceId: string;
  readonly label: string;
  /** Inner lower foot (u, v in metres) matching P-LOD space-87..92 inner edge. */
  readonly footUV: readonly [number, number];
  /** Inner upper top (u, v in metres) matching P-LOD space-87..92 inner edge. */
  readonly topUV: readonly [number, number];
  readonly widthM: number;
  readonly arches: number;
  /** Optional custom arch bay split fractions along [0..1] (used on space-90 to center Arch 1 over u=0 west passage). */
  readonly archSplit?: number | undefined;
}

export interface StairLandingSpec {
  readonly id: string;
  readonly aUV: readonly [number, number];
  readonly bUV: readonly [number, number];
  readonly widthM: number;
  readonly bridgeIn: number;
  readonly arches: number;
  /** Bay index(es) left open in the outer upper terrace parapet where this landing joins. */
  readonly openBays: readonly number[];
}

export interface AmphitheatrePlanSpec {
  readonly cx: number;
  readonly cz: number;
  readonly ux: number;
  readonly uz: number;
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
  arenaElevationM: 17.9,
  exteriorDatumM: 23.3,
  arenaDepthBelowExtM: 5.4,
  podiumHeightM: 2.18,
  podiumWidthM: 0.9,
  lowerWallHeightM: 8.6,
  summaParapetTopAboveExtM: 11.9,
  bays: 60,
  totalRows: 35,
  tiers: [
    // Ima cavea: 5 wide honour rows for magistrates/decurions (Mau 1899 Ch. XXIX).
    { id: "ima", rows: 5, rStartM: 0.9, rowDepthM: 0.9, yStartM: 2.18, rowRiseM: 0.34, scalaeCount: 6 },
    // Lower praecinctio (r 5.4..7.0 m, balteus wall +1.02 m -> y = 4.90 m).
    // Media cavea: 12 rows (Mau 1899 Ch. XXIX).
    { id: "media", rows: 12, rStartM: 7.0, rowDepthM: 0.8, yStartM: 4.9, rowRiseM: 0.33, scalaeCount: 12 },
    // Upper praecinctio (r 16.6..18.1 m, balteus wall +0.84 m -> y = 9.70 m).
    // Summa cavea: 18 rows reaching r = 29.8 m (126.4 x 94.7 m, matching P-LOD 80 box inner line), y = 14.38 m above arena.
    { id: "summa", rows: 18, rStartM: 18.1, rowDepthM: 0.65, yStartM: 9.7, rowRiseM: 0.26, scalaeCount: 20 },
  ],
};

/**
 * Exact 6 external projecting stair flights aligned directly to surveyed P-LOD r2-i6-p1-space-87..92
 * (< 0.25 m centroid residual on all 6 flights; zero inner-edge intrusion into outer buttress ellipse).
 */
export const AMPHITHEATRE_STAIRS: readonly StairFlightSpec[] = [
  { id: "stair-nne-single", spaceId: "r2-i6-p1-space-87", label: "NNE single", footUV: [-61.0, -32.9], topUV: [-52.0, -40.9], widthM: 2.0, arches: 3 },
  { id: "stair-wnw-north", spaceId: "r2-i6-p1-space-88", label: "WNW north", footUV: [-66.75, 26.68], topUV: [-60.24, 35.76], widthM: 2.0, arches: 3 },
  { id: "stair-wnw-south", spaceId: "r2-i6-p1-space-89", label: "WNW south", footUV: [-45.96, 46.62], topUV: [-54.36, 41.27], widthM: 2.0, arches: 3 },
  { id: "stair-wsw-north", spaceId: "r2-i6-p1-space-90", label: "WSW north", footUV: [-5.98, 52.01], topUV: [3.37, 51.83], widthM: 2.0, arches: 2, archSplit: 0.42 },
  { id: "stair-wsw-south", spaceId: "r2-i6-p1-space-91", label: "WSW south", footUV: [21.72, 51.78], topUV: [11.26, 51.86], widthM: 2.0, arches: 3 },
  { id: "stair-sse-single", spaceId: "r2-i6-p1-space-92", label: "SSE single", footUV: [59.94, 35.65], topUV: [66.15, 27.78], widthM: 2.0, arches: 3 },
];

/** Four arched upper stair landings joining the 6 projecting flights flush into open outer-terrace bays. */
export const AMPHITHEATRE_LANDINGS: readonly StairLandingSpec[] = [
  { id: "WSW-landing", aUV: [3.37, 51.83], bUV: [11.26, 51.86], widthM: 2.0, bridgeIn: -2.2, arches: 2, openBays: [14] },
  { id: "WNW-landing", aUV: [-60.24, 35.76], bUV: [-54.36, 41.27], widthM: 2.0, bridgeIn: -8.4, arches: 2, openBays: [23, 24] },
  { id: "NNE-landing", aUV: [-52.0, -40.9], bUV: [-47.2, -43.5], widthM: 2.0, bridgeIn: -6.6, arches: 1, openBays: [38] },
  { id: "SSE-landing", aUV: [66.15, 27.78], bUV: [67.9, 22.8], widthM: 2.0, bridgeIn: -7.4, arches: 1, openBays: [4] },
];

/** Outer upper-terrace parapet bay indices left open where the 4 stair landings join. */
export const OPEN_LANDING_BAYS: ReadonlySet<number> = new Set(AMPHITHEATRE_LANDINGS.flatMap((l) => l.openBays));

/** Bay indices carrying human-scale arched subterranean crypta vomitoria onto the lower praecinctio. */
export const VOMITORIUM_BAYS: ReadonlySet<number> = new Set([3, 8, 13, 18, 23, 27, 33, 38, 43, 48, 53, 57]);

/** Material swatches per surface, tagged with procedural ancient finishes (ancient-finish-chunks.ts). */
export const AMPH_MAT: Readonly<Record<string, Material>> = {
  incertum: ancientPaint("incertum", "#8d8270"),
  incertumDark: ancientPaint("incertum", "#736959"),
  greyTuff: ancientPaint("greyTuff", "#9a8e7a"),
  greyTuffDark: ancientPaint("greyTuff", "#7e7361"),
  yellowTuff: ancientPaint("yellowTuff", "#baa073"),
  // The squared blocks of its arches and piers: a brownish tuff in the detailed look, the golden stone in the others.
  brownTuff: ancientPaint("brownTuff", "#baa073"),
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
  at(uM: number, vM: number): Point2;
  ptArena(uM: number, vM: number, hAboveArenaM: number): Point3;
  ptExt(uM: number, vM: number, hAboveExtM: number): Point3;
  ringAt(radialM: number, theta: number): Point2;
  normalAt(theta: number): Point2;
  groundY(uM: number, vM: number): number;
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
    ? WALKER_GROUND_Y + P.arenaElevationM / M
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
    tunnelFloorY: (uM, vM): number => {
      const [x, z] = at(uM, vM);
      const g = map.hasTerrain ? WALKER_GROUND_Y + map.groundOffset(x, z) : GROUND_Y + (b?.base ?? 0) + 0.08;
      return Math.max(arenaY, g);
    },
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
  const deg = (((i * 360) / bays) + 540) % 360 - 180;
  return deg >= -132 && deg <= 24;
}

/** Computes tangent and outward unit vectors in local (u, v) metres for an external stair flight or landing. */
export function stairAxes(
  aUV: readonly [number, number],
  bUV: readonly [number, number],
): { len: number; tu: number; tv: number; nu: number; nv: number } {
  const du = bUV[0] - aUV[0], dv = bUV[1] - aUV[1], len = Math.hypot(du, dv) || 1;
  const tu = du / len, tv = dv / len;
  let nu = -tv, nv = tu;
  if (nu * (aUV[0] + bUV[0]) + nv * (aUV[1] + bUV[1]) < 0) { nu = -nu; nv = -nv; }
  return { len, tu, tv, nu, nv };
}

/** Returns the trimmed angular interval [a0, a1] for bay `i` after cutting exact arena gate openings, or null if fully cut. */
export function clipBayForGate(i: number, a0: number, a1: number, radialM: number, hM: number): readonly [number, number] | null {
  const b = AMPHITHEATRE_PLAN.bays;
  const idx = ((i % b) + b) % b;
  const bRad = AMPHITHEATRE_PLAN.arenaMinorM / 2 + radialM;
  // North (around pi) & South (around 0) axial tunnels: 4.5 m clear width (|v| < 2.25 m) across r < 9.45 m, h < 5.95 m.
  if (radialM < 9.45 && hM < 5.95) {
    const cutAng = Math.asin(Math.min(0.95, 2.25 / bRad));
    if (idx === 0 || idx === 30) return null;
    if (idx === 1) return cutAng >= a1 ? null : [Math.max(a0, cutAng), a1];
    if (idx === b - 1) return -cutAng <= a0 ? null : [a0, Math.min(a1, -cutAng)];
    if (idx === 29) return Math.PI - cutAng <= a0 ? null : [a0, Math.min(a1, Math.PI - cutAng)];
    if (idx === 31) return Math.PI + cutAng >= a1 ? null : [Math.max(a0, Math.PI + cutAng), a1];
  }
  // West narrow passage (porta Libitinensis, bay 15 centered on pi/2): 2.2 m clear width across r < 7.0 m, h < 4.9 m.
  if (idx === 15 && radialM < 7.0 && hM < 4.9) return null;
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
  const upperH = AMPHITHEATRE_PLAN.lowerWallHeightM;
  const stairs: AmphitheatreRoute[] = AMPHITHEATRE_STAIRS.map((st) => {
    const { nu, nv } = stairAxes(st.footUV, st.topUV);
    const halfW = st.widthM * 0.5;
    const fU = st.footUV[0] + nu * halfW, fV = st.footUV[1] + nv * halfW;
    const tU = st.topUV[0] + nu * halfW, tV = st.topUV[1] + nv * halfW;
    const inU = st.topUV[0] - nu * 3.0, inV = st.topUV[1] - nv * 3.0;
    return { id: st.id, kind: "stair", points: [f.ptExt(fU, fV, 0), f.ptExt(tU, tV, upperH), f.ptExt(inU, inV, upperH)] };
  });
  return [
    { id: "north-tunnel", kind: "tunnel", points: [ptT(-74, 0), ptT(-67.5, 0), ptT(-59, 0), ptT(-50, 0), ptT(-43, 0), ptT(-33.4, 0), ptT(0, 0)] },
    { id: "south-tunnel", kind: "tunnel", points: [ptT(54.5, 39.5), ptT(50.2, 34.6), ptT(48.9, 33.4), ptT(50.0, 25.0), ptT(50.8, 18.0), ptT(49.8, 9.0), ptT(48.8, 0.0), ptT(43.0, 0.0), ptT(33.4, 0), ptT(0, 0)] },
    { id: "west-passage", kind: "tunnel", points: [ptT(0, 56), ptT(0, 52), ptT(0, 44), ptT(0, 36), ptT(0, 29), ptT(0, 24), ptT(0, 17.55), ptT(0, 0)] },
    ...stairs,
  ];
}
