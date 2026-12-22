// Streamed tile level for real-photo house facades (Detailed look only):
// - Real photo-mapped front walls following each house's extracted 9-point gable parapet silhouette (+ 3D parapet cap)
// - 3D architectural relief: protruding white cornices, stone window sills, hoist beams, stoops & dark-green doors
// - Exposed side & rear walls tinted with the house's real measured brick/plaster RGB and plainer smaller rear windows.
import { CITY_UNIT } from "@noopolis/model";
import { cityAssetUrl } from "../layout/city-page-files-browser.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { ringArea, type Point2 } from "../../../shared/layout/index.ts";
import {
  photoFacadeFloats,
  type PhotoFacadeAtlasSpec, type PhotoFacadeChunk, type PhotoFacadeEdge, type PhotoFacadesManifest,
  type TileBox, type TileData, type TileLevel,
} from "../../../shared/three/index.ts";
import { dressedShells, type Shell } from "./city-backdrop-buildings.ts";
import { HOUSE_TILE, type BackdropIndex } from "./city-backdrop-index.ts";
import { heightAt } from "./city-backdrop-roof-line.ts";
import { hashOf } from "./city-backdrop-sink.ts";

const EMPTY_FLATS = new Float32Array(0);
const WALL_PUSH = 0.018; // ~4.3 cm proud of the procedural wall so photo front wins depth cleanly
const CAP_THICK = 0.10; // ~24 cm parapet thickness for real 3D gable silhouettes from above

// Lazy manifest cache per city (loaded once in browser from /cities/<id>/facades/manifest.json).
const manifests = new Map<string, PhotoFacadesManifest | null>();
const loading = new Map<string, Promise<PhotoFacadesManifest | null>>();
let manifestGeneration = 0;

const PHOTO_FACADE_CITIES = new Set(["amsterdam"]);

export function hasPhotoFacades(city: string): boolean {
  return PHOTO_FACADE_CITIES.has(city);
}

export function photoFacadeGeneration(): number {
  return manifestGeneration;
}

function isDetailedLookActive(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem("noopolis.look") === "detailed";
  } catch {
    return false;
  }
}

/** Triggers lazy fetch of a city's photo facade manifest (Detailed look only); returns null while still in flight. */
function ensureManifest(city: string): PhotoFacadesManifest | null {
  if (manifests.has(city)) return manifests.get(city) ?? null;
  if (!isDetailedLookActive()) return null;
  if (loading.has(city)) return null;
  const url = cityAssetUrl(`cities/${city}/facades/manifest.json`);
  if (!url || typeof fetch !== "function") {
    manifests.set(city, null);
    return null;
  }
  const p = fetch(url)
    .then((r) => (r.ok ? (r.json() as Promise<PhotoFacadesManifest>) : null))
    .catch(() => null)
    .then((data) => {
      manifests.set(city, data);
      loading.delete(city);
      manifestGeneration++;
      return data;
    });
  loading.set(city, p);
  return null;
}

/** Injects a manifest directly (for unit tests or Node runs). */
export function setPhotoFacadesManifest(city: string, manifest: PhotoFacadesManifest | null): void {
  manifests.set(city, manifest);
  manifestGeneration++;
}

