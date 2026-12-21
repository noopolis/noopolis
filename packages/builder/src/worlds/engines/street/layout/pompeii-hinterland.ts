// Pompeii (AD 79) hinterland layout: extra-mural gate roads, roadside necropolises, agricultural
// olive groves and vineyards, and a conjectural Sarno River port (Bottaro / Pagus Maritimus candidate).
// Pure layout module (no three.js, no DOM).
//
// Historical grounding & conjecture boundary:
// - Ancient shoreline (~750-950 m SW of Porta Marina) and Sarno River channel (~900-1,100 m S of the
//   walls) follow Pescatore et al. (2001), Stefani & Di Maio (2003), and Cinque & Irollo (2004).
// - The exact AD 79 harbor location remains debated among Bottaro, Moregine (Murecine), and the lower
//   Sarno lagoon/estuary. The Bottaro river-port complex modeled here is explicitly labeled conjectural
//   and illustrative; it never claims an exact excavated harbor plan or sits inside the city walls.
import { pointInRing } from "../../../shared/layout/index.ts";
import { CITY_UNIT, type CityHorizonFeaturesFile } from "./city-map-format.ts";
import type { TreeKind } from "./city-tree-species.ts";
import type { Point2 } from "./street-path-types.ts";

/** Structural subset of MapHorizon needed by hinterland queries (avoids circular import with city-map-data). */
export interface HinterlandHorizon {
  readonly bounds: readonly [number, number, number, number];
  readonly cols: number;
  readonly rows: number;
  readonly heights: Float32Array;
  readonly biomes: Uint8Array;
  readonly river?: readonly Point2[];
  readonly features?: CityHorizonFeaturesFile;
}

/** Structural subset of CityMap needed by hinterland queries (avoids circular import with city-map-data). */
export interface HinterlandMap {
  readonly city: string;
  readonly bounds: readonly [number, number, number, number];
  readonly outline: readonly Point2[];
  readonly trees: Point2[];
  readonly treeKinds?: readonly TreeKind[];
  readonly treeHeights?: readonly number[];
  readonly hasTerrain: boolean;
  groundOffset(x: number, z: number): number;
  readonly horizon?: HinterlandHorizon;
}

// Surveyed immediate gate tomb exclusion radii (metres) matching pompeii-gates-data.ts without circular import.
const GATE_EXCLUSION_ZONES: readonly { readonly centre: Point2; readonly radM: number }[] = [
  { centre: [-260.0, -37.68], radM: 54 },   // Porta di Ercolano
  { centre: [-190.75, 113.25], radM: 26 },  // Porta Marina
  { centre: [-158.33, -110.77], radM: 26 }, // Porta Vesuvio
  { centre: [76.55, -125.70], radM: 26 },   // Porta Nola
  { centre: [204.3, -83.71], radM: 26 },    // Porta Sarno
  { centre: [169.75, 68.60], radM: 70 },    // Porta Nocera
  { centre: [47.46, 123.23], radM: 26 },    // Porta di Stabia
];

/** Radius (scene units, ~1.73 km) within which olive and cypress trees use the instanced GLB/card pipeline. */
export const POMPEII_INSTANCED_TREE_RADIUS = 720;

export interface ConjecturalPortSpec {
  readonly id: string;
  readonly name: string;
  readonly status: "conjectural";
  readonly note: string;
  readonly candidateSites: readonly string[];
  readonly centre: Point2;
  readonly yaw: number;
  readonly connectedGate: string;
  readonly quayLengthM: number;
  readonly quayDepthM: number;
}

/** Plausible AD 79 fluvial-lagoon port on the north bank of the Sarno channel (Bottaro candidate, conjectural). */
export const POMPEII_SARNO_PORT: ConjecturalPortSpec = {
  id: "pompeii-sarno-port-bottaro",
  name: "Sarno River Port (Bottaro candidate, conjectural)",
  status: "conjectural",
  note: "Illustrative AD 79 fluvial-lagoon port at the Bottaro candidate site (~940 m S of Porta di Stabia); exact harbor location is debated across Bottaro, Moregine and the lower Sarno lagoon.",
  candidateSites: ["Bottaro / Pagus Maritimus", "Moregine (Murecine)", "Lower Sarno estuary / lagoon"],
  centre: [-120, 521],
  yaw: 0.06,
  connectedGate: "Porta di Stabia",
  quayLengthM: 185,
  quayDepthM: 22,
};

/** Navigable extra-mural or conjectural map site exposed in Find without creating an inhabited building. */
export interface CityLandmarkSite {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly keywords: string;
  readonly status: "conjectural";
  readonly note: string;
  readonly at: readonly [number, number, number];
  readonly span: number;
}

