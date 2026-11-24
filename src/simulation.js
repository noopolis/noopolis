import { isMap, parseDocument } from "yaml";
import { simulationSource, yamlText } from "./project-config.js";

export const simulationSections = ["variables", "generators", "rules"];
export const worldPackages = [{
  id: "weather", name: "Local weather", description: "A shared outdoor temperature that varies each tick.",
  variables: { temperature: { scope: "global", initial: 18, range: "-10..38" } },
  generators: { temperature_drift: { kind: "stochastic", variable: "temperature", uniform: [-0.5, 0.5] } },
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
  const { doc } = simulationSettings(s);
  for (const section of simulationSections) {
    for (const [name, value] of Object.entries(item[section] || {})) {
      if (doc.hasIn([section, name])) throw Error(name + " already exists in this simulation.");
      doc.setIn([section, name], doc.createNode(value));
    }
  }
  s.worldFiles = { ...s.worldFiles, Simfile: doc.toString() };
}
