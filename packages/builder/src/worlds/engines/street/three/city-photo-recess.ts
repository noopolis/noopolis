// Real 3D recessed window & door openings (10 cm behind the front wall plane) with physical jambs,
// lintel soffit, protruding stone sill, and recessed Mode 3 glass / recessed doors.
import { CITY_UNIT } from "@noopolis/model";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { PhotoFacadeEdge } from "../../../shared/three/index.ts";
import { hashOf } from "./city-backdrop-sink.ts";

export const RECESS_DEPTH_M = 0.10; // exact 10 cm glass/door recess behind the front brick plane
export const WALL_PUSH_RECESSED = 0.118 / CITY_UNIT; // ~11.8 cm proud of procedural wall -> recessed glass sits safely at +1.8 cm!
export const RECESS_FLAG = 64;

export interface RecessSink {
  quad(
    p0: readonly [number, number, number], p1: readonly [number, number, number],
    p2: readonly [number, number, number], p3: readonly [number, number, number],
    n: readonly [number, number, number],
    uv0: readonly [number, number], uv1: readonly [number, number], uv2: readonly [number, number], uv3: readonly [number, number],
    m0: readonly [number, number, number, number], m1: readonly [number, number, number, number],
    m2: readonly [number, number, number, number], m3: readonly [number, number, number, number],
  ): void;
  box(
    cx: number, cy: number, cz: number,
    tx: number, tz: number, nx: number, nz: number,
    wU: number, hU: number, dU: number,
    rgb: readonly [number, number, number],
  ): void;
}

/** Returns true if this edge carries restored 3D-recessed windows/doors (flag bit 64). */
export function hasRecessedOpenings(edge: PhotoFacadeEdge): boolean {
  return edge.wins.some((w) => (w[4] & RECESS_FLAG) !== 0);
}

