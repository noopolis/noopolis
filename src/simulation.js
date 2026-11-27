import { isMap, parseDocument } from "yaml";
import { simulationSource, yamlText } from "./project-config.js";
import { defaultForecast, normalizeForecast, weatherDeclarations } from "./weather-package.js";

export const simulationSections = ["variables", "generators", "rules"];
export const worldPackages = [{
  id: "weather", name: "Local weather", description: "Script a passing storm or draw a forecast. Rain soaks the ground, then sun and wind dry it.",
  ...weatherDeclarations(defaultForecast),
}];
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
  if (s.liveWeather) throw Error("Local weather already exists in this simulation.");
  configureWeather(s, defaultForecast);
}

export function configureWeather(s, input) {
  const next = input && normalizeForecast(input);
  const { doc, config } = simulationSettings(s);
  const previous = s.liveWeather && weatherDeclarations(s.liveWeather);
  const added = next && weatherDeclarations(next);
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
  if (next) s.liveWeather = next;
  else delete s.liveWeather;
}
