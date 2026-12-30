// Lowers a real city's road network, OSM signals, pedestrian crossings, parking places (rest_capacity),
// delivery depots, taxi ranks, Simfile 0.2 movement_profiles (walk, car, van, taxi, tram, bike) and the cycle network onto the world.
import {
  CITY_UNIT, openThrough, placeWindows, worldUnitsPerMeter, type BehaviorSettings, type SimCohort, type SimMovementProfile, type SimOpening, type Society,
} from "@noopolis/model";
import { cityMapFor } from "./city-map-crop.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { buildCityRoadTrafficPlan, mainRoadComponent, type TrafficPlace } from "./city-map-traffic.ts";
import { cityOfProject } from "./city-registry.ts";
import { cityRoadNorms } from "./city-traffic-config.ts";
import { installTrafficDemand } from "./city-traffic-demand.ts";
import { installCityCycling, SHARED_DOCK_SIZE, type SessionTrafficCycleMeta } from "./city-cycle-lower.ts";
import { carDemand, cityPersonalVehicles } from "./city-personal-transport.ts";
import { sweptLaneClear, sweptLaneClearDirs } from "./city-traffic-clearance.ts";
import { collectCityStopObstacles, type StopSceneLike } from "./city-stop-obstacles.ts";
import { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { splitConflictApproaches } from "./city-traffic-conflict-split.ts";
import { bendClippingWalkLinks } from "./city-traffic-rail-bend.ts";
import { rethreadWalkGates, type WalkChains } from "./city-traffic-walk-chains.ts";
import { bindTramRoadCrossings } from "./city-traffic-tram.ts";
import { ferryPiers, modelSize, walkReach } from "../../../shared/layout/index.ts";
import { kerbSpots } from "./city-parked-kerb.ts";
import { accidentSections, packSessionTrafficRoad, type SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
export type { SessionTrafficRoadMeta } from "./city-traffic-codec.ts";
import { tagBoundaryWalkLinks } from "./city-traffic-walk-tags.ts";
import { roadsideObstacles } from "./street-accident-obstacles.ts";
import { buildLegacyRoadRoutes, buildRoadRoutes } from "./street-traffic-routes.ts";
import { vehiclesByHour } from "./through-traffic.ts";
import type { Point2 } from "./street-path-types.ts";

export interface SessionTrafficPlaceMeta {
  readonly id: string; readonly label: string; readonly kind: TrafficPlace["kind"];
  readonly at: [number, number, number]; readonly capacity: number; readonly spots: readonly (readonly [number, number, number, number])[];
}

export interface SessionTrafficSignalMeta {
  readonly id: string; readonly node: number; readonly at: [number, number, number];
  readonly poleAt: [number, number, number]; readonly heading: number;
  readonly cycleTicks: number; readonly openTicks: number; readonly offsetTicks: number;
}

interface LowerTrafficWorld {
  clock?: { seed?: string; sim_per_tick?: string };
  movement?: { walk_speed?: number; [key: string]: unknown };
  movement_profiles?: Record<string, SimMovementProfile>;
  instruments?: Record<string, Record<string, unknown>>;
  access?: Record<string, Record<string, unknown>>;
  policies?: Record<string, Record<string, unknown>>;
  actors?: Record<string, Record<string, unknown>>;
  cohorts?: Record<string, SimCohort>;
  places?: Record<string, Record<string, unknown>>;
  presence?: Record<string, string>;
  services?: Record<string, { mode?: string | undefined; stops?: { id: string; path?: number[][] | undefined; via?: [number, number][] | undefined }[] | undefined; [key: string]: unknown }>;
  routes?: Record<string, { mode?: string | undefined; [key: string]: unknown }>;
  bodies?: Record<string, Record<string, unknown>>;
  probes?: Record<string, Record<string, unknown>>;
  navigation?: {
    nodes?: number[][]; links?: unknown[][]; openings?: SimOpening[]; foot_spacing?: number;
    foot_starts?: Record<string, number>; foot_places?: Record<string, Record<string, number>>;
    foot_detail?: "adaptive" | "full"; [key: string]: unknown;
  };
}
interface LowerTrafficSession {
  startMinute: number; anchors?: Record<string, string>;
  trafficPlaces?: Record<string, SessionTrafficPlaceMeta>; trafficSignals?: SessionTrafficSignalMeta[];
  trafficRoad?: SessionTrafficRoadMeta; trafficDriveSide?: "left" | "right"; trafficCycle?: SessionTrafficCycleMeta; vehiclesByHour?: Record<string, number[]>; [key: string]: unknown;
}

interface TrafficLocate {
  city: StopSceneLike & { buildings?: ReadonlyMap<string, { entrance?: number[] | undefined; stay?: number[] | undefined; anchor?: number[] | undefined }> };
  locate(place: string, actor: string): { door?: unknown; at?: unknown };
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

function nearestNode(nodes: readonly number[][], candidates: readonly number[], x: number, z: number, maxDist = Infinity, skip?: ReadonlySet<number>): number | undefined {
  let best: number | undefined, bestD2 = maxDist * maxDist;
  for (const idx of candidates) {
    if (skip?.has(idx)) continue;
    const p = nodes[idx];
    if (!p) continue;
    const d2 = ((p[0] ?? 0) - x) ** 2 + ((p[2] ?? 0) - z) ** 2;
    if (d2 < bestD2) { bestD2 = d2; best = idx; }
  }
  return best;
}

function addLink(links: unknown[][], linked: Set<string>, from: number, to: number, options: { classes: string[]; lanes?: number }, section?: string): void {
  if (from === to) return;
  const k = `${from}>${to}`;
  if (linked.has(k)) return;
  linked.add(k);
  // Cars ride a road section. A class object alone is not a walk link and is not a road section.
  links.push(section ? [from, to, section, options] : [from, to, options]);
}

function bindMissingPlaces(world: LowerTrafficWorld, session: LowerTrafficSession, streets: TrafficLocate | undefined, nodes: readonly number[][], walkComponent: readonly number[]): void {
  if (!streets) return;
  const used = new Set<number>();
  for (const place of Object.values(world.places ?? {})) if (typeof place.at === "number") used.add(place.at);
  for (const [placeId, place] of Object.entries(world.places ?? {})) {
    if (place.at !== undefined) continue;
    const anchor = session.anchors?.[placeId] || placeId;
    const located = streets.locate(anchor, ""), building = streets.city.buildings?.get(anchor);
    const target = located.door ?? located.at ?? building?.entrance ?? building?.stay ?? building?.anchor;
    if (!Array.isArray(target) || target.length < 3) continue;
    const [tx = 0, , tz = 0] = target as number[];
    const best = nearestNode(nodes, walkComponent, tx, tz, Infinity, used);
    if (best !== undefined) { place.at = best; used.add(best); }
  }
}

export function installCityRoadTraffic(
  project: Society, world: LowerTrafficWorld, session: LowerTrafficSession,
  behavior: BehaviorSettings | undefined, residentScale: number, streets?: TrafficLocate,
  gatewayAliases?: ReadonlyMap<string, string>, legacy = false,
): boolean {
  const city = cityOfProject(project);
  // The personal transport package decides which private vehicles run and how; vans and taxis always do.
  const vehicles = city ? cityPersonalVehicles(project, behavior) : [];
  if (!city) return false;
  const nav = world.navigation;
  if (!nav?.nodes?.length || !nav.links?.length) return false;

  const map = cityMapFor(city.id, project.mapArea);
  const existingWalkNodes = walkReach(nav.nodes, nav.links, ferryPiers(world.services), { entries: false });
  if (!existingWalkNodes.length) return false;

  bindMissingPlaces(world, session, streets, nav.nodes, existingWalkNodes);

  const placeCoords: Point2[] = [];
  for (const place of Object.values(world.places ?? {})) { const p = typeof place.at === "number" ? nav.nodes[place.at] : undefined; if (p && p.length >= 3) placeCoords.push([p[0]!, p[2]!]); }
  const stopObstacles = collectCityStopObstacles(streets?.city);
  const plan = buildCityRoadTrafficPlan(map, city, behavior, placeCoords, stopObstacles, residentScale);
  if (!plan || !plan.parking.length) return false;
  const { profile: demand, atHome: carAtHome, shared: sharedCars } = carDemand(plan.profile, vehicles);
  world.places ??= {};
  const homeCurbNodes = new Set<number>(), linked = new Set<string>();
  for (const [from, to] of nav.links) if (typeof from === "number" && typeof to === "number") linked.add(`${from}>${to}`);

  // 2. Append pruned directed road network nodes and class-tagged road links.
  const roadOffset = nav.nodes.length;
  const roadNodeIds: number[] = [];
  const roadByCoord = new Map<string, number>();
  const coordKey = (x: number, z: number): string => Math.round(x * 100).toString(36) + "." + Math.round(z * 100).toString(36);
  for (const node of plan.nodes) {
    const id = nav.nodes.length;
    nav.nodes.push([node.at[0], node.at[1], node.at[2], node.heading]);
    roadNodeIds.push(id);
    roadByCoord.set(coordKey(node.at[0], node.at[2]), id);
  }
  const roadEnd = nav.nodes.length;
  for (const link of plan.links) {
    const opts = { classes: [...link.classes], ...(link.lanes > 1 ? { lanes: link.lanes } : {}) };
    const roadSection = link.classes.includes("r") ? "road/" + (link.section || "street") : undefined;
    addLink(nav.links, linked, roadOffset + link.from, roadOffset + link.to, opts, roadSection);
  }

  // 3. Bridge unsignalised OSM pedestrian crossings through shared road nodes (cars yield to pedestrians via yield_priority).
  const placeNodeSet = new Set<number>();
  for (const place of Object.values(world.places)) if (typeof place.at === "number") placeNodeSet.add(place.at);
  const sidewalkNodes = existingWalkNodes.filter((n) => !placeNodeSet.has(n));
  const walkAttachNodes = sidewalkNodes.length ? sidewalkNodes : existingWalkNodes;
  const signalNodeSet = new Set(plan.signals.map((sig) => sig.node));
  let bridgedCrossings = 0, signalBridged = 0;
  const orderedCrossings = [...plan.crossings].sort((a, b) => Number(signalNodeSet.has(b.node)) - Number(signalNodeSet.has(a.node)));
  for (const crossing of orderedCrossings) {
    const signal = signalNodeSet.has(crossing.node);
    if (signal ? signalBridged >= 28 : bridgedCrossings >= 14) continue;
    const rNode = roadOffset + crossing.node;
    const w1 = nearestNode(nav.nodes, walkAttachNodes, crossing.at[0], crossing.at[2], 7.0);
    if (w1 === undefined) continue;
    if (signal) signalBridged++; else bridgedCrossings++;
    addLink(nav.links, linked, w1, rNode, { classes: ["w", "x"], lanes: 3 });
    addLink(nav.links, linked, rNode, w1, { classes: ["w", "x"], lanes: 3 });
    const conflicts = (nav as { conflicts?: { node: number; radius: number; approach: number }[] }).conflicts ??= [];
    conflicts.push({ node: rNode, radius: 1.6, approach: 14 });
    const p1 = nav.nodes[w1]!;
    const dx1 = p1[0]! - crossing.at[0], dz1 = p1[2]! - crossing.at[2];
    let w2: number | undefined, bestD2 = 64;
    for (const cand of walkAttachNodes) {
      if (cand === w1) continue;
      const p2 = nav.nodes[cand]!;
      const dx2 = p2[0]! - crossing.at[0], dz2 = p2[2]! - crossing.at[2];
      if (dx1 * dx2 + dz1 * dz2 >= 0) continue;
      const d2 = dx2 * dx2 + dz2 * dz2;
      if (d2 < bestD2) { bestD2 = d2; w2 = cand; }
    }
    if (w2 !== undefined) {
      addLink(nav.links, linked, rNode, w2, { classes: ["w", "x"], lanes: 3 });
      addLink(nav.links, linked, w2, rNode, { classes: ["w", "x"], lanes: 3 });
    }
  }

  // 4. Add separate tram-only tracks so their class stays distinct from car roads (cycle links come in step 8).
  for (const [a, b] of plan.tramOnlyLinks) {
    const na = nav.nodes.length, nb = na + 1;
    nav.nodes.push([a[0], a[1], a[2], 0], [b[0], b[1], b[2], 0]);
    addLink(nav.links, linked, na, nb, { classes: ["t"] });
    addLink(nav.links, linked, nb, na, { classes: ["t"] });
  }

  // 5. Add cyclic timed openings at real OSM signalised junctions and bind tram-road crossings.
  nav.openings = [
    ...(nav.openings ?? []),
    ...plan.signals.flatMap((sig): SimOpening[] => {
      const node = roadOffset + sig.node;
      const walkOpen = Math.max(3, sig.cycleTicks - sig.openTicks);
      return [
        { node, cycle_ticks: sig.cycleTicks, open_ticks: sig.openTicks, offset_ticks: sig.offsetTicks, classes: ["r", "s", "u"] },
        { node, cycle_ticks: sig.cycleTicks, open_ticks: walkOpen, offset_ticks: (sig.offsetTicks + sig.openTicks) % sig.cycleTicks, classes: ["w"] },
      ];
    }),
  ];
  session.trafficSignals = plan.signals.map((sig) => ({
    id: sig.id, node: roadOffset + sig.node, at: [sig.at[0], sig.at[1], sig.at[2]],
    poleAt: [sig.poleAt[0], sig.poleAt[1], sig.poleAt[2]],
    heading: sig.heading, cycleTicks: sig.cycleTicks, openTicks: sig.openTicks, offsetTicks: sig.offsetTicks,
  }));
  const { kerbRadiusU, mergeTaperRatio } = cityRoadNorms(city.id);
  session.trafficRoad = packSessionTrafficRoad(plan, residentScale, kerbRadiusU, mergeTaperRatio);
  session.trafficDriveSide = plan.profile.driveSide;
  // Through traffic does not follow what the residents choose, but a city without cars has none.
  // Their number follows the streets one by one, not how the routes join them.
  const { routes } = buildRoadRoutes(session.trafficRoad, plan.profile.driveSide);
  const busy = buildLegacyRoadRoutes(session.trafficRoad, plan.profile.driveSide).routes.reduce((sum, route) => sum + route.busy, 0);
  if (plan.profile.carShare > 0) session.vehiclesByHour = vehiclesByHour(city.id, busy * CITY_UNIT / 1000);
  if (session.vehiclesByHour && project.liveSession?.accidents)
    session["accidents"] = { ...accidentSections(plan, map), obstacles: roadsideObstacles(routes, map) };
  bindTramRoadCrossings(
    world, linked, roadOffset, roadEnd,
    (ax, az, bx, bz) => sweptLaneClear(map, stopObstacles, ax, az, bx, bz, plan.profile.driveSide, residentScale, 0.5, true),
  );
  if (nav.nodes && nav.links) {
    const conflicts = (nav as { conflicts?: { node: number; radius: number }[] }).conflicts;
    // Both passes replace walk links that compiled routes already step along, so the routes follow each one.
    const cut: WalkChains = new Map(), bent: WalkChains = new Map();
    nav.links = splitConflictApproaches({ nodes: nav.nodes, links: nav.links, ...(conflicts ? { conflicts } : {}) }, linked, cut);
    rethreadWalkGates(world, nav.nodes, cut);
    nav.links = bendClippingWalkLinks({ nodes: nav.nodes, links: nav.links }, linked, new SidewalkObstacles(map.ways, map), bent);
    rethreadWalkGates(world, nav.nodes, bent);
  }

  // 6. Register parking places, depots and taxi ranks in world.places and bridge each to the walk graph.
  const mainLocal = mainRoadComponent(plan.links, plan.nodes.length);
  const mainRoadSet = new Set<number>([...mainLocal].map((i) => roadOffset + i));
  const mainRoadNodes = mainRoadSet.size ? roadNodeIds.filter((n) => mainRoadSet.has(n)) : roadNodeIds;

  session.trafficPlaces = {};
  const usedRoadNodes = new Set<number>();
  const registerTrafficPlace = (tp: TrafficPlace): number | undefined => {
    const exact = roadByCoord.get(coordKey(tp.at[0], tp.at[1]));
    const rNode = (exact !== undefined && mainRoadSet.has(exact) && !usedRoadNodes.has(exact) ? exact : undefined)
      ?? nearestNode(nav.nodes!, mainRoadNodes, tp.at[0], tp.at[1], 60.0, usedRoadNodes);
    if (rNode === undefined) return undefined;
    usedRoadNodes.add(rNode);
    // Only destination parking places bridge to the walk graph; depots and taxi ranks are road-only.
    if (tp.kind !== "depot" && tp.kind !== "taxi_rank") {
      const wNode = nearestNode(nav.nodes!, walkAttachNodes, tp.at[0], tp.at[1], 120.0);
      if (wNode !== undefined) {
        addLink(nav.links!, linked, rNode, wNode, { classes: ["w", "x"], lanes: 2 });
        addLink(nav.links!, linked, wNode, rNode, { classes: ["w", "x"], lanes: 2 });
      }
    }
    const restCapacity: Record<string, number> = tp.kind === "taxi_rank" ? { taxi: Math.max(32, plan.profile.taxiCount) }
      : tp.kind === "depot" ? { van: Math.max(32, plan.profile.vanCount) }
      : tp.kind === "garage" ? { car: Math.max(96, tp.capacity * 10), van: 18, taxi: 18 }
      : tp.kind === "surface" ? { car: Math.max(48, tp.capacity * 6), van: 12, taxi: 12 }
      : { car: Math.max(28, tp.capacity * 5), van: 10, taxi: 10 };
    // A shared car fleet holds a few bays in each car park.
    if (sharedCars && restCapacity.car !== undefined) restCapacity.car = SHARED_DOCK_SIZE;
    world.places![tp.id] = { label: tp.label, kind: "square", at: rNode, classes: [...tp.classes], rest_capacity: restCapacity };
    session.trafficPlaces![tp.id] = { id: tp.id, label: tp.label, kind: tp.kind, at: [tp.at[0], ROAD_Y, tp.at[1]], capacity: tp.capacity, spots: tp.spots };
    return rNode;
  };

  const parkingIds: string[] = [], depotIds: string[] = [], rankIds: string[] = [];
  for (const tp of plan.parking) if (registerTrafficPlace(tp) !== undefined) parkingIds.push(tp.id);
  for (const tp of plan.depots) if (registerTrafficPlace(tp) !== undefined) depotIds.push(tp.id);
  for (const tp of plan.taxiRanks) if (registerTrafficPlace(tp) !== undefined) rankIds.push(tp.id);
  if (!parkingIds.length) return false;
  const doors = [...placeCoords, ...[...streets?.city.buildings?.values() ?? []].flatMap(({ entrance: at }): Point2[] => at && at.length > 2 ? [[at[0]!, at[2]!]] : [])];
  // A run saved before the kerb places and street widths keeps the input it was recorded with.
  if (legacy) delete session.trafficRoad.halves;
  else {
    const places = Object.values(session.trafficPlaces);
    const busPaths = Object.values(world.services ?? {}).flatMap(({ mode, stops }) => mode === "bus" ? stops?.flatMap(({ path }) => path ? [path] : []) ?? [] : []);
    const kerbside = kerbSpots(map, stopObstacles, routes, doors, residentScale, places, busPaths);
    places.forEach((place, i) => { session.trafficPlaces![place.id] = { ...place, spots: kerbside[i]! }; });
  }

  // 7. Declare Simfile 0.2 movement_profiles, access sets, policies and demand.
  const speedScale = worldUnitsPerMeter(residentScale);
  const presetWalk = typeof world.movement?.walk_speed === "number" ? world.movement.walk_speed : undefined;
  const walkSpeed = presetWalk ?? Math.min(3, Math.max(0.3, round3(plan.profile.walkSpeedMs * speedScale)));
  const carSpeed = Math.max(0.8, round3((demand.speedKmh / 3.6) * speedScale));
  const s = residentScale;
  // Road vehicles keep their distance at the size they are drawn (vehicle-sizes.ts).
  const bodySize = (id: "sedan" | "van" | "taxi"): [number, number, number] => {
    const [length, width, height] = modelSize(id);
    return [round3(length * s), round3(width * s), round3(height * s)];
  };

  world.movement = { ...world.movement, walk_speed: walkSpeed };
  const existingProfiles = world.movement_profiles ?? {};
  const walkSize: [number, number, number] = existingProfiles.walk?.size ?? [0.01, 0.01, round3(1.7 * s)];
  const mergedProfiles: Record<string, SimMovementProfile> = {};
  for (const [key, prof] of Object.entries(existingProfiles)) {
    if (key === "walk" || key === "car" || key === "van" || key === "taxi" || key === "tram") continue;
    mergedProfiles[key] = { ...prof, speed: walkSpeed, classes: prof.classes ?? ["w", "x"], yield_priority: prof.yield_priority ?? 20 };
  }
  // Cars, vans, and taxis share the arterial road class set and urban stream speed so Simfile's planner
  // builds one shared road distance table instead of three redundant all-pairs passes on tick 0.
  world.movement_profiles = {
    ...mergedProfiles,
    walk: { speed: walkSpeed, size: walkSize, classes: ["w", "x"], yield_priority: 20 },
    car: { speed: carSpeed, size: bodySize("sedan"), classes: ["r", "s"], rest_classes: carAtHome ? ["parking", "home_curb"] : ["parking"], switch_to: ["walk"], yield_priority: 5 },
    van: { speed: carSpeed, size: bodySize("van"), classes: ["r", "s"], rest_classes: ["depot", "loading", "parking"], switch_to: ["walk"], yield_priority: 4 },
    taxi: { speed: carSpeed, size: bodySize("taxi"), classes: ["r", "s"], rest_classes: ["taxi_rank", "parking"], switch_to: ["walk"], yield_priority: 6 },
    tram: { speed: Math.max(1.2, round3((26 / 3.6) * speedScale)), size: [round3(4.0 * s), round3(0.95 * s), round3(1.2 * s)], classes: ["t", "s"], yield_priority: 30 },
  };

  world.instruments = { planner: { kind: "route_planner", latency: "5m", refresh: "30m" }, ...world.instruments };
  world.access ??= {};
  for (const accessSet of Object.values(world.access)) if (accessSet.profile === undefined) accessSet.profile = "walk";
  const baseSenses = ["sense:agenda", "sense:here", "sense:instrument/planner"];
  world.access["driver-planner"] = { senses: baseSenses, affordances: ["affordance:go"], profile: "car" };
  world.access["van-planner"] = { senses: baseSenses, affordances: ["affordance:go"], profile: "van" };
  world.access["taxi-planner"] = { senses: baseSenses, affordances: ["affordance:go"], profile: "taxi" };

  const allModes = new Set<string>(["walk", ...Object.keys(world.movement_profiles)]);
  for (const svc of Object.values(world.services ?? {})) if (typeof svc.mode === "string") allModes.add(svc.mode);
  for (const r of Object.values(world.routes ?? {})) if (typeof r.mode === "string") allModes.add(r.mode);
  const zeroAll = Object.fromEntries([...allModes].map((m) => [m, 0]));
  world.policies ??= {};
  for (const pol of Object.values(world.policies)) {
    if (pol.kind !== "goal_seeker") continue;
    const prev = (pol.modes && typeof pol.modes === "object" ? pol.modes : {}) as Record<string, number>;
    pol.modes = { car: 0, van: 0, taxi: 0, ...prev };
  }
  // Keep `walk` weight close to vehicle weight (driving is already 3.5-4.5x faster than walking) so
  // arrived vehicles always switch to walk at the nearest lot instead of ping-ponging between lots.
  world.policies["driver-policy"] = { kind: "goal_seeker", estimate: "planner", planner: "planner", margin: "4m", learn: 0.5, replan: true, modes: { ...zeroAll, car: 1.0, walk: 0.55 } };
  world.policies["van-policy"] = { kind: "goal_seeker", estimate: "planner", planner: "planner", margin: "3m", replan: true, modes: { ...zeroAll, van: 1.0, walk: 0.8 } };
  world.policies["taxi-policy"] = { kind: "goal_seeker", estimate: "planner", planner: "planner", margin: "3m", replan: true, modes: { ...zeroAll, taxi: 1.0, walk: 0.8 } };

  const curbNodeCache = new Map<string, number | null>();
  const ensureHomeCurb = (placeId: string, commit = true, maxDist = 36): boolean => {
    const place = world.places?.[placeId], pose = place && typeof place.at === "number" ? nav.nodes![place.at] : undefined;
    if (!place || typeof place.at !== "number" || !pose) return false;
    const cacheKey = `${placeId}|${maxDist}`;
    let rNode = curbNodeCache.get(cacheKey);
    if (rNode === undefined) {
      const px = pose[0]!, pz = pose[2]!, near: { idx: number; d2: number; x: number; z: number }[] = [];
      for (const idx of mainRoadNodes) {
        const rp = nav.nodes![idx];
        const d2 = rp ? (rp[0]! - px) ** 2 + (rp[2]! - pz) ** 2 : Infinity;
        if (d2 < maxDist * maxDist) near.push({ idx, d2, x: rp![0]!, z: rp![2]! });
      }
      near.sort((a, b) => a.d2 - b.d2);
      rNode = null;
      for (let i = 0; i < near.length && i < 6; i++) {
        const [cFwd, cRev] = sweptLaneClearDirs(map, stopObstacles, px, pz, near[i]!.x, near[i]!.z, true, plan.profile.driveSide, residentScale, 1.5);
        if (!cFwd || !cRev) continue;
        const [fwd, rev] = sweptLaneClearDirs(map, stopObstacles, px, pz, near[i]!.x, near[i]!.z, true, plan.profile.driveSide, residentScale, 0.5);
        if (fwd && rev) { rNode = near[i]!.idx; break; }
      }
      curbNodeCache.set(cacheKey, rNode);
    }
    if (rNode === null) return false;
    if (!commit) return true;
    const classes = Array.isArray(place.classes) ? (place.classes as string[]) : [];
    if (!classes.includes("home_curb")) place.classes = [...classes, "home_curb"];
    homeCurbNodes.add(place.at);
    addLink(nav.links!, linked, place.at, rNode, { classes: ["r"] }, "road/curb/" + placeId);
    addLink(nav.links!, linked, rNode, place.at, { classes: ["r"] }, "road/curb/" + placeId);
    return true;
  };
  // Drivers who may not leave a car at home start and end at car parks.
  const homeCurb = carAtHome ? ensureHomeCurb : (): boolean => false;
  installTrafficDemand({ cityId: city.id, profile: demand, world, startMinute: session.startMinute, parkingIds, depotIds, rankIds, ensureHomeCurb: homeCurb, gatewayAliases,
    openThrough: (id, from, to) => openThrough(placeWindows(project, id), from, to) });
  // 8. The cycle network, bike parking and each cycle vehicle's riders at its share.
  const cycle = installCityCycling({
    world, map, cycling: city.definition.traffic?.cycling, vehicles, driveSide: plan.profile.driveSide,
    signals: plan.signals.map((sig) => ({ ...sig, node: roadOffset + sig.node })), walkNodes: walkAttachNodes,
    speedScale, residentScale, addLink: (from, to, options) => addLink(nav.links!, linked, from, to, options),
  });
  if (cycle) session.trafficCycle = cycle;
  tagBoundaryWalkLinks(nav, homeCurbNodes);
  nav.foot_spacing ??= round3(0.65 * s); nav.foot_detail ??= "adaptive";
  return true;
}
