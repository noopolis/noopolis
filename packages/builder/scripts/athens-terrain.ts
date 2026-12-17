// Classical Athens terrain from the Copernicus GLO-30 surface model with modern building spikes taken out.
// GLO-30 is a surface model: roofs and tree crowns are in it. On open archaeological ground (the Acropolis, the Agora,
// the Kerameikos, the western hills) no modern buildings stand, so the measured surface is kept as it is. Everywhere
// else a grey-scale opening over 3 x 3 pixels (about 90 m) lowers anything narrower than that window, such as a
// block taller than its neighbours, and keeps hillsides, because an opening leaves planes unchanged. It cannot see
// ground under a continuous roofscape. Method and measured effect: docs/cities/athens/topography.md.
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import type { RawDemGrid } from "./city-map-blocks-athens.ts";

export interface RawSurface {
  west: number;
  north: number;
  stepDeg: number;
  cols: number;
  rows: number;
  heightsDm: number[];
}

export interface OpenGround {
  bufferM: Record<string, number>;
  areas: { id: string; rings: [number, number][][] }[];
}

type Unproject = (x: number, z: number) => [number, number];
type Project = (lat: number, lon: number) => [number, number];

const DATUM_M = 44;
const GRID_COLS = 64, GRID_ROWS = 60;

function neighbourhood(values: Float64Array, cols: number, rows: number, pick: (a: number, b: number) => number): Float64Array {
  const out = new Float64Array(values.length);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let v = values[r * cols + c]!;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) v = pick(v, values[rr * cols + cc]!);
        }
      }
      out[r * cols + c] = v;
    }
  }
  return out;
}

function distanceToRing(p: P, ring: readonly P[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz));
  }
  return best;
}

/** 1 where a pixel centre lies on open ground, else 0; `unit` is metres per map unit. */
export function openGroundMask(surface: RawSurface, open: OpenGround, project: Project, unit: number): Float64Array {
  const rings = open.areas.map((area) => ({ id: area.id, rings: area.rings.map((ring) => ring.map(([lat, lon]) => project(lat, lon))) }));
  const mask = new Float64Array(surface.cols * surface.rows);
  for (let r = 0; r < surface.rows; r++) {
    for (let c = 0; c < surface.cols; c++) {
      const p = project(surface.north - (r + 0.5) * surface.stepDeg, surface.west + (c + 0.5) * surface.stepDeg);
      const inside = rings.some((area) => area.rings.some((ring) =>
        pointInPolygon(p, ring) || distanceToRing(p, ring) * unit < (open.bufferM[area.id] ?? 0)));
      mask[r * surface.cols + c] = inside ? 1 : 0;
    }
  }
  return mask;
}

/** The surface in metres with building spikes opened out of the built pixels, blended over one pixel at the edges
 *  of open ground so no step forms there. */
export function bareSurface(surface: RawSurface, mask: Float64Array): Float64Array {
  const { cols, rows } = surface;
  const metres = Float64Array.from(surface.heightsDm, (dm) => dm / 10);
  const opened = neighbourhood(neighbourhood(metres, cols, rows, Math.min), cols, rows, Math.max);
  const share = new Float64Array(mask.length);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0, n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) { sum += mask[rr * cols + cc]!; n++; }
      }
      share[r * cols + c] = sum / n;
    }
  }
  return metres.map((h, i) => h - (1 - share[i]!) * (h - opened[i]!));
}

function sample(surface: RawSurface, metres: Float64Array, lat: number, lon: number): number {
  const fx = Math.max(0, Math.min(surface.cols - 1.001, (lon - surface.west) / surface.stepDeg - 0.5));
  const fy = Math.max(0, Math.min(surface.rows - 1.001, (surface.north - lat) / surface.stepDeg - 0.5));
  const c0 = Math.floor(fx), r0 = Math.floor(fy), tx = fx - c0, ty = fy - r0, at = (r: number, c: number): number => metres[r * surface.cols + c]!;
  return (at(r0, c0) * (1 - tx) + at(r0, c0 + 1) * tx) * (1 - ty) + (at(r0 + 1, c0) * (1 - tx) + at(r0 + 1, c0 + 1) * tx) * ty;
}

/** The map's terrain grid, decimetres above the 44 m datum, over the map bounds [left, right, near, far]. */
export function athensDemGrid(metres: Float64Array, surface: RawSurface, bounds: readonly [number, number, number, number], unproject: Unproject): RawDemGrid {
  const [left, right, near, far] = bounds;
  const heightsDm: number[] = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    const z = near + (far - near) * (r / (GRID_ROWS - 1));
    for (let c = 0; c < GRID_COLS; c++) {
      const [lat, lon] = unproject(left + (right - left) * (c / (GRID_COLS - 1)), z);
      heightsDm.push(Math.max(0, Math.round((sample(surface, metres, lat, lon) - DATUM_M) * 10)));
    }
  }
  return { bounds: [left, right, near, far], cols: GRID_COLS, rows: GRID_ROWS, baseMeters: DATUM_M, heightsDm };
}
