// Living platform commuters for Detailed-look station halls driven by the simulation clock so
// platforms show realistic passengers waiting and walking without overlapping tracks or railings.
import { renderLook } from "../../../core/index.ts";
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { amsterdamCentraalFrameForTest } from "../three/station-place-amsterdam.ts";
import { parisBirHakeimFrameForTest } from "../three/station-place-paris.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Verified deterministic adult commuter IDs (via personOf) wearing dark/muted everyday clothes
// (charcoal, navy, black, grey, denim, muted beige/off-white; zero bright orange, purple, caps or dresses).
const PARIS_COMMUTER_SEEDS = [
  172, 18, 40, 144, 199, 353, 387, 404, 408, 492, 507, 522, 574, 586,
] as const;
const AMSTERDAM_COMMUTER_SEEDS = [
  322, 459, 533, 585, 730, 1299, 1394, 1459, 1654, 1692,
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

// Amsterdam Centraal Noordkap Spoor 15b platform commuters standing and strolling clear of the edge and train.
const AMSTERDAM_CENTRAAL_SPOTS: readonly PlatformSpot[] = [
  { s: -6.8, t: -3.60, ds: 0.45, dt: 0.89, activity: "talking" },
  { s: -5.4, t: -3.30, ds: -0.35, dt: 0.94, activity: "listening" },
  { s: -2.6, t: -2.85, ds: 0.25, dt: 0.97, activity: "checking" },
  { s: 0.8, t: -3.25, ds: 0.96, dt: 0.24, moving: true, span: 3.4, activity: "browsing" },
  { s: 4.5, t: -2.75, ds: 0.18, dt: 0.98, activity: "checking" },
  { s: 8.2, t: -3.35, ds: -0.94, dt: 0.30, moving: true, span: 3.8, activity: "browsing" },
  { s: 12.0, t: -2.95, ds: 0.30, dt: 0.95, activity: "talking" },
  { s: 16.5, t: -3.45, ds: 0.88, dt: 0.45, moving: true, span: 4.0, activity: "browsing" },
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
  if (city === "amsterdam") {
    const f = amsterdamCentraalFrameForTest(map);
    return f ? buildPlatformCrowd(f, "hub-amsterdam-centraal", AMSTERDAM_COMMUTER_SEEDS, AMSTERDAM_CENTRAAL_SPOTS, timeSec, scale) : [];
  }
  return [];
}