/** Emits real 3D 10 cm window/door reveals (jambs, lintel soffit, protruding stone sill, recessed glass/doors) + edge returns. */
export function emitRecessedOpenings(
  sink: RecessSink,
  relief: RecessSink,
  buildingIndex: number,
  edge: PhotoFacadeEdge,
  left: Point2,
  dx: number,
  dz: number,
  widthM: number,
  tx: number,
  tz: number,
  nx: number,
  nz: number,
  wallPush: number,
): void {
  const [u0, vBot, u1, vTop] = edge.uv;
  const recessU = RECESS_DEPTH_M / CITY_UNIT;
  const glassPush = wallPush - recessU;

  // Close left & right 11.8 cm masonry return strips so a recessed front plane never floats at building corners
  const [wr, wg, wb] = edge.rgb;
  const wallUv: readonly [number, number] = [wr / 255, wg / 255];
  const wallMeta: readonly [number, number, number, number] = [0, 0, wb / 255, 2];
  const hLeft = GROUND_Y + Math.min(edge.h, edge.gable[0] ?? edge.h) / CITY_UNIT;
  const hRight = GROUND_Y + Math.min(edge.h, edge.gable[edge.gable.length - 1] ?? edge.h) / CITY_UNIT;
  const backPush = 0.008;
  relief.quad(
    [left[0] + nx * backPush, GROUND_Y, left[1] + nz * backPush],
    [left[0] + nx * wallPush, GROUND_Y, left[1] + nz * wallPush],
    [left[0] + nx * wallPush, hLeft, left[1] + nz * wallPush],
    [left[0] + nx * backPush, hLeft, left[1] + nz * backPush],
    [-tx, 0, -tz], wallUv, wallUv, wallUv, wallUv, wallMeta, wallMeta, wallMeta, wallMeta,
  );
  const rx = left[0] + dx, rz = left[1] + dz;
  relief.quad(
    [rx + nx * wallPush, GROUND_Y, rz + nz * wallPush],
    [rx + nx * backPush, GROUND_Y, rz + nz * backPush],
    [rx + nx * backPush, hRight, rz + nz * backPush],
    [rx + nx * wallPush, hRight, rz + nz * wallPush],
    [tx, 0, tz], wallUv, wallUv, wallUv, wallUv, wallMeta, wallMeta, wallMeta, wallMeta,
  );

  // Neutral mortar/stone reveal tint (slightly shaded trim so jambs look like crisp painted wood / masonry reveals)
  const jambRgb: readonly [number, number, number] = [
    Math.round(edge.trim[0] * 0.72 + edge.rgb[0] * 0.28),
    Math.round(edge.trim[1] * 0.72 + edge.rgb[1] * 0.28),
    Math.round(edge.trim[2] * 0.72 + edge.rgb[2] * 0.28),
  ];
  const jUv: readonly [number, number] = [jambRgb[0] / 255, jambRgb[1] / 255];
  const jMeta: readonly [number, number, number, number] = [0, 0, jambRgb[2] / 255, 2];
  const sillRgb: readonly [number, number, number] = [
    Math.min(242, Math.round(edge.trim[0] * 0.90 + 18)),
    Math.min(238, Math.round(edge.trim[1] * 0.89 + 16)),
    Math.min(228, Math.round(edge.trim[2] * 0.86 + 14)),
  ];

  for (let wi = 0; wi < edge.wins.length; wi++) {
    const [x0M, x1M, y0M, y1M, flags] = edge.wins[wi]!;
    if (x1M <= x0M + 0.28 || y1M <= y0M + 0.35) continue;
    const isDoor = (flags & 1) !== 0;
    const isArched = (flags & 2) !== 0;
    const t0 = Math.max(0, Math.min(1, x0M / widthM));
    const t1 = Math.max(0, Math.min(1, x1M / widthM));
    const wy0 = GROUND_Y + y0M / CITY_UNIT;
    const wy1 = GROUND_Y + Math.min(edge.h, y1M) / CITY_UNIT;

    const fx0 = left[0] + dx * t0 + nx * wallPush, fz0 = left[1] + dz * t0 + nz * wallPush;
    const fx1 = left[0] + dx * t1 + nx * wallPush, fz1 = left[1] + dz * t1 + nz * wallPush;
    const bx0 = left[0] + dx * t0 + nx * glassPush, bz0 = left[1] + dz * t0 + nz * glassPush;
    const bx1 = left[0] + dx * t1 + nx * glassPush, bz1 = left[1] + dz * t1 + nz * glassPush;

    // 1. Real 10 cm 3D left jamb, right jamb, and top lintel soffit (overlap slightly behind front wall for watertight seal!)
    const sealPush = wallPush - 0.002;
    const sfx0 = left[0] + dx * t0 + nx * sealPush, sfz0 = left[1] + dz * t0 + nz * sealPush;
    const sfx1 = left[0] + dx * t1 + nx * sealPush, sfz1 = left[1] + dz * t1 + nz * sealPush;
    relief.quad(
      [sfx0, wy0, sfz0], [bx0, wy0, bz0], [bx0, wy1, bz0], [sfx0, wy1, sfz0],
      [tx, 0, tz], jUv, jUv, jUv, jUv, jMeta, jMeta, jMeta, jMeta,
    );
    relief.quad(
      [bx1, wy0, bz1], [sfx1, wy0, sfz1], [sfx1, wy1, sfz1], [bx1, wy1, bz1],
      [-tx, 0, -tz], jUv, jUv, jUv, jUv, jMeta, jMeta, jMeta, jMeta,
    );
    if (!isArched) {
      relief.quad(
        [sfx0, wy1, sfz0], [bx0, wy1, bz0], [bx1, wy1, bz1], [sfx1, wy1, sfz1],
        [0, -1, 0], jUv, jUv, jUv, jUv, jMeta, jMeta, jMeta, jMeta,
      );
    }

    // 2. Real protruding 3D stone sill beneath upper-floor windows (never slices across ground-floor doors or stoops!)
    if (!isDoor && y0M >= 1.55) {
      const midT = (t0 + t1) * 0.5;
      const sillW = ((x1M - x0M) + 0.14) / CITY_UNIT;
      const sillH = 0.075 / CITY_UNIT;
      const sillD = (RECESS_DEPTH_M + 0.05) / CITY_UNIT;
      const sx = left[0] + dx * midT + nx * (glassPush + sillD * 0.5);
      const sz = left[1] + dz * midT + nz * (glassPush + sillD * 0.5);
      relief.box(sx, wy0 - sillH * 0.45, sz, tx, tz, nx, nz, sillW, sillH, sillD, sillRgb);
    } else {
      const thUv: readonly [number, number] = [sillRgb[0] / 255, sillRgb[1] / 255];
      const thMeta: readonly [number, number, number, number] = [0, 0, sillRgb[2] / 255, 2];
      relief.quad(
        [bx0, wy0, bz0], [bx1, wy0, bz1], [fx1, wy0, fz1], [fx0, wy0, fz0],
        [0, 1, 0], thUv, thUv, thUv, thUv, thMeta, thMeta, thMeta, thMeta,
      );
    }

    // 3. Recessed glass (windows) or recessed panelled door sitting 10 cm behind the front wall!
    // Overlap glass/door +3 cm behind the solid wall perimeter so bilinear alpha edge NEVER shows a 1px crack!
    const padT = Math.min(0.03 / Math.max(0.5, widthM), 0.02);
    const padY = 0.03 / CITY_UNIT;
    const gt0 = Math.max(0, t0 - padT), gt1 = Math.min(1, t1 + padT);
    const gwy0 = Math.max(GROUND_Y, wy0 - padY), gwy1 = Math.min(GROUND_Y + edge.h / CITY_UNIT, wy1 + padY);
    const gbx0 = left[0] + dx * gt0 + nx * glassPush, gbz0 = left[1] + dz * gt0 + nz * glassPush;
    const gbx1 = left[0] + dx * gt1 + nx * glassPush, gbz1 = left[1] + dz * gt1 + nz * glassPush;
    const wu0 = u0 + (u1 - u0) * gt0, wu1 = u0 + (u1 - u0) * gt1;
    const wv0 = vBot + (vTop - vBot) * Math.max(0, (y0M - 0.03) / edge.h);
    const wv1 = vBot + (vTop - vBot) * Math.min(1, (y1M + 0.03) / edge.h);
    if (isDoor) {
      const seed = hashOf(buildingIndex + 17) & 511;
      sink.quad(
        [gbx0, gwy0, gbz0], [gbx1, gwy0, gbz1], [gbx1, gwy1, gbz1], [gbx0, gwy1, gbz0],
        [nx, 0, nz],
        [wu0, wv0], [wu1, wv0], [wu1, wv1], [wu0, wv1],
        [0, 0, seed, 4], [1, 0, seed, 4], [1, 1, seed, 4], [0, 1, seed, 4],
      );
    } else {
      const winSeed = ((hashOf(buildingIndex * 97 + wi * 31 + 13) % 997) + 0.5) / 997;
      const archStart = isArched ? Math.max(0.45, Math.min(0.82, 1 - (x1M - x0M) * 0.5 / Math.max(0.5, y1M - y0M))) : 0;
      const archCode = isArched ? Math.round((archStart - 0.40) * 18) + 1 : 0;
      const barsX = ((flags >> 2) & 3) + 1;
      const barsY = ((flags >> 4) & 3) + 1;
      const packed = winSeed + archCode + barsX * 10 + barsY * 100 + 1000;
      sink.quad(
        [gbx0, gwy0, gbz0], [gbx1, gwy0, gbz1], [gbx1, gwy1, gbz1], [gbx0, gwy1, gbz0],
        [nx, 0, nz],
        [wu0, wv0], [wu1, wv0], [wu1, wv1], [wu0, wv1],
        [0, 0, packed, 3], [1, 0, packed, 3], [1, 1, packed, 3], [0, 1, packed, 3],
      );
    }
  }
}

