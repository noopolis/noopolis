import { isMap, parseDocument } from "yaml";
import { simulationSource, yamlText } from "./project-config.js";
import { defaultForecast, normalizeForecast, weatherDeclarations } from "./weather-package.js";
import { daylightDeclarations } from "./daylight-package.js";
import { daylightState, forecastState } from "./city-environment.js";
import { authoredTransportModes, configurePublicTransport, effectivePublicTransport, transportCity, transportPackageKind, transportPackages } from "./public-transport.js";
import { transitCapacity } from "./street-transit-capacity.js";

export const simulationSections = ["variables", "generators", "rules"];
export const worldPackages = [{
  id: "weather", name: "Local weather", description: "Script a passing storm or draw a forecast. Rain soaks the ground, then sun and wind dry it.",
  ...weatherDeclarations(defaultForecast),
}, {
  id: "daylight", name: "Day and night", description: "Follow dawn, daylight, dusk and night on the simulation clock.",
  ...daylightDeclarations(),
}, ...transportPackages];
const duration = /^(?:0|[1-9]\d*)(?:\.\d+)?(?:ms|s|m|h|d|w)$/;
function mapping(source, label) {
  const doc = parseDocument(source);
  if (doc.errors.length) throw Error(label + ": " + doc.errors[0].message);
  if (!isMap(doc.contents)) throw Error(label + " must contain named entries.");
  return doc;
}
export function simulationSettings(s) {
  const source = simulationSource(s);
  const doc = mapping(source, "Simfile");
  const config = doc.toJS();
  const sections = Object.fromEntries(simulationSections.map((key) => [key, config[key] ? yamlText(config[key]) : ""]));
  return { source, doc, config, sections };
}
export function updateSimulation(s, values) {
  const { source, doc, config, sections } = simulationSettings(s);
  const seed = values.seed.trim(), tick = values.tick.trim(), simTime = values.simTime.trim();
  if (!seed) throw Error("Enter a clock seed.");
  if (!duration.test(tick) || (simTime && !duration.test(simTime)))
    throw Error("Use a duration such as 1s, 10m or 2h.");
  let changed = false;
  for (const [key, value] of [["seed", seed], ["tick", tick], ["sim_per_tick", simTime]]) {
    if ((config.clock?.[key] ?? "") === value) continue;
    if (value) doc.setIn(["clock", key], value);
    else doc.deleteIn(["clock", key]);
    changed = true;
  }
  for (const key of simulationSections) {
    const raw = values[key].trim();
    if (sections[key].trim() === raw) continue;
    if (raw) doc.set(key, mapping(raw, key).contents);
    else doc.delete(key);
    changed = true;
  }
  s.worldFiles = { ...s.worldFiles, Simfile: changed ? doc.toString() : source };
}
export function installWorldPackage(s, id) {
  const item = worldPackages.find((entry) => entry.id === id);
  if (!item) throw Error("Choose a simulation package.");
  const kind = transportPackageKind(id);
  if (kind) {
    const next = effectivePublicTransport(s);
    if (next[kind]) throw Error(item.name + " is already installed.");
    next[kind] = kind === "buses" ? {} : { mode: "train" };
    configurePublicTransport(s, next, editorTransitCapacity(s));
    return;
  }
  const { config } = simulationSettings(s);
  if (id === "daylight") {
    if (daylightState(config, s.liveSession?.startMinute) !== "off") throw Error("Daylight already exists in this simulation.");
    configureDaylight(s, true);
  } else {
    if (forecastState(s, config).mode !== "off") throw Error("Local weather already exists in this simulation.");
    configureWeather(s, defaultForecast);
  }
}

export function removeTransportPackage(project, id) {
  const kind = transportPackageKind(id);
  if (!kind) throw Error("Choose a public transport package.");
  const next = effectivePublicTransport(project);
  delete next[kind];
  configurePublicTransport(project, next, editorTransitCapacity(project));
}

export function editorTransitCapacity(project) {
  return transportCity(project) ? transitCapacity(project) : { maxBuses: 0, defaultBuses: 0, rail: false };
}

export function transportAction(project, id, capacity) {
  const kind = transportPackageKind(id);
  if (!project || !kind) return;
  if (authoredTransportModes(project)[kind]) return { note: "Defined in your Simfile" };
  if (effectivePublicTransport(project)[kind])
    return { action: "remove-world-package", label: "Remove from city", icon: "minus" };
  const available = capacity || editorTransitCapacity(project);
  if (!(kind === "buses" ? available.maxBuses : available.rail)) return { note: "Needs a city with connected stops" };
  return { action: "world-package", label: "Add to city", icon: "plus" };
}

export function configureDaylight(s, enabled) {
  const { doc, config } = simulationSettings(s);
  const start = s.liveSession?.startMinute ?? config.variables?.local_minute?.initial ?? 0;
  const state = daylightState(config, start);
  if (state === "native") throw Error("Edit the custom daylight variables in your Simfile.");
  const { variables } = daylightDeclarations(config, start);
  for (const [id, spec] of Object.entries(variables)) {
    if (enabled) doc.setIn(["variables", id], doc.createNode(spec));
    else doc.deleteIn(["variables", id]);
  }
  const sky = forecastState(s, config);
  if (sky.forecast && sky.linked !== enabled) {
    const spec = weatherDeclarations(sky.forecast, enabled);
    doc.setIn(["variables", "weather_sun"], doc.createNode(spec.variables.weather_sun));
    if (enabled) doc.deleteIn(["generators", "weather_05_sun"]);
    else doc.setIn(["generators", "weather_05_sun"], doc.createNode(spec.generators.weather_05_sun));
  }
  s.liveSession = { ...s.liveSession, daylight: enabled };
  s.worldFiles = { ...s.worldFiles, Simfile: doc.toString() };
}

export function configureWeather(s, input) {
  const next = input && normalizeForecast(input);
  const { doc, config } = simulationSettings(s);
  const state = forecastState(s, config);
  if (state.mode === "native") throw Error("Edit the custom weather variables in your Simfile.");
  const previous = state.forecast && weatherDeclarations(state.forecast, state.linked);
  const added = next && weatherDeclarations(next, config.variables?.daylight_light?.scope === "global");
  if (!s.worldFiles?.Simfile && s.people.some(person => person.trips?.length)) doc.setIn(["clock", "sim_per_tick"], "5m");
  for (const section of ["variables", "generators"]) {
    for (const name of Object.keys(previous?.[section] || {}))
      if (!added?.[section][name]) doc.deleteIn([section, name]);
    for (const [name, value] of Object.entries(added?.[section] || {})) {
      if (!previous?.[section][name] && doc.hasIn([section, name])) {
        const legacy = ["temperature", "temperature_drift"].includes(name) &&
          JSON.stringify(config[section][name]) === JSON.stringify(value);
        if (!legacy) throw Error(name + " already exists in this simulation.");
      }
      doc.setIn([section, name], doc.createNode(value));
    }
  }
  s.worldFiles = { ...s.worldFiles, Simfile: doc.toString() };
  s.liveSession = { ...s.liveSession, weather: !!next };
  if (next) s.liveWeather = next;
  else delete s.liveWeather;
}
