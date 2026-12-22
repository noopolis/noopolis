// Geometric frame, real dimensions, curved Stadtbahn spline, backdrop skip rules, translucent glass vaults
// and elevated Stadtbahn track profile for Berlin Hauptbahnhof (Meinhard von Gerkan / gmp, 2006).
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import type { ShedFrame } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y, TRACK_Y } from "./city-map-levels.ts";
import type { Point2 } from "./street-path-types.ts";

export const hbfMetres = (m: number): number => m / CITY_UNIT;

// Real dimensions of Berlin Hauptbahnhof (gmp, 2006), converted to scene units (2.4 m/unit):
// 321 m curved E-W glass barrel vault over +10 m Stadtbahn platforms, 160 m x 40 m N-S crossing hall,
// two 46 m tall steel-and-glass Buegelbauten straddling the E-W vault, and a 46 m DB logo tower on Washingtonplatz.
export const HBF_EW_LEN = hbfMetres(321);
export const HBF_EW_HALF_W = hbfMetres(28.5);
export const HBF_DECK_HALF = HBF_EW_LEN / 2 + hbfMetres(44);
export const HBF_STADTBAHN_Y = hbfMetres(10.0);
export const HBF_PLAT_TOP_Y = hbfMetres(10.76);
export const HBF_EW_EAVE = hbfMetres(12.2);
export const HBF_EW_CROWN = hbfMetres(26.0);

export const HBF_NS_LEN = hbfMetres(160);
export const HBF_NS_HALF_W = hbfMetres(20);
export const HBF_NS_EAVE = hbfMetres(21.0);
export const HBF_NS_CROWN = hbfMetres(27.5);
export const HBF_CANOPY_OUT = hbfMetres(15.0);

export const HBF_BUEGEL_OFFSET = hbfMetres(29.5);
export const HBF_BUEGEL_THICK = hbfMetres(19.0);
export const HBF_BUEGEL_SPAN = hbfMetres(176);
export const HBF_BUEGEL_LEG = hbfMetres(48);
export const HBF_BUEGEL_BRIDGE_BASE = hbfMetres(28.0);
export const HBF_TOP = hbfMetres(46.0);

export const HBF_STATION_NAME = "Berlin Hauptbahnhof";

// Quadratic curve fitted to the real elevated Stadtbahn tracks through Hauptbahnhof (within ~1 m across 321 m).
const CURVE_SLOPE = -0.194;
const CURVE_QUAD = 0.00164;

export interface CurveSample { at: Point2; along: Point2; across: Point2; yaw: number }

export interface HbfFrame {
  centre: Point2;
  // Unit vector perpendicular to the Buegelbauten (points ENE).
  ew: Point2;
  // Unit vector along the Buegelbauten and N-S hall (points SSE toward Washingtonplatz and the Spree).
  ns: Point2;
  // Rotation angle for CitySolids.box() aligned with (ew, ns): w runs along ew, d runs along ns.
  yaw: number;
  toWorld(s: number, t: number): Point2;
  fromWorld(x: number, z: number): Point2;
  // Point, tangent and normal along the gently curving elevated Stadtbahn viaduct, indexed by dx from centre.
  trackAt(dx: number): CurveSample;
}

/** Local frame of Berlin Hauptbahnhof derived from its mapped OSM footprint and curved Stadtbahn alignment. */
export function hauptbahnhofFrame(b: MapBuilding): HbfFrame {
  const outer = b.rings[0] ?? [];
  const { u } = orientedBox(outer);
  // Orient ns southward (+z in world space points south toward Washingtonplatz and the Spree).
  const ns: Point2 = u[1] >= 0 ? [u[0], u[1]] : [-u[0], -u[1]];
  const ew: Point2 = [ns[1], -ns[0]];
  const [cx, cz] = b.centre;
  const yaw = Math.atan2(ew[1], ew[0]);
  const trackAt = (dx: number): CurveSample => {
    const z = cz + CURVE_SLOPE * dx + CURVE_QUAD * dx * dx;
    const dz = CURVE_SLOPE + 2 * CURVE_QUAD * dx;
    const len = Math.hypot(1, dz) || 1;
    const along: Point2 = [1 / len, dz / len];
    const across: Point2 = [-along[1], along[0]];
    return { at: [cx + dx, z], along, across, yaw: Math.atan2(along[1], along[0]) };
  };
  return {
    centre: [cx, cz],
    ew,
    ns,
    yaw,
    toWorld: (s, t) => [cx + ew[0] * s + ns[0] * t, cz + ew[1] * s + ns[1] * t],
    fromWorld: (x, z) => {
      const dx = x - cx, dz = z - cz;
      return [dx * ew[0] + dz * ew[1], dx * ns[0] + dz * ns[1]];
    },
    trackAt,
  };
}

