// Tokyo Station Marunouchi Building (Tatsuno Kingo, 1914; restored 2012) and full station ensemble:
// 335 m kiln-fired red-brick facade with horizontal white granite courses, dark Ogatsu slate mansard roof,
// twin 45.5 m octagonal North/South Domes, central Imperial Entrance Pavilion, Marunouchi Station Square plaza,
// plus elevated JR platforms and Yaesu GranRoof (tokyo-landmark-station-platforms.ts) and 3-level interior.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { band, cap, edgesOf, hipRoof, lathe, onEdge, opening, pilaster, walls } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { TOKYO_STATION_LOOK } from "./skin-tokyo-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import {
  TS_DOME_TOP, TS_EAVE, TS_RIDGE, tokyoStationBounds, tokyoStationFrame, tokyoStationInTrackDeck, tokyoStationSkip,
  tokyoStationTrackElevation, tsMetres, type TokyoStationFrame,
} from "./tokyo-landmark-station-frame.ts";
import { tokyoStationPlan } from "./tokyo-landmark-station-interior.ts";
import { drawElevatedViaduct, drawYaesuGranRoofAndTower } from "./tokyo-landmark-station-platforms.ts";

const m = tsMetres;
const EAVE_Y = GROUND_Y + TS_EAVE;
const DOME_TOP_Y = GROUND_Y + TS_DOME_TOP;

function stBox(
  s: CitySolids, f: TokyoStationFrame, uPos: number, y: number, tPos: number, lenU: number, h: number, lenT: number,
  color: Material,
): void {
  const [x, z] = f.toWorld(uPos, tPos);
  s.box(x, y, z, lenU, h, lenT, color, f.yaw);
}

function stRect(f: TokyoStationFrame, s0: number, s1: number, t0: number, t1: number): Point2[] {
  return [f.toWorld(s0, t0), f.toWorld(s1, t0), f.toWorld(s1, t1), f.toWorld(s0, t1)];
}

// Twin octagonal Marunouchi North and South Domes (45.5 m with verdigris copper lanterns and spires).
function octagonalDome(s: CitySolids, cx: number, cz: number, r: number): void {
  const L = TOKYO_STATION_LOOK;
  const drumBase = EAVE_Y - 0.35, drumTop = EAVE_Y + m(5.8), domeTop = EAVE_Y + m(18.2), lanternTop = EAVE_Y + m(22.6);
  lathe(s, cx, cz, [[r * 1.02, drumBase], [r * 1.02, drumTop]], 8, L.brick, Math.PI / 8);
  lathe(s, cx, cz, [[r * 1.07, drumBase + 0.35], [r * 1.07, drumBase + 0.62]], 8, L.granite, Math.PI / 8);
  lathe(s, cx, cz, [[r * 1.08, drumTop - 0.28], [r * 1.08, drumTop + 0.18]], 8, L.granite, Math.PI / 8);
  const profile: readonly [number, number][] = [
    [r * 1.03, drumTop], [r * 0.96, drumTop + m(3.2)], [r * 0.78, drumTop + m(7.4)],
    [r * 0.48, drumTop + m(10.8)], [r * 0.22, domeTop],
  ];
  lathe(s, cx, cz, profile, 8, L.slate, Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4 + Math.PI / 8, dx = Math.cos(a), dz = Math.sin(a);
    const nx = -dz * 0.11, nz = dx * 0.11;
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, y0] = profile[k]!, [r1, y1] = profile[k + 1]!;
      const p0: Point3 = [cx + dx * (r0 + 0.08) - nx, y0, cz + dz * (r0 + 0.08) - nz];
      const p1: Point3 = [cx + dx * (r0 + 0.08) + nx, y0, cz + dz * (r0 + 0.08) + nz];
      const p2: Point3 = [cx + dx * (r1 + 0.08) + nx, y1, cz + dz * (r1 + 0.08) + nz];
      const p3: Point3 = [cx + dx * (r1 + 0.08) - nx, y1, cz + dz * (r1 + 0.08) - nz];
      s.face([p0, p1, p2, p3], L.granite, 0.92);
    }
    const wa = (i + 0.5) * Math.PI / 4 + Math.PI / 8, wdx = Math.cos(wa), wdz = Math.sin(wa);
    s.box(cx + wdx * r * 1.01, drumBase + 0.88, cz + wdz * r * 1.01, 0.52, 1.05, 0.26, L.granite, -wa);
    s.box(cx + wdx * r * 1.03, drumBase + 0.96, cz + wdz * r * 1.03, 0.36, 0.84, 0.22, illuminated(L.lit), -wa);
  }
  lathe(s, cx, cz, [
    [r * 0.25, domeTop], [r * 0.25, lanternTop], [r * 0.15, lanternTop + m(1.9)],
    [0.08, lanternTop + m(3.2)], [0, DOME_TOP_Y],
  ], 8, L.copper, Math.PI / 8);
}

