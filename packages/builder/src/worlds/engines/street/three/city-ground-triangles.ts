// Shared spatial index of drawn ground tile triangles so groundSurfaceY samples the exact same
// triangles that drawGroundInSteps uploads to WebGL (land, covers, quays, paths, sidewalks, kerbs, roads).
import type { CityMap } from "../layout/city-map-data.ts";
import { bumpGroundTrianglesVersion, registerGroundTriangles } from "../layout/city-ground-level.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { BackdropIndex } from "./city-backdrop-index.ts";
import { GROUND_TILE } from "./city-backdrop-index.ts";
import { Layer } from "./city-ground-layers.ts";

const CELL = 4;
/** Each cell is split so many times along each side: a street has some seventy triangles in a whole one. */
const FINE = 2, FINE_CELL = CELL / FINE;
const TRI_STRIDE = 9; // ax, ay, az, bx, by, bz, cx, cy, cz

interface TileSurfaceGrid {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly cols: number;
  readonly rows: number;
  readonly tris: Float32Array;
  readonly offsets: Int32Array;
  /** The places of the triangles in `tris`, cell after cell. */
  readonly indices: Uint16Array | Uint32Array;
}

/** The triangles of one drawn tile, filed by the ground they cover. */
export function buildTileGrid(ground: Float32Array, layers: readonly number[]): TileSurfaceGrid | null {
  const totalVerts = layers.at(-1) ?? 0;
  if (!totalVerts || ground.length < totalVerts * 3) return null;
  const stride = ground.length / totalVerts;
  const maxLayer = Math.min(Layer.paint, layers.length - 1);

  let count = 0;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let layer = 0; layer < maxLayer; layer++) {
    if (layer === Layer.water) continue;
    const from = layers[layer]!, to = layers[layer + 1]!;
    for (let i = from; i + 2 < to; i += 3) {
      const a = i * stride, b = (i + 1) * stride, c = (i + 2) * stride;
      const ax = ground[a]!, az = ground[a + 2]!;
      const bx = ground[b]!, bz = ground[b + 2]!;
      const cx = ground[c]!, cz = ground[c + 2]!;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      count++;
      const tMinX = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx);
      const tMaxX = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
      const tMinZ = az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz);
      const tMaxZ = az > bz ? (az > cz ? az : cz) : (bz > cz ? bz : cz);
      if (tMinX < minX) minX = tMinX;
      if (tMaxX > maxX) maxX = tMaxX;
      if (tMinZ < minZ) minZ = tMinZ;
      if (tMaxZ > maxZ) maxZ = tMaxZ;
    }
  }
  if (!count) return null;

  const cols = Math.max(1, Math.floor((maxX - minX) / CELL) + 1);
  const rows = Math.max(1, Math.floor((maxZ - minZ) / CELL) + 1);
  const cellCount = cols * rows * FINE * FINE;
  const tris = new Float32Array(count * TRI_STRIDE);
  const offsets = new Int32Array(cellCount + 1), ends = new Int32Array(count);
  let taken = new Int32Array(4 * count), all = 0;

  let ti = 0;
  for (let layer = 0; layer < maxLayer; layer++) {
    if (layer === Layer.water) continue;
    const from = layers[layer]!, to = layers[layer + 1]!;
    for (let i = from; i + 2 < to; i += 3) {
      const a = i * stride, b = (i + 1) * stride, c = (i + 2) * stride;
      const ax = ground[a]!, ay = ground[a + 1]!, az = ground[a + 2]!;
      const bx = ground[b]!, by = ground[b + 1]!, bz = ground[b + 2]!;
      const cx = ground[c]!, cy = ground[c + 1]!, cz = ground[c + 2]!;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const o = ti * TRI_STRIDE;
      tris[o] = ax; tris[o + 1] = ay; tris[o + 2] = az;
      tris[o + 3] = bx; tris[o + 4] = by; tris[o + 5] = bz;
      tris[o + 6] = cx; tris[o + 7] = cy; tris[o + 8] = cz;
      const found = cellsOf(ax, az, bx, bz, cx, cz, d, minX, minZ, cols, rows);
      if (all + found > taken.length) { const more = new Int32Array(2 * (all + found)); more.set(taken); taken = more; }
      for (let k = 0; k < found; k++) { const cell = cells[k]!; taken[all++] = cell; offsets[cell]!++; }
      ends[ti] = all;
      ti++;
    }
  }

  for (let c = 0, sum = 0; c <= cellCount; c++) offsets[c] = sum += offsets[c]!;
  const indices = new (count > 65536 ? Uint32Array : Uint16Array)(all);
  // Each cell is filled from its end, which leaves every offset at the start of its cell.
  for (let t = count - 1, k = all; t >= 0; t--) for (const from = t ? ends[t - 1]! : 0; k > from;) indices[--offsets[taken[--k]!]!] = t;
  return { minX, maxX, minZ, maxZ, cols, rows, tris, offsets, indices };
}

