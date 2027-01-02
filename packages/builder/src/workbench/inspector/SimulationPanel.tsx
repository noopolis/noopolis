// The Simulation tab and its settings form.
import * as React from "react";
import { daylightState, forecastState, ownChoice, personalTransportPackage, setOwnChoice, type Society } from "@noopolis/model";
import { count } from "@noopolis/ui";
import { Action, Card, Chip, CodeEditor, countCodeEntries, Icon, LinkButton, Note, Row, Section, SegmentedTabs, ToggleSwitch, type TabOption } from "@noopolis/ui/react";
import {
  simulationSections,
  simulationSettings,
  transportAction,
  updateSimulation,
  worldPackages,
  type SimulationSection,
  type SimulationValues,
} from "../../simulation/world/index.ts";
import { editProject, openDialog, OWN_CHOICE_STEP_SECONDS, prioritizeProfileRun } from "../shared/index.ts";
import { forgetRun } from "../../simulation/live/index.ts";

const labels = { variables: "Variables", generators: "Generators", rules: "Rules" } as const;
const singulars = { variables: "variable", generators: "generator", rules: "rule" } as const;
const keysOf = (value: unknown): string[] => (value && typeof value === "object" ? Object.keys(value) : []);

const UNITS: Readonly<Record<string, string>> = { ms: "millisecond", s: "second", m: "minute", h: "hour", d: "day" };
/** "1s" as "1 second", "5m" as "5 minutes"; anything else as it stands. */
const inWords = (span: string): string => span.replace(/^([\d.]+)(ms|s|m|h|d)$/, (_, n: string, unit: string) => n + " " + UNITS[unit] + (n === "1" ? "" : "s"));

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

  // The saved steps belong to the other kind of people, so the session starts again.
  const decide = (on: boolean): void => {
    void forgetRun(s.id).catch(() => {});
    if (on) prioritizeProfileRun(s.id, on);
    editProject((society) => { setOwnChoice(society, on); return on ? "People decide for themselves. The session starts again." : "People follow their routine. The session starts again."; });
  };

  return (
    <>
      <Section title="People">
        <Card>
          <div className="ds-switches">
            <ToggleSwitch label="People decide for themselves" checked={ownChoice(s)} onCheckedChange={decide}
              description="Each person chooses what to do and say from their own needs, habits, ties and what they notice. No model is needed. Changing this starts the session again." />
          </div>
        </Card>
      </Section>

      <Section title="Simulation clock" action={<Action action="simulation-settings" label="Edit" icon="settings" className="ds-link" />}>
        <Card>
          <Row label="Real tick">{clock?.tick ? inWords(clock.tick) : "Default"}</Row>
          <Row label="World step">{ownChoice(s) ? inWords(OWN_CHOICE_STEP_SECONDS + "s") : clock?.sim_per_tick ? inWords(clock.sim_per_tick) : "Real time"}</Row>
        </Card>
      </Section>

      <Section title="World systems">
        <Card>
          {worldPackages.map((item) => {
            const transit = transportAction(s, item.id);
            let control: React.JSX.Element;
            let note: string | null = null;

            if (transit) {
              if ("note" in transit) {
                if (transit.note === "Defined in your Simfile") {
                  control = <Chip tone="brand">Built-in</Chip>;
                } else {
                  control = <Chip>Unavailable</Chip>;
                  note = transit.note;
                }
              } else if (transit.action === "remove-world-package") {
                const remove = <Action action={transit.action} label="Remove" icon="minus" className="ds-link" id={item.id} title={transit.label} />;
                control = item.id === personalTransportPackage.id ? (
                  <span className="insp-controls">
                    <Action action="personal-transport-settings" label="Edit" icon="settings" className="ds-link" title="Edit personal transport" />
                    {remove}
                  </span>
                ) : remove;
              } else {
                control = <Action action={transit.action} label="Add" icon="plus" className="ds-link" id={item.id} title={transit.label} />;
              }
            } else {
              const mode = item.id === "daylight"
                ? daylightState(config, s.liveSession?.startMinute)
                : forecastState(s, config).mode;
              if (mode === "native") {
                control = <Chip tone="brand">Built-in</Chip>;
              } else if (mode !== "off") {
                control = <Chip tone="green">Active</Chip>;
              } else {
                control = <Action action="world-package" label="Add" icon="plus" className="ds-link" id={item.id} title={"Add " + item.name.toLowerCase()} />;
              }
            }

            return (
              <Row key={item.id} label={item.name} hint={note ? item.description + " " + note : item.description}>
                {control}
              </Row>
            );
          })}
        </Card>
      </Section>

      <Section title="Engine schema" action={
        <LinkButton aria-expanded={schemaOpen} onClick={() => setSchemaOpen((open) => !open)}>
          {schemaOpen ? "Hide" : "Show"}
        </LinkButton>
      }>
        <Card>
          <Row label="Defined">{schemaSummary}</Row>
          {schemaOpen && sectionEntries.map(({ key, label, keys }) => (
            <Row key={key} label={label}>
              {keys.length ? (
                <span className="insp-chips">{keys.map((name) => <Chip key={name} mono title={name}>{name}</Chip>)}</span>
              ) : "None defined"}
            </Row>
          ))}
        </Card>
      </Section>

      <Section title="App preferences" action={<Action action="app-settings" label="Settings" icon="cog" className="ds-link" />}>
        <Note>Display quality, camera transitions and the city minimap are configured in Settings.</Note>
      </Section>
    </>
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
