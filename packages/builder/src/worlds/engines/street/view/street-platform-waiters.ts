// Living platform waiting crowd driven by the simulation's real station hub demand
// and live train arrivals: small talking/listening groups, bench sitters, phone and
// departure-board watchers, and edge boarders who step up as trains arrive while
// flanking open doors so alighting passengers exit first. Deterministic on replay.
import type { StationWindow } from "./street-station-window.ts";
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { liveNoise } from "../../../core/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { BIR_HAKEIM_PLAN } from "../layout/paris-bir-hakeim-plan.ts";
import { worldToBirHakeimLocal } from "../layout/paris-bir-hakeim-track.ts";
import {
  computePlatformDepartures,
  type LiveTransitVehicle, type PlatformDepartureSpec, type ServiceCircuit,
} from "../layout/station-departures.ts";
import { isFriedrichstrasse, stationPoint, stationYaw } from "../three/berlin-friedrichstrasse.ts";
import { berlinPlatformObstacles, PLATFORM_BENCH_SPOTS, type PlatformObstacle } from "../three/berlin-platform-furniture.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { birHakeimHall, type BirHakeimFrame } from "../three/station-place-paris.ts";
import { stationPlaceCrowdPoses } from "./station-place-crowd.ts";

const SBAHN_SERVICES = ["line-s3", "line-s5", "line-s7", "line-s9"] as const;
const TRACK6_SPEC: PlatformDepartureSpec = {
  stationId: "berlin-friedrichstrasse", platformLabel: "Gl. 6", stopIds: ["friedrichstrasse-r"], services: SBAHN_SERVICES,
};
const TRACK5_SPEC: PlatformDepartureSpec = {
  stationId: "berlin-friedrichstrasse", platformLabel: "Gl. 5", stopIds: ["friedrichstrasse"], services: SBAHN_SERVICES,
};

interface WaitSpot {
  readonly id: string;
  readonly u: number;
  readonly v: number;
  readonly heading: number;
  readonly kind: "bench" | "group" | "phone" | "board" | "edge";
  readonly track?: 5 | 6 | undefined;
  readonly groupIndex?: number | undefined;
  readonly memberIndex?: number | undefined;
  readonly edgeOffsetU?: number | undefined;
}

const smooth01 = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

// World heading from a station-frame direction (du, dv): +u is east along tracks, +v is south toward Track 5.
function stationHeading(du: number, dv: number): number {
  const c = Math.cos(stationYaw), s = Math.sin(stationYaw);
  return Math.atan2(s * du + c * dv, c * du - s * dv);
}

// Deterministic adult Berlin commuter IDs whose look traits give muted real-world
// clothing across shirt, trousers and coat/jacket (charcoal, navy, olive, beige, off-white, denim) with no caps.
const MUTED_COMMUTER_SEEDS = [
  22, 24, 58, 59, 61, 69, 96, 103, 127, 146, 155, 158, 173, 175, 189, 202, 206, 208, 216, 221,
  230, 243, 248, 251, 255, 270, 272, 276, 297, 301, 313, 328, 335, 342, 346, 354, 368, 372, 388, 391,
  392, 393, 395, 406, 431, 433, 453, 454, 464, 470, 478, 484, 487, 491, 501, 508, 513, 534, 538, 549,
] as const;

