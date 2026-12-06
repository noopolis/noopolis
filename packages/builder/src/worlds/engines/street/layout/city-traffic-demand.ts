// Lowers road-traffic demand onto a real city Simfile: planner-driven resident drivers, split commuter
// crowd drivers (park + walk via switch_to), morning delivery vans, and rank-based taxis.
import type { SimCohort } from "@noopolis/model";
import type { CityTrafficProfile } from "./city-traffic-config.ts";

export interface DemandWorld {
  actors?: Record<string, Record<string, unknown>>;
  cohorts?: Record<string, SimCohort>;
  places?: Record<string, Record<string, unknown>>;
  presence?: Record<string, string>;
  navigation?: {
    nodes?: number[][];
    foot_starts?: Record<string, number>;
    foot_places?: Record<string, Record<string, number>>;
  };
}

const formatClock = (minutes: number): string => {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(wrapped / 60)).padStart(2, "0") + ":" + String(wrapped % 60).padStart(2, "0");
};

const shiftRange = (fromMin: number, toMin: number, startMinute: number): { uniform: [string, string] } => {
  const a = ((fromMin - startMinute) % 1440 + 1440) % 1440;
  const b = ((toMin - startMinute) % 1440 + 1440) % 1440;
  return a < b ? { uniform: [formatClock(a), formatClock(b)] } : { uniform: ["00:05", formatClock(Math.max(15, b))] };
};

function observedCommercialPlaces(world: DemandWorld): string[] {
  const places = world.places ?? {};
  const homes = new Set(Object.values(world.presence ?? {}));
  const goalTargets = new Set<string>();
  for (const actor of Object.values(world.actors ?? {})) {
    if (!Array.isArray(actor.goals)) continue;
    for (const g of actor.goals as { at?: string }[]) {
      if (typeof g.at === "string" && typeof places[g.at]?.at === "number" && !homes.has(g.at)) {
        goalTargets.add(g.at);
      }
    }
  }
  const commercial = [...goalTargets].filter((id) => !id.startsWith("park-") && !id.startsWith("depot-") && !id.startsWith("taxi-rank-"));
  if (commercial.length >= 4) return commercial.sort().slice(0, 14);
  const fallback = Object.entries(places)
    .filter(([id, p]) => typeof p.at === "number" && !id.startsWith("park-") && !id.startsWith("depot-") && !id.startsWith("taxi-rank-"))
    .map(([id]) => id)
    .sort();
  return [...new Set([...commercial, ...fallback])].slice(0, 14);
}

export interface TrafficDemandInput {
  readonly cityId: string;
  readonly profile: CityTrafficProfile;
  readonly world: DemandWorld;
  readonly startMinute: number;
  readonly parkingIds: readonly string[];
  readonly depotIds: readonly string[];
  readonly rankIds: readonly string[];
  readonly ensureHomeCurb: (placeId: string) => boolean;
}

