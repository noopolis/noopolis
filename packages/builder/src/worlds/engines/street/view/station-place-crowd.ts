// Living platform commuters for Detailed-look station halls driven by the simulation clock so
// platforms show realistic passengers waiting and walking without overlapping tracks, stairs or railings.
import { renderLook } from "../../../core/index.ts";
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { parisBirHakeimFrameForTest } from "../three/station-place-paris.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Verified deterministic adult commuter IDs wearing dark/muted everyday clothes.
const PARIS_COMMUTER_SEEDS = [
  172, 18, 40, 144, 199, 353, 387, 404, 408, 492, 507, 522, 574, 586,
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

// Paris Bir-Hakeim platform commuters positioned strictly clear of tracks (|t| >= 4.25),
// cut-in stairwells (side +1: s in [3.5, 11.5], t >= 5.55; side -1: s in [-11.5, -3.5], t <= -5.55),
// benches, and platform end railings.
const PARIS_BIR_HAKEIM_SPOTS: readonly PlatformSpot[] = [
  // Right platform (+t): walkers and waiting commuters strictly clear of stair well [3.5..11.5, t>=5.55]
  { s: -15.6, t: 5.55, ds: -0.99, dt: -0.08, moving: true, span: 3.5, activity: "browsing" },
  { s: -6.5, t: 4.55, ds: -0.98, dt: -0.15, moving: true, span: 4.5, activity: "browsing" },
  { s: -2.2, t: 4.85, ds: -0.95, dt: 0.20, moving: true, span: 3.6, activity: "browsing" },
  { s: 7.5, t: 4.45, ds: -0.92, dt: -0.15, moving: true, span: 4.2, activity: "checking" },
  { s: 14.5, t: 5.20, ds: -0.40, dt: -0.92, activity: "checking" },
  { s: 21.5, t: 4.75, ds: -0.88, dt: 0.35, moving: true, span: 4.2, activity: "browsing" },
  // Left platform (-t): commuters standing and strolling strictly clear of stair well [-11.5..-3.5, t<=-5.55]
  { s: -15.2, t: -5.15, ds: 0.32, dt: 0.94, activity: "checking" },
  { s: -13.6, t: -4.85, ds: -0.55, dt: 0.84, activity: "talking" },
  { s: -7.5, t: -4.45, ds: 0.25, dt: 0.97, activity: "checking" },
  { s: -2.0, t: -4.90, ds: -0.45, dt: 0.89, activity: "listening" },
  { s: 2.2, t: -5.30, ds: 0.65, dt: 0.76, activity: "talking" },
  { s: 9.2, t: -4.75, ds: 0.15, dt: 0.98, activity: "checking" },
  { s: 14.5, t: -5.20, ds: 0.85, dt: 0.42, moving: true, span: 4.2, activity: "browsing" },
  { s: 21.0, t: -5.00, ds: -0.20, dt: 0.98, activity: "checking" },
];

interface PlaceCrowdFrame {
  readonly cx: number; readonly cz: number;
  readonly ux: number; readonly uz: number;
  readonly vx: number; readonly vz: number;
  readonly platY: number;
}

function buildPlatformCrowd(
  f: PlaceCrowdFrame,
  prefix: string,
  seeds: readonly number[],
  spots: readonly PlatformSpot[],
  timeSec: number,
  scale: number,
): StreetPose[] {
  const out: StreetPose[] = [];
  for (let i = 0; i < spots.length; i++) {
    const spot = spots[i]!;
    const seed = seeds[i % seeds.length] ?? 22;
    let s = spot.s;
    let ds = spot.ds, dt = spot.dt;
    let stride = 0;
    const moving = Boolean(spot.moving);
    if (moving) {
      const span = spot.span ?? 4.2;
      const cycle = Math.max(4, (span * 2) / 1.05);
      const raw = ((timeSec + i * 2.7) % cycle) / cycle;
      const forward = raw < 0.5;
      const frac = forward ? raw * 2 : (1 - raw) * 2;
      const offset = (frac - 0.5) * span;
      s = spot.s + offset * (spot.ds >= 0 ? 1 : -1);
      if (!forward) { ds = -ds; dt = -dt; }
      stride = (timeSec * 1.05 + i * 1.3) / CITY_UNIT;
    }
    const su = s / CITY_UNIT, tu = spot.t / CITY_UNIT;
    const x = f.cx + f.ux * su + f.vx * tu;
    const z = f.cz + f.uz * su + f.vz * tu;
    const dx = f.ux * ds + f.vx * dt;
    const dz = f.uz * ds + f.vz * dt;
    const heading = Math.atan2(dz, dx);
    const phase = moving ? walkPhaseFromDistance(stride, scale) : 0;
    out.push({
      id: `${prefix}.commuter.${seed}`,
      mode: "walk",
      surface: "platform",
      at: [x, f.platY, z],
      heading,
      scale,
      moving,
      stride,
      stage: moving ? "walking" : "waiting",
      activity: spot.activity,
      ...(moving ? { step: Math.sin(phase), passing: Math.cos(phase) } : {}),
    });
  }
  return out;
}

/** Returns live commuter poses on Detailed-look station hall platforms for the active city. */
export function stationPlaceCrowdPoses(
  city: string | undefined,
  map: CityMap | undefined,
  renderTick: number,
  tickSeconds: number,
  scale: number,
): StreetPose[] {
  if (!map || renderLook() !== "detailed") return [];
  const timeSec = renderTick * Math.max(0.1, tickSeconds);
  if (city === "paris") {
    const f = parisBirHakeimFrameForTest(map);
    return f ? buildPlatformCrowd(f, "hub-bir-hakeim", PARIS_COMMUTER_SEEDS, PARIS_BIR_HAKEIM_SPOTS, timeSec, scale) : [];
  }
  return [];
}
