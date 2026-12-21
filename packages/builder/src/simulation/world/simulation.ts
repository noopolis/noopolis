import { isMap, parseDocument, type Document } from "yaml";
import { DEFAULT_STREET_TICK, simulationSource, yamlText, defaultForecast, normalizeForecast, weatherDeclarations, daylightDeclarations, daylightState,
  forecastState, weatherClock, authoredTransportModes, effectivePublicTransport, modernTransitCity, transportPackageKind, transportPackages,
  personalTransportPackage, bankingPackage, bankingInstalled, fillWallets, installBanking, removeBanking, clothingInstalled, clothingPackage, type Forecast, type SimWorld, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { transitCapacity, type TransitCapacity } from "../../worlds/contract/index.ts";
import { applyWorldTransport } from "./world-transport.ts";
import { installPersonalTransport, personalTransportAvailable, personalTransportInstalled, removePersonalTransport } from "./personal-transport.ts";
import { installClothing, removeClothing } from "./clothing.ts";

export const simulationSections = ["variables", "generators", "rules"] as const;
export type SimulationSection = (typeof simulationSections)[number];
export const worldPackages = [{
  id: "weather", name: "Local weather", description: "Draw weather from a climate, script a passing storm or draw a forecast. Rain soaks the ground, then sun and wind dry it.",
  ...weatherDeclarations(defaultForecast),
}, {
  id: "daylight", name: "Day and night", description: "Follow dawn, daylight, dusk and night on the simulation clock.",
  ...daylightDeclarations(undefined),
}, ...transportPackages, personalTransportPackage, bankingPackage, clothingPackage];
const duration = /^(?:0|[1-9]\d*)(?:\.\d+)?(?:ms|s|m|h|d|w)$/;
function mapping(source: string, label: string): Document {
  const doc = parseDocument(source);
  const error = doc.errors[0];
  if (error) throw Error(label + ": " + error.message);
  if (!isMap(doc.contents)) throw Error(label + " must contain named entries.");
  return doc;
}

export interface SimulationSettings {
  source: string;
  doc: Document;
  config: SimWorld;
  sections: Record<SimulationSection, string>;
}
// The simulation form: clock fields and the YAML text of each section.
export type SimulationValues = { seed: string; tick: string; simTime: string } & Record<SimulationSection, string>;

export function simulationSettings(s: Society): SimulationSettings {
  const source = simulationSource(s);
  const doc = mapping(source, "Simfile");
  // A Simfile document is a map, and the Session reports any deeper schema errors.
  const config: SimWorld = doc.toJS();
  const text = (key: SimulationSection) => config[key] ? yamlText(config[key]) : "";
  const sections = { variables: text("variables"), generators: text("generators"), rules: text("rules") };
  return { source, doc, config, sections };
}
export function updateSimulation(s: Society, values: SimulationValues): void {
  const { source, doc, config, sections } = simulationSettings(s);
  const seed = values.seed.trim(), tick = values.tick.trim(), simTime = values.simTime.trim();
  if (!seed) throw Error("Enter a clock seed.");
  if (!duration.test(tick) || (simTime && !duration.test(simTime)))
    throw Error("Use a duration such as 1s, 10m or 2h.");
  let changed = false;
  for (const [key, value] of [["seed", seed], ["tick", tick], ["sim_per_tick", simTime]] as const) {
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
export function installWorldPackage(s: Society, id: string): void {
  const item = worldPackages.find((entry) => entry.id === id);
  if (!item) throw Error("Choose a simulation package.");
  if (id === personalTransportPackage.id) return installPersonalTransport(s);
  if (id === bankingPackage.id) { installBanking(s); fillWallets(s.people); return; }
  if (id === clothingPackage.id) return installClothing(s);
  const kind = transportPackageKind(id);
  if (kind) {
    if (effectivePublicTransport(s)[kind]) throw Error(item.name + " is already installed.");
    Object.assign(s, applyWorldTransport(s, { [kind]: kind === "buses" ? { enabled: true } : { mode: "train" } }));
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

export function removeTransportPackage(project: Society, id: string): void {
  if (id === personalTransportPackage.id) return removePersonalTransport(project);
  if (id === bankingPackage.id) return removeBanking(project);
  if (id === clothingPackage.id) return removeClothing(project);
  const kind = transportPackageKind(id);
  if (!kind) throw Error("Choose a public transport package.");
  Object.assign(project, applyWorldTransport(project, { [kind]: kind === "buses" ? { enabled: false } : { mode: null } }));
}

export function editorTransitCapacity(project: Society): TransitCapacity {
  return modernTransitCity(project) ? transitCapacity(project) : { maxBuses: 0, defaultBuses: 0, rail: false };
}

// The palette action for a package installed or removed by hand (transport, banking, clothing): add, remove, or a
// note on why neither applies.
export type TransportAction = { note: string } | { action: string; label: string; icon: IconName };

export function transportAction(project: Society | null | undefined, id: string, capacity?: TransitCapacity): TransportAction | undefined {
  if (project && id === clothingPackage.id) return clothingInstalled(project) ? { action: "remove-world-package", label: "Remove from city", icon: "minus" }
    : { action: "world-package", label: "Add to city", icon: "plus" };
  if (project && id === personalTransportPackage.id) {
    if (!personalTransportAvailable(project)) return { note: "Needs a modern city on a real map" };
    return personalTransportInstalled(project) ? { action: "remove-world-package", label: "Remove from city", icon: "minus" }
      : { action: "world-package", label: "Add to city", icon: "plus" };
  }
  if (project && id === bankingPackage.id) return bankingInstalled(project) ? { action: "remove-world-package", label: "Remove from city", icon: "minus" }
    : { action: "world-package", label: "Add to city", icon: "plus" };
  const kind = transportPackageKind(id);
  if (!project || !kind) return;
  if (authoredTransportModes(project)[kind]) return { note: "Defined in your Simfile" };
  if (effectivePublicTransport(project)[kind])
    return { action: "remove-world-package", label: "Remove from city", icon: "minus" };
  const available = capacity || editorTransitCapacity(project);
  if (!(kind === "buses" ? available.maxBuses : available.rail)) return { note: "Needs a city with connected stops" };
  return { action: "world-package", label: "Add to city", icon: "plus" };
}

export function configureDaylight(s: Society, enabled: boolean): void {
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
    // Daylight drives sunshine through a derived variable; without it a generator writes weather_sun.
    const spec = weatherDeclarations(sky.forecast, enabled, weatherClock(config));
    const writer = (forecast: typeof spec) => Object.keys(forecast.generators).find(id => forecast.generators[id]?.variable === "weather_sun");
    const sun = writer(enabled ? weatherDeclarations(sky.forecast, false, weatherClock(config)) : spec);
    doc.setIn(["variables", "weather_sun"], doc.createNode(spec.variables.weather_sun));
    if (sun && enabled) doc.deleteIn(["generators", sun]);
    else if (sun) doc.setIn(["generators", sun], doc.createNode(spec.generators[sun]));
  }
  s.liveSession = { ...s.liveSession, daylight: enabled };
  s.worldFiles = { ...s.worldFiles, Simfile: doc.toString() };
}

export function configureWeather(s: Society, input: Forecast | null | undefined): void {
  const next = input ? normalizeForecast(input) : undefined;
  const { doc, config } = simulationSettings(s);
  const state = forecastState(s, config);
  if (state.mode === "native") throw Error("Edit the custom weather variables in your Simfile.");
  const previous = state.forecast && weatherDeclarations(state.forecast, state.linked, weatherClock(config));
  if (!config.clock.sim_per_tick && !s.worldFiles?.Simfile && s.people.some(person => person.trips?.length))
    doc.setIn(["clock", "sim_per_tick"], DEFAULT_STREET_TICK);
  const added = next && weatherDeclarations(next, config.variables?.daylight_light?.scope === "global", weatherClock(doc.toJS() as SimWorld));
  for (const section of ["variables", "generators"] as const) {
    const declared: Record<string, unknown> = added?.[section] ?? {};
    const prior: Record<string, unknown> = previous?.[section] ?? {};
    for (const name of Object.keys(prior))
      if (!declared[name]) doc.deleteIn([section, name]);
    for (const [name, value] of Object.entries(declared)) {
      if (!prior[name] && doc.hasIn([section, name])) {
        const legacy = ["temperature", "temperature_drift"].includes(name) &&
          JSON.stringify(config[section]?.[name]) === JSON.stringify(value);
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
