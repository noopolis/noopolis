// Real 3D recessed window & door openings (10 cm behind the front wall plane) with physical jambs,
// lintel soffit, protruding stone sill, and recessed Mode 3 glass / recessed doors.
import { CITY_UNIT } from "@noopolis/model";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { ringArea, type Point2 } from "../../../shared/layout/index.ts";
import type { PhotoFacadeEdge } from "../../../shared/three/index.ts";
import { dressedShells, type Shell } from "./city-backdrop-buildings.ts";
import { heightAt } from "./city-backdrop-roof-line.ts";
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

/** Maps elevation height yM into atlas V, supporting piecewise hybrid resolution (64 px/m below splitH, 34 px/m above). */
export function vAtHeight(edge: PhotoFacadeEdge, yM: number): number {
  const [, vBot, , vTop] = edge.uv;
  const clamped = Math.max(0, Math.min(edge.h, yM));
  if (!edge.splitH) return vBot + (vTop - vBot) * (clamped / Math.max(0.1, edge.h));
  const [shM, vFrac] = edge.splitH;
  const vSplit = vBot + (vTop - vBot) * vFrac;
  if (clamped <= shM) return vBot + (vSplit - vBot) * (clamped / Math.max(0.1, shM));
  return vSplit + (vTop - vSplit) * ((clamped - shM) / Math.max(0.1, edge.h - shM));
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
  const [u0, , u1] = edge.uv;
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

  // Neutral warm-cream reveal tint matching the house's own frame/wall (strictly neutral: B - R <= 0, never sky-blue!)
  const nTrimR = Math.min(234, Math.max(175, edge.trim[0]));
  const nTrimG = Math.min(232, Math.max(172, Math.round(nTrimR * 0.99)));
  const nTrimB = Math.min(226, Math.max(166, Math.round(nTrimR * 0.96)));
  const jambRgb: readonly [number, number, number] = [
    Math.round(nTrimR * 0.78 + edge.rgb[0] * 0.22),
    Math.round(nTrimG * 0.78 + edge.rgb[1] * 0.22),
    Math.round(nTrimB * 0.78 + edge.rgb[2] * 0.22),
  ];
  const jUv: readonly [number, number] = [jambRgb[0] / 255, jambRgb[1] / 255];
  const jMeta: readonly [number, number, number, number] = [0, 0, jambRgb[2] / 255, 2];
  const sillRgb: readonly [number, number, number] = [nTrimR, nTrimG, nTrimB];
  const collarRgb: readonly [number, number, number] = [nTrimR, nTrimG, nTrimB];
  const cUv: readonly [number, number] = [collarRgb[0] / 255, collarRgb[1] / 255];
  const cMeta: readonly [number, number, number, number] = [0, 0, collarRgb[2] / 255, 2];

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

    // 1. Real 10 cm 3D left jamb, right jamb, and top lintel soffit + 3 cm overlapping front casing collar
    // Overlapping collar (+3 mm proud of wallPush) seals the WebP A=255->128 edge watertight (ZERO dotted 1px lines!)
    const collarPush = wallPush + 0.0014;
    const collarW = 0.032 / CITY_UNIT;
    const cfx0 = left[0] + dx * t0 + nx * collarPush, cfz0 = left[1] + dz * t0 + nz * collarPush;
    const cfx1 = left[0] + dx * t1 + nx * collarPush, cfz1 = left[1] + dz * t1 + nz * collarPush;
    relief.quad(
      [cfx0, wy0, cfz0], [bx0, wy0, bz0], [bx0, wy1, bz0], [cfx0, wy1, cfz0],
      [tx, 0, tz], jUv, jUv, jUv, jUv, jMeta, jMeta, jMeta, jMeta,
    );
    relief.quad(
      [bx1, wy0, bz1], [cfx1, wy0, cfz1], [cfx1, wy1, cfz1], [bx1, wy1, bz1],
      [-tx, 0, -tz], jUv, jUv, jUv, jUv, jMeta, jMeta, jMeta, jMeta,
    );
    // Front casing collar ONLY on upper windows (skip all doors and ground-floor openings under 1.10 m,
    // including wide double warehouse doors, which already carry painted frames at 64 px/m -> no double white lines!)
    const collarIn = 0.012 / CITY_UNIT;
    const skipCollar = isDoor || y0M < 1.10;
    if (!skipCollar) {
      relief.quad(
        [cfx0 - tx * collarW, wy0, cfz0 - tz * collarW], [cfx0 + tx * collarIn, wy0, cfz0 + tz * collarIn],
        [cfx0 + tx * collarIn, wy1 + collarW, cfz0 + tz * collarIn], [cfx0 - tx * collarW, wy1 + collarW, cfz0 - tz * collarW],
        [nx, 0, nz], cUv, cUv, cUv, cUv, cMeta, cMeta, cMeta, cMeta,
      );
      relief.quad(
        [cfx1 - tx * collarIn, wy0, cfz1 - tz * collarIn], [cfx1 + tx * collarW, wy0, cfz1 + tz * collarW],
        [cfx1 + tx * collarW, wy1 + collarW, cfz1 + tz * collarW], [cfx1 - tx * collarIn, wy1 + collarW, cfz1 - tz * collarIn],
        [nx, 0, nz], cUv, cUv, cUv, cUv, cMeta, cMeta, cMeta, cMeta,
      );
    }
    if (!isArched) {
      relief.quad(
        [cfx0, wy1, cfz0], [bx0, wy1, bz0], [bx1, wy1, bz1], [cfx1, wy1, cfz1],
        [0, -1, 0], jUv, jUv, jUv, jUv, jMeta, jMeta, jMeta, jMeta,
      );
      if (!skipCollar) {
        relief.quad(
          [cfx0 - tx * collarW, wy1 - collarIn, cfz0 - tz * collarW], [cfx1 + tx * collarW, wy1 - collarIn, cfz1 + tz * collarW],
          [cfx1 + tx * collarW, wy1 + collarW, cfz1 + tz * collarW], [cfx0 - tx * collarW, wy1 + collarW, cfz0 - tz * collarW],
          [nx, 0, nz], cUv, cUv, cUv, cUv, cMeta, cMeta, cMeta, cMeta,
        );
      }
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
    const wv0 = vAtHeight(edge, y0M - 0.03);
    const wv1 = vAtHeight(edge, y1M + 0.03);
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
  const [u0, , u1] = edge.uv;
  const winPush = wallPush + 0.004;
  for (let wi = 0; wi < edge.wins.length; wi++) {
    const [x0M, x1M, y0M, y1M, flags] = edge.wins[wi]!;
    if ((flags & 1) !== 0 || y1M < 1.45 || x1M <= x0M + 0.3 || y1M <= y0M + 0.4) continue;
    const t0 = Math.max(0, Math.min(1, x0M / widthM)), t1 = Math.max(0, Math.min(1, x1M / widthM));
    const wx0 = left[0] + dx * t0 + nx * winPush, wz0 = left[1] + dz * t0 + nz * winPush;
    const wx1 = left[0] + dx * t1 + nx * winPush, wz1 = left[1] + dz * t1 + nz * winPush;
    const wy0 = GROUND_Y + y0M / CITY_UNIT, wy1 = GROUND_Y + Math.min(edge.h, y1M) / CITY_UNIT;
    const wu0 = u0 + (u1 - u0) * t0, wu1 = u0 + (u1 - u0) * t1;
    const wv0 = vAtHeight(edge, y0M), wv1 = vAtHeight(edge, y1M);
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

/** Emits exposed side/rear walls and exposed upper party walls above shorter neighbours in the house's own brick colour. */
export function emitSideRearWalls(
  sink: RecessSink, shell: Shell, coveredEdges: ReadonlySet<number>, rgb: readonly [number, number, number],
  party: ReturnType<typeof dressedShells>["party"], wallPush: number, trimLum = 0.84,
): void {
  const ring = shell.building.rings[0] ?? [];
  if (ring.length < 3) return;
  const ccw = ringArea(ring) > 0;
  const uv: readonly [number, number] = [rgb[0] / 255, rgb[1] / 255];
  const mMeta: readonly [number, number, number, number] = [0, 0, rgb[2] / 255, 2];
  const bPacked = Math.floor(Math.max(0, Math.min(255, rgb[2]))) + Math.max(0.35, Math.min(0.95, trimLum));
  for (let i = 0; i < ring.length; i++) {
    if (coveredEdges.has(i)) continue;
    const a = ring[i]!, c = ring[(i + 1) % ring.length]!;
    const dx = c[0] - a[0], dz = c[1] - a[1], lenU = Math.hypot(dx, dz);
    if (lenU * CITY_UNIT < 0.35) continue;
    const nx = (ccw ? dz : -dz) / lenU, nz = (ccw ? -dx : dx) / lenU;
    for (const st of party.stretches(shell, a, c, (nb, at) => heightAt(nb, at[0], at[1]), shell.group)) {
      const p: Point2 = [a[0] + dx * st.from, a[1] + dz * st.from];
      const r: Point2 = [a[0] + dx * st.to, a[1] + dz * st.to];
      const hP = heightAt(shell, p[0], p[1]), hR = heightAt(shell, r[0], r[1]);
      const peer = st.twin ?? st.neighbour;
      const ox = nx * wallPush, oz = nz * wallPush;
      if (peer) {
        const botP = Math.max(shell.floor, heightAt(peer, p[0], p[1]));
        const botR = Math.max(shell.floor, heightAt(peer, r[0], r[1]));
        if (Math.max(hP - botP, hR - botR) < 0.25) continue;
        sink.quad(
          [p[0] + ox, Math.min(botP, hP), p[1] + oz], [r[0] + ox, Math.min(botR, hR), r[1] + oz],
          [r[0] + ox, hR, r[1] + oz], [p[0] + ox, hP, p[1] + oz],
          [nx, 0, nz], uv, uv, uv, uv, mMeta, mMeta, mMeta, mMeta,
        );
        continue;
      }
      if (Math.max(hP, hR) - shell.floor < 0.6) continue;
      const wM = Math.hypot(r[0] - p[0], r[1] - p[1]) * CITY_UNIT;
      const hmP = (hP - shell.floor) * CITY_UNIT, hmR = (hR - shell.floor) * CITY_UNIT;
      if (wM < 1.8) {
        sink.quad(
          [p[0] + ox, shell.floor, p[1] + oz], [r[0] + ox, shell.floor, r[1] + oz],
          [r[0] + ox, hR, r[1] + oz], [p[0] + ox, hP, p[1] + oz],
          [nx, 0, nz], uv, uv, uv, uv, mMeta, mMeta, mMeta, mMeta,
        );
      } else {
        sink.quad(
          [p[0] + ox, shell.floor, p[1] + oz], [r[0] + ox, shell.floor, r[1] + oz],
          [r[0] + ox, hR, r[1] + oz], [p[0] + ox, hP, p[1] + oz],
          [nx, 0, nz], uv, uv, uv, uv,
          [0, 0, bPacked, 1], [wM, 0, bPacked, 1], [wM, hmR, bPacked, 1], [0, hmP, bPacked, 1],
        );
      }
    }
  }
}
