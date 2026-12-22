// Streamed tile level for real-photo house facades (Detailed look only):
// - Real photo-mapped front walls following each house's extracted 9-point gable parapet silhouette (+ 3D parapet cap)
// - 3D architectural relief: protruding white cornices, stone window sills, hoist beams & recessed doors (steps stay in the photo)
// - Exposed side & rear walls tinted with the house's real measured brick/plaster RGB and plainer smaller rear windows.
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import {
  photoFacadeFloats,
  type PhotoFacadeChunk, type PhotoFacadeEdge, type PhotoFacadesManifest,
  type TileBox, type TileData, type TileLevel,
} from "../../../shared/three/index.ts";
import { dressedShells } from "./city-backdrop-buildings.ts";
import { HOUSE_TILE, type BackdropIndex } from "./city-backdrop-index.ts";
import { hashOf } from "./city-backdrop-sink.ts";
import { emitFlushWindows, emitRecessedOpenings, emitSideRearWalls, hasRecessedOpenings, vAtHeight, WALL_PUSH_RECESSED } from "./city-photo-recess.ts";
import {
  ensurePhotoFacadesManifest, hasPhotoFacades, isPhotoFacadeLoading,
  photoFacadeGeneration, photoFacadeReady, photoFacadeRestoredEdges, photoFacadeSpec, photoFrontHouse, setPhotoFacadesManifest,
} from "./city-photo-state.ts";

export {
  hasPhotoFacades, photoFacadeGeneration, photoFacadeReady,
  photoFacadeRestoredEdges, photoFacadeSpec, setPhotoFacadesManifest,
};

const EMPTY_FLATS = new Float32Array(0);
const WALL_PUSH = 0.018; // ~4.3 cm proud of the procedural wall so photo front wins depth cleanly
const CAP_THICK = 0.10; // ~24 cm parapet thickness for real 3D gable silhouettes from above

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
  const [u0, vBot, u1] = edge.uv;
  const gable = edge.gable.length >= 2 ? edge.gable : [edge.h, edge.h];
  const segs = gable.length - 1;
  const seed = hashOf(building.index + 17) & 511;
  const recessed = hasRecessedOpenings(edge);
  const wallPush = recessed ? WALL_PUSH_RECESSED : WALL_PUSH;

  // Front photo wall split into `segs` vertical strips following the exact real gable silhouette
  // (split horizontally at edge.splitH when hybrid 64 px/m below 8 m + 34 px/m above 8 m is active)
  const splitM = edge.splitH ? edge.splitH[0] : Infinity;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const h0M = Math.min(edge.h, gable[i]!), h1M = Math.min(edge.h, gable[i + 1]!);
    const y0 = GROUND_Y, yTop0 = GROUND_Y + h0M / CITY_UNIT, yTop1 = GROUND_Y + h1M / CITY_UNIT;
    const x0 = left[0] + dx * t0 + nx * wallPush, z0 = left[1] + dz * t0 + nz * wallPush;
    const x1 = left[0] + dx * t1 + nx * wallPush, z1 = left[1] + dz * t1 + nz * wallPush;
    const su0 = u0 + (u1 - u0) * t0, su1 = u0 + (u1 - u0) * t1;
    const xm0 = widthM * t0, xm1 = widthM * t1;
    if (splitM < Math.min(h0M, h1M) - 0.1) {
      const yMid = GROUND_Y + splitM / CITY_UNIT, vMid = vAtHeight(edge, splitM);
      sink.quad(
        [x0, y0, z0], [x1, y0, z1], [x1, yMid, z1], [x0, yMid, z0], [nx, 0, nz],
        [su0, vBot], [su1, vBot], [su1, vMid], [su0, vMid],
        [xm0, 0, seed, 0], [xm1, 0, seed, 0], [xm1, splitM, seed, 0], [xm0, splitM, seed, 0],
      );
      sink.quad(
        [x0, yMid, z0], [x1, yMid, z1], [x1, yTop1, z1], [x0, yTop0, z0], [nx, 0, nz],
        [su0, vMid], [su1, vMid], [su1, vAtHeight(edge, h1M)], [su0, vAtHeight(edge, h0M)],
        [xm0, splitM, seed, 0], [xm1, splitM, seed, 0], [xm1, h1M, seed, 0], [xm0, h0M, seed, 0],
      );
    } else {
      sink.quad(
        [x0, y0, z0], [x1, y0, z1], [x1, yTop1, z1], [x0, yTop0, z0], [nx, 0, nz],
        [su0, vBot], [su1, vBot], [su1, vAtHeight(edge, h1M)], [su0, vAtHeight(edge, h0M)],
        [xm0, 0, seed, 0], [xm1, 0, seed, 0], [xm1, h1M, seed, 0], [xm0, h0M, seed, 0],
      );
    }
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
    const cx = (left[0] + right[0]) / 2 + nx * (wallPush + 0.04);
    const cz = (left[1] + right[1]) / 2 + nz * (wallPush + 0.04);
    relief.box(cx, GROUND_Y + (gMax - 0.16) / CITY_UNIT, cz, tx, tz, nx, nz, lenU - 0.06, 0.22 / CITY_UNIT, 0.18 / CITY_UNIT, edge.trim);
  }

  // 3D hoist beams (hijsbalk) under gable peaks
  for (const hxM of edge.hoists ?? []) {
    const t = Math.max(0.1, Math.min(0.9, hxM / widthM));
    const gi = Math.min(gable.length - 1, Math.round(t * (gable.length - 1)));
    const hyM = Math.max(4.5, gable[gi]! - 0.85);
    const bx = left[0] + dx * t + nx * (wallPush + 0.34 / CITY_UNIT);
    const bz = left[1] + dz * t + nz * (wallPush + 0.34 / CITY_UNIT);
    relief.box(bx, GROUND_Y + hyM / CITY_UNIT, bz, tx, tz, nx, nz, 0.16 / CITY_UNIT, 0.16 / CITY_UNIT, 0.80 / CITY_UNIT, edge.trim);
  }

  if (recessed) {
    emitRecessedOpenings(sink, relief, building.index, edge, left, dx, dz, widthM, tx, tz, nx, nz, wallPush);
  }
  emitFlushWindows(sink, building.index, edge, left, dx, dz, widthM, nx, nz, wallPush);
}

