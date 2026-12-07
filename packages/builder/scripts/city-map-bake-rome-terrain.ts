// Builds Imperial Rome's AD 320 terrain heightfield from Copernicus DEM GLO-30 (N41E012), applying a 3x3
// 25th-percentile bare-earth DSM-to-DTM filter and documented archaeological ground-level adjustments (LTUR /
// Ammerman / Lanciani): Tiber river channel at datum 0 m (10.0 m ASL), Insula Tiberina +4 m, Transtiberim alluvial
// floodplain corrected for modern apartment canopy, and excavated Forum/Circus/Colosseum valley floors.
import { readFile } from "node:fs/promises";
import type { CityProjection } from "@noopolis/model";
import { CITY_UNIT, encodeTerrain } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";

interface CopernicusWindow {
  source: string;
  latTop: number;
  lonLeft: number;
  dlat: number;
  dlon: number;
  rows: number;
  cols: number;
  heights: number[][];
}

export interface BakedTerrain {
  cols: number;
  rows: number;
  heights: number[];
  /** Ground elevation in metres above Tiber datum (10.0 m ASL) at scene coordinate (x, z). */
  elevMetres(x: number, z: number): number;
  /** Terrace base elevation in metres for a building footprint (uphill-biased mean so retaining plinth meets slopes). */
  buildingBaseM(ring: readonly P[]): number;
}

const DATUM_ASL = 10.0; // Mean ancient Tiber water level (~10 m ASL).
const GRID_COLS = 72;
const GRID_ROWS = 58;

function bareEarthFilter(raw: readonly (readonly number[])[]): number[][] {
  const rows = raw.length, cols = raw[0]?.length ?? 0;
  // Pass 1: 3x3 25th-percentile removes modern building rooftop spikes while preserving natural hill crests.
  const pct: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const vals: number[] = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = Math.max(0, Math.min(rows - 1, r + dr));
          const cc = Math.max(0, Math.min(cols - 1, c + dc));
          vals.push(raw[rr]![cc]!);
        }
      }
      vals.sort((a, b) => a - b);
      pct[r]![c] = vals[2]!;
    }
  }
  // Pass 2: gentle 3x3 binomial smoothing to eliminate residual 30 m posting stair-stepping.
  const out: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0, wSum = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = Math.max(0, Math.min(rows - 1, r + dr));
          const cc = Math.max(0, Math.min(cols - 1, c + dc));
          const w = dr === 0 && dc === 0 ? 4 : dr === 0 || dc === 0 ? 2 : 1;
          sum += pct[rr]![cc]! * w;
          wSum += w;
        }
      }
      out[r]![c] = sum / wSum;
    }
  }
  return out;
}

function sampleDem(dem: CopernicusWindow, grid: readonly (readonly number[])[], lat: number, lon: number): number {
  const fc = Math.max(0, Math.min(dem.cols - 1.001, (lon - dem.lonLeft) / dem.dlon));
  const fr = Math.max(0, Math.min(dem.rows - 1.001, (dem.latTop - lat) / dem.dlat));
  const c = Math.floor(fc), r = Math.floor(fr), dc = fc - c, dr = fr - r;
  const h00 = grid[r]![c]!, h10 = grid[r]![c + 1]!, h01 = grid[r + 1]![c]!, h11 = grid[r + 1]![c + 1]!;
  return (h00 * (1 - dc) + h10 * dc) * (1 - dr) + (h01 * (1 - dc) + h11 * dc) * dr;
}

function smoothGaussian(distM: number, sigmaM: number): number {
  return Math.exp(-(distM * distM) / (2 * sigmaM * sigmaM));
}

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

