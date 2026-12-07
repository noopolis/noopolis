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
  if (mapWork.length >= 4) {
    // Mix a few named venues (observer anchors so real fleet park/reclaim events record naturally
    // without exceeding adaptive recorded-agent caps) with baked commercial destinations.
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
      .slice(0, 1);
    return [...namedVenues, ...mapWork.slice(0, 11), ...mapGate.slice(0, 2)];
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
  readonly ensureHomeCurb: (placeId: string, commit?: boolean, maxDist?: number) => boolean;
}

/** Installs driving residents, driving crowd cohorts, delivery vans, and taxis onto `world`. */
export function installTrafficDemand(input: TrafficDemandInput): void {
  const { cityId, profile, world, startMinute, parkingIds, depotIds, rankIds, ensureHomeCurb } = input;
  const nav = world.navigation;
  if (!nav?.nodes) return;
  world.actors ??= {};
  world.cohorts ??= {};
  world.places ??= {};

  // Every existing named actor without a profile inherits `walk` while keeping its own walk_speed
  // and all declared goal time gates (`not_before`, `by`, `early`, `late`) intact.
  const groupedMembers = new Set<string>();
  for (const group of Object.values(world.groups ?? {})) {
    for (const member of group.members ?? []) groupedMembers.add(member);
  }
  for (const actorId of Object.keys(world.presence ?? {}).sort()) {
    const existing = world.actors[actorId];
    if (!existing) {
      world.actors[actorId] = { profile: "walk" };
    } else if (!existing.profile && !existing.access) {
      existing.profile = "walk";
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
      if (nav.foot_places) delete nav.foot_places[cand.id];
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
    const donors = [...existingCohorts]
      .filter(([, c]) => !isGroupedCohort(c))
      .sort(([aId, a], [bId, b]) => (aId.endsWith("-planner") ? 1 : 0) - (bId.endsWith("-planner") ? 1 : 0) || (b.count ?? 0) - (a.count ?? 0));
    // Carve proportionally across all ungrouped cohorts (preserving planner bus riders on compact cities
    // like Florence while keeping Berlin's planner budget and recordedAgents balanced).
    const avail = donors.map(([, c]) => Math.max(0, (c.count ?? 0) - 24));
    const totalAvail = avail.reduce((sum, n) => sum + n, 0);
    if (totalAvail <= 0) return;
    let remaining = Math.min(wanted, totalAvail);
    for (let i = 0; i < donors.length && remaining > 0; i++) {
      const cap = avail[i]!;
      if (cap <= 0) continue;
      const share = Math.min(cap, remaining, Math.floor((wanted * cap) / totalAvail));
      if (share > 0) {
        donors[i]![1].count = (donors[i]![1].count ?? 0) - share;
        avail[i] = cap - share;
        remaining -= share;
      }
    }
    for (let i = 0; i < donors.length && remaining > 0; i++) {
      const take = Math.min(avail[i]!, remaining);
      if (take > 0) {
        donors[i]![1].count = (donors[i]![1].count ?? 0) - take;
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
      if (count < 16 || isGroupedCohort(cohort) || !startKey || !cohort.anchors?.[startKey] || !cohort.goals?.length) continue;
      const driverCount = Math.max(6, Math.min(Math.floor(count * 0.45), Math.round(count * profile.carShare)));
      if (driverCount >= count) continue;
      const startRaw = cohort.anchors[startKey]!;
      const startPlaces = Array.isArray(startRaw) ? startRaw : Object.keys(startRaw);
      const curbHomes = startPlaces.filter((pid) => ensureHomeCurb(pid));
      const driverStarts = curbHomes.length ? curbHomes : parkingIds;
      if (!driverStarts.length) continue;
      cohort.count = count - driverCount;
      const driverCohort: SimCohort = {
        ...structuredClone(cohort),
        count: driverCount,
        seed: `${cohort.seed ?? cohortId}-car`,
        access: "driver-planner",
        policy: "driver-policy",
        anchors: { ...structuredClone(cohort.anchors), [startKey]: [...driverStarts] },
      };
      // Stagger cloned commuter drivers off tick 0 so none plan before their start gate opens.
      if (Array.isArray(driverCohort.goals) && driverCohort.goals.length > 0) {
        const first = driverCohort.goals[0] as Record<string, unknown>;
        if (first.at === startKey) {
          first.not_before = { uniform: ["00:08", "00:26"] };
          for (let gi = 1; gi < driverCohort.goals.length; gi++) {
            const g = driverCohort.goals[gi] as Record<string, unknown>;
            if (g.at !== startKey) delete g.not_before;
          }
        }
      }
      if (driverCohort.params && typeof driverCohort.params === "object") {
        delete driverCohort.params.walk_speed;
        delete (driverCohort.params as Record<string, unknown>).speed;
      }
      world.cohorts[`${cohortId}-drivers`] = driverCohort;
      splitDrivers++;
    }
    const isNamedPlace = (id: string): boolean => !/^(map|hub|park|depot|taxi-rank)-/u.test(id) && typeof world.places?.[id]?.at === "number";
    const placePos = (id: string): number[] | undefined => { const n = world.places?.[id]?.at, p = typeof n === "number" ? nav.nodes?.[n] : undefined; return Array.isArray(p) && p.length >= 3 ? p : undefined; };
    const presenceHomes = new Set<string>(Object.values(world.presence ?? {})), actorPlaceSet = new Set<string>(presenceHomes);
    for (const a of Object.values(world.actors)) for (const g of (a.goals as { at?: string }[] | undefined) ?? []) if (g.at) actorPlaceSet.add(g.at);
    const nonStationNamed = (id: string): boolean => isNamedPlace(id) && !/bahnhof|centraal|station|gare/u.test(id);
    const clearPresenceOrigins = [...presenceHomes].filter(nonStationNamed).sort().filter((id) => ensureHomeCurb(id, false));
    const clearTight = clearPresenceOrigins.length ? clearPresenceOrigins : [...actorPlaceSet].filter(nonStationNamed).sort().filter((id) => ensureHomeCurb(id, false));
    // Morning rush cross-town car commuters carved from ungrouped crowd using baked work/gate anchors
    // (staying in cohort streams so recordedAgents remains lean while flows.byProfile carries rush traffic).
    const bakedWork = Object.keys(world.places)
      .filter((id) => (id.startsWith("map-work-") || id.startsWith("map-gate-")) && typeof world.places![id]?.at === "number")
      .sort();
    const rushHomes = Object.keys(world.places)
      .filter((id) => (id.startsWith("map-home-") || id.startsWith("map-gate-")) && typeof world.places![id]?.at === "number")
      .sort().slice(0, 16).filter((id) => ensureHomeCurb(id));
    const pedestrianCore = rushHomes.length < 2 && !clearTight.length, halfPark = Math.max(2, Math.floor(parkingIds.length / 2));
    const rushOrigins = rushHomes.length >= 2 ? rushHomes : (pedestrianCore ? parkingIds.slice(0, halfPark) : parkingIds);
    const rushDests = pedestrianCore
      ? parkingIds.slice(halfPark)
      : (bakedWork.length >= 4 ? bakedWork : commercial).filter((id) => !rushOrigins.includes(id));
    const rushCount = Math.max(110, Math.min(420, Math.round(1150 * profile.carShare)));
    if (rushOrigins.length >= 2 && rushDests.length >= 2) {
      carveFromCrowd(rushCount);
      world.cohorts["rush-drivers"] = {
        count: rushCount,
        seed: `${cityId}-rush-cars`,
        policy: "driver-policy",
        access: "driver-planner",
        start: "origin",
        anchors: { origin: [...rushOrigins], stop1: rushDests.slice(0, 12), stop2: rushDests.slice(0, 12) },
        goals: [
          { at: "origin", not_before: shiftRange(456, 484, startMinute) },
          { at: "stop1", by: shiftRange(484, 512, startMinute), early: "20m", stay: { uniform: ["12m", "28m"] }, late: "25m", give_up: "2h" },
          { at: "stop2", by: shiftRange(514, 548, startMinute), early: "20m", stay: { uniform: ["2h", "4h"] }, late: "30m", give_up: "2h" },
          { at: "origin", not_before: shiftRange(960, 1050, startMinute), by: shiftRange(1060, 1140, startMinute), late: "30m", give_up: "2h" },
        ],
      };
    }
    // Small morning errand pool starting & returning to a named actor place with a swept-lane-clear
    // curb link, paired with a distant named society building near a parking lot so park, reclaim,
    // and red-signal waits are naturally recorded without any probe or off-road building overlap.
    const curbRadius = clearTight.length ? 36 : 45;
    const clearActorOrigins = clearTight.length ? clearTight : [...actorPlaceSet].filter(nonStationNamed).sort().filter((id) => ensureHomeCurb(id, false, 45));
    const presenceTargets = [...presenceHomes].filter(nonStationNamed).sort();
    const namedPlaces = presenceTargets.length >= 2 ? presenceTargets : Object.keys(world.places).filter(nonStationNamed).sort();
    const nearestParkDistOf = (pid: string): number => {
      const p = placePos(pid); if (!p) return Infinity;
      let best = Infinity;
      for (const pk of parkingIds) { const pp = placePos(pk); if (pp) best = Math.min(best, Math.hypot((p[0] ?? 0) - (pp[0] ?? 0), (p[2] ?? 0) - (pp[2] ?? 0))); }
      return best;
    };
    let bestErrand: { origin: string; shop: string; score: number } | undefined;
    const originPool = clearActorOrigins.length ? clearActorOrigins : parkingIds.slice(0, 2);
    for (const orig of originPool) {
      const op = placePos(orig);
      if (!op) continue;
      for (const dest of namedPlaces) {
        if (dest === orig) continue;
        const dp = placePos(dest);
        if (!dp) continue;
        const sep = Math.hypot((op[0] ?? 0) - (dp[0] ?? 0), (op[2] ?? 0) - (dp[2] ?? 0));
        const parkGap = nearestParkDistOf(dest);
        const score = sep - parkGap * 4.0;
        if (sep >= 110 && (!bestErrand || score > bestErrand.score)) bestErrand = { origin: orig, shop: dest, score };
      }
    }
    if (bestErrand) {
      if (clearActorOrigins.includes(bestErrand.origin)) ensureHomeCurb(bestErrand.origin, true, curbRadius);
      const errandCount = 6;
      carveFromCrowd(errandCount);
      world.cohorts["curb-errands"] = {
        count: errandCount,
        seed: `${cityId}-curb-errands`,
        policy: "driver-policy",
        access: "driver-planner",
        start: "home",
        anchors: { home: [bestErrand.origin], shop: [bestErrand.shop] },
        goals: [
          { at: "home", not_before: { uniform: ["00:02", "00:10"] } },
          { at: "shop", by: shiftRange(405, 430, startMinute), early: "25m", stay: { uniform: ["4m", "8m"] }, late: "20m", give_up: "2h" },
          { at: "home", not_before: shiftRange(462, 472, startMinute), by: shiftRange(476, 488, startMinute), early: "15m", stay: { uniform: ["20m", "40m"] }, late: "25m", give_up: "2h" },
        ],
      };
    }
  } else if (profile.carShare > 0) {
    const allPlaces = Object.entries(world.places)
      .filter(([id, p]) => !id.startsWith("park-") && !id.startsWith("depot-") && !id.startsWith("taxi-rank-") && typeof p.at === "number");
    const presenceHomes = [...new Set(Object.values(world.presence ?? {}))].filter((id) => typeof world.places?.[id]?.at === "number");
    const homePool = presenceHomes.length >= 4 ? presenceHomes : allPlaces.filter(([, p]) => String(p.kind ?? "") !== "square").map(([id]) => id);
    const homeIds = homePool.slice(0, 12).filter((id) => ensureHomeCurb(id));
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
        { at: "depot", not_before: { uniform: ["00:04", "00:16"] } },
        { at: "stop1", by: shiftRange(405, 455, startMinute), early: "25m", stay: { uniform: ["3m", "6m"] }, late: "20m", give_up: "2h" },
        { at: "stop2", by: shiftRange(484, 515, startMinute), early: "20m", stay: { uniform: ["3m", "6m"] }, late: "25m", give_up: "2h" },
        { at: "stop3", by: shiftRange(508, 540, startMinute), early: "20m", stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "depot", not_before: shiftRange(535, 575, startMinute), by: shiftRange(585, 630, startMinute), stay: { uniform: ["5m", "10m"] }, late: "25m", give_up: "2h" },
      ],
    };
  }

  // 4. Taxis starting at ranks and circulating to venues/drop-off zones and back to ranks.
  if (rankIds.length && profile.taxiCount > 0) {
    carveFromCrowd(profile.taxiCount);
    const fareTargets = commercial.length
      ? [...new Set([...commercial.slice(0, 10), ...rankIds])]
      : [...new Set([...rankIds, ...parkingIds])];
    world.cohorts["city-taxis"] = {
      count: profile.taxiCount,
      seed: `${cityId}-taxis`,
      policy: "taxi-policy",
      access: "taxi-planner",
      start: "rank",
      anchors: { rank: [...rankIds], fare1: fareTargets, fare2: fareTargets, fare3: fareTargets },
      goals: [
        { at: "rank", not_before: { uniform: ["00:06", "00:20"] } },
        { at: "fare1", by: shiftRange(415, 465, startMinute), early: "25m", stay: { uniform: ["3m", "6m"] }, late: "20m", give_up: "2h" },
        { at: "fare2", by: shiftRange(488, 520, startMinute), early: "20m", stay: { uniform: ["3m", "6m"] }, late: "25m", give_up: "2h" },
        { at: "rank", not_before: shiftRange(490, 520, startMinute), by: shiftRange(520, 555, startMinute), early: "15m", stay: { uniform: ["4m", "8m"] }, late: "25m", give_up: "2h" },
        { at: "fare3", by: shiftRange(1055, 1140, startMinute), stay: { uniform: ["5m", "12m"] }, late: "25m", give_up: "2h" },
      ],
    };
  }
}
