// Streamed tile level for real-photo house facades (Detailed look only): whole houses, each drawn in place of its built
// self once the picture of its front is there:
// - Real photo-mapped front walls following each house's extracted 9-point gable parapet silhouette (+ 3D parapet cap)
// - Windows and doors cut 10 cm into the wall; cornices, sills, beams and steps stay in the photo, nothing of ours stands before it
// - Exposed side & rear walls tinted with the house's real measured brick/plaster RGB and plainer smaller rear windows.
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import {
  photoFacadeFloats,
  type PhotoFacadeChunk, type PhotoFacadeEdge, type PhotoFacadesManifest,
  type TileBox, type TileData, type TileLevel, type TileSpan,
} from "../../../shared/three/index.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { dressedShells, drawBuildingsInSteps, shellOf } from "./city-backdrop-buildings.ts";
import { HOUSE_TILE, type BackdropIndex } from "./city-backdrop-index.ts";
import { BackdropSink, FacadeSink, hashOf } from "./city-backdrop-sink.ts";
import { emitFlushWindows, emitRecessedOpenings, emitSideRearWalls, hasRecessedOpenings, vAtHeight, WALL_PUSH_RECESSED } from "./city-photo-recess.ts";
import { closeRoofBehind } from "./city-photo-roof.ts";
import {
  ensurePhotoFacadesManifest, hasPhotoFacades, isPhotoFacadeLoading,
  photoFacadeGeneration, photoFacadeRestoredEdges, photoFacadeSpec, photoFrontHouse, photoHouseRings, setPhotoFacadesManifest,
} from "./city-photo-state.ts";
import { roofTrimmer } from "./city-roof-trim.ts";

export {
  hasPhotoFacades, isPhotoFacadeLoading, photoFacadeGeneration,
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
  result(): Float32Array {
    return new Float32Array(this.out);
  }
  get count(): number {
    return this.out.length / photoFacadeFloats;
  }
}

/** The runs of a gable between its points, cut where it crosses the height at which the picture changes its scale: a run
 *  across it would stretch the windows below. */
export function gableRuns(gable: readonly number[], splitM: number): [from: number, to: number, fromM: number, toM: number][] {
  const n = gable.length - 1;
  return gable.slice(1).flatMap((to, i): [number, number, number, number][] => {
    const from = gable[i]!, t0 = i / n, t1 = (i + 1) / n;
    if ((from - splitM) * (to - splitM) >= 0 || !Number.isFinite(splitM)) return [[t0, t1, from, to]];
    const at = t0 + (t1 - t0) * (splitM - from) / (to - from);
    return [[t0, at, from, splitM], [at, t1, splitM, to]];
  });
}

function emitPhotoFront(sink: PhotoSink, building: MapBuilding, edge: PhotoFacadeEdge): void {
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
  const seed = hashOf(building.index + 17) & 511;
  const recessed = hasRecessedOpenings(edge);
  const wallPush = recessed ? WALL_PUSH_RECESSED : WALL_PUSH;

  // Front photo wall split into vertical strips following the exact real gable silhouette
  // (split horizontally at edge.splitH when hybrid 64 px/m below 8 m + 34 px/m above 8 m is active)
  const splitM = edge.splitH ? edge.splitH[0] : Infinity;
  for (const [t0, t1, h0M, h1M] of gableRuns(gable.map((m) => Math.min(edge.h, m)), splitM)) {
    const y0 = GROUND_Y, yTop0 = GROUND_Y + h0M / CITY_UNIT, yTop1 = GROUND_Y + h1M / CITY_UNIT;
    const x0 = left[0] + dx * t0 + nx * wallPush, z0 = left[1] + dz * t0 + nz * wallPush;
    const x1 = left[0] + dx * t1 + nx * wallPush, z1 = left[1] + dz * t1 + nz * wallPush;
    const su0 = u0 + (u1 - u0) * t0, su1 = u0 + (u1 - u0) * t1;
    const xm0 = widthM * t0, xm1 = widthM * t1;
    if (splitM < Math.max(h0M, h1M)) {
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
      sink.quad(
        [x0, yTop0, z0], [x1, yTop1, z1], [bx1, yTop1, bz1], [bx0, yTop0, bz0],
        cn, capUv, capUv, capUv, capUv, capMeta, capMeta, capMeta, capMeta,
      );
      const lipBot0 = Math.max(GROUND_Y, yTop0 - 1.1 / CITY_UNIT), lipBot1 = Math.max(GROUND_Y, yTop1 - 1.1 / CITY_UNIT);
      const [wr, wg, wb] = edge.rgb;
      const backUv: readonly [number, number] = [wr / 255, wg / 255];
      const backMeta: readonly [number, number, number, number] = [0, 0, wb / 255, 2];
      sink.quad(
        [bx1, lipBot1, bz1], [bx0, lipBot0, bz0], [bx0, yTop0, bz0], [bx1, yTop1, bz1],
        [-nx, 0, -nz], backUv, backUv, backUv, backUv, backMeta, backMeta, backMeta, backMeta,
      );
    }
  }

  if (recessed) {
    emitRecessedOpenings(sink, building.index, edge, left, dx, dz, widthM, tx, tz, nx, nz, wallPush);
  }
  emitFlushWindows(sink, building.index, edge, left, dx, dz, widthM, nx, nz, wallPush);
}

