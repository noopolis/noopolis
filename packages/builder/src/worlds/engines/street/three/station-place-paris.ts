// Station frame, viaduct clearance and structural soffit for Paris Metro Line 6 Bir-Hakeim.
// Detailed-look surfaces render via the Cycles dual-GI baked GLB landmark.
import { renderLook } from "../../../core/index.ts";
import { orientedBox } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { ringCentre } from "../layout/city-map-plane.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { rgb, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";

const metres = (m: number): number => m / CITY_UNIT;
const DECK_UNDERSIDE = rgb("#4e4a44");

export interface BirHakeimFrame {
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
  readonly covers: readonly MapCover[];
}

const bhCache = new WeakMap<CityMap, BirHakeimFrame | null>();

function resolveBirHakeim(map: CityMap): BirHakeimFrame | null {
  const cached = bhCache.get(map);
  if (cached !== undefined) return cached;
  if (map.city !== "paris") { bhCache.set(map, null); return null; }
  const m6 = cityTransit("paris")?.lines.find((l) => l.id === "m6");
  const bh = m6?.stops.find((s) => s.id === "bir-hakeim");
  if (!bh) { bhCache.set(map, null); return null; }

  const elev = cityRailElevation(map);
  const plats = map.cover.filter((c) => {
    const ring = c.rings[0];
    if (c.kind !== "platform" || !ring || ring.length < 3) return false;
    const ctr = ringCentre(ring);
    return Math.hypot(ctr[0] - bh.at[0], ctr[1] - bh.at[1]) < 45 && elev.platformYAt(c) !== undefined;
  });
  if (plats.length < 2) { bhCache.set(map, null); return null; }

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
  const cxMid = cx + ux * metres(midS), czMid = cz + uz * metres(midS);
  const platY = elev.platformYAt(p0) ?? 3.02;
  const trackY = elev.trackYAt(cxMid, czMid);
  const frame: BirHakeimFrame = {
    cx: cxMid, cz: czMid, ux, uz, vx, vz,
    yaw: Math.atan2(uz, ux),
    platY, trackY,
    halfLenM: Math.min(41.5, (maxS - minS) / 2),
    trackHalfM: 3.05,
    outerHalfM: Math.max(7.6, Math.min(8.3, maxT)),
    covers: [p0, p1],
  };
  bhCache.set(map, frame);
  return frame;
}

/** True when a Paris platform cover belongs to Bir-Hakeim elevated station (Detailed look only). */
export function isParisBirHakeimPlatform(map: CityMap, cover: MapCover): boolean {
  if (renderLook() !== "detailed") return false;
  const frame = resolveBirHakeim(map);
  return Boolean(frame && frame.covers.includes(cover));
}

/** True when a map point falls inside Bir-Hakeim's elevated canopy footprint (Detailed look only). */
export function insideParisBirHakeimCanopy(map: CityMap, x: number, z: number): boolean {
  if (map.city !== "paris" || renderLook() !== "detailed") return false;
  const f = resolveBirHakeim(map);
  if (!f) return false;
  const s = ((x - f.cx) * f.ux + (z - f.cz) * f.uz) * CITY_UNIT;
  const t = ((x - f.cx) * f.vx + (z - f.cz) * f.vz) * CITY_UNIT;
  return Math.abs(s) <= f.halfLenM + 5.0 && Math.abs(t) <= f.outerHalfM + 4.5;
}

/** True when a mapped Paris building sits directly on the elevated Line 6 viaduct corridor past Bir-Hakeim's gable (Detailed look only). */
export function isParisBirHakeimViaductBlocker(map: CityMap, b: MapBuilding): boolean {
  if (map.city !== "paris" || renderLook() !== "detailed") return false;
  const f = resolveBirHakeim(map);
  if (!f) return false;
  const ring = b.rings[0];
  if (!ring || ring.length < 3) return false;
  const ctr = ringCentre(ring);
  const s = ((ctr[0] - f.cx) * f.ux + (ctr[1] - f.cz) * f.uz) * CITY_UNIT;
  const t = ((ctr[0] - f.cx) * f.vx + (ctr[1] - f.cz) * f.vz) * CITY_UNIT;
  return s > f.halfLenM - 2.0 && s < f.halfLenM + 26.0 && Math.abs(t) < 8.5;
}

function pt(f: BirHakeimFrame, sM: number, tM: number, hM: number): Point3 {
  const su = metres(sM), tu = metres(tM);
  return [f.cx + f.ux * su + f.vx * tu, f.platY + metres(hM), f.cz + f.uz * su + f.vz * tu];
}

/** Draws only the submerged structural viaduct soffit so the Cycles-baked GLB owns all visible Bir-Hakeim surfaces. */
export function drawParisBirHakeimStation(sink: BackdropSink, map: CityMap, cover: MapCover): void {
  const f = resolveBirHakeim(map);
  if (!f || f.covers.indexOf(cover) !== 0) return;
  const s0 = -f.halfLenM, s1 = f.halfLenM, tw = f.outerHalfM;
  sink.quad(pt(f, s0, -tw, -1.28), pt(f, s1, -tw, -1.28), pt(f, s1, tw, -1.28), pt(f, s0, tw, -1.28), DECK_UNDERSIDE, 0.72);
}

/** Exports resolved Bir-Hakeim frame for verification tests, GLB placement and matched-camera proofs. */
export function parisBirHakeimFrameForTest(map: CityMap): BirHakeimFrame | null {
  return resolveBirHakeim(map);
}