class PhotoSink {
  private readonly out: number[] = [];
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, m0: number, m1: number, m2: number, m3: number): void {
    this.out.push(x, y, z, nx, ny, nz, u, v, m0, m1, m2, m3);
  }
  quad(
    p0: readonly [number, number, number], p1: readonly [number, number, number],
    p2: readonly [number, number, number], p3: readonly [number, number, number],
    n: readonly [number, number, number],
    uv0: readonly [number, number], uv1: readonly [number, number], uv2: readonly [number, number], uv3: readonly [number, number],
    m0: readonly [number, number, number, number], m1: readonly [number, number, number, number],
    m2: readonly [number, number, number, number], m3: readonly [number, number, number, number],
  ): void {
    this.vertex(p0[0], p0[1], p0[2], n[0], n[1], n[2], uv0[0], uv0[1], m0[0], m0[1], m0[2], m0[3]);
    this.vertex(p1[0], p1[1], p1[2], n[0], n[1], n[2], uv1[0], uv1[1], m1[0], m1[1], m1[2], m1[3]);
    this.vertex(p2[0], p2[1], p2[2], n[0], n[1], n[2], uv2[0], uv2[1], m2[0], m2[1], m2[2], m2[3]);
    this.vertex(p0[0], p0[1], p0[2], n[0], n[1], n[2], uv0[0], uv0[1], m0[0], m0[1], m0[2], m0[3]);
    this.vertex(p2[0], p2[1], p2[2], n[0], n[1], n[2], uv2[0], uv2[1], m2[0], m2[1], m2[2], m2[3]);
    this.vertex(p3[0], p3[1], p3[2], n[0], n[1], n[2], uv3[0], uv3[1], m3[0], m3[1], m3[2], m3[3]);
  }
  box(
    cx: number, cy: number, cz: number,
    tx: number, tz: number, nx: number, nz: number,
    wU: number, hU: number, dU: number,
    rgb: readonly [number, number, number],
  ): void {
    const hw = wU / 2, hh = hU / 2, hd = dU / 2;
    const [r, g, b] = [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
    const uv: readonly [number, number] = [r, g];
    const meta: readonly [number, number, number, number] = [0, 0, b, 2];
    const pt = (s: number, u: number, f: number): readonly [number, number, number] => [
      cx + tx * s + nx * f, cy + u, cz + tz * s + nz * f,
    ];
    // Front, top, bottom, left, right faces
    this.quad(pt(-hw, -hh, hd), pt(hw, -hh, hd), pt(hw, hh, hd), pt(-hw, hh, hd), [nx, 0, nz], uv, uv, uv, uv, meta, meta, meta, meta);
    this.quad(pt(-hw, hh, hd), pt(hw, hh, hd), pt(hw, hh, -hd), pt(-hw, hh, -hd), [0, 1, 0], uv, uv, uv, uv, meta, meta, meta, meta);
    this.quad(pt(-hw, -hh, -hd), pt(hw, -hh, -hd), pt(hw, -hh, hd), pt(-hw, -hh, hd), [0, -1, 0], uv, uv, uv, uv, meta, meta, meta, meta);
    this.quad(pt(-hw, -hh, -hd), pt(-hw, -hh, hd), pt(-hw, hh, hd), pt(-hw, hh, -hd), [-tx, 0, -tz], uv, uv, uv, uv, meta, meta, meta, meta);
    this.quad(pt(hw, -hh, hd), pt(hw, -hh, -hd), pt(hw, hh, -hd), pt(hw, hh, hd), [tx, 0, tz], uv, uv, uv, uv, meta, meta, meta, meta);
  }
  result(): Float32Array {
    return new Float32Array(this.out);
  }
  get count(): number {
    return this.out.length / photoFacadeFloats;
  }
}

