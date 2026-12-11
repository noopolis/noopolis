// Lowers road-traffic demand onto a real city Simfile: split commuter crowd drivers
// (park + walk via switch_to), morning delivery vans, and rank-based taxis.
import { canonicalPlaceId, type SimCohort } from "@noopolis/model";
import type { CityTrafficProfile } from "./city-traffic-config.ts";

export interface DemandWorld {
  actors?: Record<string, Record<string, unknown>>;
  cohorts?: Record<string, SimCohort>;
  places?: Record<string, { rest_capacity?: Record<string, number>; [field: string]: unknown }>;
  presence?: Record<string, string>;
  navigation?: {
    nodes?: number[][];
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

// A home is private: someone's home or its shared room (`shared_room_<home>`). Couriers and fares that stopped there,
// or strangers who lived there, would stand inside it, in its residents' way.
function privateHomes(world: DemandWorld): { has(id: string): boolean } {
  const homes = new Set(Object.values(world.presence ?? {}));
  return { has: (id) => homes.has(id) || homes.has(canonicalPlaceId(id, homes)) };
}

function commercialTargets(world: DemandWorld, mapGate: readonly string[]): string[] {
  const places = world.places ?? {};
  const homes = privateHomes(world);
  const mapWork = Object.keys(places).filter((id) => id.startsWith("map-work-") && typeof places[id]?.at === "number").sort();
  if (mapWork.length >= 4) {
    // Mix a few named venues (observer anchors so real fleet park/reclaim events record naturally
    // without exceeding adaptive recorded-agent caps) with baked commercial destinations.
    const namedVenues = Object.keys(places)
      .filter((id) =>
        typeof places[id]?.at === "number"
        && !homes.has(id)
        && !mapGate.includes(id)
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
    .filter(([id, p]) => typeof p.at === "number" && !homes.has(id) && !id.startsWith("park-") && !id.startsWith("depot-") && !id.startsWith("taxi-rank-"))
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
  readonly gatewayAliases?: ReadonlyMap<string, string> | undefined;
  /** Whether a place is open to visitors from one minute of the day to another; unset, every place always is. */
  readonly openThrough?: ((placeId: string, from: number, to: number) => boolean) | undefined;
}

/** Installs driving residents, driving crowd cohorts, delivery vans, and taxis onto `world`. */
export function installTrafficDemand(input: TrafficDemandInput): void {
  const { cityId, profile, world, startMinute, parkingIds, depotIds, rankIds, ensureHomeCurb, gatewayAliases } = input;
  // The places open for a whole visit: nobody drives to a shop that is shut while they would be there.
  const openFor = (from: number, to: number) => (id: string): boolean => input.openThrough?.(id, from, to) ?? true;
  const nav = world.navigation;
  if (!nav?.nodes) return;
  world.actors ??= {};
  world.cohorts ??= {};
  world.places ??= {};

  // Every existing named actor without a profile inherits `walk` while keeping its own walk_speed
  // and declared goal schedule intact.
  for (const actorId of Object.keys(world.presence ?? {}).sort()) {
    const existing = world.actors[actorId];
    if (!existing) {
      world.actors[actorId] = { profile: "walk" };
    } else if (!existing.profile && !existing.access) {
      existing.profile = "walk";
    }
  }

  // 1. Split morning commuter crowd cohorts into car drivers (park + walk via switch_to),
  //    or add a compact commuter driver cohort for cities without population presets.
  const gateKeys = new Set(gatewayAliases?.keys());
  for (const id of Object.keys(world.places)) if (id.startsWith("map-gate-")) gateKeys.add(id);
  const mapGate = [...new Set([...gateKeys].sort().map((id) => gatewayAliases?.get(id) ?? id))]
    .filter((id) => typeof world.places?.[id]?.at === "number");
  const commercial = commercialTargets(world, mapGate);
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
    // Carve proportionally across all ungrouped cohorts (preserving planner transit riders on compact cities
    // while keeping large cities' planner budget and recordedAgents balanced).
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
  // A random choice of starting lot can overfill it before a single trip has run.
  // Reserve the curbside cohorts' shared parking supply when their starts are assigned. `share` caps how much of
  // each lot's capacity this cohort's kind may fill in all.
  const occupied = new Map<string, number>();
  const placeDrivers = (id: string, cohort: SimCohort, origins: readonly string[], share = 1): number => {
    const start = cohort.start;
    const count = cohort.count ?? 0;
    if (!start || !origins.length || count <= 0) return 0;
    const slots = origins.map(place => {
      const capacity = world.places?.[place]?.rest_capacity?.["car"] ?? Infinity;
      return { place, free: Math.max(0, Math.floor(capacity * share) - (occupied.get(place) ?? 0)), assigned: 0 };
    });
    if (slots.every(slot => slot.free === Infinity)) {
      world.cohorts![id] = { ...cohort, anchors: { ...cohort.anchors, [start]: [...origins] } };
      return count;
    }

    let assigned = 0;
    while (assigned < count) {
      const before = assigned;
      for (const slot of slots) {
        if (slot.assigned >= slot.free) continue;
        slot.assigned++;
        assigned++;
        if (assigned === count) break;
      }
      if (before === assigned) break;
    }
    let serial = 0;
    for (const slot of slots) {
      if (!slot.assigned) continue;
      const key = serial++ === 0 ? id : id.replace(/-drivers$/u, "") + "-" + serial + "-drivers";
      world.cohorts![key] = {
        ...cohort, count: slot.assigned, seed: serial === 1 ? (cohort.seed ?? id) : `${cohort.seed ?? id}-${serial}`,
        anchors: { ...cohort.anchors, [start]: [slot.place] },
      };
      occupied.set(slot.place, (occupied.get(slot.place) ?? 0) + slot.assigned);
    }
    return assigned;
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
      // People who enter at a portal came on the line that serves it, not by car.
      if (startPlaces.every((pid) => pid.startsWith("map-portal-"))) continue;
      // Nobody lives on an open square: a commuter's car there would stand on the walkway all night.
      const curbHomes = startPlaces.filter((pid) => world.places?.[pid]?.kind !== "square" && ensureHomeCurb(pid));
      const driverStarts = curbHomes.length ? curbHomes : parkingIds;
      if (!driverStarts.length) continue;
      const driverCohort: SimCohort = {
        ...structuredClone(cohort),
        count: driverCount,
        seed: `${cohort.seed ?? cohortId}-car`,
        access: "driver-planner",
        policy: "driver-policy",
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
      // Commuters with no kerb at home start parked in the city's lots; at a city's real size they would fill
      // every space and leave the cross-town traffic below nowhere to start or park, so they take half of each lot.
      const placed = placeDrivers(`${cohortId}-drivers`, driverCohort, driverStarts, curbHomes.length ? 1 : 0.5);
      cohort.count = count - placed;
      if (placed > 0) splitDrivers++;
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
    const bakedWork = [...mapGate, ...Object.keys(world.places)
      .filter((id) => id.startsWith("map-work-") && typeof world.places![id]?.at === "number").sort()];
    const rushHomes = [...mapGate, ...Object.keys(world.places)
      .filter((id) => id.startsWith("map-home-") && typeof world.places![id]?.at === "number").sort()]
      .slice(0, 16).filter((id) => ensureHomeCurb(id));
    const pedestrianCore = rushHomes.length < 2 && !clearTight.length, halfPark = Math.max(2, Math.floor(parkingIds.length / 2));
    const rushOrigins = rushHomes.length >= 2 ? rushHomes : (pedestrianCore ? parkingIds.slice(0, halfPark) : parkingIds);
    const rushDests = pedestrianCore
      ? parkingIds.slice(halfPark)
      : (bakedWork.length >= 4 ? bakedWork : commercial).filter((id) => !rushOrigins.includes(id));
    const rushCount = Math.max(110, Math.min(420, Math.round(1150 * profile.carShare)));
    if (rushOrigins.length >= 2 && rushDests.length >= 2) {
      const placed = placeDrivers("rush-drivers", {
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
      }, rushOrigins);
      carveFromCrowd(placed);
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
    // Nobody lives on an open square: errand drivers parked at home would stand there all night.
    const homes = clearActorOrigins.filter((id) => world.places?.[id]?.kind !== "square");
    const originPool = homes.length ? homes : parkingIds.slice(0, 2);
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
    if (!bestErrand && parkingIds.length >= 2) {
      bestErrand = { origin: parkingIds[0]!, shop: parkingIds[parkingIds.length - 1]!, score: 0 };
    }
    if (bestErrand) {
      if (homes.includes(bestErrand.origin)) ensureHomeCurb(bestErrand.origin, true, curbRadius);
      const errandCount = 6;
      const placed = placeDrivers("curb-errands", {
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
      }, [bestErrand.origin]);
      carveFromCrowd(placed);
    }
  } else if (profile.carShare > 0) {
    // Strangers neither live nor work in a home of the society's own when it has too few to share out.
    const own = privateHomes(world);
    const allPlaces = Object.entries(world.places)
      .filter(([id, p]) => !id.startsWith("park-") && !id.startsWith("depot-") && !id.startsWith("taxi-rank-") && typeof p.at === "number" && !own.has(id));
    const presenceHomes = [...new Set(Object.values(world.presence ?? {}))].filter((id) => typeof world.places?.[id]?.at === "number");
    const homePool = presenceHomes.length >= 4 ? presenceHomes : allPlaces.filter(([, p]) => String(p.kind ?? "") !== "square").map(([id]) => id);
    const homeIds = homePool.slice(0, 12).filter((id) => ensureHomeCurb(id));
    const destIds = commercial.filter((id) => !homeIds.includes(id)).filter(openFor(460, 1140));
    const fallbackDest = destIds.length ? destIds : allPlaces.slice(-6).map(([id]) => id).filter(openFor(460, 1140));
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
    const open = commercial.filter(openFor(400, 640)), stops = open.length ? open : [...parkingIds];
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
      ? [...new Set([...commercial.slice(0, 10).filter(openFor(410, 560)), ...rankIds])]
      : [...new Set([...rankIds, ...parkingIds])];
    const lateFares = [...new Set([...commercial.slice(0, 10).filter(openFor(1050, 1180)), ...rankIds])];
    world.cohorts["city-taxis"] = {
      count: profile.taxiCount,
      seed: `${cityId}-taxis`,
      policy: "taxi-policy",
      access: "taxi-planner",
      start: "rank",
      anchors: { rank: [...rankIds], fare1: fareTargets, fare2: fareTargets, fare3: commercial.length ? lateFares : fareTargets },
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
