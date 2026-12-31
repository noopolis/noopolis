// Shared spatial index of drawn ground tile triangles so groundSurfaceY samples the exact same
// triangles that drawGroundInSteps uploads to WebGL (land, covers, quays, paths, sidewalks, kerbs, roads).
import type { CityMap } from "../layout/city-map-data.ts";
import { bumpGroundTrianglesVersion, registerGroundTriangles } from "../layout/city-ground-level.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { BackdropIndex } from "./city-backdrop-index.ts";
import { GROUND_TILE } from "./city-backdrop-index.ts";
import { Layer } from "./city-ground-layers.ts";

const CELL = 4;
const TRI_STRIDE = 10; // ax, ay, az, bx, by, bz, cx, cy, cz, invD

interface TileSurfaceGrid {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly cols: number;
  readonly rows: number;
  readonly tris: Float32Array;
  readonly offsets: Int32Array;
  readonly indices: Int32Array;
}

function buildTileGrid(ground: Float32Array, layers: readonly number[]): TileSurfaceGrid | null {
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
  const cellCount = cols * rows;
  const tris = new Float32Array(count * TRI_STRIDE);
  const counts = new Int32Array(cellCount);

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
      tris[o + 9] = 1 / d;
      const gx0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - minX) / CELL));
      const gx1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx, cx) - minX) / CELL));
      const gz0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - minZ) / CELL));
      const gz1 = Math.min(rows - 1, Math.floor((Math.max(az, bz, cz) - minZ) / CELL));
      for (let gz = gz0; gz <= gz1; gz++) {
        const rowOff = gz * cols;
        for (let gx = gx0; gx <= gx1; gx++) counts[rowOff + gx] = counts[rowOff + gx]! + 1;
      }
      ti++;
    }
  }

  const offsets = new Int32Array(cellCount + 1);
  for (let c = 0; c < cellCount; c++) offsets[c + 1] = offsets[c]! + counts[c]!;
  const indices = new Int32Array(offsets[cellCount]!);
  const cursor = offsets.slice(0, cellCount);
  for (let t = 0; t < count; t++) {
    const o = t * TRI_STRIDE;
    const ax = tris[o]!, az = tris[o + 2]!, bx = tris[o + 3]!, bz = tris[o + 5]!, cx = tris[o + 6]!, cz = tris[o + 8]!;
    const gx0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - minX) / CELL));
    const gx1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx, cx) - minX) / CELL));
    const gz0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - minZ) / CELL));
    const gz1 = Math.min(rows - 1, Math.floor((Math.max(az, bz, cz) - minZ) / CELL));
    for (let gz = gz0; gz <= gz1; gz++) {
      const rowOff = gz * cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cell = rowOff + gx;
        const pos = cursor[cell]!;
        indices[pos] = o;
        cursor[cell] = pos + 1;
      }
    }
  }
  return { minX, maxX, minZ, maxZ, cols, rows, tris, offsets, indices };
}

function sampleGrid(grid: TileSurfaceGrid, x: number, z: number): number {
  if (x < grid.minX - 1e-4 || x > grid.maxX + 1e-4 || z < grid.minZ - 1e-4 || z > grid.maxZ + 1e-4) return -Infinity;
  const gx = Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.minX) / CELL)));
  const gz = Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / CELL)));
  const cell = gz * grid.cols + gx;
  const from = grid.offsets[cell]!, to = grid.offsets[cell + 1]!;
  const tris = grid.tris, indices = grid.indices;
  let best = -Infinity;
  for (let k = from; k < to; k++) {
    const o = indices[k]!;
    const ax = tris[o]!, ay = tris[o + 1]!, az = tris[o + 2]!;
    const bx = tris[o + 3]!, by = tris[o + 4]!, bz = tris[o + 5]!;
    const cx = tris[o + 6]!, cy = tris[o + 7]!, cz = tris[o + 8]!, invD = tris[o + 9]!;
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