function pavilionTurret(s: CitySolids, cx: number, cz: number, size: number, topY: number): void {
  const L = TOKYO_STATION_LOOK;
  s.box(cx, EAVE_Y - 0.3, cz, size, m(4.8), size, L.brick);
  s.box(cx, EAVE_Y + m(4.2), cz, size + 0.24, 0.28, size + 0.24, L.granite);
  lathe(s, cx, cz, [
    [size * 0.74, EAVE_Y + m(4.5)], [size * 0.52, EAVE_Y + m(7.4)], [size * 0.14, topY - 0.8], [0, topY],
  ], 4, L.slate, Math.PI / 4);
}

// Marunouchi side: Tatsuno Kingo's 1914 red-brick building, twin domes, central pavilion and Marunouchi Plaza.
function drawMarunouchiBuildingAndPlaza(s: CitySolids, f: TokyoStationFrame, ring: readonly Point2[]): void {
  const L = TOKYO_STATION_LOOK;
  walls(s, ring, GROUND_Y, EAVE_Y, L.brick);
  cap(s, ring, EAVE_Y, L.slate, 0.85);
  for (const e of edgesOf(ring)) {
    if (e.length < 2.2) continue;
    band(s, e, GROUND_Y, 0.62, 0.15, L.graniteDark);
    band(s, e, GROUND_Y + m(5.4), 0.26, 0.13, L.granite);
    band(s, e, GROUND_Y + m(11.4), 0.26, 0.13, L.granite);
    band(s, e, EAVE_Y - 0.34, 0.42, 0.24, L.granite);
    if (e.length < 3.4) continue;
    const count = Math.floor(e.length / 4.8);
    for (let k = 0; k < count; k++) {
      const pos = (k + 0.5) * e.length / count;
      if (k % 2 === 0) pilaster(s, e, pos - 1.9, GROUND_Y + 0.62, EAVE_Y - GROUND_Y - 0.96, 0.26, 0.13, L.granite);
      opening(s, e, { at: pos, y: GROUND_Y + 0.88, width: 1.05, height: 1.48, head: "round", glass: illuminated(L.lit), frame: L.granite });
      opening(s, e, { at: pos, y: GROUND_Y + m(6.2), width: 1.0, height: 1.38, head: "square", glass: L.glass });
      opening(s, e, { at: pos, y: GROUND_Y + m(12.2), width: 0.94, height: 1.28, head: "square", glass: k % 2 ? illuminated(L.lit) : L.glass });
    }
  }
  const roofS0 = f.northS - 13.5, roofS1 = f.southS + 13.5;
  hipRoof(s, stRect(f, roofS0, roofS1, f.spineEast, f.spineWest), EAVE_Y, TS_RIDGE, L.slate);
  stBox(s, f, f.midS, EAVE_Y + TS_RIDGE - 0.14, f.spineMid, roofS1 - roofS0 - 6, 0.34, 0.42, L.granite);
  for (let ds = f.northS + 12; ds <= f.southS - 12; ds += 8.2) {
    if (Math.abs(ds - f.midS) < 8) continue;
    stBox(s, f, ds, EAVE_Y + 0.55, f.spineWest - 0.9, 1.15, 1.15, 0.9, L.granite);
    stBox(s, f, ds, EAVE_Y + 0.72, f.spineWest - 0.42, 0.62, 0.72, 0.16, illuminated(L.lit));
  }
  for (const ds of [f.northS, f.southS]) {
    const [dx, dz] = f.toWorld(ds, f.domeT);
    octagonalDome(s, dx, dz, f.domeR);
  }
  const pavW = m(33), pavD = (f.spineWest - f.spineEast) * 1.18;
  stBox(s, f, f.midS, EAVE_Y - 0.2, f.spineMid, pavW, m(5.4), pavD, L.brick);
  stBox(s, f, f.midS, EAVE_Y + m(5.1), f.spineMid, pavW + 0.5, 0.38, pavD + 0.5, L.granite);
  hipRoof(s, stRect(f, f.midS - pavW / 2, f.midS + pavW / 2, f.spineMid - pavD / 2, f.spineMid + pavD / 2), EAVE_Y + m(5.48), m(7.2), L.slate);
  stBox(s, f, f.midS, EAVE_Y + m(12.5), f.spineMid, pavW * 0.48, 0.32, 0.36, L.granite);
  for (const side of [-1, 1] as const) {
    const [tx, tz] = f.toWorld(f.midS + side * (pavW * 0.48), f.spineMid + 0.8);
    pavilionTurret(s, tx, tz, m(6.2), EAVE_Y + m(15.2));
    const [ix, iz] = f.toWorld((f.midS + (side < 0 ? f.northS : f.southS)) / 2, f.spineMid + 0.4);
    pavilionTurret(s, ix, iz, m(7.4), EAVE_Y + m(13.0));
    const [ex, ez] = f.toWorld(side < 0 ? f.northS - 13.0 : f.southS + 13.0, f.spineMid);
    pavilionTurret(s, ex, ez, m(6.8), EAVE_Y + m(12.2));
  }
  const pcT = f.spineWest + m(2.6);
  stBox(s, f, f.midS, GROUND_Y, pcT, m(15.5), m(8.6), m(5.2), L.granite);
  stBox(s, f, f.midS, GROUND_Y + m(8.6), pcT, m(16.2), 0.36, m(5.6), L.graniteDark);
  for (const off of [-m(4.4), 0, m(4.4)]) {
    stBox(s, f, f.midS + off, GROUND_Y + m(0.8), pcT + m(2.5), m(2.8), m(5.4), 0.25, illuminated(L.lit));
  }
  for (const e of edgesOf(ring)) if (e.length > 10) {
    const [ax, az] = onEdge(e, e.length * 0.5, 0.18);
    s.box(ax, GROUND_Y + 0.14, az, e.length * 0.72, 0.09, 0.09, illuminated(L.lit), Math.atan2(e.u[1], e.u[0]));
  }

  // Marunouchi Ekimae Hiroba (Station Square) ceremonial granite plaza in front of the red-brick facade.
  // Kept cleanly below WAY_Y (0.310) so mapped OSM taxi loops and twin grass islands sit flush on top.
  const plazaY = GROUND_Y + 0.006;
  const plazaT0 = f.spineWest + 0.6, plazaT1 = f.spineWest + 39.5;
  const plazaMidT = (plazaT0 + plazaT1) / 2, plazaD = plazaT1 - plazaT0;
  const plazaLen = (f.southS - f.northS) + 22;
  stBox(s, f, f.midS, plazaY, plazaMidT, plazaLen, 0.004, plazaD, L.plaza);
  // Central Gyoko-dori axial granite esplanade and shallow water-mirror basin in the open pedestrian forecourt.
  stBox(s, f, f.midS, plazaY + 0.005, f.spineWest + 12.0, m(20), 0.006, m(44), L.granite);
  stBox(s, f, f.midS, plazaY + 0.012, f.spineWest + 11.2, m(13.5), 0.016, m(14.5), L.plazaCurb);
  stBox(s, f, f.midS, plazaY + 0.018, f.spineWest + 11.2, m(12.2), 0.012, m(13.2), L.water);
  for (const side of [-1, 1] as const) {
    for (const dt of [6.5, 14.5, 22.5, 31.0]) {
      stBox(s, f, f.midS + side * m(11.4), plazaY + 0.01, f.spineWest + dt, 0.22, m(4.6), 0.22, L.bronze);
      stBox(s, f, f.midS + side * m(11.4), plazaY + m(4.5), f.spineWest + dt, 0.34, 0.38, 0.34, illuminated(L.lit));
    }
  }
}

/** Draws the full Tokyo Station ensemble: Marunouchi building & plaza, elevated JR viaduct & platforms, and Yaesu GranRoof. */
export function drawTokyoStation(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const ring = b.rings[0] ?? [];
  if (ring.length < 3) return DOME_TOP_Y;
  const f = tokyoStationFrame(b);
  drawMarunouchiBuildingAndPlaza(s, f, ring);
  drawElevatedViaduct(s, map, f);
  drawYaesuGranRoofAndTower(s, map, f);
  return DOME_TOP_Y;
}

/** Tokyo Station landmark definition wired into tokyoLandmarks. */
export const TOKYO_STATION: MapLandmark = {
  top: 208 / CITY_UNIT,
  noRoofName: true,
  draw: drawTokyoStation,
  bounds: tokyoStationBounds,
  skip: tokyoStationSkip,
  trackElevation: (map, b, x, z, baseY) => tokyoStationTrackElevation(map, x, z, b, baseY),
  trackDeck: (map, b, x, z) => tokyoStationInTrackDeck(map, x, z, b),
  plan: tokyoStationPlan,
};