let cells = new Int32Array(64);

/** Writes to `cells` every small cell in which a point may lie on a triangle, never beyond the whole cells its box touches; how many. */
function cellsOf(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, d: number, minX: number, minZ: number, cols: number, rows: number): number {
  const left = Math.min(ax, bx, cx) - minX, right = Math.max(ax, bx, cx) - minX, near = Math.min(az, bz, cz) - minZ, far = Math.max(az, bz, cz) - minZ;
  // `sampleGrid` takes points a little over an edge as well.
  const over = 1e-3 + 1e-4 * (right - left + far - near);
  const gx0 = Math.max(Math.max(0, Math.floor(left / CELL)) * FINE, Math.floor((left - over) / FINE_CELL));
  const gx1 = Math.min(Math.min(cols - 1, Math.floor(right / CELL)) * FINE + FINE - 1, Math.floor((right + over) / FINE_CELL));
  const gz0 = Math.max(Math.max(0, Math.floor(near / CELL)) * FINE, Math.floor((near - over) / FINE_CELL));
  const gz1 = Math.min(Math.min(rows - 1, Math.floor(far / CELL)) * FINE + FINE - 1, Math.floor((far + over) / FINE_CELL));
  const wide = cols * FINE, most = (gx1 - gx0 + 1) * (gz1 - gz0 + 1), invD = 1 / d;
  if (most > cells.length) cells = new Int32Array(2 * most);
  let n = 0;
  if (gx0 === gx1 || gz0 === gz1) {
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) cells[n++] = gz * wide + gx;
    return n;
  }
  // The shares of the corners over a cell are highest at one of its corners: a cell where one stays under zero is empty.
  const ux = (bz - cz) * invD, uz = (cx - bx) * invD, wx = (cz - az) * invD, wz = (ax - cx) * invD, vx = -ux - wx, vz = -uz - wz;
  const half = FINE_CELL / 2 + over, x0 = minX + FINE_CELL / 2 - cx, z0 = minZ + FINE_CELL / 2 - cz;
  const ru = (Math.abs(ux) + Math.abs(uz)) * half + 1e-3, rw = (Math.abs(wx) + Math.abs(wz)) * half + 1e-3, rv = (Math.abs(vx) + Math.abs(vz)) * half + 1e-3;
  for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
    const x = x0 + gx * FINE_CELL, z = z0 + gz * FINE_CELL;
    if (ux * x + uz * z >= -ru && wx * x + wz * z >= -rw && 1 + vx * x + vz * z >= -rv) cells[n++] = gz * wide + gx;
  }
  return n;
}

