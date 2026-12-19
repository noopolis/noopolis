// Surveyed specifications for Pompeii AD 79 city gates and immediate approach tombs.
// Coordinates in P-LOD scene units (1 unit = 2.4 m; OSM registered via osmToPlodPoint).
// Sources: P-LOD/PBMP (CC BY), OpenStreetMap (ODbL), Mau 1899 Ch. XXXII & Pt IV (PD),
// van der Graaff 2019 & Poehler 2017 (facts only).
import type { AncientPalette, CitySolids } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import { pompeiiPalette } from "./skin-pompeii-materials.ts";
import type { Point2 } from "./street-path-types.ts";

/** AD 79 gate masonry pigments mapped to exact procedural ancient finishes. */
export const GATE_COLORS = {
  incertum: "#988b76",
  yellowTuff: "#b09674",
  greyTuff: C.tuff,
  greyTuffDark: C.tuffDark,
  sarno: C.limestone,
  travertine: C.travertine,
  brick: C.brick,
  brickDark: C.brickDark,
  stucco: "#e5dcc8",
  plaster: C.plaster,
  ochre: C.ochre,
  red: C.pompeianRed,
  marble: C.marble,
  marbleShade: C.marbleShade,
  basalt: C.basalt,
  timber: C.timber,
  terracotta: C.terracotta,
  terracottaDark: C.terracottaDark,
  shade: C.shade,
} as const;

export const GATE_PALETTE: AncientPalette = {
  ...pompeiiPalette,
  [GATE_COLORS.incertum]: "incertum",
  [GATE_COLORS.yellowTuff]: "yellowTuff",
  [GATE_COLORS.stucco]: "plaster",
};

/** Runs a gate builder with AD 79 masonry finishes (incertum, yellowTuff, greyTuff, sarno, latericium, stucco). */
export function withGateFinishes<T>(m: CitySolids, draw: () => T): T {
  const prev = m.finishes;
  m.finishes = GATE_PALETTE;
  try { return draw(); } finally { m.finishes = prev; }
}

export type GateKind = "triple" | "marina" | "vesuvio" | "bastion" | "disputed";

export interface PompeiiGateSpec {
  readonly id: string;
  readonly name: string;
  readonly kind: GateKind;
  readonly attested: boolean;
  /** Surveyed gate centre in P-LOD scene units. */
  readonly centre: Point2;
  /** Outward road direction (from inside city toward countryside) in scene degrees (0=+X, 90=+Z). */
  readonly outDeg: number;
  /** Total gatehouse width across road (metres). */
  readonly widthM: number;
  /** Core gatehouse length along road (metres). */
  readonly depthM: number;
  /** Clear central cart/roadway passage width (metres). */
  readonly clearSpanM: number;
  /** Vaulted passage depth (metres); for Ercolano, each outer/inner arch bay depth. */
  readonly vaultDepthM: number;
  /** Clear pedestrian side passage width (metres), when separate footways exist. */
  readonly sideFootwayM?: number;
  /** Outer projecting bastion corridor length on +u (left outward) and -u (right outward) sides (metres). */
  readonly outerBastionM: readonly [leftM: number, rightM: number];
  /** Wall tie-in lateral extent [leftTieM, rightTieM] to meet adjacent standing curtain walls (metres). */
  readonly wallTieM: readonly [leftM: number, rightM: number];
  /** Local (u, v) metre box [uMin, uMax, vMin, vMax] in which blocking unnamed ruin walls are skipped. */
  readonly wallSkipBox?: readonly [number, number, number, number];
  /** Expanded local (u, v) metre box [uMin, uMax, vMin, vMax] for BackdropIndex tile bounds. */
  readonly boundsM: readonly [number, number, number, number];
  /** True when historical evidence attests wheeled cart traffic passing through the gate. */
  readonly carriesCarts: boolean;
}

export type TombShape = "niche" | "schola" | "altar" | "tholos" | "aedicula" | "exedra" | "cippus";

export interface NecropolisTombSpec {
  readonly label: string;
  readonly centre: Point2;
  readonly widthM: number;
  readonly depthM: number;
  readonly heightM: number;
  /** Facing yaw in radians (ancientFrame convention: +v faces the road). */
  readonly yawDeg: number;
  readonly shape: TombShape;
}

export interface GateFrame {
  readonly centre: Point2;
  readonly yaw: number;
  readonly uAxis: Point2;
  readonly vAxis: Point2;
  at(uM: number, vM: number): Point2;
  toUV(p: Point2): Point2;
}

/**
 * Local metre frame aligned to ancientFrame(centre, base, yaw):
 * +v points OUTWARD along `outDeg` (from city to countryside);
 * +u points LEFT when facing outward.
 */
