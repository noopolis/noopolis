// The Simulation tab and its settings form.
import * as React from "react";
import { daylightState, forecastState, type Society } from "@noopolis/model";
import { count } from "../../ui/index.ts";
import { Action, Field } from "../../ui/components.ts";
import { simulationSections, simulationSettings, transportAction, updateSimulation, worldPackages } from "../../simulation/world/index.ts";
import { Kicker, modal, textValue } from "../shared/index.ts";
import { DisplayQuality } from "./DisplayQuality.tsx";

const labels = { variables: "Variables", generators: "Generators", rules: "Rules" } as const;
const keysOf = (value: unknown): string[] => (value && typeof value === "object" ? Object.keys(value) : []);

export function SimulationPanel({ s }: { s: Society }): React.JSX.Element {
  const { config } = simulationSettings(s);
  const clock = config.clock;
  return (
    <>
      <section>
        <Kicker>Simulation clock</Kicker>
        <p>One tick every {clock?.tick}{clock?.sim_per_tick ? " · " + clock.sim_per_tick + " of world time" : ""}</p>
        <Action action="simulation-settings" label="Edit simulation" icon="settings" className="button outline" canvas />
      </section>
      <section className="world-sections">
        {simulationSections.map((key) => {
          const keys = keysOf(config[key]);
          return <div key={key}><Kicker>{labels[key]}</Kicker><p>{keys.length ? keys.join(", ") : "None defined"}</p></div>;
        })}
      </section>
      <section>
        <Kicker>Simulation packages</Kicker>
        {worldPackages.map((item) => {
          const transit = transportAction(s, item.id);
          if (transit) {
            return (
              <div key={item.id}>
                <strong>{item.name}</strong><p>{item.description}</p>
                {"note" in transit ? <small>{transit.note}</small> : (
                  <Action action={transit.action} label={transit.label} icon={transit.icon} className="button outline" id={item.id} canvas />
                )}
              </div>
            );
          }
          const installed = item.id === "daylight" ? daylightState(config, s.liveSession?.startMinute) !== "off" : forecastState(s, config).mode !== "off";
          return (
            <React.Fragment key={item.id}>
              <p>{item.description}</p>
              {installed ? <small>Defined in this simulation</small> : (
                <Action action="world-package" label={"Add " + item.name.toLowerCase()} icon="plus" className="button outline" id={item.id} canvas />
              )}
            </React.Fragment>
          );
        })}
      </section>
      <DisplayQuality />
    </>
  );
}

export function editSimulation(s: Society, done: () => void): void {
  const { config, sections } = simulationSettings(s);
  const clock = config.clock;
  modal("Edit simulation", (
    <>
      <Field title="Clock seed" name="seed" value={clock?.seed} required />
      <Field title="Tick interval" name="tick" value={clock?.tick} required />
      <Field title="World time per tick" name="simTime" value={clock?.sim_per_tick} />
      {simulationSections.map((key, index) => (
        <details key={key} className="simulation-field" open={index === 0}>
          <summary>{labels[key]} · {count(keysOf(config[key]).length, "entry", "entries")}</summary>
          <Field title={labels[key] + " (YAML)"} name={key} value={sections[key]} area rows={5} />
        </details>
      ))}
    </>
  ), "Save simulation", (form) => {
    updateSimulation(s, {
      seed: textValue(form, "seed"), tick: textValue(form, "tick"), simTime: textValue(form, "simTime"),
      variables: String(form.get("variables") ?? ""), generators: String(form.get("generators") ?? ""), rules: String(form.get("rules") ?? ""),
    });
    done();
  });
}
