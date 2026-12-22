// Living Berlin Hauptbahnhof winter-dressed commuter crowd driven by the simulation clock:
// commuters placed strictly on verified free 0.25 m walk-grid cells across the Main Hall,
// 1. OG galleries, Washingtonplatz plaza, and underground Tiefbahnhof platforms (Detailed look only).
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { liveNoise, renderLook, type RenderLook } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Deterministic adult commuter seeds with natural hair and muted Berlin winter coats.
const WINTER_COMMUTER_SEEDS = [
  130710, 13355, 60026, 149781, 28243, 47103, 193788, 78185, 193983, 68516, 58673, 93070, 219255, 151578, 237699,
  89963, 267389, 172210, 95324, 401464, 106036, 363248, 475363, 169377, 530166, 416043, 106787, 186133, 677937,
  491330, 684928, 90017, 695085, 493645, 222479, 166586, 542230, 223270, 554124, 268199, 254468, 703693, 126665,
  313712, 301271, 434397, 337834, 498835, 130855, 560670, 415088, 676861, 427844, 677932, 156137, 771388, 433994,
  540110, 167501, 541767, 555819,
] as const;

// The main hall runs 80 m either way from the station's centre, up to its glass portals.
const HALL_HALF_T = 80;

interface HbfSpot {
  readonly id: string;
  readonly s: number;
  readonly t: number;
  readonly z: number;
  readonly ds: number;
  readonly dt: number;
  readonly moving: boolean;
  readonly speed: number;
  readonly span: number;
  readonly posture?: string | undefined;
  readonly activity: string;
  readonly kind: "hall" | "tief";
}

