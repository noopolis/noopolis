// Lowers a real city's cycle network onto the world: class `c` links for the OSM cycleways, cycle lanes and
// quiet streets, the signals' road phase on the cycle nodes of each signalised junction, bike parking at OSM
// racks (amenity=bicycle_parking) and at kerbside stands near riders' anchors, and for each cycle vehicle the
// personal transport package installs (bicycle, e-bike, scooter) a movement profile that rides in flow groups and
// rider cohorts carved from the crowd at that vehicle's share.
import { cycleVehicleIds, type CityCyclingConfig, type ResolvedVehicle, type SimCohort, type SimMovementProfile, type SimOpening } from "@noopolis/model";
import { rehomePortalRiders } from "./city-cycle-day.ts";
import { buildCycleNetwork, CYCLE_LINK_KINDS, type CycleLink, type CycleNetwork } from "./city-cycle-network.ts";
import type { CityMap } from "./city-map-data.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import type { TrafficSignalSpec } from "./city-traffic-codec.ts";

/** What the renderer needs to place riders: each cycle link's kind and offset, the gated stop nodes and the racks. */
export interface SessionTrafficCycleMeta {
  /** `from,to,kind,offset,bridge` per cycle link, `;`-joined; kind indexes CYCLE_LINK_KINDS. */
  readonly links: string;
  /** Cycle nodes held by a signal, with the signal's id. */
  readonly stops: Readonly<Record<number, string>>;
  readonly racks: Readonly<Record<string, { readonly at: [number, number, number]; readonly osm: boolean }>>;
  readonly share: number;
  readonly source?: CityCyclingConfig["source"] | undefined;
  /** The movement profile of each cycle vehicle slot (`cycleVehicleIds` order); "" for a vehicle not installed. */
  readonly profiles: readonly string[];
}

interface CycleWorld {
  movement_profiles?: Record<string, SimMovementProfile>;
  access?: Record<string, Record<string, unknown>>;
  policies?: Record<string, Record<string, unknown>>;
  cohorts?: Record<string, SimCohort>;
  places?: Record<string, Record<string, unknown>>;
  navigation?: { nodes?: number[][]; links?: unknown[][]; openings?: SimOpening[]; flow_groups?: boolean; [key: string]: unknown };
}

export interface CycleLowerInput {
  readonly world: CycleWorld;
  readonly map: CityMap;
  readonly cycling: CityCyclingConfig | undefined;
  /** The installed cycle-network vehicles and their resolved rules. */
  readonly vehicles: readonly ResolvedVehicle[];
  readonly driveSide: "left" | "right";
  readonly signals: readonly (TrafficSignalSpec & { readonly node: number })[];
  readonly walkNodes: readonly number[];
  readonly speedScale: number;
  readonly residentScale: number;
  readonly addLink: (from: number, to: number, options: { classes: string[] }) => void;
  readonly legacyOpening?: boolean | undefined;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
/** Cycle nodes within this reach of a signalised junction stop on its red. */
const SIGNAL_REACH = 4.5;
/**
 * How much a metre of each cycle link kind costs a rider choosing a route, against a metre of cycleway. Riders
 * take detours to stay on cycleways and painted lanes rather than ride a street among cars.
 */
const CYCLE_CLASS_COSTS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "cycleways-first": { "cycle-lane": 1.15, "cycle-street": 3 },
  shortest: {},
  "avoid-streets": { "cycle-lane": 1.3, "cycle-street": 8 },
};
/** How many shared vehicles of one kind a dock (an OSM rack) holds: the shared fleet is the docks times this. */
export const SHARED_DOCK_SIZE = 12;
/** A private vehicle's parking never fills. */
const PRIVATE_CAPACITY = 100000;
const CYCLE_CLASSES: Readonly<Record<CycleLink["kind"], readonly string[]>> = { cycleway: ["c"], lane: ["c", "cycle-lane"], street: ["c", "cycle-street"] };
const RACK_SNAP = 14, RACK_SPACING = 12, MAX_RACKS = 400, STAND_REACH = 20, MAX_STANDS = 400, WALK_ATTACH = 30;