/** Finds the mapped Berlin Hauptbahnhof station building, if present. */
export function findHauptbahnhof(map: CityMap): MapBuilding | undefined {
  return map.buildings.find((b) => b.name === HBF_STATION_NAME && !b.hidden && b.partOf === undefined);
}

/**
 * Unowned OSM roof, bridge, Buegelbau, tram shelter and utility fragments that sit inside Hauptbahnhof's envelope
 * and would otherwise render as grey backdrop boxes colliding with the bespoke landmark and its cutaway.
 * Named neighbouring buildings (Cube Berlin, hotels, Edge Grand Central) are always kept.
 */
export function hauptbahnhofSkip(map: CityMap, b: MapBuilding): number[] {
  const f = hauptbahnhofFrame(b);
  const ewHalf = HBF_EW_LEN / 2 + hbfMetres(22);
  const ewBand = HBF_EW_HALF_W + hbfMetres(16);
  const nsHalf = HBF_BUEGEL_SPAN / 2 + hbfMetres(12);
  const nsBand = HBF_BUEGEL_OFFSET + HBF_BUEGEL_THICK / 2 + hbfMetres(18);
  const tramStop = map.stops.find((st) => st.kind === "tram" && /hauptbahnhof/i.test(st.name));
  const inCross = (x: number, z: number): boolean => {
    const [s, t] = f.fromWorld(x, z);
    if (Math.abs(s) <= nsBand && Math.abs(t) <= nsHalf) return true;
    const dx = x - f.centre[0];
    if (Math.abs(dx) <= ewHalf) {
      const curve = f.trackAt(dx);
      if (Math.abs(z - curve.at[1]) <= ewBand) return true;
    }
    if (tramStop && Math.hypot(x - tramStop.at[0], z - tramStop.at[1]) < hbfMetres(32)) return true;
    return false;
  };
  const skipped = new Set<number>();
  const boundX = ewHalf + hbfMetres(35), boundZ = nsHalf + hbfMetres(65);
  for (const m of map.buildings) {
    if (m.index === b.index || m.hidden || m.partOf !== undefined) continue;
    if (Math.abs(m.centre[0] - f.centre[0]) > boundX || Math.abs(m.centre[1] - f.centre[1]) > boundZ) continue;
    if (m.name && m.name !== HBF_STATION_NAME) continue;
    if (m.use !== "works" && m.use !== "station" && ringArea(m.rings[0] ?? []) > 8) continue;
    const inside = inCross(m.centre[0], m.centre[1]) || inFootprint(m.centre, b.rings);
    if (!inside) continue;
    skipped.add(m.index);
    for (const part of m.parts ?? []) skipped.add(part);
  }
  return [...skipped];
}

