// Compiles a project's population rules into Simfile 0.2 cohorts, policies, access sets and route planner
// instruments, and binds each used place's `at` node on the pedestrian navigation graph.
import {
  CITY_UNIT, compilePopulation, isHousehold, ownChoice, projectPopulation, resolvePopulationGroups, resolvePlaceAffordances, worldUnitsPerMeter,
  type AnchorSpec, type PopulationPlace, type Society,
} from "@noopolis/model";
import { populationAddresses, bakedPopulationPlaces, ferryPiers, populations, resolveCityTransit, walkReach, type BakedPopulationPlace } from "../../worlds/contract/index.ts";
import { installRailOriginRoutes, mergedPopulationSettings } from "./rail-origin-routes.ts";
import { walkingDemand } from "./walking-demand.ts";
import { railBoardPlaces } from "./rail-board-places.ts";
import { DAY_START } from "./opening-trips.ts";
import type { LiveWorld } from "./live-routines.ts";
import type { LiveStreets, LiveStreetsReader } from "./live-streets.ts";
import type { SessionSettings } from "./live-types.ts";

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

function societyPlaces(project: Society): PopulationPlace[] {
  const out: PopulationPlace[] = [];
  for (const team of project.teams) {
    if (team.groupType === "Circle" && team.parentId === null) continue;
    const home = isHousehold(team);
    out.push({
      id: team.id,
      district: team.cityDistrict ?? team.parentId ?? undefined,
      use: team.buildingUse ?? (home ? "house" : team.mapSymbol),
      kind: home ? "house" : team.mapSymbol,
      isHome: home,
      affordances: resolvePlaceAffordances(project, team.id),
    });
  }
  for (const spot of project.outdoorPlaces ?? []) {
    out.push({
      id: spot.id,
      district: spot.district,
      use: "park",
      kind: spot.kind,
      isHome: false,
      affordances: resolvePlaceAffordances(project, spot.id),
    });
  }
  return out;
}

function observerPoints(world: LiveWorld): [number, number][] {
  const nav = world.navigation as { nodes?: unknown[]; foot_starts?: Record<string, number> } | undefined;
  const nodes = Array.isArray(nav?.nodes) ? (nav.nodes as number[][]) : undefined;
  const starts = nav?.foot_starts;
  if (!nodes?.length || !starts) return [];
  const out: [number, number][] = [];
  for (const nodeIdx of Object.values(starts)) {
    const pose = nodes[nodeIdx];
    if (pose && pose.length >= 3) out.push([pose[0] ?? 0, pose[2] ?? 0]);
  }
  return out;
}

const OBSERVER_CLEARANCE_SQ = 10 * 10;

function nearObserver(x: number, z: number, avoid: readonly (readonly [number, number])[]): boolean {
  for (const [ax, az] of avoid) {
    const dx = x - ax, dz = z - az;
    if (dx * dx + dz * dz < OBSERVER_CLEARANCE_SQ) return true;
  }
  return false;
}

function bindPlaceWalkNodes(
  world: LiveWorld,
  session: SessionSettings,
  streets: LiveStreets | undefined,
  usedPlaces: readonly string[],
  bakedById: ReadonlyMap<string, BakedPopulationPlace>,
  avoidObservers: readonly (readonly [number, number])[],
  legacy: boolean,
): void {
  const nav = world.navigation;
  const nodes = nav && Array.isArray(nav.nodes) ? (nav.nodes as number[][]) : undefined;
  const links = nav?.links;
  if (!nodes?.length || !links?.length || !streets) return;
  const component = walkReach(nodes, links, ferryPiers(world.services), { indoors: legacy });
  if (!component.length) return;
  const used = new Set<number>();
  for (const place of Object.values(world.places ?? {})) {
    if (typeof place.at === "number") used.add(place.at);
  }
  for (const placeId of usedPlaces) {
    const place = world.places?.[placeId];
    if (!place || place.at !== undefined) continue;
    const baked = bakedById.get(placeId);
    let target: readonly number[] | undefined = baked?.at;
    if (!target) {
      const anchor = session.anchors?.[placeId] || placeId;
      const located = streets.locate(anchor, "");
      const building = streets.city.buildings?.get(anchor);
      const raw = located.door ?? located.at ?? building?.entrance ?? building?.stay ?? building?.anchor ??
        streets.city.streetPaths.ports?.get(anchor)?.walk;
      if (Array.isArray(raw) && raw.length >= 3) target = raw as number[];
    }
    if (!target || target.length < 3) continue;
    const [tx = 0, ty = 0, tz = 0] = target;
    let bestNode: number | undefined;
    let bestDist = Infinity;
    let fallbackNode: number | undefined;
    let fallbackDist = Infinity;
    // Several actual front doors can lead to the same sidewalk node. Forcing unique nodes
    // pushes adjacent addresses onto side streets or across the canal.
    const address = baked && placeId.startsWith("osm-building-");
    for (const nodeIdx of component) {
      if ((session.flowDetail !== "v1" || !address) && used.has(nodeIdx)) continue;
      const pose = nodes[nodeIdx];
      if (!pose) continue;
      const px = pose[0] ?? 0, py = pose[1] ?? 0, pz = pose[2] ?? 0;
      const dx = px - tx, dy = py - ty, dz = pz - tz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < fallbackDist) {
        fallbackDist = d2;
        fallbackNode = nodeIdx;
      }
      if (baked && !address && nearObserver(px, pz, avoidObservers)) continue;
      if (d2 < bestDist) {
        bestDist = d2;
        bestNode = nodeIdx;
      }
    }
    const chosen = bestNode ?? fallbackNode;
    if (chosen !== undefined) {
      place.at = chosen;
      used.add(chosen);
    }
  }
}