function buildHbfSpots(): readonly HbfSpot[] {
  const out: HbfSpot[] = [];
  let n = 0;
  const add = (
    kind: "hall" | "tief",
    s: number,
    t: number,
    z: number,
    ds: number,
    dt: number,
    opts: { moving?: boolean; speed?: number; span?: number; posture?: string | undefined; activity?: string } = {},
  ) => {
    const seed = WINTER_COMMUTER_SEEDS[n % WINTER_COMMUTER_SEEDS.length] ?? 40;
    out.push({
      id: `hub-hbf.w.${seed}`,
      s, t, z, ds, dt,
      moving: Boolean(opts.moving),
      speed: opts.speed ?? 1.15,
      span: opts.span ?? 8,
      posture: opts.posture,
      activity: opts.activity ?? "browsing",
      kind,
    });
    n++;
  };

  // --- MAIN HALL EG CONCOURSE WALKERS (z = 0.28, strictly clear of columns, pillars, suitcases, lifts & wells) ---
  // Open south concourse lanes: t in [10.0..18.5] & [22.0..62.0], s in [-11.5..11.5]; north lane t in [3.4..4.2]
  const egWalkers: readonly (readonly [number, number, number, number, number])[] = [
    [-6.0, 10.2, 1, 0, 7], [2.0, 10.6, -1, 0, 7], [6.5, 11.4, -1, 0, 6], [-8.0, 12.2, 1, 0, 6],
    [-2.5, 13.0, 0.96, 0.28, 7], [3.5, 13.6, -0.94, 0.34, 7], [8.0, 12.6, -0.92, -0.38, 6], [-9.0, 14.2, 0.95, 0.30, 6],
    [-5.0, 15.8, 0.88, -0.46, 7], [1.0, 16.4, -0.95, 0.31, 7], [5.5, 17.0, 0.86, 0.50, 6], [-1.5, 18.2, -0.92, 0.38, 7],
    [4.0, 20.5, 0.35, 0.94, 12], [-4.0, 22.0, -0.25, 0.97, 12], [0.5, 28.0, 0.15, -0.98, 14], [7.5, 26.0, -0.20, 0.98, 12],
    [-7.5, 26.0, 0.20, 0.98, 12], [2.5, 36.0, -0.40, 0.92, 12], [-3.5, 38.0, 0.35, -0.94, 12], [6.0, 44.0, -0.25, 0.97, 12],
    [-6.0, 46.0, 0.30, -0.95, 12], [0.0, 52.0, 0.10, 0.99, 14], [-4.5, 58.0, 0.45, 0.89, 10], [4.5, 60.0, -0.45, 0.89, 10],
    // Open concourse strip south of the two escalator wells (t in [3.5..4.2])
    [-8.5, 3.7, 1, 0, 5], [5.5, 3.8, -1, 0, 5], [0.0, 3.8, 1, 0, 4],
  ];
  for (const [s, t, ds, dt, span] of egWalkers) add("hall", s, t, 0.28, ds, dt, { moving: true, span, activity: "browsing" });

  // Standing / conversing commuter pairs on open EG concourse (strictly clear of all columns, info pillars & luggage)
  const egGroups: readonly (readonly [number, number, number, number, string])[] = [
    [-3.6, 5.2, 0.82, 0.57, "checking"], [-8.4, 5.8, 0.90, 0.42, "talking"], [-8.0, 6.6, -0.55, -0.84, "listening"],
    [3.8, 5.0, -0.84, 0.54, "checking"], [4.6, 4.6, 0.65, 0.76, "talking"], [10.4, 5.8, -0.88, 0.48, "browsing"],
    [10.8, 7.0, -0.52, -0.85, "talking"], [11.4, 9.6, -0.92, 0.38, "checking"],
    [1.1, 8.9, -0.70, 0.71, "talking"], [1.8, 9.5, 0.62, -0.78, "listening"],
    [-1.8, 9.4, 0.85, 0.52, "checking"], [-6.4, 9.2, 0.92, -0.38, "talking"],
    [5.8, 9.8, -0.88, 0.48, "browsing"], [8.4, 10.2, -0.45, 0.89, "talking"],
    [-9.6, 9.6, 0.78, 0.62, "listening"], [-11.0, 11.2, 0.88, 0.47, "checking"],
    [-3.2, 11.8, 0.42, 0.91, "talking"], [-2.5, 12.2, -0.68, -0.73, "listening"],
    [3.6, 12.0, -0.76, 0.65, "checking"], [7.2, 13.8, -0.90, 0.42, "browsing"],
    [-6.2, 14.4, 0.68, 0.73, "talking"], [0.4, 15.2, -0.35, 0.94, "checking"],
  ];
  for (const [s, t, ds, dt, activity] of egGroups) add("hall", s, t, 0.28, ds, dt, { activity });

  // Escalator riders on the central bank and both lower-well escalator pairs
  const escalators: readonly (readonly [number, number, number, number, number])[] = [
    [-0.8, -0.2, 0.95, 0, -1], [-0.8, -3.0, 2.05, 0, -1], [-0.8, -6.2, 3.30, 0, -1],
    [1.0, -1.4, 1.40, 0, 1], [1.0, -4.4, 2.60, 0, 1], [1.0, -7.4, 3.75, 0, 1],
    [-13.15, -0.5, -0.4, 0, 1], [-13.15, -3.8, -1.8, 0, 1], [-11.15, -2.0, -1.0, 0, -1], [-11.15, -5.2, -2.4, 0, 1],
    [11.35, -0.6, -0.4, 0, 1], [11.35, -3.6, -1.7, 0, 1], [13.35, -1.8, -0.9, 0, -1], [13.35, -4.8, -2.2, 0, -1],
  ];
  for (const [s, t, z, ds, dt] of escalators) add("hall", s, t, z, ds, dt, { activity: "checking" });

  // Upper 1. OG gallery browsers strictly on open south gallery (t in [25.5..35.5]) and side promenades clear of lifts & shops
  const ogPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-8.0, 26.8, 1, 0, true], [-1.5, 27.6, -1, 0, true], [4.5, 26.4, 1, 0, true], [9.5, 28.2, -1, 0, true],
    [17.4, 24.0, 0, 1, true], [-17.4, 24.0, 0, -1, true], [17.4, 34.0, 0, 1, true], [-17.4, -24.0, 0, -1, true],
    [0.0, 30.5, 0.3, -0.95, false], [-5.2, 31.0, -0.4, -0.9, false],
  ];
  for (const [s, t, ds, dt, moving] of ogPeople) add("hall", s, t, 4.65, ds, dt, { moving, span: 6 });

  // Washingtonplatz south entrance plaza pedestrians (z = 0.28 matching flush plaza apron, clear of seating & bollards)
  const plazaPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-9.5, 89.5, 0.9, -0.4, true], [-2.5, 91.5, 0.3, -0.95, true], [-0.4, 83.5, 0, -1, true], [0.6, 86.0, 0, 1, true],
    [2.5, 91.5, -0.4, -0.9, true], [9.8, 89.5, -0.9, -0.4, true], [-3.8, 84.0, 0.1, -1, false], [3.8, 84.0, -0.1, -1, false],
    [-6.5, 118, 0.85, -0.5, true], [-3.2, 122, -0.2, -0.98, false], [2.4, 124, -0.3, -0.95, true], [5.8, 120, -0.7, -0.7, true],
    [-8.0, 72.0, 0.6, 0.8, true], [-2.5, 70.0, 0.1, 0.98, true], [3.5, 72.0, -0.4, 0.9, true], [8.5, 70.0, -0.8, 0.6, false],
  ];
  for (const [s, t, ds, dt, moving] of plazaPeople) add("hall", s, t, 0.28, ds, dt, { moving, span: 5 });

  // --- LOWER PLATFORM / TIEFBAHNHOF (z = 0.80, sitting bench groups + free walkway travelers clear of columns & stairs) ---
  const tiefPeople: readonly (readonly [number, number, number, number, boolean, string | undefined])[] = [
    // Sitting groups on left and right wooden platform benches
    [6.95, -18.4, -1, 0.08, false, "seated"], [6.95, -17.7, -1, -0.05, false, "seated"],
    [6.95, -17.0, -1, 0.06, false, "seated"], [6.95, -16.4, -1, -0.10, false, "seated"],
    [6.95, 13.6, -1, 0.05, false, "seated"], [6.95, 14.3, -1, -0.06, false, "seated"],
    [6.95, 15.0, -1, 0.08, false, "seated"], [6.95, 15.6, -1, -0.04, false, "seated"],
    [-6.95, 13.7, 1, 0.06, false, "seated"], [-6.95, 14.5, 1, -0.08, false, "seated"], [-6.95, 15.3, 1, 0.04, false, "seated"],
    // Standing & walking travelers strictly inside clear platform aisles (s in [4.2..5.5] & [-5.5..-4.2])
    [4.8, -13.5, -0.8, 0.5, false, undefined], [4.9, -8.0, -0.9, -0.2, false, undefined],
    [4.8, -2.5, -0.85, 0.4, false, undefined], [4.9, 5.5, -0.7, 0.7, false, undefined],
    [4.9, 10.5, -0.9, -0.3, false, undefined], [4.7, -11.0, 0, 1, true, undefined], [4.9, 4.0, 0, -1, true, undefined],
    [-4.8, -14.5, 0.8, 0.5, false, undefined], [-5.0, -11.5, 0.6, -0.7, false, undefined],
    [-4.9, -8.5, 0.9, 0.3, false, undefined], [-9.2, -10.5, -0.5, 0.8, false, undefined],
    [-4.8, -3.5, 0.8, 0.5, false, undefined], [-5.0, 2.5, 0.9, 0.2, false, undefined],
    [-5.0, 6.0, 0.7, 0.7, false, undefined], [-4.8, 10.5, 1, 0, false, undefined],
    [-5.0, 17.5, 0.8, -0.5, false, undefined], [-9.2, 4.0, -0.7, 0.7, false, undefined],
    [-4.6, -15.0, 0, 1, true, undefined], [-4.8, -2.0, 0, 1, true, undefined],
    [-9.2, 8.0, 0, -1, true, undefined], [-4.6, 14.0, 0, -1, true, undefined],
  ];
  for (const [s, t, ds, dt, moving, posture] of tiefPeople) {
    add("tief", s, t, 0.80, ds, dt, { moving, span: 12, posture, activity: "browsing" });
  }
  return out;
}

