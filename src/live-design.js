import { readPublicTransport } from "./public-transport.js";
import { tripSites } from "./routine-places.js";
import { permittedTripMode, readLocalTravelModes } from "./world-transport-modes.js";
import { parse } from "yaml";
import { streetWorldSource } from "./street-world-source.js";
import { simulationSource, tickMinutes, tripPlace } from "./project-config.js";
import { cityEnvironment, daylightState, forecastState, hasCityClock } from "./city-environment.js";
import { installStreetService } from "./street-service.js";
import { installStreetClearance } from "./street-clearance.js";
import { installTransitServices } from "./street-transit-service.js";
import { installStreetNavigation } from "./street-navigation.js";
import { installPedestrianNavigation } from "./street-pedestrian-navigation.js";
import { installRoadChanges, roadSections } from "./street-road-changes.js";
import { streetContext } from "./street-paths-context.js";
import { addPopulationPresence, sourceWithPopulation } from "./world-population-presence.js";

const pretty = (value) => JSON.stringify(value, null, 2) + "\n";
const minutesOf = (time) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

// Older downloads can have native body paths without the visual parking index.
// Only restore a bay when the actual native positions and heading agree on it.
function restoreParking(world, session, getStreets) {
  if (!world.bodies) return;
  const endpoints = new Map(), unmapped = new Set(session.unmapped);
  function add(body, driver, place, pose) {
    const anchor = session.anchors?.[place] || place;
    if (!place || unmapped.has(place) || typeof session.parking?.[body]?.[anchor] === "string") return;
    if (!endpoints.has(body)) endpoints.set(body, new Map());
    const destinations = endpoints.get(body);
    if (!destinations.has(anchor)) destinations.set(anchor, { driver, poses: [] });
    destinations.get(anchor).poses.push(pose);
  }
  function routeEnds(body, driver, from, to, path) {
    if (!Array.isArray(path) || path.length < 2) return;
    const first = path[0], last = path.at(-1);
    if (Array.isArray(first) && first[0] === 0) add(body, driver, from, first.slice(1));
    if (Array.isArray(last) && last[0] === 1) add(body, driver, to, last.slice(1));
  }
  for (const route of Object.values(world.routes || {})) {
    for (const [driver, clearance] of Object.entries(route.clearance || {})) {
      const body = clearance?.body;
      if (typeof body !== "string" || !Object.hasOwn(world.bodies, body)) continue;
      const parked = world.bodies[body];
      add(body, driver, parked.place, parked.at);
      routeEnds(body, driver, route.from, route.to, clearance.path);
      routeEnds(body, driver, route.to, route.from, clearance.reverse_path);
    }
  }
  if (!endpoints.size) return;
  const streets = getStreets();
  if (!streets) return;
  const { router, locate } = streets;
  for (const [body, destinations] of endpoints) {
    for (const [place, { driver, poses }] of destinations) {
      const target = locate(place, driver);
      if (target.offstage) continue;
      const matches = router.parkingSpaces(target.siteId).filter(slot => poses.every(pose =>
        Array.isArray(pose) && slot.at.every((n, i) => Math.abs(n - pose[i]) < .001) &&
        Math.cos(slot.heading - pose[3]) > .9999995));
      if (matches.length === 1)
        session.parking = { ...session.parking, [body]: { ...session.parking?.[body], [place]: matches[0].id } };
    }
  }
}

export function decisionChoices(action, chance) {
  return [
    ...(chance > 0 ? [{ weight: chance, action }] : []),
    ...(chance < 100 ? [{ weight: 100 - chance, action: { type: "wait" } }] : []),
  ];
}

