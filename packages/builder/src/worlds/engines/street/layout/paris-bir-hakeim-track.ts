// Pure layout geometry aligning Paris Metro Line 6 live tracks cleanly onto Bir-Hakeim's two rail axes
// inside the hall with a C1-smooth 60 m transition join outside both gables.
import { orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ringCentre } from "./city-map-plane.ts";
import { cityTransit } from "./city-transit-data.ts";
import { cityRailElevation } from "./city-transit-elevation.ts";
import type { RailFollower, RailPoint } from "./city-rail-follow.ts";
import type { Point2 } from "./street-path-types.ts";

/** Exact symmetric Bir-Hakeim rail centerline offset from hall centerline (metres). */
export const BIR_HAKEIM_TRACK_OFFSET_M = 1.60;
/** Real Paris Metro Line 6 (MP 89 / MP 73) car body width (metres). */
export const PARIS_LINE6_WIDTH_M = 2.44;
/** Platform coping edge offset from hall centerline (leaves 0.08 m = 8 cm gap to 2.44 m train). */
export const BIR_HAKEIM_PLATFORM_LIP_M = 2.90;
/** Smooth external track join length outside each Bir-Hakeim gable (metres). */
export const BIR_HAKEIM_JOIN_LEN_M = 60.0;
/** How far either side of the mapped stop a train eases towards the middle of the hall (metres). */
export const BIR_HAKEIM_STOP_EASE_M = 200.0;

export interface BirHakeimTrackFrame {
  readonly cx: number;
  readonly cz: number;
  readonly ux: number;
  readonly uz: number;
  readonly vx: number;
  readonly vz: number;
  readonly yaw: number;
  readonly platY: number;
  readonly trackY: number;
  readonly halfLenM: number;
  readonly trackHalfM: number;
  readonly outerHalfM: number;
  /** The mapped Line 6 stop along the hall, from its middle (metres). */
  readonly stopM: number;
  readonly covers: readonly MapCover[];
}

const frameCache = new WeakMap<CityMap, BirHakeimTrackFrame | null>();

/** Resolves Bir-Hakeim's canonical elevated hall coordinate frame from Paris map platforms and Line 6 stop. */
export function resolveBirHakeimTrackFrame(map: CityMap | undefined): BirHakeimTrackFrame | null {
  if (!map) return null;
  const cached = frameCache.get(map);
  if (cached !== undefined) return cached;
  if (map.city !== "paris") { frameCache.set(map, null); return null; }
  const m6 = cityTransit("paris")?.lines.find((l) => l.id === "m6");
  const bh = m6?.stops.find((s) => s.id === "bir-hakeim");
  if (!bh) { frameCache.set(map, null); return null; }

  const elev = cityRailElevation(map);
  const plats = map.cover.filter((c) => {
    const ring = c.rings[0];
    if (c.kind !== "platform" || !ring || ring.length < 3) return false;
    const ctr = ringCentre(ring);
    return Math.hypot(ctr[0] - bh.at[0], ctr[1] - bh.at[1]) < 45 && elev.platformYAt(c) !== undefined;
  });
  if (plats.length < 2) { frameCache.set(map, null); return null; }

  const p0 = plats[0]!, p1 = plats[1]!;
  const b0 = orientedBox(p0.rings[0]!), b1 = orientedBox(p1.rings[0]!);
  const c0 = ringCentre(p0.rings[0]!), c1 = ringCentre(p1.rings[0]!);
  const cx = (c0[0] + c1[0]) / 2, cz = (c0[1] + c1[1]) / 2;
  let ux = b0.u[0] + (b0.u[0] * b1.u[0] + b0.u[1] * b1.u[1] >= 0 ? b1.u[0] : -b1.u[0]);
  let uz = b0.u[1] + (b0.u[0] * b1.u[0] + b0.u[1] * b1.u[1] >= 0 ? b1.u[1] : -b1.u[1]);
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul; uz /= ul;
  const vx = -uz, vz = ux;

  let minS = Infinity, maxS = -Infinity, maxT = 0;
  for (const p of [p0, p1]) {
    for (const [x, z] of p.rings[0]!) {
      const s = ((x - cx) * ux + (z - cz) * uz) * CITY_UNIT;
      const t = Math.abs(((x - cx) * vx + (z - cz) * vz) * CITY_UNIT);
      if (s < minS) minS = s;
      if (s > maxS) maxS = s;
      if (t > maxT) maxT = t;
    }
  }
  const midS = (minS + maxS) / 2;
  const cxMid = cx + ux * (midS / CITY_UNIT), czMid = cz + uz * (midS / CITY_UNIT);
  const platY = elev.platformYAt(p0) ?? 3.02;
  const trackY = elev.trackYAt(cxMid, czMid);
  const frame: BirHakeimTrackFrame = {
    cx: cxMid, cz: czMid, ux, uz, vx, vz,
    yaw: Math.atan2(uz, ux),
    platY, trackY,
    halfLenM: Math.min(41.2, (maxS - minS) / 2),
    trackHalfM: BIR_HAKEIM_PLATFORM_LIP_M,
    outerHalfM: Math.max(7.6, Math.min(8.3, maxT)),
    stopM: ((bh.at[0] - cxMid) * ux + (bh.at[1] - czMid) * uz) * CITY_UNIT,
    covers: [p0, p1],
  };
  frameCache.set(map, frame);
  return frame;
}

