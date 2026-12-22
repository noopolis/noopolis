// Station architecture for Amsterdam Centraal Noordkap train hall (Detailed look only):
// dark asphalt island platforms with concrete coping, white safety blocks and ribbed tactile lines.
import { renderLook } from "../../../core/index.ts";
import { inFootprint, orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { RAILWAY_PLATFORM_Y, GROUND_Y } from "../layout/city-map-levels.ts";
import { ringCentre } from "../layout/city-map-plane.ts";
import { shedFrames, vaultPoint } from "../layout/city-map-sheds.ts";
import { rgb, triangulate, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { edgeFace } from "./city-detail-parts.ts";

const metres = (m: number): number => m / CITY_UNIT;

export interface AmsterdamCentraalFrame {
  readonly cx: number;
  readonly cz: number;
  readonly ux: number;
  readonly uz: number;
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly platY: number;
  readonly halfLenM: number;
}

const amsFrameCache = new WeakMap<CityMap, AmsterdamCentraalFrame | null>();

/** Resolves the Cycles-baked Noordkap train hall coordinate frame at Amsterdam Centraal. */
export function amsterdamCentraalFrameForTest(map: CityMap): AmsterdamCentraalFrame | null {
  const cached = amsFrameCache.get(map);
  if (cached !== undefined) return cached;
  if (map.city !== "amsterdam") { amsFrameCache.set(map, null); return null; }
  const nk = shedFrames(map).find((s) => s.building.name === "Noordkap");
  if (!nk) { amsFrameCache.set(map, null); return null; }
  const [rawCx, , rawCz] = vaultPoint(nk, (nk.from + nk.to) / 2, 0);
  const ux = nk.u[0], uz = nk.u[1], vx = -uz, vz = ux;
  // Align local left platform (t in [-8.5, 0]) onto the mapped Noordkap island platform polygon.
  const shiftV = metres(7.5);
  const frame: AmsterdamCentraalFrame = {
    cx: rawCx + vx * shiftV, cz: rawCz + vz * shiftV, ux, uz, vx, vz,
    yaw: Math.atan2(uz, ux),
    platY: RAILWAY_PLATFORM_Y,
    halfLenM: 54.0,
  };
  amsFrameCache.set(map, frame);
  return frame;
}

/** True when a map point falls inside Amsterdam Centraal's Cycles-baked Noordkap hall (Detailed look only). */
export function insideAmsterdamCentraalHall(map: CityMap, x: number, z: number): boolean {
  if (renderLook() !== "detailed") return false;
  const f = amsterdamCentraalFrameForTest(map);
  if (!f) return false;
  const s = ((x - f.cx) * f.ux + (z - f.cz) * f.uz) * CITY_UNIT;
  const t = ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * CITY_UNIT;
  return Math.abs(s) <= f.halfLenM + 1.5 && t >= -14.5 && t <= 16.5;
}

/** Vertical arch height in metres above platY inside the Cycles-baked Noordkap hall (Detailed look only). */
export function amsterdamCentraalArchHeightM(map: CityMap, x: number, z: number): number | undefined {
  if (renderLook() !== "detailed") return undefined;
  const f = amsterdamCentraalFrameForTest(map);
  if (!f) return undefined;
  const s = ((x - f.cx) * f.ux + (z - f.cz) * f.uz) * CITY_UNIT;
  const t = ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * CITY_UNIT;
  if (Math.abs(s) > f.halfLenM - 1.0 || t < -13.5 || t > 15.5) return undefined;
  const u = Math.min(1, Math.abs(t - 1.0) / 15.0);
  return 5.4 + 11.0 * Math.sqrt(Math.max(0, 1 - u * u));
}

// Amsterdam Centraal surface palette for platform edges and tactile paving.
const AMS_ASPHALT = rgb("#56534d");
const AMS_SIDE = rgb("#484642");
const AMS_COPING = rgb("#8a8882");
const AMS_WHITE_BLOCK = rgb("#dfddd5");
const AMS_RIB_LIGHT = rgb("#ccc6b8");
const AMS_RIB_GROOVE = rgb("#6c6962");

const shedPlatformCache = new WeakMap<CityMap, Set<MapCover>>();

function amsterdamShedPlatforms(map: CityMap): Set<MapCover> {
  const cached = shedPlatformCache.get(map);
  if (cached) return cached;
  const set = new Set<MapCover>();
  if (map.city === "amsterdam") {
    const sheds = shedFrames(map);
    for (const c of map.cover) {
      const ring = c.rings[0];
      if (c.kind !== "platform" || !ring || ring.length < 3) continue;
      if (sheds.some((s) => inFootprint(ringCentre(ring), s.building.rings))) set.add(c);
    }
  }
  shedPlatformCache.set(map, set);
  return set;
}

/** True when a platform cover sits inside Amsterdam Centraal's historic train sheds (Detailed look only). */
export function isAmsterdamCentraalPlatform(map: CityMap, cover: MapCover): boolean {
  return renderLook() === "detailed" && amsterdamShedPlatforms(map).has(cover);
}

/** Draws dark Amsterdam Centraal asphalt paving, coping, dashed white squares and ribbed tactile lines. */
export function drawAmsterdamCentraalPlatform(sink: BackdropSink, map: CityMap, cover: MapCover, y: number): void {
  const ring = cover.rings[0];
  if (!ring || ring.length < 3) return;
  const nk = shedFrames(map).find((s) => s.building.name === "Noordkap");
  const inNoordkap = Boolean(nk && inFootprint(ringCentre(ring), nk.building.rings));

  // Base dark asphalt slab across the exact mapped polygon + weathered concrete side apron.
  const slabY = inNoordkap ? y - 0.015 : y;
  for (const [a, b, c] of triangulate(cover.rings)) {
    sink.triangle([a[0], slabY, a[1]], [b[0], slabY, b[1]], [c[0], slabY, c[1]], AMS_ASPHALT, 0.96);
  }
  const closed = [...ring, ring[0]!];
  for (let i = 0; i + 1 < closed.length; i++) edgeFace(sink, closed, i, GROUND_Y, slabY, AMS_SIDE);
  if (inNoordkap) return;

  const { u, v, lo, hi } = orientedBox(ring);
  const lenM = (hi[0] - lo[0]) * CITY_UNIT, widM = (hi[1] - lo[1]) * CITY_UNIT;
  if (lenM < 30 || widM < 3.0) return;

  const p = (sM: number, tM: number, dy = 0.0014): Point3 => {
    const su = lo[0] + metres(sM), tu = lo[1] + metres(tM);
    return [u[0] * su + v[0] * tu, y + dy, u[1] * su + v[1] * tu];
  };
  const strip = (s0: number, s1: number, t0: number, t1: number, col: Rgb, dy = 0.0014) => {
    sink.quad(p(s0, t0, dy), p(s1, t0, dy), p(s1, t1, dy), p(s0, t1, dy), col, 0.98);
  };

  // Both track-facing platform edges get concrete coping, NS white safety blocks, and twin ribbed guide strips.
  for (const side of [0, 1] as const) {
    const edge = (d0: number, d1: number): [number, number] =>
      side === 0 ? [d0, d1] : [widM - d1, widM - d0];
    const [c0, c1] = edge(0.0, 0.34);
    strip(0.4, lenM - 0.4, c0, c1, AMS_COPING, 0.0012);

    // Authentic Dutch NS dashed white square safety blocks along the coping inner edge.
    const [w0, w1] = edge(0.42, 0.68);
    const step = 0.72;
    for (let s = 0.8; s + 0.32 < lenM - 0.8; s += step) {
      strip(s, s + 0.30, w0, w1, AMS_WHITE_BLOCK, 0.0016);
    }

    // Twin pale ribbed tactile guide lines inset ~0.95 m from platform edge.
    if (widM >= 3.6) {
      const [r0, r1] = edge(0.90, 1.24);
      const [g0, g1] = edge(1.04, 1.10);
      strip(0.6, lenM - 0.6, r0, r1, AMS_RIB_LIGHT, 0.0014);
      strip(0.6, lenM - 0.6, g0, g1, AMS_RIB_GROOVE, 0.0017);
    }
  }
}
