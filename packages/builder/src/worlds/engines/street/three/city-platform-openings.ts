// Elevated Berlin station platform opening structure (lined stairwells with steps and lift shafts)
// drawn into viaduct ground tiles so mapped platform holes never expose an unguarded void.
import { renderLook } from "../../../core/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_DECK_THICK } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, triangulate, wallLight, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import { builtPlatform } from "./berlin-friedrichstrasse.ts";
import { beam, block } from "./city-detail-parts.ts";

const metres = (m: number): number => m / CITY_UNIT;

const WELL_WALL = rgb("#a4a099");
const WELL_FLOOR = rgb("#4c5056");
const CONCOURSE_DARK = rgb("#2b2f36");
const STEP_TREAD = rgb("#b6b2aa");
const STEP_RISER = rgb("#8c8982");
const STEP_NOSING = rgb("#383c42");
const KERB_STONE = rgb("#beb9b0");
const STEEL = rgb("#adb4ba");
const STEEL_DARK = rgb("#4b535c");
const LIFT_GLASS = rgb("#445666");
const LIFT_CAP = rgb("#525961");

export interface PlatformHoleFrame {
  readonly kind: "stair" | "lift";
  readonly center: Point2;
  readonly u: Point2;
  readonly n: Point2;
  readonly length: number;
  readonly width: number;
  readonly entrySign: 1 | -1;
}

const holeRingCache = new WeakMap<CityMap, { look: string; holes: readonly (readonly Point2[])[] }>();

function berlinElevatedHoles(map: CityMap): readonly (readonly Point2[])[] {
  const look = renderLook();
  let cached = holeRingCache.get(map);
  if (cached?.look !== look) {
    const out: (readonly Point2[])[] = [];
    if (map.city === "berlin") {
      const elev = cityRailElevation(map);
      for (const cover of map.cover) {
        if (cover.kind !== "platform" || cover.rings.length < 2) continue;
        if (elev.platformYAt(cover) === undefined) continue;
        for (const hole of builtPlatform(cover).rings.slice(1)) {
          if (hole && hole.length >= 3) out.push(hole);
        }
      }
    }
    cached = { look, holes: out };
    holeRingCache.set(map, cached);
  }
  return cached.holes;
}

/** True when `(x, z)` lies inside an elevated Berlin platform stairwell or shaft opening. */
export function pointInElevatedPlatformHole(map: CityMap, x: number, z: number): boolean {
  if (map.city !== "berlin") return false;
  for (const hole of berlinElevatedHoles(map)) {
    if (pointInRing([x, z], hole)) return true;
  }
  return false;
}

/** Shifts a mast foot along the track when it would otherwise pierce a Berlin elevated platform opening. */
export function clearPlatformHoleFoot(map: CityMap, foot: Point2, along: Point2): Point2 {
  if (!pointInElevatedPlatformHole(map, foot[0], foot[1])) return foot;
  for (const shift of [3.2, -3.2, 5.2, -5.2]) {
    const cand: Point2 = [foot[0] + along[0] * shift, foot[1] + along[1] * shift];
    if (!pointInElevatedPlatformHole(map, cand[0], cand[1])) return cand;
  }
  return foot;
}

/** Computes an oriented local frame and stair/lift classification for a mapped platform opening ring. */
export function analyzePlatformHole(ring: readonly Point2[]): PlatformHoleFrame | undefined {
  if (ring.length < 3) return undefined;
  let bestLen = 0, ux = 1, uz = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len > bestLen) {
      bestLen = len;
      ux = dx / len;
      uz = dz / len;
    }
  }
  if (bestLen < 0.25) return undefined;
  const nx = -uz, nz = ux;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of ring) {
    const pu = x * ux + z * uz;
    const pv = x * nx + z * nz;
    if (pu < minU) minU = pu;
    if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv;
    if (pv > maxV) maxV = pv;
  }
  const length = maxU - minU, width = maxV - minV;
  if (length < 0.5 || width < 0.4) return undefined;
  const midU = (minU + maxU) / 2, midV = (minV + maxV) / 2;
  const center: Point2 = [ux * midU + nx * midV, uz * midU + nz * midV];
  let posVerts = 0, negVerts = 0;
  for (const [x, z] of ring) {
    if (x * ux + z * uz >= midU) posVerts++;
    else negVerts++;
  }
  const entrySign: 1 | -1 = posVerts > negVerts ? 1 : -1;
  const kind = length <= metres(4.6) && width <= metres(3.6) ? "lift" : "stair";
  return { kind, center, u: [ux, uz], n: [nx, nz], length, width, entrySign };
}

