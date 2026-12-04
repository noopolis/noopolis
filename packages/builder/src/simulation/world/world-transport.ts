import { layoutFamily, authoredTransportModes, configurePublicTransport, effectivePublicTransport, modernTransitCity, nativeWorld,
  transportCity, transportPackages, localTravelModes, permittedTripMode, projectBehavior, readLocalTravelModes, travelModeId,
  type PublicTransport, type Society } from "@noopolis/model";
import { behaviors, transitCapacity, streetContext, type StreetContext, type TransitCapacity } from "../../worlds/contract/index.ts";
import { sealWorldPopulation } from "./world-population-records.ts";
import { isRecord } from "./world-types.ts";

const publicModes: Record<string, string> = { bus: "Bus", train: "Train", tram: "Tram" };
const emptyCapacity = { maxBuses: 0, defaultBuses: 0, rail: false };
const has = (value: object, key: string) => Object.hasOwn(value, key);

// The parts of a street skin's path network that decide which local modes can travel.
interface StreetNetwork {
  parking: { size: number };
  stops: { boat: unknown[] };
  river: { edges: unknown[] };
  road: { edges: unknown[] };
}
const isNetwork = (value: unknown): value is StreetNetwork => isRecord(value) && isRecord(value.parking) &&
  isRecord(value.stops) && isRecord(value.river) && isRecord(value.road);
// Where a trip endpoint stands for one traveller.
interface Stop { siteId?: string; offstage?: boolean }
type Locate = (place: string, actor: string) => Stop | null | undefined;
const isLocate = (value: unknown): value is Locate => typeof value === "function";
type TransitJourney = (mode: string, from: string, to: string) => unknown;
function transitJourney(router: object): TransitJourney {
  const journey: unknown = "transitJourney" in router ? router.transitJourney : undefined;
  if (typeof journey !== "function") throw Error("The street router has no transit journeys.");
  return (mode, from, to): unknown => journey.call(router, mode, from, to);
}

export interface TransportMode { id: string; label: string | undefined; enabled: boolean; available: boolean; locked: boolean; packageId?: string }
export interface WorldTransport {
  modes: TransportMode[];
  buses: { enabled: boolean; count: number | null; max: number | null; automatic: number | null; locked: boolean; available: boolean };
  rail: { mode: string | null; available: boolean; locked: boolean };
  packages: typeof transportPackages;
  editableTrips: boolean;
  topology: "street" | "building";
}
// A travel settings edit: local modes (ids), buses ({ enabled, count }) and rail ({ mode }). Untrusted until checked.
export interface TransportPatch { modes?: unknown; buses?: unknown; rail?: unknown }

function editableTrips(project: Society): boolean {
  const world = nativeWorld(project);
  return !world?.places && !world?.presence && !world?.routes;
}

// A world runs in a historical period when its behavior travels by horse or cart, or it is laid out as the empire.
// The period is behavior and layout, never looks: a skin alone never changes it.
export function historicalWorld(project: Society): boolean {
  const modes = projectBehavior(project, behaviors.preset).travelModes;
  return layoutFamily(project) === "roman" || !!modes?.some((mode) => mode === "horse" || mode === "cart");
}

function localOptions(project: Society): string[] {
  if (!transportCity(project)) return ["walk"];
  return historicalWorld(project) ? ["walk", "horse", "cart", "boat"] : ["walk", "bicycle", "car", "boat"];
}

function localState(project: Society) {
  const options = localOptions(project), saved = readLocalTravelModes(project) ?? projectBehavior(project, behaviors.preset).travelModes;
  return { options, enabled: options.filter(id => !saved || saved.includes(id)) };
}

// undefined: capacity was not asked for, so every mode counts as available. null: no street network.
function availableLocal(id: string, network: StreetNetwork | null | undefined): boolean {
  if (id === "walk" || network === undefined) return true;
  if (!network) return false;
  if (id === "car" || id === "cart" || id === "bicycle") return network.parking.size >= 2;
  if (id === "boat") return network.stops.boat.length >= 2 && !!network.river.edges.length;
  return !!network.road.edges.length;
}

export function readWorldTransport(project: Society, { capacity = false } = {}): WorldTransport {
  const street = transportCity(project), modern = modernTransitCity(project), source = authoredTransportModes(project);
  const services = effectivePublicTransport(project), edit = editableTrips(project), local = localState(project);
  const streets = capacity && street ? streetContext(project)() : undefined;
  const paths = streets?.city.streetPaths;
  const network = capacity ? (isNetwork(paths) ? paths : null) : undefined;
  const limits: TransitCapacity | null = !capacity ? null : streets ? transitCapacity(project, streets) : emptyCapacity;
  const buses = { enabled: !!services.buses, count: services.buses?.count ?? null, max: limits?.maxBuses ?? null,
    automatic: limits?.defaultBuses ?? null, locked: !!source.buses, available: !!source.buses || (modern && (!limits || limits.maxBuses > 0)) };
  const rail = { mode: services.rail?.mode || null, available: !!source.rail || (modern && (!limits || limits.rail)), locked: !!source.rail };
  const modes: TransportMode[] = local.options.map(id => {
    const available = availableLocal(id, network);
    return { id, label: localTravelModes[id], enabled: local.enabled.includes(id) && available, available, locked: id === "walk" || !edit };
  });
  for (const [id, label] of Object.entries(publicModes)) {
    const bus = id === "bus", pkg = bus ? buses : rail;
    if (modern || pkg.locked) modes.push({ id, label, available: pkg.available, locked: pkg.locked,
      enabled: bus ? buses.enabled : rail.mode === id, packageId: bus ? "bus-service" : "rail-service" });
  }
  return { modes, buses, rail, packages: transportPackages, editableTrips: edit, topology: street ? "street" : "building" };
}