// The outermost brick of a photo that fills a strip beside it, how far the strip goes on behind what stands beside it,
// and how far it lies behind the photo, so no crack opens between them. In metres.
const STRIP_PIECE = 0.3, STRIP_LAP = 0.04, STRIP_BACK = 0.004;
// The last of a photo is left out of the mirrored brick: a light rim there would come back as a line in every piece.
const STRIP_RIM = 0.05;

/** The ring edges that go on in the plane of a photo edge without a photo of their own (at most 1.6 m), from its `end`, and
 *  whether the front ends there rather than at its next photo. */
function stripsBeside(ring: readonly Point2[], edge: PhotoFacadeEdge, end: "left" | "right", taken: ReadonlySet<number>): { strips: number[]; ends: boolean } {
  const n = ring.length, step = (end === "left") === edge.flip ? 1 : -1, out: number[] = [];
  const run = (i: number): [number, number, number] => {
    const a = ring[i]!, b = ring[(i + 1) % n]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / (length || 1), (b[1] - a[1]) / (length || 1), length * CITY_UNIT];
  };
  const [x, z] = run(edge.e);
  for (let k = 1, sum = 0; k < n; k++) {
    const i = (edge.e + step * k + n * k) % n, [ex, ez, length] = run(i);
    if (taken.has(i)) return { strips: out, ends: false };
    if ((length > 0.02 && ex * x + ez * z < 0.95) || (sum += length) > 1.6) break;
    if (length > 0.02) out.push(i);
  }
  return { strips: out, ends: true };
}

/** Which column of the photo shows `m` metres past an end of its edge: the real one, or past the end of the photo its own
 *  outermost brick, mirrored back and forth. `beyondM`: how far the photo itself goes on there. */
function photoColumns(edge: PhotoFacadeEdge, end: "left" | "right", photoM: number, photo: readonly [number, number]): { beyondM: number; column: (m: number) => number } {
  const perM = (edge.uv[2] - edge.uv[0]) / photoM, beyondM = Math.max(0, end === "left" ? edge.uv[0] - photo[0] : photo[1] - edge.uv[2]) / perM;
  return { beyondM, column: (m) => {
    const back = Math.max(0, m - beyondM) % (2 * STRIP_PIECE), d = m <= beyondM ? m : beyondM - STRIP_RIM - Math.min(back, 2 * STRIP_PIECE - back);
    return end === "left" ? edge.uv[0] - perM * d : edge.uv[2] + perM * d;
  } };
}

/** Fills a strip of wall beside a photo edge, `offM` metres from it, with the photo: what it shows there, or past its end
 *  (`photo`: its first and last column) its own outermost brick, mirrored back and forth. */