const POMPEII_LANDMARK_SITES: readonly CityLandmarkSite[] = [
  {
    id: POMPEII_SARNO_PORT.id,
    name: "Sarno River Port",
    detail: "Conjectural location & reconstruction · Bottaro candidate",
    keywords: "port harbor harbour sarno bottaro moregine river quay ships horrea lagoon conjectural reconstruction",
    status: POMPEII_SARNO_PORT.status,
    note: "Conjectural AD 79 location and reconstruction (Bottaro candidate, ~940 m south of Porta di Stabia). Exact harbor site is debated among Bottaro, Moregine and the lower Sarno lagoon.",
    at: [POMPEII_SARNO_PORT.centre[0], 0.4, POMPEII_SARNO_PORT.centre[1] + 4],
    span: 52,
  },
];

/** Returns navigable extra-mural landmark sites for a real city layout, empty for cities without any. */
export function cityLandmarkSites(layout: string | undefined): readonly CityLandmarkSite[] {
  return layout === "pompeii" ? POMPEII_LANDMARK_SITES : [];
}

export type HinterlandTombStyle = "schola" | "altar" | "aedicula" | "tholos" | "cippus";

export interface HinterlandNecropolisCorridor {
  readonly gateName: string;
  readonly roadName: string;
  readonly start: Point2;
  readonly end: Point2;
  readonly count: number;
  readonly offsetM: number;
  readonly seed: number;
  readonly status: "attested" | "inferred";
}

/** Roadside necropolis corridors lining the extra-mural roads outside Pompeii's 7 gates. */
export const POMPEII_HINTERLAND_NECROPOLES: readonly HinterlandNecropolisCorridor[] = [
  // Pilot corridor: Porta di Stabia -> Via Stabiana South (attested Porta Stabia necropolis + Alleii tombs).
  { gateName: "Porta di Stabia", roadName: "Via Stabiana (South)", start: [30, 165], end: [-38, 330], count: 16, offsetM: 7.4, seed: 401, status: "attested" },
  // Via dei Sepolcri outside Porta di Ercolano (beyond the immediate surveyed tomb zone).
  { gateName: "Porta di Ercolano", roadName: "Via dei Sepolcri", start: [-286, -50], end: [-392, -106], count: 18, offsetM: 7.4, seed: 101, status: "attested" },
  // Porta Nocera necropolis continuation east along Via Nuceria (beyond surveyed immediate tomb zone).
  { gateName: "Porta Nocera", roadName: "Via Nuceria", start: [204, 86], end: [390, 140], count: 22, offsetM: 7.6, seed: 211, status: "attested" },
  // Porta Vesuvio necropolis along Via Vesuviana north.
  { gateName: "Porta Vesuvio", roadName: "Via Vesuviana", start: [-168, -158], end: [-202, -310], count: 14, offsetM: 7.2, seed: 307, status: "attested" },
  // Necropolis of Porta Nola along Via Nolana NE.
  { gateName: "Porta Nola", roadName: "Via Nolana", start: [108, -162], end: [232, -295], count: 14, offsetM: 7.2, seed: 509, status: "attested" },
  // Necropolis of Porta Sarno along Via Sarnensis E.
  { gateName: "Porta Sarno", roadName: "Via Sarnensis", start: [282, -96], end: [430, -118], count: 12, offsetM: 7.0, seed: 613, status: "attested" },
  // Suburban tombs and villa approaches along Via Marina SW toward the ancient shore.
  { gateName: "Porta Marina", roadName: "Via Marina", start: [-265, 180], end: [-370, 305], count: 8, offsetM: 8.2, seed: 719, status: "inferred" },
];

/** Extra coastal/port road connectors linking the Sarno port quay and the Via Marina shore landing. */
export const POMPEII_HINTERLAND_EXTRA_ROADS: readonly { readonly name: string; readonly widthM: number; readonly pts: readonly Point2[] }[] = [
  // Coastal track along the AD 79 sandy shore ridge from Via Marina landing to the Bottaro Sarno port quay (conjectural).
  { name: "Via Maritima (conjectural shore link)", widthM: 4.8, pts: [[-425, 382], [-348, 442], [-255, 488], [-198, 506], [-120, 514]] },
  // Eastern riverside cart track leaving the Bottaro port along dry alluvial land north of the Sarno bank.
  { name: "Sarno North Bank Track (conjectural)", widthM: 4.2, pts: [[-75, 504], [-18, 486], [58, 456], [165, 424], [300, 398]] },
];