/** Translucent glass barrel vaults and cantilevered entrance canopies rendered by city-train-sheds.ts. */
export function hauptbahnhofVaultFrames(map: CityMap, building?: MapBuilding): ShedFrame[] {
  const b = building ?? findHauptbahnhof(map);
  if (!b) return [];
  const f = hauptbahnhofFrame(b);
  const proj = (axis: Point2, p: Point2): number => axis[0] * p[0] + axis[1] * p[1];
  const frames: ShedFrame[] = [];
  // 3 piecewise-tangent barrel-vault segments following the gentle 321 m Stadtbahn curve.
  const segs = 3, halfDx = HBF_EW_LEN / 2;
  for (let i = 0; i < segs; i++) {
    const dx0 = -halfDx + HBF_EW_LEN * i / segs, dx1 = -halfDx + HBF_EW_LEN * (i + 1) / segs;
    const a = f.trackAt(dx0), c = f.trackAt(dx1), segDx = c.at[0] - a.at[0], segDz = c.at[1] - a.at[1];
    const segLen = Math.hypot(segDx, segDz) || 1;
    const u: Point2 = [segDx / segLen, segDz / segLen], v: Point2 = [-u[1], u[0]];
    const midPt: Point2 = [(a.at[0] + c.at[0]) / 2, (a.at[1] + c.at[1]) / 2];
    const midU = proj(u, midPt), midV = proj(v, midPt);
    frames.push({
      building: b,
      u,
      v,
      from: midU - segLen / 2,
      to: midU + segLen / 2,
      mid: midV,
      half: HBF_EW_HALF_W,
      eave: GROUND_Y + HBF_EW_EAVE,
      crown: GROUND_Y + HBF_EW_CROWN,
    });
  }
  // 160 m North-South hall glass vault + cantilevered entrance canopies over Washingtonplatz and Europaplatz.
  const nsC = proj(f.ns, f.centre), ewC = proj(f.ew, f.centre);
  frames.push({
    building: b,
    u: f.ns,
    v: f.ew,
    from: nsC - HBF_NS_LEN / 2 - HBF_CANOPY_OUT,
    to: nsC + HBF_NS_LEN / 2 + HBF_CANOPY_OUT,
    mid: ewC,
    half: HBF_NS_HALF_W,
    eave: GROUND_Y + HBF_NS_EAVE,
    crown: GROUND_Y + HBF_NS_CROWN,
  });
  return frames;
}

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const cachedFrame = new WeakMap<CityMap, HbfFrame | null>();

function cachedHbfFrame(map: CityMap, building?: MapBuilding): HbfFrame | null {
  let frame = cachedFrame.get(map);
  if (frame === undefined) {
    const b = building ?? findHauptbahnhof(map);
    frame = b ? hauptbahnhofFrame(b) : null;
    cachedFrame.set(map, frame);
  }
  return frame;
}

/** True when (x, z) lies inside Hauptbahnhof's full 6-track elevated viaduct envelope (suppresses brick viaduct bleed). */
export function hauptbahnhofInTrackDeck(map: CityMap, x: number, z: number, building?: MapBuilding): boolean {
  const frame = cachedHbfFrame(map, building);
  if (!frame) return false;
  const [s, t] = frame.fromWorld(x, z);
  const sM = s * CITY_UNIT;
  const tM = t * CITY_UNIT;
  if (Math.abs(sM) > (HBF_DECK_HALF - 7) * CITY_UNIT) return false;
  const tCenterM = -7.15 + 0.225 * sM + 0.00081 * sM * sM;
  return Math.abs(tM - tCenterM) <= 37.5;
}

/**
 * Elevated Stadtbahn rail-head height through Berlin Hauptbahnhof: flat at +10 m across the 321 m hall and
 * drawn viaduct approaches, ramping smoothly down to `baseY` (default TRACK_Y) outside the station approaches.
 */
export function hauptbahnhofTrackElevation(map: CityMap, x: number, z: number, building?: MapBuilding, baseY = TRACK_Y): number {
  const frame = cachedHbfFrame(map, building);
  if (!frame) return baseY;
  const dx = x - frame.centre[0];
  const absDx = Math.abs(dx);
  const flatHalf = HBF_DECK_HALF;
  const rampEnd = flatHalf + hbfMetres(150);
  if (absDx >= rampEnd) return baseY;
  const curve = frame.trackAt(Math.max(-flatHalf, Math.min(flatHalf, dx)));
  const off = Math.abs(z - curve.at[1]);
  if (off > HBF_EW_HALF_W + hbfMetres(40)) return baseY;
  const kAlong = 1 - smoothstep(flatHalf, rampEnd, absDx);
  const kAcross = 1 - smoothstep(HBF_EW_HALF_W + hbfMetres(12), HBF_EW_HALF_W + hbfMetres(40), off);
  const deckY = GROUND_Y + HBF_STADTBAHN_Y;
  return baseY + Math.max(0, deckY - baseY) * kAlong * kAcross;
}