export function worldTripModes(project: Society): string[] {
  return readWorldTransport(project).modes.filter(m => m.enabled && m.available).flatMap(m => m.label === undefined ? [] : [m.label]);
}

// Capture a single immutable layout for an entire population. A through bus
// or water trip is proposed only when both endpoints really share a circuit.
export function createWorldTripModes(project: Society): (from: string, to: string, actor?: string) => string[] {
  const modes = worldTripModes(project);
  const city: StreetContext | null = transportCity(project) ? streetContext(project)() : null;
  if (!city) return () => ["Walk"];
  const { locate, router } = city, routes = new Map<string, string[]>();
  return (from, to, actor = "") => {
    if (!isLocate(locate)) throw Error("The street context cannot locate places.");
    const a = locate(from, actor), b = locate(to, actor);
    if (!a?.siteId || !b?.siteId || a.offstage || b.offstage) return [];
    if (a.siteId === b.siteId) return ["Walk"];
    const start = a.siteId, end = b.siteId, key = JSON.stringify([start, end]);
    const known = routes.get(key);
    if (known) return known;
    const found = modes.filter(mode => {
      const id = travelModeId(mode);
      if (has(publicModes, id)) return !!transitJourney(router)(id, start, end);
      const parked = id === "car" || id === "cart" || id === "bicycle";
      return !!router(start, end, id, parked ? { vehicleId: actor } : undefined);
    });
    routes.set(key, found);
    return found;
  };
}

function updateTrips(project: Society, local: string[] | undefined, oldServices: PublicTransport, services: PublicTransport) {
  if (!editableTrips(project)) return project.people;
  const replace = (mode: string) => {
    const id = travelModeId(mode);
    if (id === "bus" && oldServices.buses && !services.buses) return "Walk";
    if ((id === "train" || id === "tram") && oldServices.rail && oldServices.rail.mode !== services.rail?.mode)
      return publicModes[services.rail?.mode ?? ""] || "Walk";
    return permittedTripMode(mode, local);
  };
  return project.people.map(person => {
    if (!person.trips?.some(trip => replace(trip.mode) !== trip.mode)) return person;
    return { ...person, trips: person.trips.map(trip => {
      const mode = replace(trip.mode);
      return mode === trip.mode ? trip : { ...trip, mode };
    }) };
  });
}

function busCount(value: unknown): number | undefined {
  if (value == null) return undefined;
  if (typeof value !== "number") throw Error("The bus fleet needs a positive whole number of buses.");
  return value;
}

export function applyWorldTransport(project: Society, patch: TransportPatch = {}): Society {
  if (!["modes", "buses", "rail"].some(key => has(patch, key))) return project;
  const allowed = localState(project), oldServices = effectivePublicTransport(project);
  let next = project, selected = oldServices, local: string[] | undefined;
  if (has(patch, "modes")) {
    const requested = patch.modes;
    if (!Array.isArray(requested) || requested.some(id => !allowed.options.includes(id)))
      throw Error("Choose travel modes available for this world.");
    const wanted = allowed.options.filter(id => id === "walk" || requested.includes(id));
    const previous = readLocalTravelModes(project) || allowed.enabled;
    const adapting = editableTrips(project) && project.people.some(p => p.trips?.some(t => permittedTripMode(t.mode, wanted) !== t.mode));
    if (adapting || wanted.length !== previous.length || wanted.some(id => !previous.includes(id))) {
      if (!editableTrips(project)) throw Error("The travel modes for these routes are defined in your Simfile.");
      local = wanted;
      next = { ...project, liveSession: { ...project.liveSession, travelModes: wanted } };
    }
  }
  if (has(patch, "buses") || has(patch, "rail")) {
    selected = { ...oldServices };
    if (has(patch, "buses")) {
      const buses = patch.buses;
      if (!isRecord(buses) || typeof buses.enabled !== "boolean") throw Error("Choose whether buses are in service.");
      const count = busCount(buses.count);
      if (buses.enabled) selected.buses = count === undefined ? {} : { count };
      else delete selected.buses;
    }
    if (has(patch, "rail")) {
      const rail = patch.rail;
      if (!isRecord(rail) || !(rail.mode === null || rail.mode === "train" || rail.mode === "tram")) throw Error("Choose train or tram service.");
      if (rail.mode) selected.rail = { mode: rail.mode };
      else delete selected.rail;
    }
    if (!!selected.buses !== !!oldServices.buses || selected.buses?.count !== oldServices.buses?.count ||
        selected.rail?.mode !== oldServices.rail?.mode) {
      if (!modernTransitCity(project) && ((selected.buses && !oldServices.buses) || (selected.rail && !oldServices.rail)))
        throw Error("These services need a contemporary street network.");
      const candidate = { ...next, liveSession: { ...next.liveSession, publicTransport: selected } };
      configurePublicTransport(candidate, selected, transportCity(candidate) ? transitCapacity(candidate) : emptyCapacity);
      next = candidate;
    }
  }
  if (next === project) return project;
  const people = updateTrips(next, local, oldServices, selected);
  return sealWorldPopulation({ ...next, people }, people.map(person => person.id), project);
}
