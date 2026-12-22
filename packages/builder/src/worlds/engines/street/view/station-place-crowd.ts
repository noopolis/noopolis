// Living platform commuters for Part 4 stations driven by the simulation clock so platforms show
// realistic passengers waiting and walking without overlapping tracks or railings.
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { liveNoise } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { parisBirHakeimFrameForTest } from "../three/station-place-paris.ts";
import type { StreetPose } from "../three/street-movement.ts";

const COMMUTER_SEEDS = [
  40, 109, 73, 161, 472, 621, 921, 1008, 1128, 1281, 1698, 1789, 2072, 2376, 2810, 3018,
] as const;

interface PlatformSpot {
  readonly s: number;
  readonly t: number;
  readonly ds: number;
  readonly dt: number;
  readonly moving?: boolean;
  readonly span?: number;
  readonly activity: string;
}

// Paris Bir-Hakeim platform commuters positioned to match real daytime platform use:
// small clusters waiting near the far platform railing/posters and several walkers on the near platform.
const PARIS_BIR_HAKEIM_SPOTS: readonly PlatformSpot[] = [
  // Right platform (+t, camera side): walkers approaching and strolling down platform
  { s: -12.8, t: 5.45, ds: -0.96, dt: 0.25, moving: true, span: 5.0, activity: "browsing" },
  { s: -4.2, t: 4.55, ds: -0.98, dt: -0.15, moving: true, span: 6.5, activity: "browsing" },
  { s: -1.8, t: 5.35, ds: -0.95, dt: 0.20, moving: true, span: 6.0, activity: "browsing" },
  { s: 5.5, t: 4.95, ds: -0.92, dt: -0.35, moving: true, span: 5.5, activity: "checking" },
  { s: 12.2, t: 5.70, ds: -0.40, dt: -0.92, activity: "checking" },
  { s: 18.0, t: 4.85, ds: -0.88, dt: 0.45, moving: true, span: 5.0, activity: "browsing" },
  // Left platform (-t, opposite side): commuters standing near posters, railing & benches
  { s: -11.5, t: -5.85, ds: 0.32, dt: 0.94, activity: "checking" },
  { s: -10.4, t: -5.40, ds: -0.55, dt: 0.84, activity: "talking" },
  { s: -4.8, t: -4.95, ds: 0.25, dt: 0.97, activity: "checking" },
  { s: -3.6, t: -5.25, ds: -0.45, dt: 0.89, activity: "listening" },
  { s: 1.4, t: -5.55, ds: 0.65, dt: 0.76, activity: "talking" },
  { s: 9.2, t: -4.80, ds: 0.15, dt: 0.98, activity: "checking" },
  { s: 14.5, t: -5.30, ds: 0.85, dt: 0.52, moving: true, span: 5.0, activity: "browsing" },
  { s: 21.0, t: -5.10, ds: -0.20, dt: 0.98, activity: "checking" },
];

/** Returns live commuter poses on Part 4 station platforms for the active city. */
export function stationPlaceCrowdPoses(
  city: string | undefined,
  map: CityMap | undefined,
  renderTick: number,
  tickSeconds: number,
  scale: number,
): StreetPose[] {
  if (!map || city !== "paris") return [];
  const f = parisBirHakeimFrameForTest(map);
  if (!f) return [];
  const timeSec = renderTick * Math.max(0.1, tickSeconds);
  const out: StreetPose[] = [];
  for (let i = 0; i < PARIS_BIR_HAKEIM_SPOTS.length; i++) {
    const spot = PARIS_BIR_HAKEIM_SPOTS[i]!;
    const seed = COMMUTER_SEEDS[i % COMMUTER_SEEDS.length] ?? 40;
    let s = spot.s;
    let ds = spot.ds, dt = spot.dt;
    let walkPhase = 0;
    if (spot.moving) {
      const span = spot.span ?? 5.5;
      const cycle = Math.max(4, (span * 2) / 1.05);
      const raw = ((timeSec + i * 2.7) % cycle) / cycle;
      const forward = raw < 0.5;
      const frac = forward ? raw * 2 : (1 - raw) * 2;
      const offset = (frac - 0.5) * span;
      s = spot.s + offset * (spot.ds >= 0 ? 1 : -1);
      if (!forward) { ds = -ds; dt = -dt; }
      walkPhase = walkPhaseFromDistance(timeSec * 1.05 + i * 1.3, scale);
    }
    const su = s / CITY_UNIT, tu = spot.t / CITY_UNIT;
    const x = f.cx + f.ux * su + f.vx * tu;
    const z = f.cz + f.uz * su + f.vz * tu;
    const dx = f.ux * ds + f.vx * dt;
    const dz = f.uz * ds + f.vz * dt;
    const len = Math.hypot(dx, dz) || 1;
    out.push({
      id: `station-paris-bh.${seed}`,
      name: `station-paris-bh.${seed}`,
      at: [x, f.platY, z],
      turn: [dx / len, dz / len],
      step: walkPhase,
      moving: Boolean(spot.moving),
      scale,
      color: liveNoise(seed * 17),
      activity: spot.activity,
    });
  }
  return out;
}
