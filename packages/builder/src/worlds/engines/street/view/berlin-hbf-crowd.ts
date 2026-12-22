// Living Berlin Hauptbahnhof winter-dressed commuter crowd driven by the simulation clock:
// 55+ winter-coat commuters with backpacks/bags walking, waiting and riding escalators in the Main Hall,
// 18+ pedestrians on Washingtonplatz plaza, and 22+ commuters on the underground Tiefbahnhof platforms.
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { liveNoise } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Verified deterministic `hub-hbf.w.<seed>` IDs resolving 100% to dark neutral winter coats, dark trousers
// and dark boots/shoes (black, charcoal, dark navy, dark brown; zero bare legs, zero white shoes, zero pastel/green).
const WINTER_COMMUTER_SEEDS = [
  6677, 8789, 10628, 11460, 13009, 13055, 13280, 13355, 13840, 19942, 20304, 20932, 23433, 26951, 27457, 27554,
  27802, 28494, 28778, 28786, 29617, 29927, 31417, 34172, 39339, 39720, 41114, 42119, 43455, 43828, 46134, 46341,
  47541, 47723, 48204, 48380, 48428, 48552, 49341, 49646, 50355, 52517, 55910, 59378, 66237, 67847, 67886, 69623,
  70543, 73224, 75254, 75547, 76694, 77436, 78863, 80901, 82580, 82797, 82813, 84786, 84949, 86843, 90626, 90688,
  91320, 91777, 95813, 96001, 96517, 96603, 96837, 96980, 97379, 98561, 100683, 101133, 101407, 103156, 103525,
  103783, 105045, 106985, 107886, 110800, 115933, 122393, 123445, 129017, 130271, 130406,
] as const;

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
      span: opts.span ?? 10,
      posture: opts.posture,
      activity: opts.activity ?? "browsing",
      kind,
    });
    n++;
  };

  // --- MAIN HALL PAIR 2 CONCOURSE (z = 0.28, organic multi-directional Berlin commuters, NOT rows with backs to us!) ---
  const egWalkers: readonly (readonly [number, number, number, number, number])[] = [
    [-0.9, 5.2, 0.92, 0.38, 7], [0.8, 9.6, -0.96, 0.28, 7], [2.4, 10.6, -0.88, -0.45, 7], [4.1, 8.9, -0.94, 0.34, 6],
    [5.8, 10.1, 0.84, 0.54, 7], [7.2, 7.6, -0.62, 0.78, 6], [8.5, 9.4, -0.95, -0.30, 7], [10.4, 8.2, -0.78, 0.62, 6],
    [1.8, 3.2, 0.42, 0.91, 6], [3.6, 2.4, -0.52, 0.85, 6], [6.4, 4.1, -0.92, -0.38, 6], [8.9, 3.6, -0.85, 0.52, 6],
    [-3.6, 6.2, 0.88, 0.48, 6], [-5.2, 9.2, 0.94, -0.32, 7], [-7.4, 7.1, 0.68, 0.73, 6], [-9.2, 8.8, 0.95, 0.30, 6],
    [-8.4, 3.4, 0.72, 0.69, 6], [-6.1, 2.2, 0.92, -0.38, 6], [-1.4, 2.1, 0.25, 0.97, 6], [0.5, 4.6, -0.48, 0.88, 6],
    [-14.8, -4.0, 0, 1, 14], [-15.2, 6.0, 0, -1, 14], [14.8, -4.0, 0, 1, 14], [15.4, 6.0, 0, -1, 14],
  ];
  for (const [s, t, ds, dt, span] of egWalkers) add("hall", s, t, 0.28, ds, dt, { moving: true, span, activity: "browsing" });

  // Candid varied-distance commuters & small pairs across concourse (varied headings: sideways, toward camera, conversing!)
  const egGroups: readonly (readonly [number, number, number, number, string])[] = [
    [1.9, 6.3, -0.85, 0.52, "checking"], [2.6, 7.1, 0.76, 0.65, "talking"], [3.7, 9.8, -0.94, 0.34, "browsing"],
    [4.6, 5.4, 0.62, 0.78, "checking"], [5.2, 6.7, -0.92, -0.38, "talking"], [6.6, 8.6, -0.55, 0.84, "browsing"],
    [9.2, 6.8, -0.88, 0.48, "talking"], [9.9, 7.5, -0.42, -0.91, "listening"],
    [-0.4, 8.4, 0.82, 0.57, "talking"], [-1.3, 9.1, 0.95, -0.31, "listening"],
    [-3.1, 8.6, -0.68, 0.73, "checking"], [-4.5, 7.4, 0.92, 0.38, "talking"],
    [-6.6, 8.1, 0.48, 0.88, "checking"], [-7.8, 5.9, 0.96, -0.28, "talking"],
    [-9.6, 7.2, 0.78, 0.62, "listening"], [-10.8, 5.4, 0.88, 0.47, "checking"],
    [0.2, 2.8, 0.35, 0.94, "checking"], [2.9, 4.4, -0.82, 0.57, "talking"], [5.4, 2.8, -0.32, 0.95, "listening"],
    [-4.8, 2.9, 0.74, 0.67, "checking"], [7.8, 4.8, -0.91, 0.41, "browsing"],
  ];
  for (const [s, t, ds, dt, activity] of egGroups) add("hall", s, t, 0.28, ds, dt, { activity });

  // Escalator riders & stair walkers clearly visible inside BOTH lit open lower wells + central escalators!
  const escalators: readonly (readonly [number, number, number, number, number])[] = [
    [-0.8, -0.2, 0.95, 0, -1], [-0.8, -3.0, 2.05, 0, -1], [-0.8, -6.2, 3.30, 0, -1],
    [1.0, -1.4, 1.40, 0, 1], [1.0, -4.4, 2.60, 0, 1], [1.0, -7.4, 3.75, 0, 1],
    // Left open well: riders strictly on the two silver escalators (s = -13.15, -11.15; track pit stays open & clear!)
    [-13.15, -0.5, -0.4, 0, 1], [-13.15, -3.8, -1.8, 0, 1], [-11.15, -2.0, -1.0, 0, -1], [-11.15, -5.2, -2.4, 0, 1],
    // Right open well: riders strictly on the two silver escalators (s = 11.35, 13.35; track pit stays open & clear!)
    [11.35, -0.6, -0.4, 0, 1], [11.35, -3.6, -1.7, 0, 1], [13.35, -1.8, -0.9, 0, -1], [13.35, -4.8, -2.2, 0, -1],
  ];
  for (const [s, t, z, ds, dt] of escalators) add("hall", s, t, z, ds, dt, { activity: "checking" });

  // Upper 1. OG gallery browsers (visible along the back & right glowing shop rows in Pair 2!)
  const ogPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-8.0, -11.5, 1, 0, true], [-2.0, -11.5, -1, 0, true], [4.5, -11.5, 1, 0, true], [10.5, -11.5, -1, 0, true],
    [15.2, -6.0, 0, 1, true], [15.6, 2.0, 0, -1, true], [-15.2, -4.0, 0, 1, true], [-15.6, 4.0, 0, -1, true],
    [6.0, -11.2, 0, -1, false], [12.0, -11.2, 0, -1, false],
  ];
  for (const [s, t, ds, dt, moving] of ogPeople) add("hall", s, t, 4.65, ds, dt, { moving, span: 10 });

  // Washingtonplatz south entrance plaza pedestrians (clearly visible in View 3 outside & View 5 inside!)
  const plazaPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-9.5, 92, 0.8, -0.6, true], [-5.5, 96, 0.3, -0.9, true], [-2.0, 88, 0, -1, true], [1.8, 92, -0.2, 1, true],
    [5.2, 95, -0.4, -0.9, true], [8.8, 90, -0.6, -0.8, true], [-4.0, 84, 0.1, -1, false], [3.5, 84, -0.1, -1, false],
    [-6.5, 118, 0.85, -0.5, true], [-3.2, 122, -0.2, -0.98, false], [2.4, 124, -0.3, -0.95, true], [5.8, 120, -0.7, -0.7, true],
    [-8.0, 74, 0.6, 0.8, true], [-2.5, 72, 0.1, 0.98, true], [3.0, 74, -0.4, 0.9, true], [7.5, 71, -0.8, 0.6, false],
  ];
  for (const [s, t, ds, dt, moving] of plazaPeople) add("hall", s, t, 0.12, ds, dt, { moving, span: 12 });

  // --- LOWER PLATFORM / TIEFBAHNHOF (z=0.80, 24 winter-coat commuters!) ---
  const tiefPeople: readonly (readonly [number, number, number, number, boolean, string | undefined])[] = [
    [-7.1, -18.2, 1, 0, false, "seated"], [-7.1, -16.8, 1, 0, false, "seated"],
    [-7.1, 13.8, 1, 0, false, "seated"], [-7.1, 15.1, 1, 0, false, "seated"],
    [-5.8, -14.5, 0.8, 0.5, false, undefined], [-6.4, -12.0, 0.6, -0.7, false, undefined],
    [-5.2, -8.5, 0.9, 0.3, false, undefined], [-8.2, -10.5, -0.5, 0.8, false, undefined],
    [-4.8, -3.5, 0.8, 0.5, false, undefined], [-5.4, 2.5, 0.9, 0.2, false, undefined],
    [-6.2, 6.0, 0.7, 0.7, false, undefined], [-4.6, 10.5, 1, 0, false, undefined],
    [-5.6, 17.5, 0.8, -0.5, false, undefined], [-8.0, 4.0, -0.7, 0.7, false, undefined],
    [-4.4, -16.0, 0, 1, true, undefined], [-5.0, -2.0, 0, 1, true, undefined],
    [-8.6, 8.0, 0, -1, true, undefined], [-4.2, 14.0, 0, -1, true, undefined],
    [5.4, -10.0, 0, 1, true, undefined], [4.8, 4.0, 0, -1, true, undefined],
    [-7.0, -8.5, 0, -1, false, undefined], [-7.0, -11.5, 0, -1, false, undefined],
    [-7.0, 29.0, 0, 1, false, undefined], [-7.0, 32.5, 0, 1, false, undefined],
  ];
  for (const [s, t, ds, dt, moving, posture] of tiefPeople) {
    let z = 0.80;
    if (s === -7.0 && t <= -6.5 && t >= -15.5) z = 0.80 + ((-6.0 - t) / 10.0) * 5.2;
    else if (s === -7.0 && t >= 26.5 && t <= 35.5) z = 0.80 + ((t - 26.0) / 10.0) * 5.2;
    add("tief", s, t, z, ds, dt, { moving, span: 16, posture, activity: posture === "seated" ? "checking" : "browsing" });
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
): StreetPose[] {
  if (cityId !== "berlin" || !map) return [];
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
      ...(sp.posture ? { posture: sp.posture } : {}),
      ...(sp.moving ? { step: Math.sin(phase), passing: Math.cos(phase) } : {}),
    });
  }
  return out;
}