function emitPhotoFront(sink: PhotoSink, relief: PhotoSink, building: MapBuilding, edge: PhotoFacadeEdge): void {
  const ring = building.rings[0] ?? [];
  if (edge.e >= ring.length) return;
  const a = ring[edge.e]!, c = ring[(edge.e + 1) % ring.length]!;
  const left: Point2 = edge.flip ? c : a;
  const right: Point2 = edge.flip ? a : c;
  const dx = right[0] - left[0], dz = right[1] - left[1], lenU = Math.hypot(dx, dz);
  if (lenU < 1e-4) return;
  const widthM = lenU * CITY_UNIT;
  const tx = dx / lenU, tz = dz / lenU;
  // Outward normal: viewer right is (tx, tz) = (outZ, -outX) -> outX = -tz, outZ = tx
  const nx = -tz, nz = tx;
  const [u0, vBot, u1, vTop] = edge.uv;
  const gable = edge.gable.length >= 2 ? edge.gable : [edge.h, edge.h];
  const segs = gable.length - 1;
  const seed = hashOf(building.index + 17) & 511;

  // Front photo wall split into `segs` vertical strips following the exact real gable silhouette
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const h0M = Math.min(edge.h, gable[i]!), h1M = Math.min(edge.h, gable[i + 1]!);
    const y0 = GROUND_Y, yTop0 = GROUND_Y + h0M / CITY_UNIT, yTop1 = GROUND_Y + h1M / CITY_UNIT;
    const x0 = left[0] + dx * t0 + nx * WALL_PUSH, z0 = left[1] + dz * t0 + nz * WALL_PUSH;
    const x1 = left[0] + dx * t1 + nx * WALL_PUSH, z1 = left[1] + dz * t1 + nz * WALL_PUSH;
    const su0 = u0 + (u1 - u0) * t0, su1 = u0 + (u1 - u0) * t1;
    const svTop0 = vBot + (vTop - vBot) * (h0M / edge.h);
    const svTop1 = vBot + (vTop - vBot) * (h1M / edge.h);
    const xm0 = widthM * t0, xm1 = widthM * t1;
    sink.quad(
      [x0, y0, z0], [x1, y0, z1], [x1, yTop1, z1], [x0, yTop0, z0],
      [nx, 0, nz],
      [su0, vBot], [su1, vBot], [su1, svTop1], [su0, svTop0],
      [xm0, 0, seed, 0], [xm1, 0, seed, 0], [xm1, h1M, seed, 0], [xm0, h0M, seed, 0],
    );
    // Solid gable parapet top cap + rear lip (skip steep drops so caps never hang as black vertical strips!)
    if (Math.abs(h1M - h0M) <= 2.4) {
      const bx0 = x0 - nx * CAP_THICK, bz0 = z0 - nz * CAP_THICK;
      const bx1 = x1 - nx * CAP_THICK, bz1 = z1 - nz * CAP_THICK;
      const [tr, tg, tb] = edge.trim;
      const capUv: readonly [number, number] = [tr / 255, tg / 255];
      const capMeta: readonly [number, number, number, number] = [0, 0, tb / 255, 2];
      const segDx = x1 - x0, segDy = yTop1 - yTop0, segDz = z1 - z0;
      const cnx = segDy * (-nz), cny = segDz * (-nx) - segDx * (-nz), cnz = -segDy * (-nx);
      const cl = Math.hypot(cnx, cny, cnz) || 1;
      const cn: readonly [number, number, number] = cny >= 0 ? [cnx / cl, cny / cl, cnz / cl] : [-cnx / cl, -cny / cl, -cnz / cl];
      relief.quad(
        [x0, yTop0, z0], [x1, yTop1, z1], [bx1, yTop1, bz1], [bx0, yTop0, bz0],
        cn, capUv, capUv, capUv, capUv, capMeta, capMeta, capMeta, capMeta,
      );
      const lipBot0 = Math.max(GROUND_Y, yTop0 - 1.1 / CITY_UNIT), lipBot1 = Math.max(GROUND_Y, yTop1 - 1.1 / CITY_UNIT);
      const [wr, wg, wb] = edge.rgb;
      const backUv: readonly [number, number] = [wr / 255, wg / 255];
      const backMeta: readonly [number, number, number, number] = [0, 0, wb / 255, 2];
      relief.quad(
        [bx1, lipBot1, bz1], [bx0, lipBot0, bz0], [bx0, yTop0, bz0], [bx1, yTop1, bz1],
        [-nx, 0, -nz], backUv, backUv, backUv, backUv, backMeta, backMeta, backMeta, backMeta,
      );
    }
  }

  // 3D white wooden cornice along flat-topped cornice fronts (lijstgevel), seated cleanly inside wall corners
  const gMin = Math.min(...gable), gMax = Math.max(...gable);
  if (gMax - gMin < 0.75 && gMax > 6.5 && lenU > 0.4) {
    const cx = (left[0] + right[0]) / 2 + nx * (WALL_PUSH + 0.04);
    const cz = (left[1] + right[1]) / 2 + nz * (WALL_PUSH + 0.04);
    relief.box(cx, GROUND_Y + (gMax - 0.16) / CITY_UNIT, cz, tx, tz, nx, nz, lenU - 0.06, 0.22 / CITY_UNIT, 0.18 / CITY_UNIT, edge.trim);
  }

  // 3D hoist beams (hijsbalk) under gable peaks
  for (const hxM of edge.hoists ?? []) {
    const t = Math.max(0.1, Math.min(0.9, hxM / widthM));
    const gi = Math.min(gable.length - 1, Math.round(t * (gable.length - 1)));
    const hyM = Math.max(4.5, gable[gi]! - 0.85);
    const bx = left[0] + dx * t + nx * (WALL_PUSH + 0.34 / CITY_UNIT);
    const bz = left[1] + dz * t + nz * (WALL_PUSH + 0.34 / CITY_UNIT);
    relief.box(bx, GROUND_Y + hyM / CITY_UNIT, bz, tx, tz, nx, nz, 0.16 / CITY_UNIT, 0.16 / CITY_UNIT, 0.80 / CITY_UNIT, edge.trim);
  }

  // Mode 3: crisp whole-window glass quads seated exact inside each real window's inner frame
  // (preserves real photo curtains & thin bars by day; glows whole edge-to-edge on ~1/3 of windows at night!).
  const winPush = WALL_PUSH + 0.004;
  for (let wi = 0; wi < edge.wins.length; wi++) {
    const [x0M, x1M, y0M, y1M, flags] = edge.wins[wi]!;
    if ((flags & 1) !== 0 || y1M < 1.45 || x1M <= x0M + 0.3 || y1M <= y0M + 0.4) continue;
    const t0 = Math.max(0, Math.min(1, x0M / widthM)), t1 = Math.max(0, Math.min(1, x1M / widthM));
    const wx0 = left[0] + dx * t0 + nx * winPush, wz0 = left[1] + dz * t0 + nz * winPush;
    const wx1 = left[0] + dx * t1 + nx * winPush, wz1 = left[1] + dz * t1 + nz * winPush;
    const wy0 = GROUND_Y + y0M / CITY_UNIT, wy1 = GROUND_Y + Math.min(edge.h, y1M) / CITY_UNIT;
    const wu0 = u0 + (u1 - u0) * t0, wu1 = u0 + (u1 - u0) * t1;
    const wv0 = vBot + (vTop - vBot) * (y0M / edge.h), wv1 = vBot + (vTop - vBot) * (Math.min(edge.h, y1M) / edge.h);
    const winSeed = ((hashOf(building.index * 97 + wi * 31 + 13) % 997) + 0.5) / 997;
    const isArched = (flags & 2) !== 0;
    const archStart = isArched ? Math.max(0.45, Math.min(0.82, 1 - (x1M - x0M) * 0.5 / Math.max(0.5, y1M - y0M))) : 0;
    const archCode = isArched ? Math.round((archStart - 0.40) * 18) + 1 : 0; // 1..8 -> true semicircular arch start!
    const barsX = ((flags >> 2) & 3) + 1;
    const barsY = ((flags >> 4) & 3) + 1;
    const packed = winSeed + archCode + barsX * 10 + barsY * 100;
    sink.quad(
      [wx0, wy0, wz0], [wx1, wy0, wz1], [wx1, wy1, wz1], [wx0, wy1, wz0],
      [nx, 0, nz],
      [wu0, wv0], [wu1, wv0], [wu1, wv1], [wu0, wv1],
      [0, 0, packed, 3], [1, 0, packed, 3], [1, 1, packed, 3], [0, 1, packed, 3],
    );
  }

  // 3D front stoops only on raised-stoop narrow canal houses (never flush church/shop arches like De Rode Hoed)
  if (widthM < 8.5) {
    const stoopCol: readonly [number, number, number] = [202, 198, 188];
    for (const [x0M, x1M, y0M, , flags] of edge.wins) {
      const isDoor = (flags & 1) !== 0;
      if (!isDoor || y0M < 0.45) continue;
      const midT = ((x0M + x1M) * 0.5) / widthM;
      const wU = (x1M - x0M) / CITY_UNIT;
      const stX = left[0] + dx * midT + nx * (WALL_PUSH + 0.26 / CITY_UNIT);
      const stZ = left[1] + dz * midT + nz * (WALL_PUSH + 0.26 / CITY_UNIT);
      relief.box(stX, GROUND_Y + 0.16 / CITY_UNIT, stZ, tx, tz, nx, nz, wU + 0.14 / CITY_UNIT, 0.32 / CITY_UNIT, 0.52 / CITY_UNIT, stoopCol);
    }
  }
}