export function gateFrame(centre: Point2, outDeg: number): GateFrame {
  const outRad = (outDeg * Math.PI) / 180;
  const yaw = outRad - Math.PI / 2;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const uAxis: Point2 = [c, s];
  const vAxis: Point2 = [-s, c];
  return {
    centre,
    yaw,
    uAxis,
    vAxis,
    at: (uM, vM) => [centre[0] + (c * uM - s * vM) / M, centre[1] + (s * uM + c * vM) / M],
    toUV: ([x, z]) => {
      const dx = (x - centre[0]) * M, dz = (z - centre[1]) * M;
      return [dx * c + dz * s, -dx * s + dz * c];
    },
  };
}

export const gateGrade = (map: CityMap, p: Point2): number => GROUND_Y + map.groundOffset(p[0], p[1]);

export const POMPEII_GATE_SPECS: Readonly<Record<string, PompeiiGateSpec>> = {
  "Porta di Ercolano": {
    id: "porta-ercolano",
    name: "Porta di Ercolano",
    kind: "triple",
    attested: true,
    centre: [-260.0, -37.68],
    outDeg: -156.2,
    widthM: 12.8,
    depthM: 18.3,
    clearSpanM: 4.45,
    vaultDepthM: 3.5,
    sideFootwayM: 1.37,
    outerBastionM: [0, 0],
    wallTieM: [3.2, 10.5],
    wallSkipBox: [-10, 10, -10, 30],
    boundsM: [-22, 28, -14, 48],
    carriesCarts: true,
  },
  "Porta Marina": {
    id: "porta-marina",
    name: "Porta Marina",
    kind: "marina",
    attested: true,
    centre: [-190.75, 113.25],
    outDeg: 163.5,
    widthM: 10.3,
    depthM: 34.3,
    clearSpanM: 3.3,
    vaultDepthM: 34.3,
    sideFootwayM: 1.75,
    outerBastionM: [0, 0],
    wallTieM: [0, 0],
    boundsM: [-10, 10, -20, 22],
    carriesCarts: false,
  },
  "Porta Vesuvio": {
    id: "porta-vesuvio",
    name: "Porta Vesuvio",
    kind: "vesuvio",
    attested: true,
    centre: [-158.33, -110.77],
    outDeg: -123.2,
    widthM: 14.0,
    depthM: 10.2,
    clearSpanM: 4.65,
    vaultDepthM: 3.8,
    outerBastionM: [6.4, 5.2],
    wallTieM: [13.5, 16.5],
    wallSkipBox: [-9.5, 9.5, -8, 12],
    boundsM: [-19, 17, -10, 14],
    carriesCarts: true,
  },
  "Porta Nola": {
    id: "porta-nola",
    name: "Porta Nola",
    kind: "bastion",
    attested: true,
    centre: [76.55, -125.70],
    outDeg: -32.4,
    widthM: 9.6,
    depthM: 5.4,
    clearSpanM: 3.5,
    vaultDepthM: 5.4,
    outerBastionM: [16.5, 31.0],
    wallTieM: [6.5, 9.5],
    wallSkipBox: [-3.2, 3.2, -5, 38],
    boundsM: [-18, 16, -12, 42],
    carriesCarts: true,
  },
  "Porta Sarno": {
    id: "porta-sarno",
    name: "Porta Sarno",
    kind: "bastion",
    attested: true,
    centre: [204.3, -83.71],
    outDeg: -29.0,
    widthM: 9.6,
    depthM: 5.8,
    clearSpanM: 3.6,
    vaultDepthM: 5.8,
    outerBastionM: [17.8, 19.2],
    wallTieM: [7.5, 12.0],
    wallSkipBox: [-4.5, 4.5, -5, 25],
    boundsM: [-15, 14, -10, 26],
    carriesCarts: true,
  },
  "Porta Nocera": {
    id: "porta-nocera",
    name: "Porta Nocera",
    kind: "bastion",
    attested: true,
    centre: [169.75, 68.60],
    outDeg: 58.5,
    widthM: 9.6,
    depthM: 5.9,
    clearSpanM: 3.7,
    vaultDepthM: 5.9,
    outerBastionM: [12.4, 12.4],
    wallTieM: [7.5, 10.5],
    wallSkipBox: [-4.8, 4.8, -5, 18],
    boundsM: [-32, 34, -10, 68],
    carriesCarts: true,
  },
  "Porta di Stabia": {
    id: "porta-stabia",
    name: "Porta di Stabia",
    kind: "bastion",
    attested: true,
    centre: [47.46, 123.23],
    outDeg: 57.0,
    widthM: 9.6,
    depthM: 6.0,
    clearSpanM: 3.7,
    vaultDepthM: 6.0,
    outerBastionM: [16.5, 14.0],
    wallTieM: [8.5, 9.5],
    wallSkipBox: [-5.0, 5.0, -5, 22],
    boundsM: [-14, 14, -12, 24],
    carriesCarts: true,
  },
};