function transitEndpointPlaces(world: LiveWorld): string[] {
  const out = new Set<string>();
  for (const route of Object.values(world.routes ?? {})) {
    const mode = typeof route.mode === "string" ? route.mode.toLowerCase() : "";
    if (mode === "lift") continue;
    const ride = (route as { ride?: { line?: unknown } }).ride;
    if (!ride || typeof ride !== "object" || "blocked" in ride) continue;
    const line = typeof ride.line === "string" ? ride.line : "";
    if (!line || line.startsWith("lift/") || world.services?.[line]?.mode === "lift") continue;
    if (route.from && world.places?.[route.from]) out.add(route.from);
    if (route.to && world.places?.[route.to]) out.add(route.to);
  }
  return [...out].sort();
}

function availableWorldModes(world: LiveWorld): string[] {
  const modes = new Set<string>(["walk"]);
  for (const route of Object.values(world.routes ?? {})) {
    if (typeof route.mode === "string" && route.mode) modes.add(route.mode.toLowerCase());
  }
  for (const service of Object.values(world.services ?? {})) {
    if (typeof service.mode === "string" && service.mode) modes.add(service.mode.toLowerCase());
  }
  return [...modes].sort();
}

function transitHubPoints(world: LiveWorld, session: SessionSettings, streets: LiveStreets | undefined): [number, number][] {
  const out: [number, number][] = [];
  const hubs = session.transitHubs;
  if (hubs) {
    for (const hub of Object.values(hubs)) {
      if (Array.isArray(hub.at) && hub.at.length >= 3) out.push([Number(hub.at[0] ?? 0), Number(hub.at[2] ?? 0)]);
    }
    if (out.length) return out;
  }
  if (!streets) return out;
  for (const placeId of transitEndpointPlaces(world)) {
    const anchor = session.anchors?.[placeId] || placeId;
    const located = streets.locate(anchor, "");
    const raw = located.door ?? located.at ?? streets.city.streetPaths.ports?.get(anchor)?.walk;
    if (Array.isArray(raw) && raw.length >= 3) out.push([Number(raw[0] ?? 0), Number(raw[2] ?? 0)]);
  }
  return out;
}

// Reuse a routed interchange when a baked gateway represents the same real stop. Allocating a
// second place snaps it to another sidewalk node and creates an artificial walk to change lines.
function reuseTransitGateways(baked: readonly BakedPopulationPlace[], world: LiveWorld, session: SessionSettings) {
  const hubs = session.transitHubs ?? {};
  const linesByHub = new Map<string, Set<string>>();
  for (const route of Object.values(world.routes ?? {})) {
    const ride = route.ride;
    if (!ride?.line || ride.blocked) continue;
    for (const id of [route.from, route.to]) {
      if (!id || !hubs[id]) continue;
      let lines = linesByHub.get(id);
      if (!lines) linesByHub.set(id, lines = new Set());
      lines.add(ride.line);
    }
  }
  const interchanges = Object.entries(hubs).filter(([id]) => (linesByHub.get(id)?.size ?? 0) > 1
    && typeof world.places?.[id]?.at === "number");
  const aliases = new Map<string, string>();
  const places = new Map<string, BakedPopulationPlace>();
  for (const place of baked) {
    let nearest = 40 / CITY_UNIT;
    let id = place.id;
    if (place.kind === "depot") {
      const name = place.label.trim().toLowerCase();
      for (const [hubId, hub] of interchanges) {
        if (hub.name.trim().toLowerCase() !== name) continue;
        const distance = Math.hypot(hub.at[0] - place.at[0], hub.at[2] - place.at[2]);
        if (distance >= nearest) continue;
        nearest = distance;
        id = hubId;
      }
    }
    if (id !== place.id) aliases.set(place.id, id);
    places.set(id, id === place.id ? place : { ...place, id });
  }
  return { places, aliases };
}