function buildFriedrichstrasseSpots(): WaitSpot[] {
  const spots: WaitSpot[] = [];
  let idx = 0;
  const push = (s: Omit<WaitSpot, "id">) => {
    const seed = MUTED_COMMUTER_SEEDS[idx % MUTED_COMMUTER_SEEDS.length] ?? idx;
    spots.push({ ...s, id: `hub-friedrichstrasse.commuter.${seed}` });
    idx++;
  };

  // 1. Bench sitters seated cleanly on the steel wire-mesh platform benches facing Track 6 (-v) with phones.
  const northHeading = stationHeading(0, -1);
  for (const [bu, bv] of PLATFORM_BENCH_SPOTS) {
    for (const du of [-0.55, 0.55]) {
      push({ u: bu + du, v: bv - 0.06, heading: northHeading, kind: "bench" });
    }
  }

  // 2. Small conversation groups (2-3 commuters facing one another across the platform).
  const groups: readonly (readonly [number, number, number])[] = [
    [-35.5, 4.1, 3], [-12.8, 4.4, 2], [-7.2, 8.9, 3], [-4.8, 4.6, 2], [22.2, 4.2, 3], [45.5, 4.5, 2],
  ];
  groups.forEach(([cu, cv, count], gi) => {
    const r = count === 2 ? 0.58 : 0.72;
    for (let mi = 0; mi < count; mi++) {
      const a = (mi / count) * Math.PI * 2 + 0.45 * gi;
      const du = Math.cos(a) * r, dv = Math.sin(a) * r;
      push({
        u: cu + du, v: cv + dv,
        heading: stationHeading(-du, -dv),
        kind: "group", groupIndex: gi, memberIndex: mi,
      });
    }
  });

  // 3. Commuters looking at phones / checking timetables near vitrines, columns and stairs.
  const phones: readonly (readonly [number, number, number, number])[] = [
    [-33.5, 5.3, 0, 1], [-14.2, 4.8, 1, -0.3], [-4.5, 8.4, -0.4, 1],
    [13.5, 2.8, -0.6, -0.8], [21.2, 9.4, 0.4, 0.9], [32.2, 5.4, 0, 1], [38.2, 4.4, -1, 0.2], [44.2, 7.6, -0.8, 0.4],
  ];
  for (const [u, v, du, dv] of phones) {
    push({ u, v, heading: stationHeading(du, dv), kind: "phone" });
  }

  // 4. Departure board watchers facing the live Track 5/6 suspended displays at u = -12 and u = +37.
  const watchers: readonly (readonly [number, number, number])[] = [
    [-5.8, 5.4, -12], [-3.2, 7.6, -12], [-18.5, 4.1, -12], [2.4, 7.8, -12],
    [30.5, 5.2, 37], [43.2, 5.1, 37], [44.8, 8.2, 37],
  ];
  for (const [u, v, targetU] of watchers) {
    push({ u, v, heading: stationHeading(targetU - u, 6.75 - v), kind: "board" });
  }

  // 5. Track-side boarders who wait back, walk toward the white safety edge as their train
  // approaches, and stand flanking the open doorway so alighting riders exit first.
  const track6EdgeUs = [-38.5, -31.5, -24.0, -18.5, -10.5, -5.0, 1.8, 11.2, 18.0, 26.0, 34.0, 42.0];
  for (let i = 0; i < track6EdgeUs.length; i++) {
    const u = track6EdgeUs[i]!;
    push({
      u, v: 2.95 + (i % 3) * 0.22, heading: northHeading, kind: "edge", track: 6,
      edgeOffsetU: (i % 2 === 0 ? -1 : 1) * 1.15,
    });
  }
  const southHeading = stationHeading(0, 1);
  const track5EdgeUs = [-33.0, -22.5, -9.5, 6.5, 16.5, 29.0, 39.5];
  for (let i = 0; i < track5EdgeUs.length; i++) {
    const u = track5EdgeUs[i]!;
    push({
      u, v: 9.65 - (i % 3) * 0.22, heading: southHeading, kind: "edge", track: 5,
      edgeOffsetU: (i % 2 === 0 ? -1 : 1) * 1.15,
    });
  }
  return spots;
}

let cachedSpots: WaitSpot[] | undefined;

function hitsObstacle(u: number, v: number, obstacles: readonly PlatformObstacle[], allowBench: boolean, pad = 0.38): boolean {
  for (const o of obstacles) {
    if (allowBench && o.kind === "bench") continue;
    if (u >= o.uMin - pad && u <= o.uMax + pad && v >= o.vMin - pad && v <= o.vMax + pad) return true;
  }
  return false;
}