/** Disputed northern gate hypothesized by Fiorelli; proven continuous wall + Torre IX (1993-2002 excavations). */
export const PORTA_DI_CAPUA_AUDIT: PompeiiGateSpec = {
  id: "porta-di-capua",
  name: "Porta di Capua",
  kind: "disputed",
  attested: false,
  centre: [-64.09, -150.51],
  outDeg: -75.0,
  widthM: 0,
  depthM: 0,
  clearSpanM: 0,
  vaultDepthM: 0,
  outerBastionM: [0, 0],
  wallTieM: [0, 0],
  boundsM: [0, 0, 0, 0],
  carriesCarts: false,
};

// Registered OSM footprints for immediate Via dei Sepolcri tombs touching the Porta di Ercolano approach (shape only).
export const ERCOLANO_TOMBS: readonly NecropolisTombSpec[] = [
  // SW side (left exiting gate, facing NNE toward Via dei Sepolcri)
  { label: "Tomb of M. Cerrinius Restitutus", centre: [-267.63, -36.69], widthM: 3.2, depthM: 2.4, heightM: 3.2, yawDeg: -156, shape: "niche" },
  { label: "Schola Tomb of Aulus Veius", centre: [-269.37, -37.05], widthM: 5.8, depthM: 3.2, heightM: 1.7, yawDeg: -158, shape: "schola" },
  { label: "Tomb of M. Porcius", centre: [-271.47, -37.48], widthM: 5.6, depthM: 5.2, heightM: 4.4, yawDeg: -158, shape: "altar" },
  { label: "Schola Tomb of Mamia", centre: [-274.53, -39.06], widthM: 5.6, depthM: 3.6, heightM: 1.8, yawDeg: -156, shape: "schola" },
  { label: "Tomb of the Gens Istacidia", centre: [-276.18, -34.11], widthM: 5.0, depthM: 4.8, heightM: 5.8, yawDeg: -157, shape: "tholos" },
  // NE side (right exiting gate, facing SSW toward Via dei Sepolcri)
  { label: "Tomb HGN01", centre: [-265.76, -42.64], widthM: 4.8, depthM: 3.2, heightM: 3.8, yawDeg: 22, shape: "altar" },
  { label: "Tomb of T. Terentius Felix", centre: [-270.34, -45.12], widthM: 5.0, depthM: 3.2, heightM: 4.1, yawDeg: 24, shape: "altar" },
  { label: "Tomb HGN03", centre: [-272.05, -44.2], widthM: 4.4, depthM: 1.8, heightM: 1.5, yawDeg: 18, shape: "schola" },
  { label: "Tomb of Spurianus and Garland Tomb", centre: [-275.01, -46.16], widthM: 6.4, depthM: 4.8, heightM: 5.2, yawDeg: 24, shape: "aedicula" },
];

// Registered OSM footprints for immediate Porta Nocera necropolis tombs touching the Via Nocera exit (shape only).
export const NOCERA_TOMBS: readonly NecropolisTombSpec[] = [
  { label: "Cippus of Suedius Clemens", centre: [178.67, 84.17], widthM: 1.1, depthM: 1.1, heightM: 1.9, yawDeg: -122, shape: "cippus" },
  { label: "Tomb of Eumachia", centre: [174.64, 93.36], widthM: 15.8, depthM: 8.2, heightM: 5.6, yawDeg: -116, shape: "exedra" },
  { label: "Tomb of the Flavii", centre: [177.87, 88.41], widthM: 7.8, depthM: 3.6, heightM: 5.4, yawDeg: -120, shape: "aedicula" },
  { label: "Tomb of the Clodii", centre: [179.89, 87.47], widthM: 4.8, depthM: 3.2, heightM: 4.2, yawDeg: -122, shape: "aedicula" },
  { label: "Tomb of Marcus Octavius", centre: [169.81, 93.09], widthM: 4.2, depthM: 3.2, heightM: 4.0, yawDeg: -114, shape: "altar" },
  { label: "Tomb of L. Ceius Serapio", centre: [182.74, 90.07], widthM: 4.2, depthM: 4.0, heightM: 4.8, yawDeg: -121, shape: "tholos" },
  { label: "Tomb of the Finanziatore", centre: [188.22, 87.04], widthM: 7.2, depthM: 4.4, heightM: 5.2, yawDeg: -118, shape: "aedicula" },
  { label: "Nocera North Tomb EN01", centre: [184.96, 80.53], widthM: 3.8, depthM: 3.0, heightM: 4.4, yawDeg: 60, shape: "aedicula" },
  { label: "Tomb of Lucius Cellius", centre: [186.38, 79.84], widthM: 3.0, depthM: 2.5, heightM: 3.8, yawDeg: 60, shape: "altar" },
  { label: "Nocera North Tomb EN03", centre: [187.68, 79.09], widthM: 3.0, depthM: 2.5, heightM: 4.2, yawDeg: 60, shape: "aedicula" },
  { label: "Tomb of Aninia Didime", centre: [189.28, 78.97], widthM: 3.2, depthM: 2.6, heightM: 3.9, yawDeg: 61, shape: "altar" },
];

