// Builds Imperial Rome's AD 320 terrain heightfield: the present bare ground (Regione Lazio CTRN 5 m DTM,
// city-map-bake-rome-dtm.ts) averaged onto the map grid, with the published AD 320 levels applied where later fill
// or modern works changed the ground (city-map-bake-rome-levels.ts), the river at its normal level as datum 0 and a
// schematic bank where the 1876-1926 embankment walls now stand. docs/cities/rome/terrain.md has sources and checks.
import type { CityProjection } from "@noopolis/model";
import { CITY_UNIT, encodeTerrain } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { loadRomeDtm } from "./city-map-bake-rome-dtm.ts";
import {
  BANK_EDGE_ASL, BANK_WIDTH_M, ISLAND_ABOVE_RIVER_M, TIBER_LEVEL_ASL, ad320Height, type GroundZone,
} from "./city-map-bake-rome-levels.ts";

export interface BakedTerrain {
  cols: number;
  rows: number;
  heights: number[];
  /** Ground elevation in metres above the Tiber's normal level (datum 0) at scene coordinate (x, z). */
  elevMetres(x: number, z: number): number;
  /** Terrace base elevation in metres for a building footprint (uphill-biased mean so retaining plinth meets slopes). */
  buildingBaseM(ring: readonly P[]): number;
}

/** Columns of the base grid and of the grid grown east for the Caelian. */
export const ROME_BASE_COLS = 136;
const GRID_COLS = 188;
/** Column pitch of the base 136-column grid (1,324 units over 135 intervals), kept when the grid grew east for the
 *  Caelian so every earlier vertex sits where it did before. */
const GRID_PITCH_X = 1324 / 135;
/** The right (east) bound of the full Rome terrain grid for a given left bound. */
export const romeTerrainRight = (left: number): number => left + (GRID_COLS - 1) * GRID_PITCH_X;
const GRID_ROWS = 178;
/** Row pitch of the original 148-row Rome grid (1,560 units over 147 intervals), kept when the grid grew south for the
 *  Aventine so every Campus Martius and Transtiberim vertex sits where it did before. */
const GRID_PITCH_Z = 1560 / 147;
/** The far (south) bound of the Rome terrain grid for a given near bound. */
export const romeTerrainFar = (near: number): number => near + (GRID_ROWS - 1) * GRID_PITCH_Z;
/** Lowest dry ground above the river, so banks never sit awash. */
const MIN_DRY_M = 2.4;

function distToPolygon(pt: P, ring: readonly P[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
    const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / len2)) : 0;
    const d = Math.hypot(pt[0] - (a[0] + dx * t), pt[1] - (a[1] + dz * t));
    if (d < best) best = d;
  }
  return best;
}