// The outermost brick of a photo that fills a strip beside it, in metres.
const STRIP_PIECE = 0.3;

/** The ring edges that go on in the plane of a photo edge without a photo of their own (at most 1.6 m), from its `end`. */
function stripsBeside(ring: readonly Point2[], edge: PhotoFacadeEdge, end: "left" | "right", taken: ReadonlySet<number>): number[] {
  const n = ring.length, step = (end === "left") === edge.flip ? 1 : -1, out: number[] = [];
  const run = (i: number): [number, number, number] => {
    const a = ring[i]!, b = ring[(i + 1) % n]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / (length || 1), (b[1] - a[1]) / (length || 1), length * CITY_UNIT];
  };
  const [x, z] = run(edge.e);
  for (let k = 1, sum = 0; k < n; k++) {
    const i = (edge.e + step * k + n * k) % n, [ex, ez, length] = run(i);
    if (taken.has(i) || (length > 0.02 && ex * x + ez * z < 0.95) || (sum += length) > 1.6) break;
    if (length > 0.02) out.push(i);
  }
  return out;
}

/** Fills a strip of wall beside a photo with the photo's own outermost brick, mirrored back and forth. */
function emitPhotoStrip(sink: PhotoSink, ring: readonly Point2[], edge: PhotoFacadeEdge, end: "left" | "right", index: number, seed: number): void {
  const span = (i: number): [Point2, Point2] => { const a = ring[i]!, b = ring[(i + 1) % ring.length]!; return edge.flip ? [b, a] : [a, b]; };
  const [l, r] = span(index), [pl, pr] = span(edge.e);
  const widthM = Math.hypot(r[0] - l[0], r[1] - l[1]) * CITY_UNIT, photoM = Math.hypot(pr[0] - pl[0], pr[1] - pl[1]) * CITY_UNIT;
  const tx = (r[0] - l[0]) * CITY_UNIT / widthM, tz = (r[1] - l[1]) * CITY_UNIT / widthM, nx = -tz, nz = tx;
  const push = hasRecessedOpenings(edge) ? WALL_PUSH_RECESSED : WALL_PUSH, [u0, , u1] = edge.uv;
  const heightM = Math.min(edge.h, edge.gable[end === "left" ? 0 : edge.gable.length - 1] ?? edge.h);
  // `m` metres from the photo's end: where that lies on the wall, and which column of the photo it shows.
  const at = (m: number): [number, number] => {
    const s = (end === "left" ? widthM - m : m) / CITY_UNIT;
    return [l[0] + tx * s + nx * push, l[1] + tz * s + nz * push];
  };
  const column = (m: number): number => {
    const back = m % (2 * STRIP_PIECE), d = Math.min(back, 2 * STRIP_PIECE - back) / photoM;
    return end === "left" ? u0 + (u1 - u0) * d : u1 - (u1 - u0) * d;
  };
  const levels = [0, ...(edge.splitH && edge.splitH[0] < heightM - 0.1 ? [edge.splitH[0]] : []), heightM];
  for (let m = 0; m < widthM - 1e-3; m += STRIP_PIECE) {
    const far = Math.min(widthM, m + STRIP_PIECE), [from, to] = end === "left" ? [far, m] : [m, far], a = at(from), b = at(to);
    const [ua, ub] = [column(from), column(to)];
    for (let k = 0; k + 1 < levels.length; k++) {
      const [low, high] = [levels[k]!, levels[k + 1]!], [y0, y1] = [GROUND_Y + low / CITY_UNIT, GROUND_Y + high / CITY_UNIT];
      const v0 = vAtHeight(edge, low), v1 = vAtHeight(edge, high);
      sink.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [nx, 0, nz],
        [ua, v0], [ub, v0], [ub, v1], [ua, v1], [from, low, seed, 0], [to, low, seed, 0], [to, high, seed, 0], [from, high, seed, 0]);
    }
  }
}

