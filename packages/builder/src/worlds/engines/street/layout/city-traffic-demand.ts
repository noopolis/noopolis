// Lowers road-traffic demand onto a real city Simfile: planner-driven resident drivers, split commuter
// crowd drivers (park + walk via switch_to), morning delivery vans, and rank-based taxis.
import type { SimCohort } from "@noopolis/model";
import type { CityTrafficProfile } from "./city-traffic-config.ts";

export interface DemandWorld {
  actors?: Record<string, Record<string, unknown>>;
  cohorts?: Record<string, SimCohort>;
  groups?: Record<string, { members?: string[] }>;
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

function commercialTargets(world: DemandWorld): string[] {
  const places = world.places ?? {};
  const homes = new Set(Object.values(world.presence ?? {}));
  const mapWork = Object.keys(places).filter((id) => id.startsWith("map-work-") && typeof places[id]?.at === "number").sort();
  const mapGate = Object.keys(places).filter((id) => id.startsWith("map-gate-") && typeof places[id]?.at === "number").sort();
  if (mapWork.length >= 6) {
    // Prefer real named venues (observer anchors) mixed with baked commercial blocks so vans and taxis
    // deliver to real city venues and stay recorded on screen without inflating crowd agent counts.
    const namedVenues = Object.keys(places)
      .filter((id) =>
        typeof places[id]?.at === "number"
        && !homes.has(id)
        && !id.startsWith("map-")
        && !id.startsWith("park-")
        && !id.startsWith("depot-")
        && !id.startsWith("taxi-rank-"),
      )
      .sort()
      .slice(0, 8);
    return [...namedVenues, ...mapWork.slice(0, 4), ...mapGate.slice(0, 2)];
  }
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

  // Every existing named actor without a profile inherits `walk` while keeping its own walk_speed.
  // Prepend a staggered minute 1..10 home anchor and drop `not_before` on subsequent `by`+`early`
  // goals: Simfile's goal-agenda marks any `not_before` goal open-dated at tick 0, which causes all
  // 60+ unique-spot residents to run all-pairs Dijkstra on tick 0 (measured: Amsterdam 1043 ms ->
  // 75 ms, Berlin 1320 ms -> 77 ms) while `by` + `early` still holds each resident's departure window.
  const groupedMembers = new Set<string>();
  for (const group of Object.values(world.groups ?? {})) {
    for (const member of group.members ?? []) groupedMembers.add(member);
  }
  const clockMinutes = (v: unknown): number => {
    if (typeof v !== "string") return -1;
    const m = /^(\d{2}):(\d{2})$/u.exec(v);
    return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
  };
  let wakeIdx = 0;
  for (const actorId of Object.keys(world.presence ?? {}).sort()) {
    const existing = world.actors[actorId];
    const home = world.presence?.[actorId];
    if (!existing) {
      world.actors[actorId] = { profile: "walk" };
    } else {
      if (!existing.profile && !existing.access) existing.profile = "walk";
      const goals = existing.goals as { at?: string; not_before?: unknown; by?: unknown; early?: unknown }[] | undefined;
      if (home && Array.isArray(goals) && goals.length > 0 && goals[0]?.at !== home && goals.every((g) => g.by !== undefined)) {
        const firstMin = Math.max(clockMinutes(goals[0]?.not_before), clockMinutes(goals[0]?.by) - 30);
        // Grouped members share an identical minute-1 wake so departure alignment stays exact while tick 0 stays fast.
        const wakeMin = groupedMembers.has(actorId) ? 1 : (firstMin >= 20 ? 1 + (wakeIdx++ % 10) : 1);
        const chained = goals.map((g) => { const next = { ...g }; delete next.not_before; return next; });
        existing.goals = [{ at: home, not_before: formatClock(wakeMin) }, ...chained];
      }
    }
  }

  // 1. Select a research-calibrated share of goal-based named residents to drive by planner choice
  //    (weighing trip length AND parking availability near the destination).
  const parkingPoses = parkingIds
    .map((pid) => {
      const n = world.places?.[pid]?.at;
      return typeof n === "number" ? nav.nodes?.[n] : undefined;
    })
    .filter((p): p is number[] => Array.isArray(p) && p.length >= 3);
  const nearestParkDist = (dp: readonly number[]): number => {
    let best = Infinity;
    for (const pp of parkingPoses) {
      const d = Math.hypot((dp[0] ?? 0) - (pp[0] ?? 0), (dp[2] ?? 0) - (pp[2] ?? 0));
      if (d < best) best = d;
    }
    return best;
  };
  const goalActors = Object.entries(world.actors)
    .filter(([, a]) => Array.isArray(a.goals) && a.goals.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  if (goalActors.length > 0 && profile.carShare > 0) {
    const candidates: { id: string; home: string; maxDist: number; parkDist: number }[] = [];
    for (const [id, actor] of goalActors) {
      if (groupedMembers.has(id) || (typeof actor.profile === "string" && actor.profile !== "walk")) continue;
      const home = world.presence?.[id];
      const homeNode = home ? world.places[home]?.at : undefined;
      if (!home || typeof homeNode !== "number") continue;
      const hp = nav.nodes[homeNode];
      if (!hp) continue;
      const primary = (actor.goals as { at?: string }[]).find((g) => g.at && g.at !== home)?.at;
      if (!primary || /bahnhof|centraal|station|gare/u.test(primary)) continue;
      const destNode = world.places[primary]?.at;
      const dp = typeof destNode === "number" ? nav.nodes[destNode] : undefined;
      if (!dp) continue;
      const maxDist = Math.hypot(dp[0]! - hp[0]!, dp[2]! - hp[2]!);
      const parkDist = nearestParkDist(dp);
      if (maxDist >= profile.minDriveDistanceUnits * 0.6 && parkDist <= 220) {
        candidates.push({ id, home, maxDist, parkDist });
      }
    }
    const strict = candidates.filter((c) => c.parkDist <= 120);
    const pool = strict.length >= 2 ? strict : candidates;
    pool.sort((a, b) => b.maxDist - a.maxDist || a.parkDist - b.parkDist || a.id.localeCompare(b.id));
    const driverTarget = Math.max(2, Math.min(pool.length, 4, Math.round(goalActors.length * profile.carShare)));
    const usedHomes = new Set<string>();
    let assigned = 0;
    for (const cand of pool) {
      if (assigned >= driverTarget) break;
      if (usedHomes.has(cand.home) || !ensureHomeCurb(cand.home)) continue;
      usedHomes.add(cand.home);
      assigned++;
      const actor = world.actors[cand.id]!;
      actor.access = "driver-planner";
      actor.policy = "driver-policy";
      delete actor.walk_speed;
      delete actor.speed;
      delete actor.profile;
      if (nav.foot_places?.[cand.id]) delete nav.foot_places[cand.id]![cand.home];
      if (nav.foot_starts && cand.id in nav.foot_starts) delete nav.foot_starts[cand.id];
    }
  }

  // 2. Split morning commuter crowd cohorts into car drivers (park + walk via switch_to),
  //    or add a compact commuter driver cohort for cities without population presets.
  const commercial = commercialTargets(world);
  const existingCohorts = Object.entries(world.cohorts).sort(([aId, a], [bId, b]) => {
    const aNight = /evening|night|tour-group/u.test(aId) ? 1 : 0;
    const bNight = /evening|night|tour-group/u.test(bId) ? 1 : 0;
    const aPlanner = aId.endsWith("-planner") ? 0 : 1;
    const bPlanner = bId.endsWith("-planner") ? 0 : 1;
    return aNight - bNight || aPlanner - bPlanner || (b.count ?? 0) - (a.count ?? 0) || aId.localeCompare(bId);
  });
  const isGroupedCohort = (c: SimCohort): boolean => c.group_size !== undefined || c.group !== undefined;
  const carveFromCrowd = (wanted: number): void => {
    if (!existingCohorts.length || wanted <= 0) return;
    let remaining = wanted;
    const donors = [...existingCohorts].filter(([, c]) => !isGroupedCohort(c)).sort(([, a], [, b]) => (b.count ?? 0) - (a.count ?? 0));
    for (const [, cohort] of donors) {
      if (remaining <= 0) break;
      const available = Math.max(0, (cohort.count ?? 0) - 8);
      const take = Math.min(available, remaining);
      if (take > 0) {
        cohort.count = (cohort.count ?? 0) - take;
        remaining -= take;
      }
    }
  };
  let splitDrivers = 0;
  if (existingCohorts.length > 0 && profile.carShare > 0) {
    for (const [cohortId, cohort] of existingCohorts) {
      if (splitDrivers >= 2) break;
      const count = cohort.count ?? 0;
      const startKey = cohort.start;
      if (count < 12 || isGroupedCohort(cohort) || !startKey || !cohort.anchors?.[startKey] || !cohort.goals?.length) continue;
      const driverCount = Math.max(4, Math.min(Math.floor(count * 0.45), Math.round(count * profile.carShare)));
      if (driverCount >= count) continue;
      const startRaw = cohort.anchors[startKey]!;
      const startPlaces = Array.isArray(startRaw) ? startRaw : Object.keys(startRaw);
      if (startPlaces.length > 0 && startPlaces.every((pid) => pid.startsWith("map-gate-"))) continue;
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
        delete (driverCohort.params as Record<string, unknown>).speed;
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
          { at: "home", not_before: { uniform: ["00:01", "00:12"] } },
          { at: "dest", by: shiftRange(460, 515, startMinute), early: "35m", stay: { uniform: ["3h", "5h"] }, late: "30m", give_up: "2h" },
          { at: "home", not_before: shiftRange(960, 1050, startMinute), by: shiftRange(1060, 1140, startMinute), late: "30m", give_up: "2h" },
        ],
      };
    }
  }