/** A point index on a coarse grid, for nearest-node questions over thousands of nodes. */
class Grid {
  private readonly cells = new Map<string, number[]>();
  private readonly at: (id: number) => readonly [number, number];
  private readonly cell = 16;
  constructor(at: (id: number) => readonly [number, number], ids: Iterable<number>) {
    this.at = at;
    for (const id of ids) { const [x, z] = at(id), k = this.key(x, z); (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(id); }
  }
  private key(x: number, z: number): string { return Math.floor(x / this.cell) + ":" + Math.floor(z / this.cell); }
  nearest(x: number, z: number, reach: number, skip?: (id: number) => boolean): number | undefined {
    let best: number | undefined, bestD2 = reach * reach;
    const r = Math.ceil(reach / this.cell), cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    for (let i = cx - r; i <= cx + r; i++) for (let j = cz - r; j <= cz + r; j++) for (const id of this.cells.get(i + ":" + j) ?? []) {
      if (skip?.(id)) continue;
      const [px, pz] = this.at(id), d2 = (px - x) ** 2 + (pz - z) ** 2;
      if (d2 < bestD2 || (d2 === bestD2 && best !== undefined && id < best)) { bestD2 = d2; best = id; }
    }
    return best;
  }
}

/** The place ids a cohort's anchors and goals name. */
function cohortPlaces(cohort: SimCohort): string[] {
  const out = new Set<string>();
  for (const value of Object.values(cohort.anchors ?? {})) for (const id of Array.isArray(value) ? value : Object.keys(value ?? {})) out.add(id);
  for (const goal of cohort.goals ?? []) {
    const at = (goal as { at?: unknown }).at;
    if (typeof at === "string") out.add(at);
    else if (at && typeof at === "object") for (const id of Object.keys(at)) out.add(id);
  }
  return [...out].sort();
}

/** The start places of a cohort, if its start anchor is defined. */
function startPlacesOf(cohort: SimCohort): string[] {
  const raw = cohort.start ? cohort.anchors?.[cohort.start] : undefined;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : Object.keys(raw);
}

/** Installs the cycle network, bike parking, the `bike` profile and rider cohorts. Returns the renderer's metadata. */
export function installCityCycling(input: CycleLowerInput): SessionTrafficCycleMeta | undefined {
  const { world, map, cycling, driveSide, signals, walkNodes, speedScale, residentScale: s, addLink } = input;
  const nav = world.navigation;
  const vehicles = input.vehicles.filter((vehicle) => vehicle.share > 0 && cycleVehicleIds.some((id) => id === vehicle.id));
  if (!vehicles.length || !nav?.nodes || !nav.links || !nav.flow_groups) return undefined;
  const network: CycleNetwork | undefined = buildCycleNetwork(map, driveSide, cycling?.contraflow);
  if (!network) return undefined;

  // 1. Cycle nodes and class `c` links, lanes and shared streets also classed by kind for the riders' route costs.
  const base = nav.nodes.length;
  for (const [x, z] of network.nodes) nav.nodes.push([round3(x), ROAD_Y, round3(z), 0]);
  for (const link of network.links) addLink(base + link.from, base + link.to, { classes: [...CYCLE_CLASSES[link.kind]] });
  const cycleAt = (id: number): readonly [number, number] => network.nodes[id - base]!;
  const cycleGrid = new Grid(cycleAt, network.nodes.map((_, i) => base + i));

  // 2. Riders stop on the road phase of each signalised junction they ride through.
  const stops: Record<number, string> = {};
  for (const signal of signals) {
    for (let id = base; id < base + network.nodes.length; id++) {
      const [x, z] = cycleAt(id);
      if (stops[id] !== undefined || Math.hypot(x - signal.at[0], z - signal.at[2]) > SIGNAL_REACH) continue;
      stops[id] = signal.id;
      nav.openings = [...(nav.openings ?? []), { node: id, cycle_ticks: signal.cycleTicks, open_ticks: signal.openTicks, offset_ticks: signal.offsetTicks, classes: ["c"] }];
    }
  }

  // 3. Bike parking: OSM racks snapped onto the network, thinned, each a short walk from the pavement.
  const walkGrid = new Grid((id) => [nav.nodes![id]![0]!, nav.nodes![id]![2]!], walkNodes);
  const racks: Record<string, { at: [number, number, number]; osm: boolean }> = {};
  const rackNodes = new Set<number>();
  const rackAt: [number, number][] = [];
  world.places ??= {};
  // Where each vehicle may wait: private ones at any rack or stand (or racks only), shared ones only at docks.
  const restAt = (osm: boolean): Record<string, number> => Object.fromEntries(vehicles.flatMap((vehicle) =>
    vehicle.sharing === "shared" ? (osm ? [[vehicle.profile, SHARED_DOCK_SIZE]] : [])
      : osm || vehicle.parking === "racks-and-kerb" ? [[vehicle.profile, PRIVATE_CAPACITY]] : []));
  const addRack = (node: number, osm: boolean): string | undefined => {
    const [x, z] = cycleAt(node);
    const walk = walkGrid.nearest(x, z, WALK_ATTACH);
    if (walk === undefined) return undefined;
    const id = `${osm ? "bike-rack" : "bike-stand"}-${Object.keys(racks).length}`;
    addLink(node, walk, { classes: ["w"] });
    addLink(walk, node, { classes: ["w"] });
    world.places![id] = { label: osm ? "Bike rack" : "Kerbside bike stand", kind: "square", at: node,
      classes: osm ? ["bike_parking", "bike_rack"] : ["bike_parking"], rest_capacity: restAt(osm) };
    racks[id] = { at: [round3(x), ROAD_Y, round3(z)], osm };
    rackNodes.add(node);
    rackAt.push([x, z]);
    return id;
  };
  const furniture = map.furniture.filter((item) => item.kind === "bike-rack").sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  for (const item of furniture) {
    if (Object.keys(racks).length >= MAX_RACKS) break;
    if (rackAt.some(([x, z]) => Math.hypot(x - item.at[0], z - item.at[1]) < RACK_SPACING)) continue;
    const node = cycleGrid.nearest(item.at[0], item.at[1], RACK_SNAP, (id) => rackNodes.has(id));
    if (node !== undefined) addRack(node, true);
  }

  // 4. Each vehicle's profile, its riders' access set and their policies. Bicycles keep the `cyclist` access set.
  world.access ??= {};
  world.policies ??= {};
  const accessOf = (vehicle: ResolvedVehicle): string => vehicle.id === "bicycle" ? "cyclist" : vehicle.profile + "-rider";
  for (const vehicle of vehicles) {
    const restClasses = vehicle.sharing === "shared" || vehicle.parking === "racks-only" ? ["bike_rack"] : ["bike_parking"];
    world.movement_profiles = {
      ...world.movement_profiles,
      [vehicle.profile]: {
        speed: Math.max(0.5, round3((vehicle.speedKmh / 3.6) * speedScale)), size: [round3(1.75 * s), round3(0.6 * s), round3(1.7 * s)],
        classes: ["c"], rest_classes: restClasses, switch_to: ["walk"], yield_priority: 12, flow_groups: true,
        class_costs: { ...CYCLE_CLASS_COSTS[vehicle.paths] },
      },
    };
    world.access[accessOf(vehicle)] = { senses: ["sense:agenda", "sense:here"], affordances: ["affordance:go"], profile: vehicle.profile };
  }

  // 5. Carve each vehicle's riders from walking crowd cohorts at its share, and give each of their places a stand nearby.
  const walking = (cohort: SimCohort): boolean => {
    const access = typeof cohort.access === "string" ? world.access?.[cohort.access] : undefined;
    const policy = typeof cohort.policy === "string" ? world.policies?.[cohort.policy] : undefined;
    return (access?.profile ?? "walk") === "walk" && policy?.kind === "goal_seeker" && (cohort.count ?? 0) >= 40;
  };
  const hasFlowDemand = nav["flow_demand"] !== undefined;
  const legacy = !!input.legacyOpening;
  const riders: [string, SimCohort][] = [];
  const portalRiders: [string, SimCohort][] = [];
  for (const [id, cohort] of Object.entries(world.cohorts ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!walking(cohort)) continue;
    const startPlaces = startPlacesOf(cohort);
    const portalStart = !legacy && startPlaces.length > 0 && startPlaces.every((place) => place.startsWith("map-portal-"));
    if (portalStart && !hasFlowDemand) continue;
    const total = cohort.count ?? 0;
    for (const vehicle of vehicles) {
      const count = Math.min(cohort.count ?? 0, Math.round(total * vehicle.share));
      if (count <= 0) continue;
      const policyId = `${cohort.policy}-${vehicle.profile}`;
      if (!world.policies[policyId]) {
        const base = world.policies[cohort.policy as string]!;
        const modes = Object.fromEntries(Object.keys((base.modes ?? {}) as Record<string, number>).map((mode) => [mode, 0]));
        // Riders choose by mode weights alone: no trip estimate or planner of the walking policy.
        const policy = structuredClone(base);
        delete policy["estimate"];
        delete policy["planner"];
        world.policies[policyId] = { ...policy, modes: { ...modes, [vehicle.profile]: 1, walk: 0.5 } };
      }
      cohort.count = (cohort.count ?? 0) - count;
      const suffix = vehicle.id === "bicycle" ? "" : "-" + vehicle.profile;
      const entry: [string, SimCohort] = [`${id}${suffix}-riders`, { ...structuredClone(cohort), count, seed: `${cohort.seed ?? id}-${vehicle.profile}`, access: accessOf(vehicle), policy: policyId }];
      riders.push(entry);
      if (portalStart) portalRiders.push(entry);
    }
  }
  if (!riders.length) return undefined;
  let stands = vehicles.some((vehicle) => vehicle.sharing === "private" && vehicle.parking === "racks-and-kerb") ? 0 : MAX_STANDS;
  for (const place of [...new Set(riders.flatMap(([, cohort]) => cohortPlaces(cohort)))].sort()) {
    const node = world.places[place]?.at, p = typeof node === "number" ? nav.nodes[node] : undefined;
    if (!p || stands >= MAX_STANDS || rackAt.some(([x, z]) => Math.hypot(x - p[0]!, z - p[2]!) < STAND_REACH)) continue;
    const near = cycleGrid.nearest(p[0]!, p[2]!, STAND_REACH * 4, (id) => rackNodes.has(id));
    if (near !== undefined && addRack(near, false)) stands++;
  }
  const rehomed = new Map(portalRiders.length ? rehomePortalRiders(portalRiders, racks) : []);
  for (const [id, cohort] of riders) world.cohorts![id] = rehomed.get(id) ?? cohort;

  const links = network.links.map((link) =>
    `${base + link.from},${base + link.to},${CYCLE_LINK_KINDS.indexOf(link.kind)},${link.offset},${link.bridge ? 1 : 0}`).join(";");
  const profiles = cycleVehicleIds.map((id) => vehicles.find((vehicle) => vehicle.id === id)?.profile ?? "");
  const share = vehicles.reduce((sum, vehicle) => sum + vehicle.share, 0);
  return { links, stops, racks, share, ...(cycling?.source && { source: cycling.source }), profiles };
}
