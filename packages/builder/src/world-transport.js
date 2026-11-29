import { sceneArchitecture } from "./architecture-kits.js";
import { authoredTransportModes, configurePublicTransport, effectivePublicTransport, modernTransitCity, nativeWorld,
  transportCity, transportPackages } from "./public-transport.js";
import { transitCapacity } from "./street-transit-capacity.js";
import { streetContext } from "./street-paths-context.js";
import { localTravelModes, permittedTripMode, readLocalTravelModes, travelModeId } from "./world-transport-modes.js";
import { sealWorldPopulation } from "./world-population-records.js";

const publicModes = { bus: "Bus", train: "Train", tram: "Tram" };
const emptyCapacity = { maxBuses: 0, defaultBuses: 0, rail: false };
const has = (value, key) => Object.hasOwn(value, key);

function editableTrips(project) {
  const world = nativeWorld(project);
  return !world?.places && !world?.presence && !world?.routes;
}

function localOptions(project) {
  if (!transportCity(project)) return ["walk"];
  return sceneArchitecture(project) === "roman" ? ["walk", "horse", "cart", "boat"] : ["walk", "bicycle", "car", "boat"];
}

function localState(project) {
  const options = localOptions(project), saved = readLocalTravelModes(project);
  return { options, enabled: options.filter(id => !saved || saved.includes(id)) };
}

function availableLocal(id, network) {
  if (id === "walk" || network === undefined) return true;
  if (id === "car" || id === "cart") return network?.parking.size >= 2;
  if (id === "boat") return network?.stops.boat.length >= 2 && !!network.river.edges.length;
  return !!network?.road.edges.length;
}

export function readWorldTransport(project, { capacity = false } = {}) {
  const street = transportCity(project), modern = modernTransitCity(project), source = authoredTransportModes(project);
  const services = effectivePublicTransport(project), edit = editableTrips(project), local = localState(project);
  const streets = capacity && street ? streetContext(project)() : undefined;
  const network = capacity ? streets?.city.streetPaths || null : undefined;
  const limits = !capacity ? null : streets ? transitCapacity(project, streets) : emptyCapacity;
  const buses = { enabled: !!services.buses, count: services.buses?.count ?? null, max: limits?.maxBuses ?? null,
    automatic: limits?.defaultBuses ?? null, locked: !!source.buses, available: !!source.buses || (modern && (!limits || limits.maxBuses > 0)) };
  const rail = { mode: services.rail?.mode || null, available: !!source.rail || (modern && (!limits || limits.rail)), locked: !!source.rail };
  const modes = local.options.map(id => {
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

export function worldTripModes(project) {
  return readWorldTransport(project).modes.filter(m => m.enabled && m.available).map(m => m.label);
}

// Capture a single immutable layout for an entire population. A through bus
// or water trip is proposed only when both endpoints really share a circuit.
export function createWorldTripModes(project) {
  const modes = worldTripModes(project), city = transportCity(project) && streetContext(project)();
  if (!city) return () => ["Walk"];
  const { locate, router } = city, routes = new Map();
  return (from, to, actor = "") => {
    const a = locate(from, actor), b = locate(to, actor);
    if (!a?.siteId || !b?.siteId || a.offstage || b.offstage) return [];
    if (a.siteId === b.siteId) return ["Walk"];
    const key = JSON.stringify([a.siteId, b.siteId]);
    if (!routes.has(key)) routes.set(key, modes.filter(mode => {
      const id = travelModeId(mode);
      if (has(publicModes, id)) return !!router.transitJourney(id, a.siteId, b.siteId);
      const parked = id === "car" || id === "cart";
      return !!router(a.siteId, b.siteId, id, parked ? { vehicleId: actor } : undefined);
    }));
    return routes.get(key);
  };
}

function updateTrips(project, local, oldServices, services) {
  if (!editableTrips(project)) return project.people;
  const replace = mode => {
    const id = travelModeId(mode);
    if (id === "bus" && oldServices.buses && !services.buses) return "Walk";
    if ((id === "train" || id === "tram") && oldServices.rail && oldServices.rail.mode !== services.rail?.mode)
      return publicModes[services.rail?.mode] || "Walk";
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

export function applyWorldTransport(project, patch = {}) {
  if (!["modes", "buses", "rail"].some(key => has(patch, key))) return project;
  const allowed = localState(project), oldServices = effectivePublicTransport(project);
  let next = project, selected = oldServices, local;
  if (has(patch, "modes")) {
    if (!Array.isArray(patch.modes) || patch.modes.some(id => !allowed.options.includes(id)))
      throw Error("Choose travel modes available for this world.");
    const wanted = allowed.options.filter(id => id === "walk" || patch.modes.includes(id));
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
      if (!patch.buses || typeof patch.buses.enabled !== "boolean") throw Error("Choose whether buses are in service.");
      if (patch.buses.enabled) selected.buses = patch.buses.count == null ? {} : { count: patch.buses.count };
      else delete selected.buses;
    }
    if (has(patch, "rail")) {
      if (!patch.rail || ![null, "train", "tram"].includes(patch.rail.mode)) throw Error("Choose train or tram service.");
      if (patch.rail.mode) selected.rail = { mode: patch.rail.mode };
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