function addRoutines(project, world, decisions, warnings) {
  const places = {};
  const presence = {};
  const routes = {};
  const sites = tripSites(project);
  const byPlace = new Map(sites.map(site => [site.id, site]));
  const definition = id => {
    const site = byPlace.get(id);
    return { label: site?.name || project.name, ...(site?.kind === "park" ? { kind: "square" } : {}) };
  };
  const people = [...project.people].sort((a, b) => a.id.localeCompare(b.id));
  const journeys = new Map(), travelModes = readLocalTravelModes(project);
  const clockStart = project.liveSession?.startMinute ?? world.variables?.local_minute?.initial ?? 0;
  const afterStart = time => (minutesOf(time) - clockStart + 1440) % 1440;
  for (const person of people) {
    const trips = [];
    const ordered = [...(person.trips || [])].sort((a, b) => afterStart(a.departure) - afterStart(b.departure));
    for (const trip of ordered) {
      const from = tripPlace(trip.from, person, sites), to = tripPlace(trip.to, person, sites);
      if (!from || !to) {
        warnings.push(person.name + ": map “" + (!from ? trip.from : trip.to) + "” to a place to show this trip.");
        continue;
      }
      if (from !== to) trips.push({ ...trip, from, to });
    }
    if (trips.length) journeys.set(person, trips);
    const start = trips[0]?.from || person.teamIds[0] || project.rootGroupId || project.id;
    presence[person.id] = start;
    places[start] = definition(start);
  }
  if (journeys.size && !project.worldFiles?.Simfile) world.clock.sim_per_tick = "5m";
  const step = tickMinutes(world.clock);
  const earliest = [...journeys.values()].reduce((first, trips) => Math.min(first, minutesOf(trips[0].departure)), 1440);
  const startMinute = project.liveSession?.startMinute ?? world.variables?.local_minute?.initial ??
    (journeys.size ? Math.max(0, earliest - step * 2) : 0);
  if (journeys.size && !world.variables?.local_minute && !world.generators?.commute_clock) {
    world.variables ??= {};
    world.generators ??= {};
    world.variables.local_minute = { scope: "global", initial: startMinute, range: "0..1440" };
    world.generators.commute_clock = { kind: "deterministic", variable: "local_minute", set_eq: "mod(" + startMinute + " + t / 60, 1440)" };
  }
  const travel = new Map();
  const departures = new Map();
  let end = 0, sequence = 0;
  for (const [person, trips] of journeys) {
    for (const trip of trips) {
      const duration = Math.max(1, Math.ceil(trip.minutes / step));
      const tick = Math.ceil(((minutesOf(trip.departure) - startMinute + 1440) % 1440) / step);
      const key = "commute_" + ++sequence;
      const mode = permittedTripMode(trip.mode, travelModes).trim().toLowerCase();
      const privateVehicle = mode === "car" || mode === "cart";
      const routeKey = JSON.stringify([trip.from, trip.to, duration, mode, trip.party || null, !trip.party && privateVehicle ? person.id : null]);
      const route = travel.get(routeKey) || key;
      travel.set(routeKey, route);
      places[trip.from] ??= definition(trip.from);
      places[trip.to] ??= definition(trip.to);
      routes[route] ??= { from: trip.from, to: trip.to, direction: "one_way", travel_ticks: duration, mode };
      // Companions who leave together take one decision. Other riders choose independently.
      const boarding = trip.party ? route + "/" + tick : key;
      if (!departures.has(boarding)) departures.set(boarding, { key, route, tick, riders: [] });
      departures.get(boarding).riders.push(person);
      end = Math.max(end, tick + duration);
    }
  }
  for (const { key, route, tick, riders } of departures.values()) {
    const leader = riders.find(p => p.householdRole === "adult") || riders[0];
    world.variables ??= {};
    world.rules ??= {};
    if (Object.hasOwn(world.variables, key) || Object.hasOwn(world.rules, key)) throw Error("The commute name " + key + " is already in use.");
    world.variables[key] = { scope: "global", range: "0..1", initial: 0, fed_by: leader.id };
    const companions = [...new Set(riders.filter(p => p !== leader).map(p => p.id))];
    const move = { action: "move", agent: leader.id, to: routes[route].to, route, ...(companions.length ? { with: companions } : {}) };
    world.rules[key] = { fire: "once", when: { variable: key, above: 0.5 }, do: [move] };
    decisions.push({ id: key, agent: leader.id, tick, choices: decisionChoices({ type: "set", variable: key, value: 1 }, 100) });
  }
  Object.assign(world, { places, presence, routes });
  return { startMinute, ticks: Math.max(30, end + 4) };
}

