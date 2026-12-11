// The exported LLM agent in the Mind tab: runtime, Daimon engine, model, Mneme memory and dreaming, and the identity
// documents. Every control writes the agent's Spawnfile fields (docs/agent-config-map.md) through applyAgentSettings.
import * as React from "react";
import { clearAgentModel, promptPreview, readAgentModel, setAgentModel, type Person, type Society } from "@noopolis/model";
import { Card, DocRow, InlineText, Row, Section, ToggleSwitch } from "@noopolis/ui/react";
import {
  agentSettings, applyAgentSettings, daimonEngine, daimonEngines, editProject, memorySettings, modelRef, ModelChoice, openTextEditor,
  needsModel, runtimeLabel, runtimeLines, runtimeName, runtimes, splitRef, useTechnicalDetails, type AgentSettings,
} from "../shared/index.ts";

const editAgent = (id: string, change: (person: Person, society: Society) => void): void =>
  editProject((society) => {
    const person = society.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person, society);
  });

// The agent's model: one of the models set up in Settings > Providers. The export keeps only the provider and
// model id; keys and endpoints stay in this browser.
function ModelRows({ person, needs, fail }: { person: Person; needs: boolean; fail: (error: unknown) => void }): React.JSX.Element {
  const model = readAgentModel(person);
  const write = (ref: string): void => {
    try {
      editAgent(person.id, (p) => {
        if (!ref) return clearAgentModel(p);
        const { provider, model: name } = splitRef(ref);
        const kept = readAgentModel(p);
        setAgentModel(p, { provider, name, ...(kept?.provider === provider ? { auth: kept.auth, endpoint: kept.endpoint } : {}) });
      });
    } catch (error) { fail(error); }
  };
  return <>
    <Row label="Model" htmlFor="mind-model">
      <ModelChoice id="mind-model" name="model" label="Model" none="No model" value={model ? modelRef(model.provider, model.name) : ""} onChange={write} />
    </Row>
    {needs && <p className="ds-error" role="status" data-needs-model>No model picked, so this agent does not think when the session plays. Pick one above.</p>}
  </>;
}

function RuntimeCard({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const [error, setError] = React.useState("");
  const settings = agentSettings(person);
  const memory = memorySettings(person);
  const runtime = runtimeName(person);
  // The runtime and engine are export internals: shown with technical details on.
  const technical = useTechnicalDetails();
  const fail = (problem: unknown): void => setError(problem instanceof Error ? problem.message : String(problem));
  const apply = (next: Partial<AgentSettings>): void => {
    try {
      editAgent(person.id, (p) => Object.assign(p, applyAgentSettings(p, { ...agentSettings(p), engine: undefined, ...next })));
      setError("");
    } catch (problem) { fail(problem); }
  };
  const editLines = (then?: string): void => {
    openTextEditor({
      title: "Speaking lines", subtitle: person.name + " · one line per round", value: runtimeLines(person).join("\n"), mono: true,
      hint: "Saved as runtime.options.lines in the agent's Spawnfile.",
      onSave: (text) => editAgent(person.id, (p) => Object.assign(p, applyAgentSettings(p, { ...agentSettings(p), engine: undefined, runtime: then ?? "scripted-voice", lines: text.split("\n") }))),
    });
  };
  const choices = runtimes.some(([id]) => id === runtime) ? runtimes : [...runtimes, [runtime, runtime] as const];
  const adapter = runtimes.find(([id]) => id === runtime)?.[2];
  return (
    <Card>
      {technical && <Row label="Runtime" htmlFor="mind-runtime"
        hint={adapter ? "Export saves this target. Compiling it needs a compatible Spawnfile adapter." : undefined}>
        <select id="mind-runtime" className="ds-inline" aria-label="Runtime" value={runtime}
          onChange={(event) => (event.target.value === "scripted-voice" && !runtimeLines(person).length
            ? editLines(event.target.value) : apply({ runtime: event.target.value }))}>
          {choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </Row>}
      {technical && runtime === "daimon" && (
        <Row label="Engine" htmlFor="mind-engine">
          <select id="mind-engine" className="ds-inline" aria-label="Daimon engine" value={daimonEngine(person)}
            onChange={(event) => apply({ engine: event.target.value })}>
            {daimonEngines.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Row>
      )}
      {runtime === "scripted-voice"
        ? <DocRow title="Speaking lines" meta={runtimeLines(person).length + " lines"} preview={runtimeLines(person).join("\n")} missing="No speaking lines" hint="What the scripted voice says, one line each." onEdit={() => editLines()} />
        : <ModelRows person={person} needs={needsModel(society, person)} fail={fail} />}
      <div className="ds-switches">
        <ToggleSwitch label={technical ? "Mneme memory" : "Memory"} description="Keeps personal notes and recall across runs."
          checked={settings.memory} onCheckedChange={(on) => apply({ memory: on, dreams: on && settings.dreams })} />
        <ToggleSwitch label="Dreaming" description={technical && runtime === "daimon" ? "Asks Daimon to consolidate older memories on a schedule." : "Sums up older memories on a schedule."}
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

// The system document: generated from the profile unless written by hand. The voice and starting memory have their own sections.
function Documents({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const generated = promptPreview(society, person.id);
  const prose = (text: string): string => text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).join(" ");
  const open = (): void => {
    const old = person.prompt;
    openTextEditor({
      title: "AGENTS.md", subtitle: person.name + " · Instructions", value: old ?? generated, mono: true, hint: "agents/" + person.id + "/AGENTS.md, the system document.",
      // An unchanged generated document stays generated, as the edit form kept it.
      onSave: (text) => editAgent(person.id, (p) => {
        if (text === (p.prompt ?? generated)) return;
        p.prompt = text;
      }),
      reset: old !== undefined ? { label: "Use generated", onReset: () => editAgent(person.id, (p) => { delete p.prompt; }) } : undefined,
    });
  };
  return (
    <Card className="insp-docs">
      <DocRow title="AGENTS.md" meta={person.prompt === undefined ? "Generated" : "Instructions"} preview={prose(person.prompt ?? generated)}
        missing="No AGENTS.md" onEdit={open} />
    </Card>
  );
}

// The exported agent's settings, for an LLM agent only: a mechanical NPC has no runtime, model, memory or documents.
export function MindRuntime({ society, person, llm }: { society: Society; person: Person; llm: boolean }): React.JSX.Element {
  const technical = useTechnicalDetails();
  if (!llm) {
    return (
      <Section title="Exported agent">
        <p className="ds-note" data-export-agent="none">{technical
          ? "A mechanical NPC exports no agent. Make it an LLM agent to give it a runtime, model and memory."
          : "An agent on a routine exports with no model. Choose AI model to give it a model and memory."}</p>
      </Section>
    );
  }
  const memory = memorySettings(person);
  return (
    <>
      <Section title="Exported agent">
        <RuntimeCard society={society} person={person} />
        <p className="ds-note" data-export-memory={memory.enabled ? "on" : "off"}>
          {technical ? "Exports on " + runtimeLabel(person) + " with Mneme memory " + (memory.enabled ? "on" : "off") + "."
            : "Exports with memory " + (memory.enabled ? "on" : "off") + "."} Browser memories below stay in this browser.
        </p>
      </Section>
      {technical && <Section title="Documents"><Documents society={society} person={person} /></Section>}
    </>
  );
}