export const observesPopulation = (preset: string | undefined, map: string | undefined): boolean =>
  preset === "population/amsterdam-centre" && map === "amsterdam";

// A numbered OSM building belongs to one map. On relocation keep venues that move with the society and let
// the host choose other addresses by affordance. Project-specific choices are applied after the preset.
function relocatedAnchor(anchor: AnchorSpec, venues: ReadonlySet<string>): AnchorSpec {
  if (!anchor.places) return anchor;
  const places = anchor.places.filter(id => venues.has(id));
  return { ...anchor, places: places.length ? places : undefined };
}

/** Installs compiled population cohorts, policies, access sets and route planner onto `world`. */
export function installPopulationCohorts(
  project: Society,
  world: LiveWorld,
  session: SessionSettings,
  getStreets: LiveStreetsReader,
  legacyOpening = false,
): ReadonlyMap<string, string> | undefined {
  if (!project.population && !project.populationSettings) return;
  const streets = getStreets();
  const settings = projectPopulation(project, (slug, version) => {
    const raw = populations.preset(slug, version);
    const preset = legacyOpening && slug === "amsterdam-centre" && raw?.groups
      ? { ...raw, groups: raw.groups.map((group) => group.routine?.activities ? { ...group, routine: { ...group.routine,
        activities: group.routine.activities.map((a) => a.id === "depart" && "giveUpMinutes" in a && a.giveUpMinutes === 480 ? { ...a, giveUpMinutes: undefined } : a) } } : group) }
      : raw;
    if (!preset?.groups || slug !== "amsterdam-centre" || streets?.city.mapCity === "amsterdam") return preset;
    const venues = new Set([...project.teams, ...(project.outdoorPlaces ?? [])].map(place => place.id));
    return { ...preset, groups: preset.groups.map(group => ({ ...group,
      ...(group.home && { home: relocatedAnchor(group.home, venues) }), ...(group.work && { work: relocatedAnchor(group.work, venues) }),
    })) };
  });
  if (!settings) return;
  if (observesPopulation(project.population, streets?.city.mapCity)) session.flowDetail = "v1";
  const observers = observerPoints(world);
  const baked = bakedPopulationPlaces(
    streets?.city.mapCity,
    streets?.city.districts,
    observers,
    transitHubPoints(world, session, streets),
    project.mapArea,
  );
  const { places: bakedById, aliases } = reuseTransitGateways(baked, world, session);
  const outdoorIds = new Set((project.outdoorPlaces ?? []).map((p) => p.id));
  const leaves = resolvePopulationGroups(settings);
  const named = new Set(leaves.flatMap(leaf => [...leaf.home?.places ?? [], ...leaf.work?.places ?? []]));
  const assignedPlaces = baked.length ? societyPlaces(project).filter(p => named.has(p.id) && !outdoorIds.has(p.id)) : [];
  const addresses = populationAddresses(streets?.city.mapCity, named, project.mapArea);
  assignedPlaces.push(...addresses);
  const basePlaces: PopulationPlace[] = baked.length
    ? [...societyPlaces(project).filter((p) => outdoorIds.has(p.id)), ...bakedById.values()]
    : societyPlaces(project);
  // Keep society places that satisfy a cohort affordance not provided by baked or outdoor places (e.g. patron domus salutatio).
  const baseTags = new Set(basePlaces.flatMap((p) => p.affordances.flatMap((a) => [a.kind, ...a.satisfies])));
  const wantedCustom = new Set<string>();
  for (const group of settings.groups ?? []) {
    for (const act of group.routine?.activities ?? []) {
      if ("at" in act && typeof act.at === "object" && act.at && "affordance" in act.at) {
        for (const tag of act.at.affordance) if (!baseTags.has(tag)) wantedCustom.add(tag);
      }
    }
  }
  const customPlaces = baked.length && wantedCustom.size
    ? societyPlaces(project).filter((p) => !outdoorIds.has(p.id) && !bakedById.has(p.id)
      && p.affordances.some((a) => wantedCustom.has(a.kind) || a.satisfies.some((tag) => wantedCustom.has(tag))))
    : [];
  const places: PopulationPlace[] = [...basePlaces, ...customPlaces];
  if (!places.length) return;
  const streetScale = streets?.city.residentScale ?? 1;
  const speedScale = worldUnitsPerMeter(streetScale);
  const network = resolveCityTransit(project);
  const transitNetwork = network && { ...network, lines: network.lines.filter(line => world.services?.[`line-${line.id}`]) };
  const connections = installRailOriginRoutes(world, mergedPopulationSettings(project.population, settings), transitNetwork);
  const boards = railBoardPlaces(project.population, settings, transitNetwork, connections);
  for (const board of boards) {
    const portal = board.origin.portal;
    const kind = `portal-${portal}`;
    bakedById.set(`map-portal-${portal}`, {
      id: `map-portal-${portal}`,
      label: portal,
      use: "portal",
      kind,
      isHome: false,
      affordances: [{ kind: "work", satisfies: [kind] }],
      at: [...board.at],
    });
  }
  const compiled = compilePopulation({
    settings,
    places,
    railBoardPlaces: boards, assignedPlaces,
    seed: settings.seed ?? world.clock.seed ?? project.id,
    availableModes: availableWorldModes(world),
    startMinute: DAY_START, wholeDay: true, // openCrowdDay moves the day to the session's opening
    walkSpeedScale: speedScale,
    staggerWakeMinutes: 20,
    ...(legacyOpening && { legacyOpening: true }),
  });
  if (!compiled.memberCount) return;
  for (const address of addresses) bakedById.set(address.id, address);
  if (session.flowDetail) {
    const ids = leaves.map(leaf => leaf.id).sort((a, b) => b.length - a.length);
    session.populationDay = {
      seed: settings.seed ?? world.clock.seed ?? project.id,
      roles: Object.fromEntries(Object.keys(compiled.cohorts).map(group => [group, ids.find(id => group === id || group.startsWith(id + "-")) ?? group])),
      purposes: Object.fromEntries(leaves.filter(leaf => leaf.work).map(leaf => [leaf.id, leaf.work!.affordance])),
      uses: Object.fromEntries([...places, ...assignedPlaces].map(p => [p.id, p.use ?? p.kind ?? "place"])),
      offset: 0,
    };
  }

  const teamNames = new Map(project.teams.map((t) => [t.id, t.name]));
  const outdoorNames = new Map((project.outdoorPlaces ?? []).map((p) => [p.id, p.name]));
  world.places ??= {};
  for (const board of boards) {
    const id = `map-portal-${board.origin.portal}`;
    const place = world.places[id] ??= { label: board.origin.portal };
    // This is the end of a train ride outside the city. Keep its exact position
    // without connecting it to a sidewalk that lets commuters walk off the map.
    if (place.at === undefined && world.navigation)
      place.at = world.navigation.nodes.push([...board.at, 0]) - 1;
  }
  for (const placeId of compiled.usedPlaces) {
    if (!world.places[placeId]) {
      const bakedPlace = bakedById.get(placeId);
      const outdoor = outdoorNames.get(placeId);
      world.places[placeId] = {
        label: bakedPlace?.label ?? outdoor ?? teamNames.get(placeId) ?? placeId,
        ...(outdoor ? { kind: "square" } : {}),
      };
    }
  }
  const bindPlaces = [...new Set([
    ...compiled.usedPlaces,
    ...boards.map((board) => `map-portal-${board.origin.portal}`),
    ...transitEndpointPlaces(world),
  ])].sort();
  bindPlaceWalkNodes(world, session, streets, bindPlaces, bakedById, observers, legacyOpening || !ownChoice(project));

  world.movement = { ...world.movement, walk_speed: Math.min(3, Math.max(0.3, round3(1.34 * speedScale))) };
  if (Object.keys(compiled.instruments).length) world.instruments = { ...world.instruments, ...compiled.instruments };
  if (Object.keys(compiled.access).length) world.access = { ...world.access, ...compiled.access };
  if (Object.keys(compiled.policies).length) world.policies = { ...world.policies, ...compiled.policies };
  world.cohorts = { ...world.cohorts, ...compiled.cohorts };
  if (compiled.crowdGroups?.length) session.crowdGroups = compiled.crowdGroups;
  // Where City TV reaches the crowd: the homes its cohorts start from, never a transit gateway or parking they enter by.
  const homes = new Set([...places, ...assignedPlaces].filter((p) => p.isHome).map((p) => p.id));
  const crowdHomes = [...new Set(Object.values(compiled.cohorts).flatMap((c) => {
    const home = c.anchors?.["home"] ?? [];
    return Array.isArray(home) ? home : Object.keys(home);
  }))].filter((id) => homes.has(id)).sort();
  if (crowdHomes.length) session.crowdHomes = crowdHomes;
  if (world.navigation) {
    world.navigation.foot_detail = compiled.footDetail;
    if (compiled.flowGroups || Object.keys(compiled.cohorts).length > 0) world.navigation.flow_groups = true;
    if (session.populationDay && settings.walkingDay) {
      world.navigation["flow_demand"] = walkingDemand(settings.walkingDay, world.navigation, session.populationDay.roles, compiled.memberCount);
    }
    if (compiled.outings.length && world.navigation.flow_groups) world.navigation.outings = compiled.outings;
    const spacing = typeof world.navigation["foot_spacing"] === "number" ? world.navigation["foot_spacing"] : 0;
    if (compiled.footDetail === "adaptive" && spacing > 0 && world.navigation.detail_radius === undefined) {
      world.navigation.detail_radius = round3(spacing * 3);
    }
  }
  return aliases;
}