function sampleGrid(grid: TileSurfaceGrid, x: number, z: number): number {
  if (x < grid.minX - 1e-4 || x > grid.maxX + 1e-4 || z < grid.minZ - 1e-4 || z > grid.maxZ + 1e-4) return -Infinity;
  const gx = Math.max(0, Math.min(grid.cols * FINE - 1, Math.floor((x - grid.minX) / FINE_CELL)));
  const gz = Math.max(0, Math.min(grid.rows * FINE - 1, Math.floor((z - grid.minZ) / FINE_CELL)));
  const cell = gz * grid.cols * FINE + gx;
  const from = grid.offsets[cell]!, to = grid.offsets[cell + 1]!;
  const tris = grid.tris, indices = grid.indices;
  let best = -Infinity;
  for (let k = from; k < to; k++) {
    const o = indices[k]! * TRI_STRIDE;
    const ax = tris[o]!, ay = tris[o + 1]!, az = tris[o + 2]!;
    const bx = tris[o + 3]!, by = tris[o + 4]!, bz = tris[o + 5]!;
    const cx = tris[o + 6]!, cy = tris[o + 7]!, cz = tris[o + 8]!;
    const invD = Math.fround(1 / ((bz - cz) * (ax - cx) + (cx - bx) * (az - cz)));
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) * invD;
    if (u < -1e-5 || u > 1 + 1e-5) continue;
    const w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) * invD;
    if (w < -1e-5 || u + w > 1 + 1e-5) continue;
    const y = u * ay + w * by + (1 - u - w) * cy;
    if (y > best) best = y;
  }
  return best;
}

export interface CityGroundTriangles {
  ingest(col: number, row: number, ground: Float32Array | undefined, layers: readonly number[] | undefined): void;
  sample(x: number, z: number): number | undefined;
  clear(): void;
}

let activeMap: CityMap | undefined;
let activeGrid: CityGroundTriangles | undefined;

/** Releases any cached ground triangle grids held for a different city when switching maps. */
export function releaseOtherGroundTriangles(map: CityMap): void {
  if (activeMap && activeMap !== map) {
    activeGrid?.clear();
    registerGroundTriangles(activeMap, undefined);
    activeMap = undefined;
    activeGrid = undefined;
  }
}

/** Attaches a shared tile-triangle ground sampler to `map` backed by the exact drawn ground tiles. */
export function attachGroundTriangles(
  map: CityMap,
  index: BackdropIndex,
  buildGroundOnly: (key: number) => WorkSteps<{ ground: Float32Array; layers: number[] } | undefined>,
  isStreaming: () => boolean,
): CityGroundTriangles {
  releaseOtherGroundTriangles(map);
  if (activeMap === map) activeGrid?.clear();

  const tiles = new Map<number, TileSurfaceGrid | null>();
  const ensure = (col: number, row: number): TileSurfaceGrid | null => {
    const key = index.keyAt(GROUND_TILE, col, row);
    const hit = tiles.get(key);
    if (hit !== undefined) return hit;
    if (isStreaming() || !index.detail || !index.ground.has(key)) return null;
    const built = finishSteps(buildGroundOnly(key));
    const grid = built ? buildTileGrid(built.ground, built.layers) : null;
    tiles.set(key, grid);
    return grid;
  };

  const controller: CityGroundTriangles = {
    ingest(col, row, ground, layers) {
      const key = index.keyAt(GROUND_TILE, col, row);
      if (tiles.has(key)) return;
      const grid = ground && layers?.length ? buildTileGrid(ground, layers) : null;
      tiles.set(key, grid);
      bumpGroundTrianglesVersion(map);
    },
    sample(x, z) {
      if (!index.detail) return undefined;
      const col0 = Math.floor((x - index.left) / GROUND_TILE);
      const row0 = Math.floor((z - index.near) / GROUND_TILE);
      let best = -Infinity;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const c = col0 + dc, r = row0 + dr;
          const key = index.keyAt(GROUND_TILE, c, r);
          const box = index.groundBoxes.get(key);
          if (!box || x < box[0] - 1.5 || x > box[1] + 1.5 || z < box[2] - 1.5 || z > box[3] + 1.5) continue;
          const grid = ensure(c, r);
          if (!grid) continue;
          const y = sampleGrid(grid, x, z);
          if (y > best) best = y;
        }
      }
      return Number.isFinite(best) ? best : undefined;
    },
    clear() {
      tiles.clear();
    },
  };

  activeMap = map;
  activeGrid = controller;
  registerGroundTriangles(map, (x, z) => controller.sample(x, z));
  return controller;
}