/** Converts local `(du, dv, y)` coordinates in a hole frame to world space. */
export function localHolePoint(frame: PlatformHoleFrame, du: number, dv: number, y: number): Point3 {
  const [cx, cz] = frame.center, [ux, uz] = frame.u, [nx, nz] = frame.n;
  return [cx + ux * du + nx * dv, y, cz + uz * du + nz * dv];
}

function drawHoleLining(sink: BackdropSink, ring: readonly Point2[], wellFloorY: number, platY: number): void {
  const closed = [...ring, ring[0]!];
  for (let i = 0; i + 1 < closed.length; i++) {
    const a = closed[i]!, b = closed[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const light = wallLight(-dz / len, dx / len) * 0.92;
    sink.quad([a[0], wellFloorY, a[1]], [b[0], wellFloorY, b[1]], [b[0], platY, b[1]], [a[0], platY, a[1]], WELL_WALL, light);
  }
  for (const [a, b, c] of triangulate([ring])) {
    sink.triangle([a[0], wellFloorY, a[1]], [b[0], wellFloorY, b[1]], [c[0], wellFloorY, c[1]], WELL_FLOOR, 0.78);
  }
}

const STAIR_STEPS = 10;

function stairFlightSpec(frame: PlatformHoleFrame, platY: number): {
  wellFloorY: number;
  rise: number;
  run: number;
  dir: 1 | -1;
  u0: number;
  halfW: number;
} {
  const soffitY = platY - PLATFORM_OVER_TRACK - VIADUCT_DECK_THICK;
  const wellFloorY = Math.max(soffitY + 0.04, platY - metres(1.85));
  const halfL = frame.length / 2;
  const halfW = Math.max(0.15, frame.width / 2 - 0.04);
  const rise = (platY - wellFloorY) / STAIR_STEPS;
  const run = Math.min(metres(0.32), (frame.length * 0.56) / STAIR_STEPS);
  const dir = (-frame.entrySign) as 1 | -1;
  const u0 = frame.entrySign * (halfL - 0.03);
  return { wellFloorY, rise, run, dir, u0, halfW };
}

/** Returns bottom-to-top tread centres for the ten drawn steps plus an exit 0.20 units past the open lip. */
export function platformStairRoute(frame: PlatformHoleFrame, platformY: number, lane: number): [number, number, number][] {
  if (frame.kind !== "stair") return [];
  const { rise, run, dir, u0, halfW } = stairFlightSpec(frame, platformY);
  const dv = Math.max(-halfW, Math.min(halfW, lane));
  const route: [number, number, number][] = [];
  for (let s = STAIR_STEPS - 1; s >= 0; s--) {
    const uMid = u0 + dir * (s + 0.5) * run;
    const [x, y, z] = localHolePoint(frame, uMid, dv, platformY - (s + 1) * rise);
    route.push([x, y, z]);
  }
  const uExit = frame.entrySign * (frame.length / 2 + 0.2);
  const [ex, ey, ez] = localHolePoint(frame, uExit, dv, platformY);
  route.push([ex, ey, ez]);
  return route;
}

function drawStairFlight(sink: BackdropSink, frame: PlatformHoleFrame, wellFloorY: number, platY: number): void {
  const halfL = frame.length / 2;
  const { rise, run, dir, u0, halfW } = stairFlightSpec(frame, platY);
  const riserLight = wallLight(frame.u[0] * frame.entrySign, frame.u[1] * frame.entrySign) * 0.92;
  const nosingRun = Math.min(run * 0.24, metres(0.06));

  const vRiserA = frame.entrySign * halfW, vRiserB = -frame.entrySign * halfW;
  for (let s = 0; s < STAIR_STEPS; s++) {
    const ua = u0 + dir * s * run;
    const ub = u0 + dir * (s + 1) * run;
    const uNose = ua + dir * nosingRun;
    const yTop = platY - s * rise;
    const yBot = platY - (s + 1) * rise;
    // Riser normal faces +entrySign * u (toward the open stair entry).
    sink.quad(
      localHolePoint(frame, ua, vRiserA, yBot), localHolePoint(frame, ua, vRiserB, yBot),
      localHolePoint(frame, ua, vRiserB, yTop), localHolePoint(frame, ua, vRiserA, yTop),
      STEP_RISER, riserLight,
    );
    // Horizontal tread & nosing quads wound so (n x u) = +Y (upward normal, never back-face culled).
    const nMin = Math.min(ua, uNose), nMax = Math.max(ua, uNose);
    sink.quad(
      localHolePoint(frame, nMin, -halfW, yBot), localHolePoint(frame, nMin, halfW, yBot),
      localHolePoint(frame, nMax, halfW, yBot), localHolePoint(frame, nMax, -halfW, yBot),
      STEP_NOSING, 0.92,
    );
    const tMin = Math.min(uNose, ub), tMax = Math.max(uNose, ub);
    sink.quad(
      localHolePoint(frame, tMin, -halfW, yBot), localHolePoint(frame, tMin, halfW, yBot),
      localHolePoint(frame, tMax, halfW, yBot), localHolePoint(frame, tMax, -halfW, yBot),
      STEP_TREAD, 0.98 - s * 0.025,
    );
  }

  const uFar = -frame.entrySign * (halfL - 0.05);
  const portalHalfW = halfW * 0.82;
  const portalTop = wellFloorY + (platY - wellFloorY) * 0.78;
  sink.quad(
    localHolePoint(frame, uFar, -portalHalfW, wellFloorY), localHolePoint(frame, uFar, portalHalfW, wellFloorY),
    localHolePoint(frame, uFar, portalHalfW, portalTop), localHolePoint(frame, uFar, -portalHalfW, portalTop),
    CONCOURSE_DARK, 0.72,
  );

  if (frame.width >= metres(2.8)) {
    const uEnd = u0 + dir * STAIR_STEPS * run;
    const railH = metres(0.9);
    beam(sink, localHolePoint(frame, u0, 0, platY + railH * 0.55), localHolePoint(frame, uEnd, 0, wellFloorY + railH), 0.02, STEEL);
    for (const frac of [0.15, 0.5, 0.85]) {
      const us = u0 + dir * STAIR_STEPS * run * frac;
      const ys = platY - (platY - wellFloorY) * frac;
      beam(sink, localHolePoint(frame, us, 0, ys), localHolePoint(frame, us, 0, ys + railH * (0.62 + 0.35 * frac)), 0.018, STEEL_DARK);
    }
  }
}

function drawLiftHeadhouse(sink: BackdropSink, frame: PlatformHoleFrame, wellFloorY: number, platY: number): void {
  const yaw = Math.atan2(frame.u[1], frame.u[0]);
  const w = Math.max(0.4, frame.length - 0.08), d = Math.max(0.4, frame.width - 0.08);
  const h = metres(2.4);
  const [cx, cz] = frame.center;
  // Solid lift shaft core below platform deck, plus low-profile glazed headhouse above.
  block(sink, cx, wellFloorY, cz, w - 0.06, platY - wellFloorY, d - 0.06, WELL_FLOOR, yaw);
  block(sink, cx, platY, cz, w, metres(0.14), d, KERB_STONE, yaw);
  block(sink, cx, platY + metres(0.14), cz, w - 0.04, h - metres(0.28), d - 0.04, LIFT_GLASS, yaw);
  block(sink, cx, platY + h - metres(0.14), cz, w + 0.02, metres(0.14), d + 0.02, LIFT_CAP, yaw);
  for (const su of [-1, 1] as const) {
    for (const sv of [-1, 1] as const) {
      const p = localHolePoint(frame, su * (w / 2 - 0.02), sv * (d / 2 - 0.02), platY);
      block(sink, p[0], platY, p[2], 0.045, h, 0.045, STEEL_DARK, yaw);
    }
  }
}

/** Draws grounded stairwell/lift shaft structure inside elevated Berlin platform openings (ground tiles). */
export function drawBerlinPlatformOpenings(sink: BackdropSink, map: CityMap, cover: MapCover, platY: number): void {
  if (map.city !== "berlin" || cover.rings.length < 2) return;
  const soffitY = platY - PLATFORM_OVER_TRACK - VIADUCT_DECK_THICK;
  const wellFloorY = Math.max(soffitY + 0.04, platY - metres(1.85));
  for (let i = 1; i < cover.rings.length; i++) {
    const ring = cover.rings[i];
    if (!ring || ring.length < 3) continue;
    drawHoleLining(sink, ring, wellFloorY, platY);
    const frame = analyzePlatformHole(ring);
    if (!frame) continue;
    if (frame.kind === "lift") drawLiftHeadhouse(sink, frame, wellFloorY, platY);
    else drawStairFlight(sink, frame, wellFloorY, platY);
  }
}