/** Loads cached Copernicus DEM GLO-30 window and bakes Rome's AD 320 terrain grid over `bounds`. */
export async function buildRomeTerrain(
  proj: CityProjection,
  bounds: readonly [left: number, right: number, near: number, far: number],
  water: readonly P[][][],
  island: readonly P[],
): Promise<BakedTerrain> {
  const demUrl = new URL("../../../.local/dem/rome/rome-copernicus-glo30.json", import.meta.url);
  const dem = JSON.parse(await readFile(demUrl, "utf8")) as CopernicusWindow;
  const bare = bareEarthFilter(dem.heights);
  const [left, right, near, far] = bounds;
  const riverOuter = water[0]?.[0] ?? [];
  const circusPt = proj.project(41.8859, 12.4856);
  const colosseumPt = proj.project(41.8902, 12.4922);

  // Sample onto the output grid (z from near -> far, x from left -> right).
  const rawDm = new Array<number>(GRID_COLS * GRID_ROWS).fill(0);
  const metresGrid = new Float64Array(GRID_COLS * GRID_ROWS);
  for (let r = 0; r < GRID_ROWS; r++) {
    const z = near + ((far - near) * r) / (GRID_ROWS - 1);
    for (let c = 0; c < GRID_COLS; c++) {
      const x = left + ((right - left) * c) / (GRID_COLS - 1);
      const [lat, lon] = proj.unproject(x, z);
      let elevM = sampleDem(dem, bare, lat, lon) - DATUM_ASL;

      // Correct DSM rooftop canopy over the flat alluvial plains (Transtiberim & Campus Martius)
      // while leaving all seven hills (Capitoline, Palatine, Oppian, Esquiline, Caelian, Aventine, Quirinal) intact.
      if (lon < 12.4782) {
        // Transtiberim alluvial plain (~14-16 m ASL ancient vs ~26 m modern apartment roofs in DSM).
        const plainBlend = Math.min(1, Math.max(0, (12.4782 - lon) / 0.0022));
        elevM -= 9.5 * plainBlend;
      }
      // Excavated ancient valley floor adjustments (LTUR / Ammerman): Circus Maximus ~15 m ASL (+5 m), Colosseum basin ~19 m ASL (+9 m).
      const dCircusM = Math.hypot((x - circusPt[0]) * CITY_UNIT, (z - circusPt[1]) * CITY_UNIT);
      elevM -= 2.4 * smoothGaussian(dCircusM, 140);
      const dColM = Math.hypot((x - colosseumPt[0]) * CITY_UNIT, (z - colosseumPt[1]) * CITY_UNIT);
      elevM -= 2.5 * smoothGaussian(dColM, 95);

      // Carve the Tiber river channel to 0.0 m (datum) with crisp embankment walls, keeping Insula Tiberina at +4.0 m.
      const pt: P = [x, z];
      const inRiver = riverOuter.length >= 3 && pointInPolygon(pt, riverOuter);
      const onIsland = island.length >= 3 && pointInPolygon(pt, island);
      if (inRiver && !onIsland) {
        elevM = 0;
      } else if (onIsland) {
        elevM = 4.0;
      } else {
        // Gentle embankment transition within 18 m of the river edge, keeping dry land >= 2.4 m above water.
        const bankDistM = distToPolygon(pt, riverOuter) * CITY_UNIT;
        if (bankDistM < 18) {
          const t = bankDistM / 18;
          elevM = Math.max(2.4, elevM * (0.55 + 0.45 * t));
        }
        elevM = Math.max(2.4, Math.min(54.0, elevM));
      }

      const idx = r * GRID_COLS + c;
      metresGrid[idx] = elevM;
      rawDm[idx] = Math.round(elevM * 10);
    }
  }

  const encoded = encodeTerrain(GRID_COLS, GRID_ROWS, rawDm);
  const invW = right > left ? (GRID_COLS - 1) / (right - left) : 0;
  const invD = far > near ? (GRID_ROWS - 1) / (far - near) : 0;
  const elevMetres = (x: number, z: number): number => {
    const fx = Math.max(0, Math.min(GRID_COLS - 1, (x - left) * invW));
    const fz = Math.max(0, Math.min(GRID_ROWS - 1, (z - near) * invD));
    const c0 = Math.min(GRID_COLS - 2, Math.floor(fx)), r0 = Math.min(GRID_ROWS - 2, Math.floor(fz));
    const dc = fx - c0, dr = fz - r0;
    const i0 = r0 * GRID_COLS + c0, i1 = i0 + GRID_COLS;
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
    // Slight uphill bias (60% toward mean/max) so uphill walls are never buried while downhill walls stand on plinths.
    const mean = sum / ring.length;
    return Math.round((mean * 0.7 + max * 0.3) * 10) / 10;
  };

  return { ...encoded, elevMetres, buildingBaseM };
}
