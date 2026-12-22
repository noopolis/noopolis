// Living Berlin Hauptbahnhof station crowd driven by the simulation clock and station frame:
// 45+ commuters walking, waiting, browsing shops and riding escalators in the Main Hall,
// 18+ pedestrians on Washingtonplatz plaza, 12+ on the upper S-Bahn platform/gallery,
// and 22+ commuters seated, waiting and walking on the underground Tiefbahnhof platforms.
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { liveNoise } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Same muted adult Berlin commuter look seeds used by Friedrichstrasse (zero bright neon/caps).
const COMMUTER_SEEDS = [
  22, 24, 58, 59, 61, 69, 96, 103, 127, 146, 155, 158, 173, 175, 189, 202, 206, 208, 216, 221,
  230, 243, 248, 251, 255, 270, 272, 276, 297, 301, 313, 328, 335, 342, 346, 354, 368, 372, 388, 391,
  392, 393, 395, 406, 431, 433, 453, 454, 464, 470, 478, 484, 487, 491, 501, 508, 513, 534, 538, 549,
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
    const seed = COMMUTER_SEEDS[n % COMMUTER_SEEDS.length] ?? n;
    const tag = Math.floor(n / COMMUTER_SEEDS.length);
    out.push({
      id: `hub-hauptbahnhof.${kind}.${tag}.${seed}`,
      s, t, z, ds, dt,
      moving: Boolean(opts.moving),
      speed: opts.speed ?? 1.15,
      span: opts.span ?? 14,
      posture: opts.posture,
      activity: opts.activity ?? "browsing",
      kind,
    });
    n++;
  };

  // --- MAIN HALL (EG z=0.28, 1. OG z=4.65, Escalator riders, Washingtonplatz plaza z=0.12, Upper gallery) ---
  // 1. Busy dark-polished EG concourse walkers (central promenade, cross-bridges & shop walkways)
  const egWalkers: readonly (readonly [number, number, number, number, number])[] = [
    [-1.8, -14, 0, 1, 18], [-0.4, -6, 0.1, -1, 16], [1.4, -10, 0, 1, 20], [2.8, 2, -0.1, -1, 16],
    [-2.8, 4, 0.1, 1, 14], [0.6, 10, 0, -1, 18], [-1.2, 16, 0.15, -1, 16], [2.2, -18, 0, 1, 18],
    [-15.2, -16, 0, 1, 22], [-14.0, -4, 0, -1, 20], [-16.0, 8, 0, 1, 18], [-13.6, 14, 0, -1, 16],
    [14.2, -14, 0, 1, 20], [15.6, -2, 0, -1, 18], [13.8, 6, 0, 1, 18], [15.0, 16, 0, -1, 16],
    [-8.5, 1.0, 1, 0, 12], [-5.2, 2.5, -1, 0, 10], [6.5, -1.5, -1, 0, 12], [9.2, 1.8, 1, 0, 10],
    [-3.0, -28, 0.2, 1, 12], [2.5, -26, -0.2, 1, 12], [-1.0, 28, 0, -1, 14], [3.2, 26, 0, -1, 14],
  ];
  for (const [s, t, ds, dt, span] of egWalkers) add("hall", s, t, 0.28, ds, dt, { moving: true, span, activity: "browsing" });

  // 2. Waiting groups & info-pillar / shop browsers on EG concourse
  const egGroups: readonly (readonly [number, number, number, number, string])[] = [
    [1.6, 2.6, 0.4, 0.9, "checking"], [2.7, 3.0, -0.3, 0.9, "talking"], [2.2, 6.2, 0, -1, "listening"],
    [-3.2, -0.8, -0.3, -0.9, "checking"], [-4.2, -1.2, 0.5, -0.8, "talking"],
    [-16.4, -10.5, -1, 0.1, "browsing"], [-16.6, -9.2, -1, -0.2, "talking"],
    [-16.5, 2.5, -1, 0, "browsing"], [16.5, -8.0, 1, 0.1, "browsing"], [16.4, -6.6, 1, -0.2, "checking"],
    [16.6, 4.5, 1, 0, "browsing"], [-7.2, 4.2, 0.3, -0.9, "talking"], [-6.4, 4.6, -0.5, -0.8, "listening"],
    [7.5, 3.4, -0.4, 0.9, "checking"], [8.4, 2.8, 0.3, 0.9, "talking"],
  ];
  for (const [s, t, ds, dt, activity] of egGroups) add("hall", s, t, 0.28, ds, dt, { activity });

  // 3. People standing/riding on the slanted escalators (EG <-> -1 wells and EG <-> 1. OG!)
  const escalators: readonly (readonly [number, number, number, number, number])[] = [
    // Descending/ascending west & east open-well escalators visible in View 2
    [-9.8, -11.5, -1.2, 0, 1], [-9.8, -14.2, -2.5, 0, 1], [-6.6, -12.8, -1.8, 0, -1],
    [6.6, -11.2, -1.1, 0, 1], [6.6, -14.0, -2.4, 0, 1], [9.8, -12.4, -1.7, 0, -1],
    [-9.8, 12.2, -1.1, 0, -1], [6.6, 13.0, -1.5, 0, 1],
    // Central EG -> 1. OG escalators
    [-2.2, 13.5, 1.3, 0, 1], [-2.2, 17.5, 2.4, 0, 1], [2.2, 15.5, 1.8, 0, -1],
    [-2.2, -13.5, 1.3, 0, -1], [2.2, -15.5, 1.8, 0, 1], [2.2, -19.5, 2.9, 0, -1],
  ];
  for (const [s, t, z, ds, dt] of escalators) add("hall", s, t, z, ds, dt, { activity: "checking" });

  // 4. 1. OG shopping gallery walkers & shop browsers (visible in BOTH View 1 and View 2!)
  const ogPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-14.2, -18, 0, 1, true], [-15.2, -8, 0, -1, true], [-13.8, 2, 0, 1, true], [-14.8, 12, 0, -1, true],
    [14.2, -20, 0, 1, true], [15.2, -10, 0, -1, true], [13.8, 0, 0, 1, true], [14.8, 10, 0, -1, true],
    [16.2, -14, 1, 0, false], [16.4, -2, 1, 0.2, false], [-16.2, -12, -1, 0, false], [-16.2, 6, -1, -0.1, false],
    [12.4, -22, -0.6, -0.8, false], [13.2, -21, 0.4, -0.9, false],
  ];
  for (const [s, t, ds, dt, moving] of ogPeople) add("hall", s, t, 4.65, ds, dt, { moving, span: 16 });

  // 5. Washingtonplatz south entrance plaza pedestrians (in front of the dark-teal glass portal in View 3!)
  const plazaPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-10.5, 92, 0.8, -0.6, true], [-7.2, 98, 0.4, -0.9, true], [-4.5, 86, 0.1, -1, true], [-1.8, 94, -0.2, 1, true],
    [1.6, 88, 0.1, -1, true], [4.8, 96, -0.3, -0.9, true], [8.2, 90, -0.6, -0.8, true], [11.4, 100, -0.8, 0.6, true],
    [-6.0, 106, 0.9, 0.2, true], [3.5, 108, -0.9, -0.2, true], [-12.0, 84, 0.2, -1, false], [-2.8, 83, 0, -1, false],
    [2.6, 83, 0.1, -1, false], [6.5, 85, -0.3, -0.9, false], [-8.8, 102, 0.5, -0.8, false], [7.8, 104, -0.4, -0.9, false],
  ];
  for (const [s, t, ds, dt, moving] of plazaPeople) add("hall", s, t, 0.12, ds, dt, { moving, span: 12 });

  // --- LOWER PLATFORM / TIEFBAHNHOF (z=0.80, Gleis 3/4 at s=-7 & Gleis 5/6 at s=+7, 24 commuters!) ---
  const tiefPeople: readonly (readonly [number, number, number, number, boolean, string | undefined])[] = [
    // Seated bench commuters on Gleis 3/4 island platform (visible left-midground of View 4!)
    [-7.1, -18.2, 1, 0, false, "seated"], [-7.1, -16.8, 1, 0, false, "seated"],
    [-7.1, 13.8, 1, 0, false, "seated"], [-7.1, 15.1, 1, 0, false, "seated"],
    // Standing/waiting commuters beside columns, Citylight vitrines & luggage on Gleis 3/4
    [-5.8, -14.5, 0.8, 0.5, false, undefined], [-6.4, -12.0, 0.6, -0.7, false, undefined],
    [-5.2, -8.5, 0.9, 0.3, false, undefined], [-8.2, -10.5, -0.5, 0.8, false, undefined],
    [-4.8, -3.5, 0.8, 0.5, false, undefined], [-5.4, 2.5, 0.9, 0.2, false, undefined],
    [-6.2, 6.0, 0.7, 0.7, false, undefined], [-4.6, 10.5, 1, 0, false, undefined],
    [-5.6, 17.5, 0.8, -0.5, false, undefined], [-8.0, 4.0, -0.7, 0.7, false, undefined],
    // Walking commuters along Gleis 3/4 and Gleis 5/6 platforms
    [-4.4, -16.0, 0, 1, true, undefined], [-5.0, -2.0, 0, 1, true, undefined],
    [-8.6, 8.0, 0, -1, true, undefined], [-4.2, 14.0, 0, -1, true, undefined],
    [5.4, -10.0, 0, 1, true, undefined], [4.8, 4.0, 0, -1, true, undefined],
    // Riders on the slanted Tiefbahnhof escalators!
    [-7.0, -8.5, 0, -1, false, undefined], [-7.0, -11.5, 0, -1, false, undefined],
    [-7.0, 29.0, 0, 1, false, undefined], [-7.0, 32.5, 0, 1, false, undefined],
  ];
  for (const [s, t, ds, dt, moving, posture] of tiefPeople) {
    // Lift escalator riders cleanly onto the slanted escalator ramp (t in [-16..-6] or [26..36])
    let z = 0.80;
    if (s === -7.0 && t <= -6.5 && t >= -15.5) z = 0.80 + ((-6.0 - t) / 10.0) * 5.2;
    else if (s === -7.0 && t >= 26.5 && t <= 35.5) z = 0.80 + ((t - 26.0) / 10.0) * 5.2;
    add("tief", s, t, z, ds, dt, { moving, span: 16, posture, activity: posture === "seated" ? "checking" : "browsing" });
  }

  return out;
}

let cachedHbfSpots: readonly HbfSpot[] | undefined;

/** Deterministic animated Berlin Hauptbahnhof commuters across hall, escalators, plaza and underground platforms. */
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