/** Converts world XZ into Bir-Hakeim local `(sM, tM)` in metres. */
export function worldToBirHakeimLocal(f: BirHakeimTrackFrame, x: number, z: number): readonly [number, number] {
  const dx = x - f.cx, dz = z - f.cz;
  return [(dx * f.ux + dz * f.uz) * CITY_UNIT, (dx * f.vx + dz * f.vz) * CITY_UNIT];
}

/** Converts Bir-Hakeim local `(sM, tM)` in metres back to world XZ. */
export function birHakeimLocalToWorld(f: BirHakeimTrackFrame, sM: number, tM: number): Point2 {
  const su = sM / CITY_UNIT, tu = tM / CITY_UNIT;
  return [f.cx + f.ux * su + f.vx * tu, f.cz + f.uz * su + f.vz * tu];
}

// How much of the mapped rail a train follows `sM` metres along the hall: 0 inside it, 1 past the join.
function joinBlend(f: BirHakeimTrackFrame, sM: number): number {
  const u = Math.max(0, Math.min(1, (Math.abs(sM) - f.halfLenM) / BIR_HAKEIM_JOIN_LEN_M));
  return u * u * (3 - 2 * u);
}

/** A mapped point of the rail that runs on side `axis` (+1 or -1) of the hall, bent onto the hall's own rail as trains run. */
export function birHakeimRailPoint(f: BirHakeimTrackFrame, p: Point2, axis: 1 | -1): Point2 {
  const [sM, tM] = worldToBirHakeimLocal(f, p[0], p[1]), w = joinBlend(f, sM);
  return w >= 1 ? p : birHakeimLocalToWorld(f, sM, axis * BIR_HAKEIM_TRACK_OFFSET_M * (1 - w) + tM * w);
}

/**
 * The Line 6 rails through Bir-Hakeim: exactly the hall's two rail axes (+1.60 m towards +s, -1.60 m back) inside it,
 * easing onto the mapped rails `base` follows over 60 m past each gable.
 */
export function birHakeimRails(f: BirHakeimTrackFrame, base: RailFollower): RailFollower {
  return {
    walk(x, z, dx, dz, distance) {
      const mapped = base.walk(x, z, dx, dz, distance);
      const [sM] = worldToBirHakeimLocal(f, x, z), along = dx * f.ux + dz * f.uz >= 0 ? 1 : -1;
      const nextS = sM + along * distance * CITY_UNIT, w = joinBlend(f, nextS), axis = along * BIR_HAKEIM_TRACK_OFFSET_M;
      const [, railT] = worldToBirHakeimLocal(f, mapped.x, mapped.z);
      if (w >= 1 || Math.abs(railT) > 12) return mapped;
      const [nx, nz] = birHakeimLocalToWorld(f, nextS, axis * (1 - w) + railT * w);
      const hx = along * f.ux * (1 - w) + mapped.dx * w, hz = along * f.uz * (1 - w) + mapped.dz * w, l = Math.hypot(hx, hz) || 1;
      return { x: nx, z: nz, dx: hx / l, dz: hz / l };
    },
  };
}

/**
 * Where a Line 6 train at (x, z) draws: the mapped stop lies at the hall's gable, so the train eases along its rails
 * until it stands in the middle of the platforms when it stops. Undefined away from the station.
 */
export function birHakeimTrainAt(f: BirHakeimTrackFrame, rails: RailFollower, x: number, z: number, heading: number): RailPoint | undefined {
  const [sM, tM] = worldToBirHakeimLocal(f, x, z), u = Math.abs(sM - f.stopM) / BIR_HAKEIM_STOP_EASE_M;
  if (u >= 1 || Math.abs(tM) > 12) return undefined;
  const dx = Math.cos(heading), dz = Math.sin(heading), along = dx * f.ux + dz * f.uz >= 0 ? 1 : -1;
  return rails.walk(x, z, dx, dz, -along * f.stopM * (1 - u * u * (3 - 2 * u)) / CITY_UNIT);
}