/** Returns building indices of unnamed wall segments (or overlapping generic tombs) that obstruct a gate. */
export function gateSkippedBuildings(map: CityMap, b: MapBuilding): number[] {
  const spec = b.name ? POMPEII_GATE_SPECS[b.name] : undefined;
  if (!spec?.wallSkipBox) return [];
  const f = gateFrame(spec.centre, spec.outDeg);
  const [uMin, uMax, vMin, vMax] = spec.wallSkipBox;
  const hitBox = (p: Point2): boolean => {
    const [u, v] = f.toUV(p);
    return u >= uMin && u <= uMax && v >= vMin && v <= vMax;
  };
  const out: number[] = [];
  for (const other of map.buildings) {
    if (other.hidden || other.index === b.index || other.name) continue;
    const isWall = other.use === "ruin";
    // Skip misaligned generic baked civic tomb boxes only where Porta Nocera draws surveyed necropolis shapes.
    const isNoceraClashTomb = spec.id === "porta-nocera" && other.use === "civic"
      && Math.hypot(other.centre[0] - 190.65, other.centre[1] - 77.85) < 4;
    if (!isWall && !isNoceraClashTomb) continue;
    const ring = other.rings[0];
    if (!ring || ring.length < 3) continue;
    if (isNoceraClashTomb) { out.push(other.index); continue; }
    if (hitBox(other.centre) || ring.some(hitBox)) { out.push(other.index); continue; }
    for (let i = 0; i < ring.length; i++) {
      const p0 = ring[i]!, p1 = ring[(i + 1) % ring.length]!;
      if (hitBox([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2])) { out.push(other.index); break; }
    }
  }
  return out;
}

/** World-space 2D bounds [minX, maxX, minZ, maxZ] covering a gate, its wall tie-ins and approach tombs. */
export function gateBounds(b: MapBuilding): readonly [number, number, number, number] {
  const spec = b.name ? POMPEII_GATE_SPECS[b.name] : undefined;
  if (!spec) return b.box;
  const f = gateFrame(spec.centre, spec.outDeg);
  const [u0, u1, v0, v1] = spec.boundsM;
  const pts: Point2[] = [
    ...(b.rings[0] ?? []),
    f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1),
  ];
  let l = Infinity, r = -Infinity, n = Infinity, far = -Infinity;
  for (const [x, z] of pts) {
    if (x < l) l = x;
    if (x > r) r = x;
    if (z < n) n = z;
    if (z > far) far = z;
  }
  return [l, r, n, far];
}

/** Surveyed 2D footprint ring for picking and cutaway alignment on every attested Pompeii gate. */
export function gateSurveyedRings(b: MapBuilding): readonly (readonly Point2[])[] | undefined {
  const spec = b.name ? POMPEII_GATE_SPECS[b.name] : undefined;
  if (!spec) return undefined;
  const f = gateFrame(spec.centre, spec.outDeg);
  if (spec.id === "porta-ercolano") {
    // Matches the drawn triple-arched plan while staying strictly clear of VI.1.1 (b#310) on the inner NE flank.
    return [[f.at(-4.71, -9.15), f.at(6.3, -9.15), f.at(6.3, 9.35), f.at(-6.3, 9.35), f.at(-6.3, -1.0), f.at(-4.71, -1.0)]];
  }
  if (spec.id === "porta-stabia") {
    // Matches the recessed core gatehouse while staying clear of adjacent inner shop b#5 (u >= 3.9, v <= -2.3).
    return [[f.at(-4.8, -3.0), f.at(3.8, -3.0), f.at(3.8, -2.05), f.at(4.8, -2.05), f.at(4.8, 3.0), f.at(-4.8, 3.0)]];
  }
  const hw = spec.widthM / 2, hd = spec.depthM / 2;
  return [[f.at(-hw, -hd), f.at(hw, -hd), f.at(hw, hd), f.at(-hw, hd)]];
}