/** Emits flush Mode 3 glass quads for non-recessed fronts. */
export function emitFlushWindows(
  sink: RecessSink, buildingIndex: number, edge: PhotoFacadeEdge,
  left: Point2, dx: number, dz: number, widthM: number, nx: number, nz: number, wallPush: number,
): void {
  const [u0, vBot, u1, vTop] = edge.uv;
  const winPush = wallPush + 0.004;
  for (let wi = 0; wi < edge.wins.length; wi++) {
    const [x0M, x1M, y0M, y1M, flags] = edge.wins[wi]!;
    if ((flags & 1) !== 0 || y1M < 1.45 || x1M <= x0M + 0.3 || y1M <= y0M + 0.4) continue;
    const t0 = Math.max(0, Math.min(1, x0M / widthM)), t1 = Math.max(0, Math.min(1, x1M / widthM));
    const wx0 = left[0] + dx * t0 + nx * winPush, wz0 = left[1] + dz * t0 + nz * winPush;
    const wx1 = left[0] + dx * t1 + nx * winPush, wz1 = left[1] + dz * t1 + nz * winPush;
    const wy0 = GROUND_Y + y0M / CITY_UNIT, wy1 = GROUND_Y + Math.min(edge.h, y1M) / CITY_UNIT;
    const wu0 = u0 + (u1 - u0) * t0, wu1 = u0 + (u1 - u0) * t1;
    const wv0 = vBot + (vTop - vBot) * (y0M / edge.h), wv1 = vBot + (vTop - vBot) * (Math.min(edge.h, y1M) / edge.h);
    const winSeed = ((hashOf(buildingIndex * 97 + wi * 31 + 13) % 997) + 0.5) / 997;
    const isArched = (flags & 2) !== 0;
    const archStart = isArched ? Math.max(0.45, Math.min(0.82, 1 - (x1M - x0M) * 0.5 / Math.max(0.5, y1M - y0M))) : 0;
    const archCode = isArched ? Math.round((archStart - 0.40) * 18) + 1 : 0;
    const barsX = ((flags >> 2) & 3) + 1, barsY = ((flags >> 4) & 3) + 1;
    const packed = winSeed + archCode + barsX * 10 + barsY * 100;
    sink.quad(
      [wx0, wy0, wz0], [wx1, wy0, wz1], [wx1, wy1, wz1], [wx0, wy1, wz0],
      [nx, 0, nz],
      [wu0, wv0], [wu1, wv0], [wu1, wv1], [wu0, wv1],
      [0, 0, packed, 3], [1, 0, packed, 3], [1, 1, packed, 3], [0, 1, packed, 3],
    );
  }
}
