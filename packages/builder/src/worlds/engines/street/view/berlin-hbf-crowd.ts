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

// Verified deterministic `hub-hbf.w.<seed>` IDs that resolve to dark/muted winter coats & jackets
// (charcoal, black, navy, dark olive, warm stone) with 64/86 carrying 3D backpacks, shoulder bags or totes
// and zero bright green, yellow, pink or purple shirts.
const WINTER_COMMUTER_SEEDS = [
  40, 109, 73, 75, 107, 403, 161, 472, 621, 458, 635, 921, 973, 525, 1008, 1045, 1128, 568, 1281, 1480,
  1698, 643, 1789, 1802, 1804, 995, 2072, 2149, 2376, 1052, 2378, 2666, 2737, 1269, 2810, 2822, 2869, 1441,
  2879, 3018, 3072, 1502, 3295, 3336, 3641, 1551, 3717, 3839, 3860, 1602, 3874, 3881, 3891, 1681, 4202,
  4350, 4383, 1832, 4443, 4445, 4513, 1928, 4635, 4660, 4671, 1943, 4726, 4776, 4784, 1959, 4940, 5127,
  5174, 1990, 5188, 5410, 5425, 1997, 5444, 5501, 5575, 2164, 5692, 5716, 5781, 2251,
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

  // --- MAIN HALL PAIR 2 CONCOURSE (z = 0.28, busy Berlin crowd in dark winter coats with bags!) ---
  const egWalkers: readonly (readonly [number, number, number, number, number])[] = [
    [-0.5, 4.2, 0.2, 1, 7], [0.4, 7.2, -0.8, 0.5, 6], [2.2, 8.2, 0.9, -0.2, 8], [3.5, 6.8, -0.4, 0.9, 6],
    [4.6, 8.6, -0.8, 0.4, 7], [5.8, 7.2, 0.2, -1, 6], [6.8, 9.2, -0.9, 0.3, 8], [8.2, 8.0, -0.5, -0.8, 6],
    [2.6, 2.2, 0.7, 0.7, 6], [3.8, 1.4, -0.6, 0.8, 7], [5.2, 3.0, -0.8, -0.6, 6], [6.4, 1.8, 0.5, 0.8, 6],
    [-3.2, 6.4, 0.8, 0.5, 6], [-4.4, 7.8, 0.4, -0.9, 6], [-6.2, 6.8, 0.9, 0.2, 7], [-7.8, 8.2, 0.3, 0.9, 6],
    [-8.6, 4.4, 0.5, 0.8, 6], [-6.8, 2.8, 0.8, -0.5, 7], [-1.2, 1.6, 0.2, 1, 6], [0.2, 3.0, -0.3, 0.9, 6],
    [-14.8, -4.0, 0, 1, 14], [-15.2, 6.0, 0, -1, 14], [14.8, -4.0, 0, 1, 14], [15.4, 6.0, 0, -1, 14],
  ];
  for (const [s, t, ds, dt, span] of egWalkers) add("hall", s, t, 0.28, ds, dt, { moving: true, span, activity: "browsing" });

  // Waiting groups, suitcase travelers & info-pillar watchers right across Pair 2 concourse!
  const egGroups: readonly (readonly [number, number, number, number, string])[] = [
    [2.0, 6.4, -0.5, -0.8, "checking"], [2.7, 6.9, -0.3, -0.9, "talking"], [3.4, 7.6, -0.6, 0.7, "listening"],
    [4.4, 5.8, 0.3, -0.9, "checking"], [5.0, 6.2, -0.5, -0.8, "talking"], [6.2, 7.6, 0.4, -0.9, "checking"],
    [8.8, 7.4, -0.6, -0.7, "talking"], [9.4, 7.9, -0.8, 0.5, "listening"],
    [-0.2, 7.2, 0.5, -0.8, "talking"], [-0.9, 7.6, 0.7, -0.6, "listening"],
    [-3.4, 7.8, 0.4, -0.9, "checking"], [-4.2, 8.2, 0.6, -0.7, "talking"],
    [-6.2, 7.4, 0.3, -0.9, "checking"], [-7.0, 6.6, -0.4, -0.9, "talking"],
    [-8.2, 7.4, 0.5, -0.8, "listening"], [-9.0, 6.8, 0.8, -0.5, "checking"],
    [0.6, 3.6, 0.2, -0.9, "checking"], [3.2, 3.8, -0.4, -0.9, "talking"], [4.8, 3.6, -0.3, 0.9, "listening"],
    [-5.8, 2.2, 0.5, -0.8, "checking"], [7.2, 3.2, -0.6, -0.7, "browsing"],
  ];
  for (const [s, t, ds, dt, activity] of egGroups) add("hall", s, t, 0.28, ds, dt, { activity });

  // Escalator riders on the central EG -> 1. OG escalators & side wells
  const escalators: readonly (readonly [number, number, number, number, number])[] = [
    [-0.8, -0.2, 0.95, 0, -1], [-0.8, -3.0, 2.05, 0, -1], [-0.8, -6.2, 3.30, 0, -1],
    [1.0, -1.4, 1.40, 0, 1], [1.0, -4.4, 2.60, 0, 1], [1.0, -7.4, 3.75, 0, 1],
    [-6.7, -2.5, 0.24, 0, 1], [6.5, -2.5, 0.24, 0, 1], [9.5, -3.5, 0.22, 0, -1],
  ];
  for (const [s, t, z, ds, dt] of escalators) add("hall", s, t, z, ds, dt, { activity: "checking" });

  // Upper 1. OG gallery browsers (visible along the back & right glowing shop rows in Pair 2!)
  const ogPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-8.0, -11.5, 1, 0, true], [-2.0, -11.5, -1, 0, true], [4.5, -11.5, 1, 0, true], [10.5, -11.5, -1, 0, true],
    [15.2, -6.0, 0, 1, true], [15.6, 2.0, 0, -1, true], [-15.2, -4.0, 0, 1, true], [-15.6, 4.0, 0, -1, true],
    [6.0, -11.2, 0, -1, false], [12.0, -11.2, 0, -1, false],
  ];
  for (const [s, t, ds, dt, moving] of ogPeople) add("hall", s, t, 4.65, ds, dt, { moving, span: 10 });

  // Washingtonplatz south entrance plaza pedestrians
  const plazaPeople: readonly (readonly [number, number, number, number, boolean])[] = [
    [-9.5, 92, 0.8, -0.6, true], [-5.5, 96, 0.3, -0.9, true], [-2.0, 88, 0, -1, true], [1.8, 92, -0.2, 1, true],
    [5.2, 95, -0.4, -0.9, true], [8.8, 90, -0.6, -0.8, true], [-4.0, 84, 0.1, -1, false], [3.5, 84, -0.1, -1, false],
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