export interface HinterlandTree {
  readonly at: Point2;
  readonly kind: TreeKind;
  readonly heightM: number;
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 91.37 + 17.13) * 43758.5453;
  return s - Math.floor(s);
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distToRing(px: number, pz: number, ring: readonly Point2[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const d = distToSegment(px, pz, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
}

/** Samples the raw biome code from a MapHorizon grid at (x, z), or -1 outside bounds. */
export function horizonBiomeAt(hz: HinterlandHorizon, x: number, z: number): number {
  const [x0, x1, z0, z1] = hz.bounds;
  if (x <= x0 + 60 || x >= x1 - 60 || z <= z0 + 60 || z >= z1 - 60) return -1;
  const c = Math.max(0, Math.min(hz.cols - 1, Math.round(((x - x0) / (x1 - x0)) * (hz.cols - 1))));
  const r = Math.max(0, Math.min(hz.rows - 1, Math.round(((z - z0) / (z1 - z0)) * (hz.rows - 1))));
  return hz.biomes[r * hz.cols + c] ?? -1;
}

/**
 * Samples the triangulated horizon elevation at (x, z), including the 90-unit smooth join to map.groundOffset
 * at map.bounds so hinterland trees and structures sit flush on the rendered horizon surface.
 */
export function sampleHorizonElevation(map: HinterlandMap, x: number, z: number): number {
  const hz = map.horizon;
  if (!hz || hz.cols < 2 || hz.rows < 2) return map.hasTerrain ? map.groundOffset(x, z) : 0;
  const [ml, mr, mn, mf] = map.bounds;
  if (x >= ml && x <= mr && z >= mn && z <= mf) return map.hasTerrain ? map.groundOffset(x, z) : 0;
  const [x0, x1, z0, z1] = hz.bounds;
  const u = Math.max(0, Math.min(hz.cols - 1.0001, ((x - x0) / (x1 - x0)) * (hz.cols - 1)));
  const v = Math.max(0, Math.min(hz.rows - 1.0001, ((z - z0) / (z1 - z0)) * (hz.rows - 1)));
  const c0 = Math.floor(u), r0 = Math.floor(v), fx = u - c0, fz = v - r0;
  const i00 = r0 * hz.cols + c0;
  const h00 = hz.heights[i00]!, h10 = hz.heights[i00 + 1]!;
  const h01 = hz.heights[i00 + hz.cols]!, h11 = hz.heights[i00 + hz.cols + 1]!;
  const hzH = Math.abs(h00 - h11) <= Math.abs(h10 - h01)
    ? (fz >= fx ? h00 + (h01 - h00) * fz + (h11 - h01) * fx : h00 + (h10 - h00) * fx + (h11 - h10) * fz)
    : (fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz));
  if (!map.hasTerrain) return hzH;
  const cx = Math.max(ml, Math.min(mr, x)), cz = Math.max(mn, Math.min(mf, z));
  const dist = Math.hypot(x - cx, z - cz);
  if (dist >= 90) return hzH;
  const t = dist / 90, blend = t * t * (3 - 2 * t);
  const edgeH = map.groundOffset(cx, cz);
  return edgeH + (hzH - edgeH) * blend;
}

/** True when (x, z) lies outside Pompeii's city walls on dry, buildable hinterland ground (not sea, river, cliff, or ash cone). */
export function isPompeiiHinterlandLand(map: HinterlandMap, x: number, z: number, wallMarginU = 8): boolean {
  const hz = map.horizon;
  if (!hz) return false;
  if (map.outline.length >= 3) {
    if (pointInRing([x, z], map.outline)) return false;
    if (distToRing(x, z, map.outline) < wallMarginU) return false;
  }
  const biome = horizonBiomeAt(hz, x, z);
  if (biome < 0 || biome === 1 || biome === 2 || biome === 5 || biome === 6) return false;
  if (hz.river && hz.river.length >= 3 && pointInRing([x, z], hz.river)) return false;
  if (hz.river && hz.river.length >= 3 && distToRing(x, z, hz.river) < 6) return false;
  return true;
}

function nearAnyRoad(x: number, z: number, roads: readonly (readonly number[])[], minClearU: number): boolean {
  for (const road of roads) {
    for (let i = 1; i + 3 < road.length; i += 2) {
      if (distToSegment(x, z, road[i]!, road[i + 1]!, road[i + 2]!, road[i + 3]!) < minClearU) return true;
    }
  }
  for (const extra of POMPEII_HINTERLAND_EXTRA_ROADS) {
    for (let i = 0; i + 1 < extra.pts.length; i++) {
      const a = extra.pts[i]!, b = extra.pts[i + 1]!;
      if (distToSegment(x, z, a[0], a[1], b[0], b[1]) < minClearU) return true;
    }
  }
  return false;
}

/** True when (x, z) is inside an immediate surveyed gate tomb zone where bespoke gate builders draw tombs. */
export function inGateSurveyedZone(x: number, z: number): boolean {
  for (const zone of GATE_EXCLUSION_ZONES) {
    if (Math.hypot(x - zone.centre[0], z - zone.centre[1]) * CITY_UNIT <= zone.radM) return true;
  }
  return false;
}

/**
 * Collects Pompeii's near-to-mid hinterland olive groves, roadside cypresses, and coastal/port stone pines
 * for the existing instanced tree pipeline (cityTreeField -> shared/three/tree-field.ts).
 */
export function collectPompeiiHinterlandTrees(map: HinterlandMap): HinterlandTree[] {
  const features = map.city === "pompeii" ? map.horizon?.features : undefined;
  if (!features) return [];
  const out: HinterlandTree[] = [];
  const canPlant = (x: number, z: number, roadClearU = 6.5): boolean =>
    isPompeiiHinterlandLand(map, x, z, 9) && !nearAnyRoad(x, z, features.roads, roadClearU);

  // 1. Promote existing baked horizon olive (kind 6) and cypress (kind 7) items inside POMPEII_INSTANCED_TREE_RADIUS
  //    from blocky boxes into the real instanced GLB/card tree pipeline.
  const items = features.items;
  for (let i = 0; i + 6 < items.length; i += 7) {
    const x = items[i]!, z = items[i + 1]!, hM = items[i + 4]! * 0.1 * CITY_UNIT, kind = items[i + 6]!;
    if (kind !== 6 && kind !== 7) continue;
    if (Math.hypot(x, z) > POMPEII_INSTANCED_TREE_RADIUS) continue;
    if (!isPompeiiHinterlandLand(map, x, z, 6)) continue;
    out.push({ at: [x, z], kind: kind === 6 ? "olive" : "cypress", heightM: kind === 6 ? Math.max(5.5, Math.min(8.5, hM)) : Math.max(9.5, Math.min(14.5, hM)) });
  }

  // 2. Roadside columnar cypresses flanking the 7 gate necropolis corridors (Roman funerary landscape).
  for (const corr of POMPEII_HINTERLAND_NECROPOLES) {
    const [ax, az] = corr.start, [bx, bz] = corr.end;
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const offU = (corr.offsetM + 3.6) / CITY_UNIT;
    const steps = Math.max(4, Math.floor(corr.count * 0.6));
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const side = i % 2 === 0 ? 1 : -1;
      const cx = ax + dx * t + nx * offU * side;
      const cz = az + dz * t + nz * offU * side;
      if (inGateSurveyedZone(cx, cz) || !canPlant(cx, cz, 4.2)) continue;
      const r = hash01(corr.seed + i * 17);
      out.push({ at: [cx, cz], kind: "cypress", heightM: 10.5 + r * 3.8 });
    }
  }

  // 3. Near-hinterland olive groves filling the previously bare agricultural apron outside the walls
  //    (south plain between Porta di Stabia / Porta Nocera and the Sarno River, plus east, north, and west).
  const groveCenters: readonly { readonly at: Point2; readonly cols: number; readonly rows: number; readonly yaw: number; readonly seed: number }[] = [
    // Immediate suburban south/SW belt outside Porta di Stabia, Quadriporticus, and Porta Marina.
    { at: [-65, 195], cols: 4, rows: 3, yaw: 0.16, seed: 1061 },
    { at: [105, 175], cols: 4, rows: 3, yaw: 0.18, seed: 1081 },
    { at: [-165, 225], cols: 4, rows: 3, yaw: 0.14, seed: 1091 },
    // South plain flanking Via Stabiana South -> Sarno port (pilot sector).
    { at: [10, 245], cols: 4, rows: 3, yaw: 0.18, seed: 1101 },
    { at: [-95, 255], cols: 4, rows: 3, yaw: 0.22, seed: 1121 },
    { at: [125, 230], cols: 4, rows: 3, yaw: 0.15, seed: 1141 },
    { at: [-165, 345], cols: 4, rows: 3, yaw: 0.12, seed: 1161 },
    { at: [35, 375], cols: 4, rows: 3, yaw: 0.20, seed: 1181 },
    { at: [195, 310], cols: 4, rows: 3, yaw: 0.24, seed: 1201 },
    { at: [-45, 445], cols: 4, rows: 2, yaw: 0.12, seed: 1211 },
    // East & NE plain outside Porta Nocera, Porta Sarno, Porta Nola.
    { at: [295, 25], cols: 4, rows: 3, yaw: 0.22, seed: 1215 },
    { at: [355, 18], cols: 4, rows: 3, yaw: 0.24, seed: 1221 },
    { at: [350, -175], cols: 4, rows: 3, yaw: 0.22, seed: 1241 },
    { at: [175, -245], cols: 4, rows: 3, yaw: 0.24, seed: 1261 },
    // North & NW slopes outside Porta Vesuvio and Porta di Ercolano.
    { at: [-55, -235], cols: 4, rows: 3, yaw: 0.24, seed: 1281 },
    { at: [-270, -210], cols: 4, rows: 3, yaw: 0.20, seed: 1301 },
    { at: [-320, 25], cols: 4, rows: 3, yaw: 0.18, seed: 1311 },
    // West / SW terrace outside Porta Marina descending toward the ancient shore.
    { at: [-340, 120], cols: 3, rows: 3, yaw: 0.16, seed: 1321 },
    { at: [-280, 260], cols: 3, rows: 3, yaw: 0.14, seed: 1341 },
  ];
  for (const grove of groveCenters) {
    const ca = Math.cos(grove.yaw), sa = Math.sin(grove.yaw);
    const stepU = 13.5 / CITY_UNIT; // ~13.5 m traditional Roman olive orchard spacing
    for (let c = 0; c < grove.cols; c++) {
      for (let r = 0; r < grove.rows; r++) {
        const j = hash01(grove.seed + c * 13 + r * 31);
        const lu = (c - (grove.cols - 1) * 0.5) * stepU + (j - 0.5) * 1.4;
        const lv = (r - (grove.rows - 1) * 0.5) * stepU + (hash01(grove.seed + c * 29 + r * 7) - 0.5) * 1.4;
        const ox = grove.at[0] + lu * ca - lv * sa;
        const oz = grove.at[1] + lu * sa + lv * ca;
        if (!canPlant(ox, oz, 7.5)) continue;
        out.push({ at: [ox, oz], kind: "olive", heightM: 5.8 + j * 2.4 });
      }
    }
  }

  // 4. Coastal Mediterranean stone pines and cypresses framing the conjectural Sarno River port plaza & Via Marina shore.
  const [px, pz] = POMPEII_SARNO_PORT.centre;
  const portTrees: readonly { readonly at: Point2; readonly kind: TreeKind; readonly heightM: number }[] = [
    { at: [px - 44, pz - 26], kind: "umbrella", heightM: 14.5 },
    { at: [px - 36, pz - 29], kind: "cypress", heightM: 12.2 },
    { at: [px + 42, pz - 24], kind: "umbrella", heightM: 15.0 },
    { at: [px + 50, pz - 20], kind: "cypress", heightM: 11.8 },
    { at: [px - 58, pz - 16], kind: "olive", heightM: 7.0 },
    { at: [px + 60, pz - 14], kind: "olive", heightM: 6.8 },
    // Via Marina coastal landing grove above the sandy beach.
    { at: [-405, 368], kind: "umbrella", heightM: 14.0 },
    { at: [-392, 355], kind: "umbrella", heightM: 13.2 },
    { at: [-378, 378], kind: "cypress", heightM: 11.5 },
  ];
  for (const pt of portTrees) {
    if (canPlant(pt.at[0], pt.at[1], 5.0)) out.push(pt);
  }

  return out;
}

/** Appends Pompeii's hinterland instanced trees onto `map` so cityTreeField renders them through the shared tree pipeline. */
export function patchPompeiiHinterlandTrees(map: HinterlandMap): void {
  const extra = collectPompeiiHinterlandTrees(map);
  if (!extra.length) return;
  const baseCount = map.trees.length;
  const kinds: TreeKind[] = map.treeKinds ? [...map.treeKinds] : new Array<TreeKind>(baseCount).fill("unknown");
  const heights: number[] = map.treeHeights ? [...map.treeHeights] : new Array<number>(baseCount).fill(0);
  for (const tree of extra) {
    map.trees.push(tree.at);
    kinds.push(tree.kind);
    heights.push(tree.heightM);
  }
  Object.defineProperties(map, {
    treeKinds: { value: kinds, enumerable: false, configurable: true },
    treeHeights: { value: heights, enumerable: false, configurable: true },
  });
}