/** Returns streamed 96-unit photo facade TileLevels for cities with baked real facades. */
export function photoFacadeLevels(map: CityMap, index: BackdropIndex, fromScale: number): TileLevel[] {
  if (!hasPhotoFacades(map.city)) return [];

  let builtFor: PhotoFacadesManifest | null = null;
  let edgesByTile = new Map<string, { box: [number, number, number, number]; buildings: Set<number> }>();
  let edgesByBuilding = new Map<number, PhotoFacadeEdge[]>();

  const syncIndex = (): PhotoFacadesManifest | null => {
    const manifest = ensurePhotoFacadesManifest(map.city);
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
    return manifest;
  };

  return [{
    size: HOUSE_TILE,
    from: fromScale,
    floor: GROUND_Y,
    ceiling: GROUND_Y + index.top + 3.5 / CITY_UNIT,
    pending(): boolean {
      return isPhotoFacadeLoading(map.city);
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
        if (b && index.drawsHouse(b)) owned.push(photoFrontHouse(map.city, b));
      }
      if (!owned.length) return { flats: EMPTY_FLATS };

      const around = index.housesIn([bucket.box[0] - 8, bucket.box[1] + 8, bucket.box[2] - 8, bucket.box[3] + 8]);
      const { drawn, party } = dressedShells(owned, around, index.outlineOf, map, false);
      const shellsByIdx = new Map(drawn.map((s) => [s.building.index, s]));

      const byZone = new Map<string, PhotoSink>();
      const relief = new PhotoSink();
      for (const b of owned) {
        const edges = edgesByBuilding.get(b.index) ?? [];
        const ring = b.rings[0] ?? [], covered = new Set(edges.map((edge) => edge.e));
        for (const edge of edges) {
          let sink = byZone.get(edge.z);
          if (!sink) byZone.set(edge.z, (sink = new PhotoSink()));
          emitPhotoFront(sink, relief, b, edge);
          for (const end of ["left", "right"] as const) for (const strip of stripsBeside(ring, edge, end, covered)) {
            covered.add(strip);
            emitPhotoStrip(sink, ring, edge, end, strip, hashOf(b.index + 17) & 511);
          }
        }
        const shell = shellsByIdx.get(b.index);
        const rgb = m.colors[String(b.index)];
        if (shell && rgb) emitSideRearWalls(relief, shell, covered, rgb, party, WALL_PUSH, 0.80);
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
