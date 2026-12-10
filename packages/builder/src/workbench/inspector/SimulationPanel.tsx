// The Simulation tab and its settings form.
import * as React from "react";
import { daylightState, forecastState, personalTransportPackage, type Society } from "@noopolis/model";
import { count, type IconName } from "../../ui/index.ts";
import { Action, CodeEditor, Icon, SegmentedTabs, countCodeEntries, type TabOption } from "../../ui/components.ts";
import {
  simulationSections,
  simulationSettings,
  transportAction,
  updateSimulation,
  worldPackages,
  type SimulationSection,
  type SimulationValues,
} from "../../simulation/world/index.ts";
import { Kicker, openDialog } from "../shared/index.ts";

const labels = { variables: "Variables", generators: "Generators", rules: "Rules" } as const;
const singulars = { variables: "variable", generators: "generator", rules: "rule" } as const;
const keysOf = (value: unknown): string[] => (value && typeof value === "object" ? Object.keys(value) : []);

function packageIcon(id: string): IconName {
  if (id === "weather") return "globe";
  if (id === "daylight") return "sun";
  if (id === "bus-service") return "bus";
  if (id === "rail-service") return "train";
  if (id === personalTransportPackage.id) return "car";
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
                const remove = (
                  <Action
                    action={transit.action}
                    label="Remove"
                    icon="minus"
                    className="sim-pill-btn is-remove"
                    id={item.id}
                    title={transit.label}
                  />
                );
                control = item.id === personalTransportPackage.id ? (
                  <span className="sim-pkg-actions">
                    <Action action="personal-transport-settings" label="Edit" icon="settings" className="sim-pill-btn" title="Edit personal transport" />
                    {remove}
                  </span>
                ) : remove;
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

      <section className="sim-card sim-quality-card">
        <div className="sim-card-head">
          <Kicker>App preferences</Kicker>
          <Action action="app-settings" label="Settings" icon="cog" className="sim-pill-btn" />
        </div>
        <p className="sim-card-note">Display quality, camera transitions and the city minimap are configured in Settings.</p>
      </section>
    </div>
  );
}

type EditTab = "clock" | SimulationSection;

const sectionPlaceholders: Record<SimulationSection, string> = {
  variables: "temperature:\n  scope: global\n  initial: 20",
  generators: "daily_drift:\n  every: 10m\n  set:\n    temperature: 21",
  rules: "rain_alert:\n  when: temperature < 10\n  emit: cold_snap",
};

function isEditTab(value: string): value is EditTab {
  return value === "clock" || value === "variables" || value === "generators" || value === "rules";
}

function EditSimulationDialog({ s, done }: { s: Society; done: () => void }): React.JSX.Element {
  const initial = React.useMemo(() => simulationSettings(s), [s]);
  const [tab, setTab] = React.useState<EditTab>("clock");
  const [draft, setDraft] = React.useState<SimulationValues>(() => ({
    seed: initial.config.clock?.seed ?? "",
    tick: initial.config.clock?.tick ?? "",
    simTime: initial.config.clock?.sim_per_tick ?? "",
    variables: initial.sections.variables,
    generators: initial.sections.generators,
    rules: initial.sections.rules,
  }));
  const [error, setError] = React.useState<string | null>(null);

  const counts = React.useMemo(
    () => ({
      variables: countCodeEntries(draft.variables, "yaml") ?? keysOf(initial.config.variables).length,
      generators: countCodeEntries(draft.generators, "yaml") ?? keysOf(initial.config.generators).length,
      rules: countCodeEntries(draft.rules, "yaml") ?? keysOf(initial.config.rules).length,
    }),
    [draft.variables, draft.generators, draft.rules, initial.config.variables, initial.config.generators, initial.config.rules],
  );

  const tabOptions: TabOption[] = [
    { value: "clock", label: "Clock" },
    { value: "variables", label: "Variables", count: counts.variables },
    { value: "generators", label: "Generators", count: counts.generators },
    { value: "rules", label: "Rules", count: counts.rules },
  ];

  function close(node: Element): void {
    node.closest("dialog")?.close();
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    try {
      updateSimulation(s, draft);
      done();
      close(event.currentTarget);
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : String(problem);
      setError(message);
      const sectionMatch = simulationSections.find((sec) => message.toLowerCase().startsWith(sec));
      if (sectionMatch) {
        setTab(sectionMatch);
      } else if (/seed|duration|tick/i.test(message)) {
        setTab("clock");
      }
    }
  }

  return (
    <form className="sim-edit-form" onSubmit={handleSubmit}>
      <header className="form-head sim-edit-head">
        <div className="sim-edit-title">
          <h2 id="form-title">Edit simulation</h2>
        </div>
        <button type="button" className="icon-btn cancel" aria-label="Close" onClick={(e) => close(e.currentTarget)}>
          <Icon name="x" />
        </button>
      </header>

      <div className="sim-edit-tabs-bar">
        <SegmentedTabs
          value={tab}
          onChange={(next) => {
            if (isEditTab(next)) {
              setTab(next);
              setError(null);
            }
          }}
          options={tabOptions}
          label="Simulation sections"
          className="sim-edit-tabs"
        />
      </div>

      <div className="form-body sim-edit-body">
        {tab === "clock" ? (
          <div className="sim-edit-clock">
            <label className="field">
              <span>Clock seed</span>
              <input
                name="seed"
                value={draft.seed}
                required
                placeholder="e.g. 42 or amsterdam"
                onChange={(e) => setDraft((prev) => ({ ...prev, seed: e.target.value }))}
              />
            </label>
            <div className="sim-edit-grid">
              <label className="field">
                <span>Tick interval</span>
                <input
                  name="tick"
                  value={draft.tick}
                  required
                  placeholder="e.g. 1s"
                  onChange={(e) => setDraft((prev) => ({ ...prev, tick: e.target.value }))}
                />
              </label>
              <label className="field">
                <span>World time per tick</span>
                <input
                  name="simTime"
                  value={draft.simTime}
                  placeholder="Leave blank for real time"
                  onChange={(e) => setDraft((prev) => ({ ...prev, simTime: e.target.value }))}
                />
              </label>
            </div>
            <p className="sim-edit-hint">
              Use durations such as 500ms, 1s, 10m, or 2h. Leave world time per tick blank to run in real time.
            </p>
          </div>
        ) : (
          <CodeEditor
            key={tab}
            name={tab}
            language="yaml"
            label={labels[tab]}
            value={draft[tab]}
            placeholder={sectionPlaceholders[tab]}
            requireMapping
            minHeight={340}
            onChange={(next) => setDraft((prev) => ({ ...prev, [tab]: next }))}
          />
        )}
        {error && (
          <p className="form-error sim-edit-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <footer className="form-foot sim-edit-foot">
        <button type="button" className="button quiet cancel" onClick={(e) => close(e.currentTarget)}>
          Cancel
        </button>
        <button type="submit" className="button ink">
          Save simulation
        </button>
      </footer>
    </form>
  );
}

export function editSimulation(s: Society, done: () => void): void {
  openDialog(<EditSimulationDialog s={s} done={done} />);
}