/** Bakes Rome's AD 320 terrain grid over `bounds` from the Lazio DTM and the AD 320 level table. */
export async function buildRomeTerrain(
  proj: CityProjection,
  bounds: readonly [left: number, right: number, near: number, far: number],
  water: readonly P[][][],
  island: readonly P[],
  /** Leaves out the Aventine ground levels (the control build with the Aventine hidden). */
  withoutAventine = false,
  /** The grid's columns: the full grid, or the base 136 for the control build with the Caelian hidden. */
  gridCols = GRID_COLS,
): Promise<BakedTerrain> {
  const dtm = await loadRomeDtm();
  const [left, right, near, far] = bounds;
  const riverOuter = water[0]?.[0] ?? [];
  const cellHalfM = Math.min((right - left) / (gridCols - 1), (far - near) / (GRID_ROWS - 1)) * CITY_UNIT / 2;
  const zoneCentres = new Map<string, P>();
  const offsetOf = (x: number, z: number) => (zone: GroundZone): [number, number] => {
    let c = zoneCentres.get(zone.id);
    if (!c) zoneCentres.set(zone.id, (c = proj.project(zone.at[0], zone.at[1])));
    return [(x - c[0]) * CITY_UNIT, -(z - c[1]) * CITY_UNIT];
  };

  const rawDm = new Array<number>(gridCols * GRID_ROWS).fill(0);
  const metresGrid = new Float64Array(gridCols * GRID_ROWS);
  let gaps = 0;
  for (let r = 0; r < GRID_ROWS; r++) {
    const z = near + ((far - near) * r) / (GRID_ROWS - 1);
    for (let c = 0; c < gridCols; c++) {
      const x = left + ((right - left) * c) / (gridCols - 1);
      const pt: P = [x, z];
      let elevM: number;
      if (riverOuter.length >= 3 && pointInPolygon(pt, riverOuter) && !(island.length >= 3 && pointInPolygon(pt, island))) {
        elevM = 0;
      } else if (island.length >= 3 && pointInPolygon(pt, island)) {
        elevM = ISLAND_ABOVE_RIVER_M;
      } else {
        const [lat, lon] = proj.unproject(x, z);
        let modern = dtm.meanAt(lat, lon, cellHalfM);
        if (Number.isNaN(modern)) { gaps++; modern = dtm.meanAt(lat, lon, cellHalfM * 4); }
        if (Number.isNaN(modern)) throw Error(`Lazio DTM has no ground near ${lat.toFixed(5)}, ${lon.toFixed(5)}.`);
        elevM = ad320Height(modern, offsetOf(x, z), withoutAventine) - TIBER_LEVEL_ASL;
        // Before the embankment walls the bank fell to about BANK_EDGE_ASL at the water's edge.
        const bankDistM = riverOuter.length >= 3 ? distToPolygon(pt, riverOuter) * CITY_UNIT : Infinity;
        const edgeM = BANK_EDGE_ASL - TIBER_LEVEL_ASL;
        if (bankDistM < BANK_WIDTH_M && elevM > edgeM) {
          const t = bankDistM / BANK_WIDTH_M;
          elevM = edgeM + (elevM - edgeM) * t * t * (3 - 2 * t);
        }
        elevM = Math.max(MIN_DRY_M, elevM);
      }
      const idx = r * gridCols + c;
      metresGrid[idx] = elevM;
      rawDm[idx] = Math.round(elevM * 10);
    }
  }
  if (gaps) console.log(`rome terrain: ${gaps} cells filled from a wider DTM window`);

  const encoded = encodeTerrain(gridCols, GRID_ROWS, rawDm);
  const invW = right > left ? (gridCols - 1) / (right - left) : 0;
  const invD = far > near ? (GRID_ROWS - 1) / (far - near) : 0;
  const elevMetres = (x: number, z: number): number => {
    const fx = Math.max(0, Math.min(gridCols - 1, (x - left) * invW));
    const fz = Math.max(0, Math.min(GRID_ROWS - 1, (z - near) * invD));
    const c0 = Math.min(gridCols - 2, Math.floor(fx)), r0 = Math.min(GRID_ROWS - 2, Math.floor(fz));
    const dc = fx - c0, dr = fz - r0;
    const i0 = r0 * gridCols + c0, i1 = i0 + gridCols;
    const h00 = metresGrid[i0]!, h10 = metresGrid[i0 + 1]!, h01 = metresGrid[i1]!, h11 = metresGrid[i1 + 1]!;
    return (h00 * (1 - dc) + h10 * dc) * (1 - dr) + (h01 * (1 - dc) + h11 * dc) * dr;
  };
  const buildingBaseM = (ring: readonly P[]): number => {
    if (!ring.length) return 0;
    let min = Infinity, max = -Infinity, sum = 0;
    for (const [x, z] of ring) {
      const h = elevMetres(x, z);
      if (h < min) min = h;
      if (h > max) max = h;
      sum += h;
    }
    const mean = sum / ring.length;
    // Slight uphill bias on gentle grades, capped at 1.8 m above the lowest corner so hillside insulae never perch on 6 m plinths.
    return Math.round(Math.min(mean * 0.7 + max * 0.3, min + 1.8) * 10) / 10;
  };

  return { ...encoded, elevMetres, buildingBaseM };
}