export function liveSessionFiles(project, projectFiles) {
  const source = projectFiles.Simfile || simulationSource(project);
  const world = parse(source);
  const worldOnly = !project.people.length;
  const authored = Boolean(world.places || world.presence || world.routes);
  const path = worldOnly || (authored && projectFiles.Simfile) ? "Simfile" : "preview/Simfile";
  const warnings = [];
  const decisions = structuredClone(project.liveDecisions || []);
  let timing = { startMinute: world.variables?.local_minute?.initial ?? 0, ticks: 30 };
  if (worldOnly) {
    if (Object.keys(world.presence || {}).length || Object.keys(world.world?.grants || {}).length || decisions.length)
      throw Error("Add the agents named in this simulation to start their session.");
    if (world.spawnfile && !["./Spawnfile", "Spawnfile", "."].includes(world.spawnfile)) throw Error("Open the linked Spawnfile to include its agents.");
    delete world.spawnfile;
  } else if (!authored) timing = addRoutines(project, world, decisions, warnings);
  const addedPopulation = authored && !worldOnly && addPopulationPresence(project, world);
  const installedStreetService = installStreetService(project, world);
  if (path !== "Simfile") world.spawnfile = "../" + (world.spawnfile || "Spawnfile").replace(/^\.\//, "");
  const settings = project.liveSession || {};
  const daily = cityEnvironment(project) && (!project.worldFiles?.Simfile || (!authored && hasCityClock(world)));
  const ticks = settings.ticks ?? (daily ? Math.max(timing.ticks, Math.ceil(1440 / tickMinutes(world.clock))) : timing.ticks);
  if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > 100000) throw Error("Use a session length of 1 to 100,000 ticks.");
  const chance = settings.mode === "weighted" ? Number(settings.chance ?? 70) : 100;
  if (!Number.isFinite(chance) || chance < 0 || chance > 100) throw Error("Action chance must be between 0 and 100.");
  for (const decision of decisions) {
    if (decision.choices.length !== 1 || decision.choices[0].action.type === "wait") continue;
    decision.choices = decisionChoices(decision.choices[0].action, chance);
  }
  const session = { version: 1, world: path, ticks, startMinute: settings.startMinute ?? timing.startMinute, warnings };
  const transport = readPublicTransport(project);
  if (transport) session.publicTransport = transport;
  const forecast = forecastState(project, world).forecast;
  const lighting = daylightState(world, session.startMinute);
  const environment = {
    ...(forecast ? { weather: forecast } : settings.weather === false && { weather: false }),
    ...(lighting === "on" ? { daylight: true } : settings.daylight === false && { daylight: false }),
  };
  if (Object.keys(environment).length) session.environment = environment;
  if (worldOnly) session.worldOnly = true;
  if (["cloud", "rain", "wet", "sun", "wind", "direction"].every(key => world.variables?.["weather_" + key]?.scope === "global"))
    session.capabilities = ["weather"];
  if (world.variables?.daylight_minute?.scope === "global" && world.variables?.daylight_light?.scope === "global")
    (session.capabilities ??= []).push("daylight");
  const sites = tripSites(project);
  const byId = new Map(sites.map(site => [site.id, site]));
  const groups = new Set([project.id, ...sites.map(site => site.id)]);
  const anchors = {}, unmapped = [];
  for (const [id, place] of Object.entries(world.places || {})) {
    const target = settings.anchors?.[id] || byId.get(id)?.anchor ||
      (groups.has(id) ? id : sites.find(site => site.name.toLowerCase() === place.label?.toLowerCase())?.id);
    if (target && groups.has(target.split("/")[0])) { if (target !== id) anchors[id] = target; }
    else { unmapped.push(id); warnings.push("Choose a scene location for " + (place.label || id) + " in Session settings."); }
  }
  if (Object.keys(anchors).length) session.anchors = anchors;
  if (unmapped.length) session.unmapped = unmapped;
  if (settings.checks?.length) session.checks = settings.checks;
  if (authored && settings.parking) session.parking = structuredClone(settings.parking);
  const getStreets = streetContext(project);
  if (authored && !worldOnly) restoreParking(world, session, getStreets);
  const hasClearance = !worldOnly && installStreetClearance(project, world, session, getStreets);
  const hasService = installTransitServices(world, session, getStreets, () => tickMinutes(world.clock), authored);
  const hasNavigation = installStreetNavigation(world, session, getStreets, authored, !!session.publicTransport && hasService);
  if (!authored && !worldOnly) installPedestrianNavigation(project, world, session, getStreets);
  if (world.navigation) {
    const paths = getStreets()?.city.streetPaths;
    const admitted = new Set(roadSections(world.navigation));
    const sections = [...(paths?.roads || []), ...(paths?.walkways || [])].filter(section => admitted.has(section.id));
    if (sections.length) session.roadLabels = Object.fromEntries(sections.map(section => [section.id, section.label]));
  }
  const roadsChanged = installRoadChanges(world, session, settings.roadChanges);
  const rebuildSource = path !== "Simfile" || worldOnly || installedStreetService || hasClearance || hasService || hasNavigation || roadsChanged;
  const outputSource = rebuildSource ? streetWorldSource(world) : addedPopulation && sourceWithPopulation(source, addedPopulation);
  return {
    ...(outputSource && { [path]: outputSource }),
    "browser-agents.json": pretty({ version: 1, decisions }),
    "live-session.json": pretty(session),
  };
}
