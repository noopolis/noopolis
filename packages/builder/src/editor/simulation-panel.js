import { btn, kicker } from "../workbench/shared/index.ts";
import { count } from "../ui/index.ts";
import { field, modal } from "../forms/index.js";
import { daylightState, forecastState } from "@noopolis/model";
import { esc } from "../ui/index.ts";
import { simulationSettings, simulationSections, transportAction, updateSimulation, worldPackages } from "../simulation/world/index.ts";

const labels = { variables: "Variables", generators: "Generators", rules: "Rules" };
export function simulationPanel(s) {
  const { config } = simulationSettings(s);
  return `<section>${kicker("Simulation clock")}<p>One tick every ${esc(config.clock?.tick)}${config.clock?.sim_per_tick ? " · " + esc(config.clock.sim_per_tick) + " of world time" : ""}</p>
    ${btn("simulation-settings", "Edit simulation", "settings", "button outline")}</section>
    <section class="world-sections">${simulationSections.map((key) => {
      const keys = Object.keys(config[key] || {});
      return `<div>${kicker(labels[key])}<p>${keys.length ? keys.map(esc).join(", ") : "None defined"}</p></div>`;
    }).join("")}</section><section>${kicker("Simulation packages")}${worldPackages.map((item) => {
      const transit = transportAction(s, item.id);
      if (transit) {
        const action = transit.note ? "<small>" + esc(transit.note) + "</small>" : btn(transit.action, transit.label, transit.icon, "button outline", item.id);
        return "<div><strong>" + esc(item.name) + "</strong><p>" + esc(item.description) + "</p>" + action + "</div>";
      }
      const installed = item.id === "daylight" ? daylightState(config, s.liveSession?.startMinute) !== "off" : forecastState(s, config).mode !== "off";
      return `<p>${esc(item.description)}</p>${installed ? "<small>Defined in this simulation</small>" : btn("world-package", "Add " + item.name.toLowerCase(), "plus", "button outline", item.id)}`;
    }).join("")}</section>`;
}
export function editSimulation(s, done) {
  const { config, sections } = simulationSettings(s);
  const clock = config.clock || {};
  const clockFields = field("Clock seed", "seed", clock.seed, { required: true }) +
    field("Tick interval", "tick", clock.tick, { required: true }) +
    field("World time per tick", "simTime", clock.sim_per_tick);
  const sectionFields = simulationSections.map((key, index) =>
    `<details class="simulation-field"${index === 0 ? " open" : ""}><summary>${labels[key]} · ${count(Object.keys(config[key] || {}).length, "entry", "entries")}</summary>${field(labels[key] + " (YAML)", key, sections[key], { area: true, rows: 5 })}</details>`,
  ).join("");
  modal("Edit simulation", clockFields + sectionFields, "Save simulation", (form) => {
    updateSimulation(s, Object.fromEntries(form));
    done();
  });
}
