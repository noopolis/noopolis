// Living platform commuters for Part 4 stations driven by the simulation clock so platforms show
// realistic passengers waiting and walking without overlapping tracks or railings.
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { parisBirHakeimFrameForTest } from "../three/station-place-paris.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Verified deterministic adult commuter IDs (via personOf) wearing dark/muted everyday Parisian clothes
// (charcoal, navy, black, grey, denim, muted beige/off-white; zero bright orange, purple, caps or dresses).
const COMMUTER_SEEDS = [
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

// Paris Bir-Hakeim platform commuters positioned to match real daytime platform use:
// commuters walking along the right platform and waiting clusters along the left platform railing.
const PARIS_BIR_HAKEIM_SPOTS: readonly PlatformSpot[] = [
  // Right platform (+t, camera side): walkers strolling along the platform
  { s: -15.6, t: 5.85, ds: -0.99, dt: -0.08, moving: true, span: 3.5, activity: "browsing" },
  { s: -6.5, t: 4.55, ds: -0.98, dt: -0.15, moving: true, span: 4.5, activity: "browsing" },
  { s: -3.2, t: 5.30, ds: -0.95, dt: 0.20, moving: true, span: 4.5, activity: "browsing" },
  { s: 4.5, t: 4.80, ds: -0.92, dt: -0.35, moving: true, span: 4.5, activity: "checking" },
  { s: 12.2, t: 5.45, ds: -0.40, dt: -0.92, activity: "checking" },
  { s: 18.5, t: 4.75, ds: -0.88, dt: 0.45, moving: true, span: 4.5, activity: "browsing" },
  // Left platform (-t, opposite side): commuters standing near posters, railing & benches
  { s: -11.8, t: -5.65, ds: 0.32, dt: 0.94, activity: "checking" },
  { s: -10.5, t: -5.30, ds: -0.55, dt: 0.84, activity: "talking" },
  { s: -5.2, t: -4.85, ds: 0.25, dt: 0.97, activity: "checking" },
  { s: -3.8, t: -5.15, ds: -0.45, dt: 0.89, activity: "listening" },
  { s: 1.4, t: -5.45, ds: 0.65, dt: 0.76, activity: "talking" },
  { s: 9.2, t: -4.75, ds: 0.15, dt: 0.98, activity: "checking" },
  { s: 14.5, t: -5.20, ds: 0.85, dt: 0.52, moving: true, span: 4.5, activity: "browsing" },
  { s: 21.0, t: -5.00, ds: -0.20, dt: 0.98, activity: "checking" },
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
    const seed = COMMUTER_SEEDS[i % COMMUTER_SEEDS.length] ?? 22;
    let s = spot.s;
    let ds = spot.ds, dt = spot.dt;
    let stride = 0;
    const moving = Boolean(spot.moving);
    if (moving) {
      const span = spot.span ?? 4.5;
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
      id: `hub-bir-hakeim.commuter.${seed}`,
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