let cachedHbfSpots: readonly HbfSpot[] | undefined;

/** Deterministic animated Berlin Hauptbahnhof winter-coat commuters across hall, escalators, plaza and underground platforms. */
export function hauptbahnhofCrowdPoses(
  cityId: string | undefined,
  map: CityMap | undefined,
  cutawayId: string | null | undefined,
  cutawayFloor: number | null | undefined,
  renderTick: number,
  tickSeconds: number,
  scale: number,
  look: RenderLook = renderLook(),
): StreetPose[] {
  if (look !== "detailed" || cityId !== "berlin" || !map) return [];
  const hbf = findHauptbahnhof(map);
  if (!hbf) return [];
  const frame = hauptbahnhofFrame(hbf);
  const underground = cutawayId === "hauptbahnhof" && cutawayFloor === 0;
  const wantKind = underground ? "tief" : "hall";
  const spots = (cachedHbfSpots ??= buildHbfSpots());
  const clockSec = renderTick * Math.max(1, tickSeconds);

  const out: StreetPose[] = [];
  for (const sp of spots) {
    if (sp.kind !== wantKind) continue;
    const seed = liveNoise(sp.id, "hbf-crowd");
    const len = Math.hypot(sp.ds, sp.dt) || 1;
    let dirS = sp.ds / len;
    let dirT = sp.dt / len;
    let s = sp.s;
    let t = sp.t;
    let stride = 0;

    if (sp.moving) {
      const dist = (clockSec * sp.speed + seed * sp.span * 2) % (sp.span * 2);
      const forward = dist < sp.span;
      const offset = (forward ? dist : sp.span * 2 - dist) - sp.span * 0.5;
      s += dirS * offset;
      t += dirT * offset;
      if (!forward) { dirS = -dirS; dirT = -dirT; }
      stride = dist / CITY_UNIT;
    }

    const wx = frame.centre[0] + (frame.ew[0] * s + frame.ns[0] * t) / CITY_UNIT;
    const wz = frame.centre[1] + (frame.ew[1] * s + frame.ns[1] * t) / CITY_UNIT;
    const wy = GROUND_Y + sp.z / CITY_UNIT;
    const wDirX = frame.ew[0] * dirS + frame.ns[0] * dirT;
    const wDirZ = frame.ew[1] * dirS + frame.ns[1] * dirT;
    const heading = Math.atan2(wDirZ, wDirX) + (sp.moving ? 0 : 0.14 * Math.sin(clockSec * 0.22 + seed * 6.28));
    const phase = sp.moving ? walkPhaseFromDistance(stride, scale) : 0;

    out.push({
      id: sp.id,
      mode: "walk",
      surface: "platform",
      at: [wx, wy, wz],
      heading,
      scale,
      moving: sp.moving,
      stride,
      stage: sp.moving ? "walking" : "waiting",
      activity: sp.activity,
      // Indoors the hall's lamps light a person; past the glass portals the open sky does.
      ...(Math.abs(t) < HALL_HALF_T && { windowLit: true }),
      ...(sp.posture ? { posture: sp.posture, rest: { kind: "transit" } } : {}),
      ...(sp.moving ? { step: Math.sin(phase), passing: Math.cos(phase) } : {}),
    });
  }
  return out;
}