function emitPhotoStrip(
  sink: PhotoSink, ring: readonly Point2[], edge: PhotoFacadeEdge, end: "left" | "right", index: number, offM: number, photo: readonly [number, number],
): number {
  const span = (i: number): [Point2, Point2] => { const a = ring[i]!, b = ring[(i + 1) % ring.length]!; return edge.flip ? [b, a] : [a, b]; };
  const [l, r] = span(index), [pl, pr] = span(edge.e);
  const widthM = Math.hypot(r[0] - l[0], r[1] - l[1]) * CITY_UNIT, photoM = Math.hypot(pr[0] - pl[0], pr[1] - pl[1]) * CITY_UNIT;
  const tx = (r[0] - l[0]) * CITY_UNIT / widthM, tz = (r[1] - l[1]) * CITY_UNIT / widthM, nx = -tz, nz = tx;
  const push = (hasRecessedOpenings(edge) ? WALL_PUSH_RECESSED : WALL_PUSH) - STRIP_BACK / CITY_UNIT;
  const heightM = Math.min(edge.h, edge.gable[end === "left" ? 0 : edge.gable.length - 1] ?? edge.h);
  // `m` metres from the near end of the strip: where that lies on the wall, and which column of the photo it shows.
  const at = (m: number): [number, number] => {
    const s = (end === "left" ? widthM - m : m) / CITY_UNIT;
    return [l[0] + tx * s + nx * push, l[1] + tz * s + nz * push];
  };
  const { beyondM, column } = photoColumns(edge, end, photoM, photo);
  const stops = [-STRIP_LAP, widthM + STRIP_LAP];
  for (let m = beyondM - offM; m < widthM; m += STRIP_PIECE) if (m > 0) stops.push(m);
  stops.sort((a, b) => a - b);
  const levels = [0, ...(edge.splitH && edge.splitH[0] < heightM - 0.1 ? [edge.splitH[0]] : []), heightM];
  for (let i = 0; i + 1 < stops.length; i++) {
    const [from, to] = end === "left" ? [stops[i + 1]!, stops[i]!] : [stops[i]!, stops[i + 1]!], a = at(from), b = at(to);
    const [ua, ub] = [column(offM + from), column(offM + to)];
    for (let k = 0; k + 1 < levels.length; k++) {
      const [low, high] = [levels[k]!, levels[k + 1]!], [y0, y1] = [GROUND_Y + low / CITY_UNIT, GROUND_Y + high / CITY_UNIT];
      const v0 = vAtHeight(edge, low), v1 = vAtHeight(edge, high);
      // The seed below zero: a strip has no glass of its own, so an opening the photo has there stays closed.
      sink.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [nx, 0, nz],
        [ua, v0], [ub, v0], [ub, v1], [ua, v1], [from, low, -1, 0], [to, low, -1, 0], [to, high, -1, 0], [from, high, -1, 0]);
    }
  }
  return offM + widthM;
}

// How far the cheek at the end of a front goes back behind the mapped wall, and how far out it leans past that wall. In metres.
const CHEEK_BACK = 0.25, CHEEK_OUT = 0.01;

/** Closes the end of a front, whose last ring edge is `index` and ends `offM` metres past the photo edge, with the photo's
 *  outermost brick: a front stands before the mapped wall, and a house often a hand before its neighbour. */
function emitCheek(
  sink: PhotoSink, ring: readonly Point2[], edge: PhotoFacadeEdge, end: "left" | "right", index: number, offM: number, photo: readonly [number, number],
): void {
  const span = (i: number): [Point2, Point2] => { const a = ring[i]!, b = ring[(i + 1) % ring.length]!; return edge.flip ? [b, a] : [a, b]; };
  const [l, r] = span(index), [pl, pr] = span(edge.e), length = Math.hypot(r[0] - l[0], r[1] - l[1]) || 1;
  const photoM = Math.hypot(pr[0] - pl[0], pr[1] - pl[1]) * CITY_UNIT, right = end === "right", away = right ? 1 : -1;
  const tx = (r[0] - l[0]) / length, tz = (r[1] - l[1]) / length, at = right ? r : l, strip = index !== edge.e, lapM = strip ? STRIP_LAP : 0;
  const push = (hasRecessedOpenings(edge) ? WALL_PUSH_RECESSED : WALL_PUSH) * CITY_UNIT - (strip ? STRIP_BACK : 0);
  const spot = (sideM: number, outM: number): Point2 => [at[0] + (tx * away * sideM - tz * outM) / CITY_UNIT, at[1] + (tz * away * sideM + tx * outM) / CITY_UNIT];
  const front = spot(lapM, push), back = spot(lapM + CHEEK_OUT, -CHEEK_BACK);
  const uFront = photoColumns(edge, end, photoM, photo).column(offM + lapM), uBack = uFront - away * (edge.uv[2] - edge.uv[0]) / photoM * CHEEK_BACK;
  const heightM = Math.min(edge.h, edge.gable[right ? edge.gable.length - 1 : 0] ?? edge.h);
  const levels = [0, ...(edge.splitH && edge.splitH[0] < heightM - 0.1 ? [edge.splitH[0]] : []), heightM];
  for (let k = 0; k + 1 < levels.length; k++) {
    const [low, high] = [levels[k]!, levels[k + 1]!], [y0, y1] = [GROUND_Y + low / CITY_UNIT, GROUND_Y + high / CITY_UNIT], v0 = vAtHeight(edge, low), v1 = vAtHeight(edge, high);
    sink.quad([front[0], y0, front[1]], [back[0], y0, back[1]], [back[0], y1, back[1]], [front[0], y1, front[1]], [tx * away, 0, tz * away],
      [uFront, v0], [uBack, v0], [uBack, v1], [uFront, v1], [0, low, -1, 0], [CHEEK_BACK, low, -1, 0], [CHEEK_BACK, high, -1, 0], [0, high, -1, 0]);
  }
}