function onSolidDeck(cover: MapCover, x: number, z: number): boolean {
  const [outer, ...holes] = cover.rings;
  if (!outer || !pointInRing([x, z], outer)) return false;
  return !holes.some((hole) => pointInRing([x, z], hole));
}

// Metres above or below a platform within which someone stands on it: the street under the hall lies 6.7 m down.
const PLATFORM_LEVEL_M = 1;

// Whether a walker stands on a platform inside an authored hall, where its own commuters stand instead. Riders who step
// through a carriage door keep their way, and so does everyone in the street under and beside the hall.
function standsInHall(hall: BirHakeimFrame, walker: StreetPose): boolean {
  if (!walker.at || walker["platformFlow"]) return false;
  const [x = 0, y = 0, z = 0] = walker.at;
  if (Math.abs(y - hall.platY) * CITY_UNIT > PLATFORM_LEVEL_M) return false;
  const [s, t] = worldToBirHakeimLocal(hall, x, z);
  return Math.abs(s) <= hall.halfLenM && Math.abs(t) <= BIR_HAKEIM_PLAN.wall;
}

/** Merges the walkers with those waiting at a station, whose own commuters take the place of walkers on the platforms of an authored hall. */
export function mergeStationPlatformWalkers(
  cityId: string | undefined,
  map: CityMap | undefined,
  crowdAt: Readonly<Record<string, number>> | undefined,
  services: Readonly<Record<string, ServiceCircuit>> | undefined,
  vehicles: readonly LiveTransitVehicle[],
  existingWalkers: readonly StreetPose[],
  renderTick: number,
  tickSeconds: number,
  scale: number,
  hallOpen = true,
  near?: StationWindow,
): StreetPose[] {
  const hall = birHakeimHall(map);
  const clean = hall ? existingWalkers.filter((w) => !standsInHall(hall, w)) : existingWalkers;
  const waiters = hall && !hallOpen ? [] : stationPlatformWaiters(cityId, map, crowdAt, services, vehicles, clean, renderTick, tickSeconds, scale, near);
  return waiters.length ? [...clean, ...waiters] : [...clean];
}

/**
 * Generates animated, replay-deterministic platform commuters from the simulation's
 * real station hub crowd count (`crowdAt["hub-friedrichstrasse"]`) and live train ETAs.
 */