function emitSideRearWalls(
  sink: PhotoSink, shell: Shell, coveredEdges: ReadonlySet<number>, rgb: readonly [number, number, number],
  party: ReturnType<typeof dressedShells>["party"], trimLum = 0.84,
): void {
  const ring = shell.building.rings[0] ?? [];
  if (ring.length < 3) return;
  const ccw = ringArea(ring) > 0;
  const uv: readonly [number, number] = [rgb[0] / 255, rgb[1] / 255];
  // Pack wall blue (0..1) + row-matched trim luminance (0..0.95) cleanly in facadeMeta.z for Mode 1!
  const bPacked = Math.floor(Math.max(0, Math.min(255, rgb[2]))) + Math.max(0.35, Math.min(0.95, trimLum));
  for (let i = 0; i < ring.length; i++) {
    if (coveredEdges.has(i)) continue;
    const a = ring[i]!, c = ring[(i + 1) % ring.length]!;
    const dx = c[0] - a[0], dz = c[1] - a[1], lenU = Math.hypot(dx, dz);
    if (lenU * CITY_UNIT < 1.8) continue;
    const nx = (ccw ? dz : -dz) / lenU, nz = (ccw ? -dx : dx) / lenU;
    for (const st of party.stretches(shell, a, c, (nb, at) => heightAt(nb, at[0], at[1]), shell.group)) {
      if (st.neighbour || st.twin) continue;
      const p: Point2 = [a[0] + dx * st.from, a[1] + dz * st.from];
      const r: Point2 = [a[0] + dx * st.to, a[1] + dz * st.to];
      const hP = heightAt(shell, p[0], p[1]), hR = heightAt(shell, r[0], r[1]);
      if (Math.max(hP, hR) - shell.floor < 0.6) continue;
      const wM = Math.hypot(r[0] - p[0], r[1] - p[1]) * CITY_UNIT;
      const hmP = (hP - shell.floor) * CITY_UNIT, hmR = (hR - shell.floor) * CITY_UNIT;
      const ox = nx * WALL_PUSH, oz = nz * WALL_PUSH;
      sink.quad(
        [p[0] + ox, shell.floor, p[1] + oz], [r[0] + ox, shell.floor, r[1] + oz],
        [r[0] + ox, hR, r[1] + oz], [p[0] + ox, hP, p[1] + oz],
        [nx, 0, nz], uv, uv, uv, uv,
        [0, 0, bPacked, 1], [wM, 0, bPacked, 1], [wM, hmR, bPacked, 1], [0, hmP, bPacked, 1],
      );
    }
  }
}

