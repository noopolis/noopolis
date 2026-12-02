// The Simulation tab and its settings form.
import * as React from "react";
import { daylightState, forecastState, type Society } from "@noopolis/model";
import { count, type IconName } from "../../ui/index.ts";
import { Action, Field, Icon } from "../../ui/components.ts";
import { simulationSections, simulationSettings, transportAction, updateSimulation, worldPackages } from "../../simulation/world/index.ts";
import { Kicker, modal, textValue } from "../shared/index.ts";
import { DisplayQuality } from "./DisplayQuality.tsx";

const labels = { variables: "Variables", generators: "Generators", rules: "Rules" } as const;
const singulars = { variables: "variable", generators: "generator", rules: "rule" } as const;
const keysOf = (value: unknown): string[] => (value && typeof value === "object" ? Object.keys(value) : []);

function packageIcon(id: string): IconName {
  if (id === "weather") return "globe";
  if (id === "daylight") return "sun";
  if (id === "bus-service") return "bus";
  if (id === "rail-service") return "train";
  return "layers";
}

export function SimulationPanel({ s }: { s: Society }): React.JSX.Element {
  const [schemaOpen, setSchemaOpen] = React.useState(false);
  const { config } = simulationSettings(s);
  const clock = config.clock;
  const sectionEntries = simulationSections.map((key) => ({
    key,
    label: labels[key],
    singular: singulars[key],
    keys: keysOf(config[key]),
  }));
  const schemaSummary = sectionEntries
    .map(({ keys, singular, key }) => count(keys.length, singular, key))
    .join(" · ");

  return (
    <div className="sim-panel">
      <section className="sim-card sim-clock-card">
        <div className="sim-card-head">
          <div className="sim-card-title">
            <Icon name="clock" />
            <Kicker>Simulation clock</Kicker>
          </div>
          <Action action="simulation-settings" label="Edit" icon="settings" className="sim-pill-btn" />
        </div>
        <div className="sim-clock-stats">
          <div className="sim-stat">
            <span>Real tick</span>
            <strong>{clock?.tick ? clock.tick + " real" : "Default"}</strong>
          </div>
          <div className="sim-stat">
            <span>World step</span>
            <strong>{clock?.sim_per_tick ? clock.sim_per_tick + " world" : "Real time"}</strong>
          </div>
        </div>
      </section>

      <section className="sim-group">
        <Kicker>Simulation packages</Kicker>
        <div className="sim-pkg-list">
          {worldPackages.map((item) => {
            const transit = transportAction(s, item.id);
            let control: React.JSX.Element;
            let note: string | null = null;

            if (transit) {
              if ("note" in transit) {
                if (transit.note === "Defined in your Simfile") {
                  control = <span className="sim-badge is-builtin">Built-in</span>;
                } else {
                  control = <span className="sim-badge is-muted">Unavailable</span>;
                  note = transit.note;
                }
              } else if (transit.action === "remove-world-package") {
                control = (
                  <Action
                    action={transit.action}
                    label="Remove"
                    icon="minus"
                    className="sim-pill-btn is-remove"
                    id={item.id}
                    title={transit.label}
                  />
                );
              } else {
                control = (
                  <Action
                    action={transit.action}
                    label="Add"
                    icon="plus"
                    className="sim-pill-btn is-add"
                    id={item.id}
                    title={transit.label}
                  />
                );
              }
            } else {
              const mode = item.id === "daylight"
                ? daylightState(config, s.liveSession?.startMinute)
                : forecastState(s, config).mode;
              if (mode === "native") {
                control = <span className="sim-badge is-builtin">Built-in</span>;
              } else if (mode !== "off") {
                control = <span className="sim-badge is-active">Active</span>;
              } else {
                control = (
                  <Action
                    action="world-package"
                    label="Add"
                    icon="plus"
                    className="sim-pill-btn is-add"
                    id={item.id}
                    title={"Add " + item.name.toLowerCase()}
                  />
                );
              }
            }

            return (
              <article key={item.id} className="sim-card sim-pkg-card">
                <div className="sim-pkg-head">
                  <div className="sim-pkg-title">
                    <span className="sim-pkg-icon" aria-hidden="true">
                      <Icon name={packageIcon(item.id)} />
                    </span>
                    <strong>{item.name}</strong>
                  </div>
                  {control}
                </div>
                <p className="sim-pkg-desc">{item.description}</p>
                {note && <p className="sim-pkg-note">{note}</p>}
              </article>
            );
          })}
        </div>
      </section>

      <section className="sim-card sim-schema-card">
        <button
          type="button"
          className="sim-schema-toggle"
          aria-expanded={schemaOpen}
          onClick={() => setSchemaOpen((open) => !open)}
        >
          <div className="sim-schema-summary">
            <Kicker>Engine schema</Kicker>
            <span>{schemaSummary}</span>
          </div>
          <span className={"sim-chevron" + (schemaOpen ? " is-open" : "")} aria-hidden="true">
            <Icon name="down" />
          </span>
        </button>
        {schemaOpen && (
          <div className="sim-schema-body">
            {sectionEntries.map(({ key, label, keys }) => (
              <div key={key} className="sim-schema-section">
                <div className="sim-schema-section-head">
                  <strong>{label}</strong>
                  <small>{keys.length}</small>
                </div>
                {keys.length ? (
                  <div className="sim-chip-list">
                    {keys.map((name) => (
                      <span key={name} className="sim-chip" title={name}>{name}</span>
                    ))}
                  </div>
                ) : (
                  <p className="sim-schema-empty">None defined</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <DisplayQuality />
    </div>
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