export function stationPlatformWaiters(
  cityId: string | undefined,
  map: CityMap | undefined,
  crowdAt: Readonly<Record<string, number>> | undefined,
  services: Readonly<Record<string, ServiceCircuit>> | undefined,
  vehicles: readonly LiveTransitVehicle[],
  existingWalkers: readonly StreetPose[],
  renderTick: number,
  tickSeconds: number,
  scale: number,
  near?: StationWindow,
): StreetPose[] {
  if (!map) return [];
  if (cityId !== "berlin") return stationPlaceCrowdPoses(map, renderTick, tickSeconds, scale);
  if (!crowdAt) return [];
  const hubCount = crowdAt["hub-friedrichstrasse"] ?? 0;
  if (hubCount <= 0) return [];
  const cover = map.cover.find((c) => isFriedrichstrasse(map.city, c));
  if (!cover || (near && !near(...cover.box))) return [];

  // Scale visible commuters naturally from 22 (quiet) up to 52 (rush hour) using real hub demand.
  const targetCount = Math.min(52, Math.max(22, Math.round(20 + Math.sqrt(hubCount) * 1.35)));
  const spots = (cachedSpots ??= buildFriedrichstrasseSpots());
  const obstacles = berlinPlatformObstacles(cover);
  const platY = VIADUCT_TRACK_Y + PLATFORM_OVER_TRACK;
  const clockSec = renderTick * Math.max(1, tickSeconds);

  const track6Eta = computePlatformDepartures(TRACK6_SPEC, services, vehicles, renderTick, tickSeconds, 1)[0];
  const track5Eta = computePlatformDepartures(TRACK5_SPEC, services, vehicles, renderTick, tickSeconds, 1)[0];

  const occupied: readonly (readonly [number, number])[] = existingWalkers
    .filter((w) => !w.offstage && !w.inside && w.at && w.at.length >= 3 && Math.abs(w.at[1]! - platY) < 0.8)
    .map((w) => [w.at![0]!, w.at![2]!] as const);
  const clearDist = 1.15 / CITY_UNIT;

  const out: StreetPose[] = [];
  for (let i = 0; i < spots.length && out.length < targetCount; i++) {
    const spot = spots[i]!;
    let u = spot.u;
    let v = spot.v;
    let heading = spot.heading;
    let moving = false;
    let stride = 0;
    let posture: string | undefined;
    let activity = "browsing";

    const seed = liveNoise(spot.id, "waiter");
    if (spot.kind === "bench") {
      posture = "seated";
      activity = "browsing";
    } else if (spot.kind === "group") {
      const turnPhase = Math.floor(clockSec / 10 + (spot.groupIndex ?? 0));
      const speaker = turnPhase % 3 === (spot.memberIndex ?? 0) % 3;
      activity = speaker ? "talking" : "listening";
      heading += 0.12 * Math.sin(clockSec * 0.25 + seed * 6.28);
    } else if (spot.kind === "phone") {
      activity = "checking";
      heading += 0.08 * Math.sin(clockSec * 0.18 + seed * 6.28);
    } else if (spot.kind === "board") {
      activity = "browsing";
      heading += 0.18 * Math.sin(clockSec * 0.22 + seed * 6.28);
    } else if (spot.kind === "edge") {
      const eta = spot.track === 6 ? track6Eta : track5Eta;
      const secs = eta?.remainingSeconds ?? 180;
      const arriving = eta?.atPlatform || secs <= 45;
      if (arriving) {
        // Walk from waiting lane toward the white safety edge, then flank open doors to let alighting riders out first.
        const approach = eta?.atPlatform ? 1 : smooth01((45 - secs) / 34);
        const targetV = spot.track === 6 ? 1.92 + seed * 0.36 : 10.55 - seed * 0.36;
        const flankU = (spot.edgeOffsetU ?? 1) * (eta?.atPlatform ? 1.0 : approach * 0.85);
        const curV = spot.v + (targetV - spot.v) * approach;
        const curU = spot.u + flankU;
        const distMetres = Math.hypot(curU - spot.u, curV - spot.v);
        const walking = !eta?.atPlatform && approach > 0.04 && approach < 0.96;
        u = curU;
        v = curV;
        moving = walking;
        stride = walking ? distMetres / CITY_UNIT : 0;
        if (eta?.atPlatform) {
          // Angle slightly inward toward the open doorway while standing back clear of exiting commuters.
          const doorSide = Math.sign(spot.edgeOffsetU ?? 1);
          heading = stationHeading(-doorSide * 0.42, spot.track === 6 ? -0.9 : 0.9);
          activity = seed < 0.5 ? "browsing" : "checking";
        } else if (walking) {
          heading = stationHeading(curU - spot.u, curV - spot.v);
          activity = "browsing";
        } else {
          activity = seed < 0.45 ? "checking" : "browsing";
        }
      } else {
        activity = seed < 0.4 ? "checking" : "browsing";
        heading += 0.22 * Math.sin(clockSec * 0.2 + seed * 6.28);
      }
    }

    const [x, , z] = stationPoint(u, v, 0);
    if (!onSolidDeck(cover, x, z)) continue;
    if (hitsObstacle(u, v, obstacles, spot.kind === "bench")) continue;
    if (occupied.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < clearDist)) continue;
    const phase = moving ? walkPhaseFromDistance(stride, scale) : 0;
    out.push({
      id: spot.id,
      mode: "walk",
      surface: "platform",
      at: [x, platY, z],
      heading,
      scale,
      moving,
      stride,
      stage: moving ? "walking" : "waiting",
      activity,
      ...(posture ? { posture, rest: { kind: "transit" } } : {}),
      ...(moving ? { step: Math.sin(phase), passing: Math.cos(phase) } : {}),
    });
  }
  return out;
}