/** Installs driving residents, driving crowd cohorts, delivery vans, and taxis onto `world`. */
export function installTrafficDemand(input: TrafficDemandInput): void {
  const { cityId, profile, world, startMinute, parkingIds, depotIds, rankIds, ensureHomeCurb } = input;
  const nav = world.navigation;
  if (!nav?.nodes) return;
  world.actors ??= {};
  world.cohorts ??= {};
  world.places ??= {};

  // Every existing named actor without a profile inherits `walk` so walkway classes remain traversable.
  for (const actorId of Object.keys(world.presence ?? {})) {
    const existing = world.actors[actorId];
    if (!existing) {
      world.actors[actorId] = { profile: "walk" };
    } else if (!existing.profile && !existing.access) {
      existing.profile = "walk";
    }
  }

  // 1. Select a research-calibrated share of goal-based named residents to drive by planner choice.
  const goalActors = Object.entries(world.actors)
    .filter(([, a]) => Array.isArray(a.goals) && a.goals.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  if (goalActors.length > 0 && profile.carShare > 0) {
    const candidates: { id: string; home: string; maxDist: number }[] = [];
    for (const [id, actor] of goalActors) {
      const home = world.presence?.[id];
      const homeNode = home ? world.places[home]?.at : undefined;
      if (!home || typeof homeNode !== "number") continue;
      const hp = nav.nodes[homeNode];
      if (!hp) continue;
      let maxDist = 0;
      for (const g of actor.goals as { at?: string }[]) {
        const destNode = g.at ? world.places[g.at]?.at : undefined;
        const dp = typeof destNode === "number" ? nav.nodes[destNode] : undefined;
        if (dp) maxDist = Math.max(maxDist, Math.hypot(dp[0]! - hp[0]!, dp[2]! - hp[2]!));
      }
      if (maxDist >= profile.minDriveDistanceUnits * 0.6) candidates.push({ id, home, maxDist });
    }
    candidates.sort((a, b) => b.maxDist - a.maxDist || a.id.localeCompare(b.id));
    const driverTarget = Math.max(2, Math.min(candidates.length, Math.round(goalActors.length * profile.carShare)));
    for (const cand of candidates.slice(0, driverTarget)) {
      if (!ensureHomeCurb(cand.home)) continue;
      const actor = world.actors[cand.id]!;
      actor.access = "driver-planner";
      actor.policy = "driver-policy";
      delete actor.walk_speed;
      delete actor.profile;
      if (nav.foot_places?.[cand.id]) delete nav.foot_places[cand.id]![cand.home];
      if (nav.foot_starts && cand.id in nav.foot_starts) delete nav.foot_starts[cand.id];
    }
  }

  // 2. Split commuter crowd cohorts into car drivers (park + walk via switch_to),
  //    or add a compact commuter driver cohort for cities without population presets yet.
  const commercial = observedCommercialPlaces(world);
  const existingCohorts = Object.entries(world.cohorts).sort(([a], [b]) => a.localeCompare(b));
  let splitDrivers = 0;
  if (existingCohorts.length > 0 && profile.carShare > 0) {
    for (const [cohortId, cohort] of existingCohorts) {
      if (splitDrivers >= 2) break;
      const count = cohort.count ?? 0;
      const startKey = cohort.start;
      if (count < 12 || !startKey || !cohort.anchors?.[startKey] || !cohort.goals?.length) continue;
      const driverCount = Math.max(4, Math.round(count * profile.carShare));
      if (driverCount >= count) continue;
      const startRaw = cohort.anchors[startKey]!;
      const startPlaces = Array.isArray(startRaw) ? startRaw : Object.keys(startRaw);
      const curbHomes = startPlaces.filter((pid) => ensureHomeCurb(pid));
      if (!curbHomes.length) continue;
      cohort.count = count - driverCount;
      const driverCohort: SimCohort = {
        ...structuredClone(cohort),
        count: driverCount,
        seed: `${cohort.seed ?? cohortId}-car`,
        access: "driver-planner",
        policy: "driver-policy",
        anchors: { ...structuredClone(cohort.anchors), [startKey]: curbHomes },
      };
      if (driverCohort.params && typeof driverCohort.params === "object") {
        delete driverCohort.params.walk_speed;
      }
      world.cohorts[`${cohortId}-drivers`] = driverCohort;
      splitDrivers++;
    }
  } else if (profile.carShare > 0) {
    const allPlaces = Object.entries(world.places)
      .filter(([id, p]) => !id.startsWith("park-") && !id.startsWith("depot-") && !id.startsWith("taxi-rank-") && typeof p.at === "number");
    const presenceHomes = [...new Set(Object.values(world.presence ?? {}))].filter((id) => typeof world.places?.[id]?.at === "number");
    const homePool = presenceHomes.length >= 4 ? presenceHomes : allPlaces.filter(([, p]) => String(p.kind ?? "") !== "square").map(([id]) => id);
    const homeIds = homePool.slice(0, 12).filter(ensureHomeCurb);
    const destIds = commercial.filter((id) => !homeIds.includes(id));
    const fallbackDest = destIds.length ? destIds : allPlaces.slice(-6).map(([id]) => id);
    const count = Math.max(6, Math.min(24, Math.round(140 * profile.carShare)));
    if (homeIds.length && fallbackDest.length) {
      world.cohorts["city-drivers"] = {
        count,
        seed: `${cityId}-drivers`,
        policy: "driver-policy",
        access: "driver-planner",
        start: "home",
        anchors: { home: homeIds, dest: fallbackDest },
        goals: [
          { at: "dest", not_before: shiftRange(405, 455, startMinute), by: shiftRange(460, 515, startMinute), stay: { uniform: ["3h", "5h"] }, late: "30m", give_up: "2h" },
          { at: "home", not_before: shiftRange(960, 1050, startMinute), by: shiftRange(1060, 1140, startMinute), late: "30m", give_up: "2h" },
        ],
      };
    }
  }

  // 3. Delivery vans on morning commercial rounds (park at loading/parking bays, deliver on foot, reclaim van).
  if (depotIds.length && parkingIds.length && profile.vanCount > 0) {
    const stops = commercial.length ? commercial : [...parkingIds];
    world.cohorts["delivery-vans"] = {
      count: profile.vanCount,
      seed: `${cityId}-vans`,
      policy: "van-policy",
      access: "van-planner",
      start: "depot",
      anchors: { depot: [...depotIds], stop1: stops, stop2: stops, stop3: stops },
      goals: [
        { at: "stop1", not_before: shiftRange(370, 405, startMinute), by: shiftRange(410, 445, startMinute), stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "stop2", not_before: shiftRange(420, 465, startMinute), by: shiftRange(470, 510, startMinute), stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "stop3", not_before: shiftRange(495, 545, startMinute), by: shiftRange(550, 600, startMinute), stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "depot", not_before: shiftRange(580, 630, startMinute), by: shiftRange(650, 700, startMinute), late: "30m", give_up: "2h" },
      ],
    };
  }

  // 4. Taxis starting at ranks and circulating to venues/drop-off zones and back to ranks.
  if (rankIds.length && profile.taxiCount > 0) {
    const fareTargets = commercial.length ? [...new Set([...commercial.slice(0, 10), ...rankIds])] : [...new Set([...rankIds, ...parkingIds])];
    world.cohorts["city-taxis"] = {
      count: profile.taxiCount,
      seed: `${cityId}-taxis`,
      policy: "taxi-policy",
      access: "taxi-planner",
      start: "rank",
      anchors: { rank: [...rankIds], fare1: fareTargets, fare2: fareTargets, fare3: fareTargets },
      goals: [
        { at: "fare1", not_before: shiftRange(395, 440, startMinute), by: shiftRange(445, 490, startMinute), stay: { uniform: ["3m", "7m"] }, late: "25m", give_up: "2h" },
        { at: "fare2", not_before: shiftRange(465, 525, startMinute), by: shiftRange(530, 585, startMinute), stay: { uniform: ["5m", "10m"] }, late: "25m", give_up: "2h" },
        { at: "fare3", not_before: shiftRange(960, 1050, startMinute), by: shiftRange(1055, 1140, startMinute), stay: { uniform: ["5m", "12m"] }, late: "25m", give_up: "2h" },
        { at: "rank", not_before: shiftRange(1120, 1180, startMinute), by: shiftRange(1190, 1260, startMinute), late: "30m", give_up: "2h" },
      ],
    };
  }
}
