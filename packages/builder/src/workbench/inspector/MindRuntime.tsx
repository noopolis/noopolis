// An AI agent's settings in the Mind tab: its model, memory and dreaming, and its full instructions. Every exported
// agent runs on Daimon, whose engine follows the model (exportedRuntime), so the only choice is the model, one of
// those set up in Settings > Providers. Every control writes the agent's Spawnfile fields through applyAgentSettings
// (docs/agent-config-map.md).
import * as React from "react";
import { clearAgentModel, daimonEngineFor, DEFAULT_RUNTIME, promptPreview, readAgentModel, setAgentModel, type Person, type Society } from "@noopolis/model";
import { Card, DocRow, InlineText, Row, Section, ToggleSwitch } from "@noopolis/ui/react";
import {
  agentSettings, applyAgentSettings, editProject, memorySettings, modelRef, ModelChoice, needsModel, openTextEditor, runtimeLabel,
  runtimeLines, runtimeName, splitRef, useConfiguredModels, useTechnicalDetails, type AgentSettings,
} from "../shared/index.ts";

const editAgent = (id: string, change: (person: Person, society: Society) => void): void =>
  editProject((society) => {
    const person = society.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person, society);
  });

// The agent's model. Picking one runs it on Daimon with the engine for that model; the export keeps only the
// provider and model id, keys and endpoints stay in this browser.
function ModelRow({ person, needs, fail }: { person: Person; needs: boolean; fail: (error: unknown) => void }): React.JSX.Element {
  const model = readAgentModel(person);
  const write = (ref: string): void => {
    try {
      editAgent(person.id, (p) => {
        if (!ref) return clearAgentModel(p);
        const { provider, model: name } = splitRef(ref);
        const kept = readAgentModel(p);
        const target = { provider, name, ...(kept?.provider === provider ? { auth: kept.auth, endpoint: kept.endpoint } : {}) };
        setAgentModel(p, target);
        if (runtimeName(p) === DEFAULT_RUNTIME)
          Object.assign(p, applyAgentSettings(p, { ...agentSettings(p), runtime: DEFAULT_RUNTIME, engine: daimonEngineFor(target) }));
      });
    } catch (error) { fail(error); }
  };
  const choice = <ModelChoice id="mind-model" name="model" label="Model" none="No model" value={model ? modelRef(model.provider, model.name) : ""} onChange={write} />;
  // With no model set up, the offer to set one up takes the card's full width.
  return <>
    {useConfiguredModels().length
      ? <Row label="Model" htmlFor="mind-model" hint="The models set up in Settings, Providers.">{choice}</Row>
      : <div className="mind-model-empty"><span className="ds-row-label">Model</span>{choice}</div>}
    {needs && <p className="ds-error" role="status" data-needs-model>No model picked, so this agent does not think when the session plays.</p>}
  </>;
}

const useApply = (person: Person): { apply: (next: Partial<AgentSettings>) => void; error: string; fail: (problem: unknown) => void } => {
  const [error, setError] = React.useState("");
  const fail = (problem: unknown): void => setError(problem instanceof Error ? problem.message : String(problem));
  const apply = (next: Partial<AgentSettings>): void => {
    try {
      editAgent(person.id, (p) => Object.assign(p, applyAgentSettings(p, { ...agentSettings(p), engine: undefined, ...next })));
      setError("");
    } catch (problem) { fail(problem); }
  };
  return { apply, error, fail };
};

/** The model an AI agent thinks with, for the card beside the AI switch, and what it runs on. */
export function ModelPick({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const { apply, error, fail } = useApply(person);
  const runtime = runtimeName(person);
  // A scripted voice, from an older design, keeps its lines.
  const editLines = (): void => {
    openTextEditor({
      title: "Speaking lines", subtitle: person.name + " · one line per round", value: runtimeLines(person).join("\n"), mono: true,
      hint: "What the scripted voice says, one line each round.",
      onSave: (text) => apply({ lines: text.split("\n") }),
    });
  };
  return <>
    {runtime === "scripted-voice"
      ? <DocRow title="Speaking lines" meta={runtimeLines(person).length + " lines"} preview={runtimeLines(person).join("\n")} missing="No speaking lines" hint="What the scripted voice says, one line each." onEdit={editLines} />
      : <ModelRow person={person} needs={needsModel(society, person)} fail={fail} />}
    <p className="ds-card-note" data-runtime={runtime}>{runtime === DEFAULT_RUNTIME ? "Runs on Daimon." : "Runs on " + runtimeLabel(person) + ", as imported."}</p>
    {error && <p className="ds-error" role="alert">{error}</p>}
  </>;
}

function MemoryCard({ person }: { person: Person }): React.JSX.Element {
  const { apply, error } = useApply(person);
  const settings = agentSettings(person);
  const memory = memorySettings(person);
  return (
    <Card>
      <div className="ds-switches">
        <ToggleSwitch label="Memory" description="Keeps notes from what happens and recalls them later."
          checked={settings.memory} onCheckedChange={(on) => apply({ memory: on, dreams: on && settings.dreams })} />
        <ToggleSwitch label="Dreaming" description="Now and then sorts older memories into fewer, clearer ones, like sleep."
          checked={settings.memory && settings.dreams} disabled={!settings.memory} onCheckedChange={(on) => apply({ dreams: on })} />
      </div>
      {settings.memory && settings.dreams && (
        <Row label="Dream every" htmlFor="mind-interval">
          <InlineText id="mind-interval" label="Dream interval" value={memory.interval} placeholder="24h" onCommit={(interval) => apply({ interval })} />
        </Row>
      )}
      {error && <p className="ds-error" role="alert">{error}</p>}
    </Card>
  );
}

// The full instructions the agent reads: written from its profile unless written by hand.
function Instructions({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const generated = promptPreview(society, person.id);
  const prose = (text: string): string => text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).join(" ");
  const open = (): void => {
    const old = person.prompt;
    openTextEditor({
      title: "Full instructions", subtitle: person.name, value: old ?? generated, mono: true,
      hint: "Everything this agent reads before it acts. Written from its profile until you change it here.",
      // An unchanged generated document stays generated.
      onSave: (text) => editAgent(person.id, (p) => {
        if (text === (p.prompt ?? generated)) return;
        p.prompt = text;
      }),
      reset: old !== undefined ? { label: "Write from the profile", onReset: () => editAgent(person.id, (p) => { delete p.prompt; }) } : undefined,
    });
  };
  return (
    <Card className="insp-docs">
      <DocRow title="Full instructions" meta={person.prompt === undefined ? "From the profile" : "Written by hand"} preview={prose(person.prompt ?? generated)}
        missing="No instructions" onEdit={open} />
    </Card>
  );
}

// An AI agent's memory switches and instructions; a body on simple rules has neither. Its model sits beside the AI
// switch (ModelPick).
export function MindRuntime({ society, person, llm }: { society: Society; person: Person; llm: boolean }): React.JSX.Element | null {
  // The instruction files are export internals: shown with technical details on.
  const technical = useTechnicalDetails();
  if (!llm) return null;
  return (
    <>
      <Section title="Memory" label="Memory"><MemoryCard person={person} /></Section>
      {technical && <Section title="Instructions"><Instructions society={society} person={person} /></Section>}
    </>
  );
}