/** The walls of the photographed houses that share a picture, the plain ones beside, behind and on top of the photo included: one draw. */
interface PictureWalls { walls: PhotoSink; spans: Map<number, [number, number]> }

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

  function* photoTile(column: number, row: number): WorkSteps<TileData> {
    const m = syncIndex(), bucket = m ? edgesByTile.get(`${column}:${row}`) : undefined, photoEdges = photoFacadeRestoredEdges(map.city);
    if (!m || !bucket || !photoEdges) return { flats: EMPTY_FLATS };
    const owned: MapBuilding[] = [];
    for (const id of bucket.buildings) {
      const b = index.building(id);
      if (b && index.drawsHouse(b)) owned.push(photoFrontHouse(map.city, b));
    }
    if (!owned.length) return { flats: EMPTY_FLATS };

    const around = index.housesIn([bucket.box[0] - 8, bucket.box[1] + 8, bucket.box[2] - 8, bucket.box[3] + 8]).filter((b) => !bucket.buildings.has(b.index));
    const ringsBeside = (b: MapBuilding): MapBuilding["rings"] => photoHouseRings(map.city, b);
    const trim = roofTrimmer([...owned, ...around].filter((b) => (b.rings[0]?.length ?? 0) >= 3).map((b) => shellOf(b, index.outlineOf(b), map.city)));
    const sink = new BackdropSink(1 << 14, map.city), facades = new FacadeSink(1 << 14), spans = new Map<number, TileSpan>();
    yield* drawBuildingsInSteps(sink, { facades, red: index.red, screens: index.screens, spans }, owned, around, index.outlineOf,
      { photoEdges, ringsBeside, *finish(to, shell) {
        yield* trim(to, shell, photoEdges.get(shell.building.index));
        closeRoofBehind(to, shell, edgesByBuilding.get(shell.building.index) ?? []);
      } }, map);
    yield;
    const { drawn, party } = dressedShells(owned, around, index.outlineOf, map, { ringsBeside });
    const shellsByIdx = new Map(drawn.map((s) => [s.building.index, s]));
    const byZone = new Map<string, PictureWalls>();
    for (const b of owned) {
      const edges = edgesByBuilding.get(b.index) ?? [], zone = edges[0]?.z;
      if (zone === undefined) continue;
      let picture = byZone.get(zone);
      if (!picture) byZone.set(zone, (picture = { walls: new PhotoSink(), spans: new Map() }));
      const { walls, spans: houses } = picture, from = walls.count;
      const ring = b.rings[0] ?? [], covered = new Set(edges.map((edge) => edge.e));
      const photo: [number, number] = [Math.min(...edges.map((edge) => edge.uv[0])), Math.max(...edges.map((edge) => edge.uv[2]))];
      for (const edge of edges) {
        emitPhotoFront(walls, b, edge);
        for (const end of ["left", "right"] as const) {
          const { strips, ends } = stripsBeside(ring, edge, end, covered);
          let offM = 0;
          for (const strip of strips) {
            covered.add(strip);
            offM = emitPhotoStrip(walls, ring, edge, end, strip, offM, photo);
          }
          if (ends) emitCheek(walls, ring, edge, end, strips.at(-1) ?? edge.e, offM, photo);
        }
      }
      const shell = shellsByIdx.get(b.index);
      const rgb = m.colors[String(b.index)];
      if (shell && rgb) emitSideRearWalls(walls, shell, covered, rgb, party, WALL_PUSH, 0.80);
      houses.set(b.index, [from, walls.count]);
    }
    const chunks: PhotoFacadeChunk[] = [];
    for (const [zone, { walls, spans: houses }] of byZone) if (walls.count > 0) chunks.push({ zone, spans: houses, vertices: walls.result() });
    return { flats: sink.result(), facades: facades.result(), spans, ...(chunks.length && { photoFacades: chunks }) };
  }

  return [{
    size: HOUSE_TILE,
    district: true, from: fromScale,
    // Few and small, and wanted most: a street full of detail must not keep them out.
    first: true,
    floor: GROUND_Y,
    ceiling: GROUND_Y + index.top + 3.5 / CITY_UNIT,
    box(column: number, row: number): TileBox | null {
      const m = syncIndex();
      if (!m) return null;
      const bucket = edgesByTile.get(`${column}:${row}`);
      return bucket ? [bucket.box[0], bucket.box[1], bucket.box[2], bucket.box[3]] : null;
    },
    build: (column, row) => finishSteps(photoTile(column, row)),
    buildInSteps: photoTile,
  }];
}