/** Builds the atlas URL specification for a city once its manifest is loaded. */
export function photoFacadeSpec(city: string): PhotoFacadeAtlasSpec | undefined {
  if (!hasPhotoFacades(city)) return undefined;
  const manifest = ensureManifest(city);
  if (!manifest) return undefined;
  const baseUrl = cityAssetUrl(`cities/${city}/facades/`);
  if (!baseUrl) return undefined;
  const atlases = new Map(manifest.atlases.map((a) => [a.id, a]));
  return { city, baseUrl, atlases };
}

/** Returns streamed 96-unit photo facade TileLevels for cities with baked real facades. */
export function photoFacadeLevels(map: CityMap, index: BackdropIndex, fromScale: number): TileLevel[] {
  if (!hasPhotoFacades(map.city)) return [];

  let builtFor: PhotoFacadesManifest | null = null;
  let edgesByTile = new Map<string, { box: [number, number, number, number]; buildings: Set<number> }>();
  let edgesByBuilding = new Map<number, PhotoFacadeEdge[]>();

  const syncIndex = (): PhotoFacadesManifest | null => {
    const manifest = ensureManifest(map.city);
    if (!manifest) return null;
    if (builtFor === manifest) return manifest;
    builtFor = manifest;
    edgesByTile = new Map();
    edgesByBuilding = new Map();
    const addBuildingToTile = (bIdx: number): void => {
      const b = index.building(bIdx);
      if (!b) return;
      const col = Math.floor((b.centre[0] - index.left) / HOUSE_TILE);
      const row = Math.floor((b.centre[1] - index.near) / HOUSE_TILE);
      const key = `${col}:${row}`;
      let bucket = edgesByTile.get(key);
      if (!bucket) {
        bucket = { box: [b.box[0] - 1, b.box[1] + 1, b.box[2] - 1, b.box[3] + 1], buildings: new Set() };
        edgesByTile.set(key, bucket);
      } else {
        bucket.box[0] = Math.min(bucket.box[0], b.box[0] - 1);
        bucket.box[1] = Math.max(bucket.box[1], b.box[1] + 1);
        bucket.box[2] = Math.min(bucket.box[2], b.box[2] - 1);
        bucket.box[3] = Math.max(bucket.box[3], b.box[3] + 1);
      }
      bucket.buildings.add(bIdx);
    };
    for (const edge of manifest.edges) {
      const list = edgesByBuilding.get(edge.b) ?? [];
      list.push(edge);
      edgesByBuilding.set(edge.b, list);
      addBuildingToTile(edge.b);
    }
    for (const idStr of Object.keys(manifest.fallbacks ?? {})) addBuildingToTile(Number(idStr));
    return manifest;
  };

  return [{
    size: HOUSE_TILE,
    from: fromScale,
    floor: GROUND_Y,
    ceiling: GROUND_Y + index.top + 3.5 / CITY_UNIT,
    pending(): boolean {
      return loading.has(map.city);
    },
    box(column: number, row: number): TileBox | null {
      const m = syncIndex();
      if (!m) return null;
      const bucket = edgesByTile.get(`${column}:${row}`);
      return bucket ? [bucket.box[0], bucket.box[1], bucket.box[2], bucket.box[3]] : null;
    },
    build(column: number, row: number): TileData {
      const m = syncIndex();
      const bucket = m ? edgesByTile.get(`${column}:${row}`) : undefined;
      if (!m || !bucket) return { flats: EMPTY_FLATS };

      const owned: MapBuilding[] = [];
      for (const id of bucket.buildings) {
        const b = index.building(id);
        if (b && index.drawsHouse(b)) owned.push(b);
      }
      if (!owned.length) return { flats: EMPTY_FLATS };

      const around = index.housesIn([bucket.box[0] - 8, bucket.box[1] + 8, bucket.box[2] - 8, bucket.box[3] + 8]);
      const { drawn, party } = dressedShells(owned, around, index.outlineOf, map, false);
      const shellsByIdx = new Map(drawn.map((s) => [s.building.index, s]));

      const byZone = new Map<string, PhotoSink>();
      const relief = new PhotoSink();
      for (const b of owned) {
        const edges = edgesByBuilding.get(b.index) ?? [];
        const covered = new Set<number>();
        for (const edge of edges) {
          covered.add(edge.e);
          let sink = byZone.get(edge.z);
          if (!sink) byZone.set(edge.z, (sink = new PhotoSink()));
          emitPhotoFront(sink, relief, b, edge);
        }
        const shell = shellsByIdx.get(b.index);
        const fb = m.fallbacks?.[String(b.index)];
        const rgb = m.colors[String(b.index)] ?? (fb ? [fb[0], fb[1], fb[2]] as const : undefined);
        const trimLum = fb ? (0.3 * fb[3] + 0.6 * fb[4] + 0.1 * fb[5]) / 255 : 0.80;
        if (shell && rgb) emitSideRearWalls(relief, shell, covered, rgb, party, trimLum);
      }

      const chunks: PhotoFacadeChunk[] = [];
      for (const [zone, sink] of byZone) {
        if (sink.count > 0) chunks.push({ zone, vertices: sink.result() });
      }
      if (relief.count > 0) chunks.push({ zone: "", vertices: relief.result() });
      return { flats: EMPTY_FLATS, ...(chunks.length && { photoFacades: chunks }) };
    },
  }];
}