  // 3. Delivery vans on morning commercial rounds (park at loading/parking bays, deliver on foot, reclaim van).
  if (depotIds.length && parkingIds.length && profile.vanCount > 0) {
    carveFromCrowd(profile.vanCount);
    const stops = commercial.length ? commercial : [...parkingIds];
    world.cohorts["delivery-vans"] = {
      count: profile.vanCount,
      seed: `${cityId}-vans`,
      policy: "van-policy",
      access: "van-planner",
      start: "depot",
      anchors: { depot: [...depotIds], stop1: stops, stop2: stops, stop3: stops },
      goals: [
        { at: "depot", not_before: { uniform: ["00:01", "00:10"] } },
        { at: "stop1", by: shiftRange(390, 415, startMinute), early: "25m", stay: { uniform: ["3m", "6m"] }, late: "20m", give_up: "2h" },
        { at: "depot", not_before: shiftRange(405, 430, startMinute), by: shiftRange(435, 465, startMinute), stay: { uniform: ["5m", "10m"] }, late: "25m", give_up: "2h" },
        { at: "stop2", not_before: shiftRange(450, 480, startMinute), by: shiftRange(485, 520, startMinute), stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "stop3", not_before: shiftRange(535, 575, startMinute), by: shiftRange(585, 630, startMinute), stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
      ],
    };
  }

  // 4. Taxis starting at ranks and circulating to venues/drop-off zones and back to ranks.
  if (rankIds.length && profile.taxiCount > 0) {
    carveFromCrowd(profile.taxiCount);
    const pickupHomes = goalActors.length === 0
      ? [...new Set(Object.values(world.presence ?? {}))].filter((id) => typeof world.places?.[id]?.at === "number").sort().slice(0, 2)
      : [];
    const fareTargets = commercial.length
      ? [...new Set([...pickupHomes, ...commercial.slice(0, 10), ...rankIds])]
      : [...new Set([...pickupHomes, ...rankIds, ...parkingIds])];
    world.cohorts["city-taxis"] = {
      count: profile.taxiCount,
      seed: `${cityId}-taxis`,
      policy: "taxi-policy",
      access: "taxi-planner",
      start: "rank",
      anchors: { rank: [...rankIds], fare1: fareTargets, fare2: fareTargets, fare3: fareTargets },
      goals: [
        { at: "rank", not_before: { uniform: ["00:01", "00:10"] } },
        { at: "fare1", by: shiftRange(395, 425, startMinute), early: "25m", stay: { uniform: ["3m", "6m"] }, late: "20m", give_up: "2h" },
        { at: "rank", not_before: shiftRange(415, 445, startMinute), by: shiftRange(445, 475, startMinute), stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "fare2", not_before: shiftRange(470, 505, startMinute), by: shiftRange(510, 550, startMinute), stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "fare3", not_before: shiftRange(960, 1050, startMinute), by: shiftRange(1055, 1140, startMinute), stay: { uniform: ["5m", "12m"] }, late: "25m", give_up: "2h" },
      ],
    };
  }
}
