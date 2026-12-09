// The exported agent in the Mind tab: runtime, Daimon engine, model, Mneme memory and dreaming, and the identity
// documents. Every control writes the agent's Spawnfile fields (docs/agent-config-map.md) through applyAgentSettings.
import * as React from "react";
import { clearAgentModel, promptPreview, readAgentModel, setAgentModel, type Person, type Society } from "@noopolis/model";
import { ToggleSwitch } from "../../ui/components.ts";
import {
  agentSettings, applyAgentSettings, daimonEngine, daimonEngines, editProject, memorySettings, openTextEditor, runtimeLabel,
  runtimeLines, runtimeName, runtimes, type AgentSettings,
} from "../shared/index.ts";
import { Card, DocRow, InlineText, Row, Section } from "./kit.tsx";

const editAgent = (id: string, change: (person: Person, society: Society) => void): void =>
  editProject((society) => {
    const person = society.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person, society);
  });

// Model providers Spawnfile knows without an endpoint (SPEC 2.5); a declared one outside the list is kept.
const PROVIDERS = ["anthropic", "openai", "google", "xai", "openrouter"];

function ModelRows({ person, fail }: { person: Person; fail: (error: unknown) => void }): React.JSX.Element {
  const model = readAgentModel(person);
  const [provider, setProvider] = React.useState(model?.provider ?? "");
  React.useEffect(() => setProvider(model?.provider ?? ""), [model?.provider]);
  const providers = provider && !PROVIDERS.includes(provider) ? [provider, ...PROVIDERS] : PROVIDERS;
  const write = (nextProvider: string, name: string): void => {
    try {
      editAgent(person.id, (p) => {
        if (!nextProvider || !name) return clearAgentModel(p);
        const kept = readAgentModel(p);
        setAgentModel(p, { provider: nextProvider, name, ...(kept?.provider === nextProvider ? { auth: kept.auth, endpoint: kept.endpoint } : {}) });
      });
    } catch (error) { fail(error); }
  };
  return (
    <>
      <Row label="Model" htmlFor="mind-provider">
        <select id="mind-provider" className="insp-inline" aria-label="Model provider" value={provider}
          onChange={(event) => { setProvider(event.target.value); if (!event.target.value || model?.name) write(event.target.value, model?.name ?? ""); }}>
          <option value="">Runtime default</option>
          {providers.map((id) => <option key={id} value={id}>{id}</option>)}
        </select>
      </Row>
      {provider && (
        <Row label="Model name" htmlFor="mind-model-name">
          <InlineText id="mind-model-name" label="Model name" value={model?.name ?? ""} placeholder="claude-sonnet-4-5"
            onCommit={(name) => write(provider, name)} />
        </Row>
      )}
    </>
  );
}

function RuntimeCard({ person }: { person: Person }): React.JSX.Element {
  const [error, setError] = React.useState("");
  const settings = agentSettings(person);
  const memory = memorySettings(person);
  const runtime = runtimeName(person);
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
      <Row label="Runtime" htmlFor="mind-runtime"
        hint={adapter ? "Export saves this target. Compiling it needs a compatible Spawnfile adapter." : undefined}>
        <select id="mind-runtime" className="insp-inline" aria-label="Runtime" value={runtime}
          onChange={(event) => (event.target.value === "scripted-voice" && !runtimeLines(person).length
            ? editLines(event.target.value) : apply({ runtime: event.target.value }))}>
          {choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </Row>
      {runtime === "daimon" && (
        <Row label="Engine" htmlFor="mind-engine">
          <select id="mind-engine" className="insp-inline" aria-label="Daimon engine" value={daimonEngine(person)}
            onChange={(event) => apply({ engine: event.target.value })}>
            {daimonEngines.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Row>
      )}
      {runtime === "scripted-voice"
        ? <DocRow title="Speaking lines" meta={runtimeLines(person).length + " lines"} preview={runtimeLines(person).join("\n")} missing="No speaking lines" hint="What the scripted voice says, one line each." onEdit={() => editLines()} />
        : <ModelRows person={person} fail={fail} />}
      <div className="insp-switches">
        <ToggleSwitch label="Mneme memory" description="Keeps personal notes and recall across runs."
          checked={settings.memory} onCheckedChange={(on) => apply({ memory: on, dreams: on && settings.dreams })} />
        <ToggleSwitch label="Dreaming" description={runtime === "daimon" ? "Asks Daimon to consolidate older memories on a schedule." : "Consolidates older memories on a schedule."}
          checked={settings.memory && settings.dreams} disabled={!settings.memory} onCheckedChange={(on) => apply({ dreams: on })} />
      </div>
      {settings.memory && settings.dreams && (
        <Row label="Dream every" htmlFor="mind-interval">
          <InlineText id="mind-interval" label="Dream interval" value={memory.interval} placeholder="24h" onCommit={(interval) => apply({ interval })} />
        </Row>
      )}
      {error && <p className="insp-error" role="alert">{error}</p>}
    </Card>
  );
}

// A Markdown document's opening prose, without its headings, for the short preview.
const prose = (text: string): string => text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).join(" ");

type Doc = "prompt" | "soul" | "seed";
const DOCS: readonly { key: Doc; file: string; title: string; hint: string; tip: string }[] = [
  { key: "prompt", file: "AGENTS.md", title: "Instructions", hint: "agents/<id>/AGENTS.md, the system document.", tip: "" },
  { key: "soul", file: "SOUL.md", title: "Soul", hint: "agents/<id>/SOUL.md: personality, voice and tone.", tip: "Add one for a distinct voice." },
  { key: "seed", file: "MEMORY.md", title: "Starting memory", hint: "agents/<id>/MEMORY.md: what the agent remembers on its first wake.", tip: "The agent starts with no memory." },
];

function Documents({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const generated = promptPreview(society, person.id);
  const open = (doc: (typeof DOCS)[number]): void => {
    const old = person[doc.key];
    const base = doc.key === "prompt" ? generated : "";
    openTextEditor({
      title: doc.file, subtitle: person.name + " · " + doc.title, value: old ?? base, mono: true, hint: doc.hint.replace("<id>", person.id),
      // An unchanged generated document stays generated, as the edit form kept it.
      onSave: (text) => editAgent(person.id, (p) => {
        if (text === (p[doc.key] ?? base)) return;
        p[doc.key] = text;
      }),
      reset: doc.key === "prompt" && old !== undefined
        ? { label: "Use generated", onReset: () => editAgent(person.id, (p) => { delete p.prompt; }) } : undefined,
    });
  };
  return (
    <Card className="insp-docs">
      {DOCS.map((doc) => (
        <DocRow key={doc.key} title={doc.file} meta={doc.key === "prompt" && person.prompt === undefined ? "Generated" : doc.title}
          preview={prose(doc.key === "prompt" ? person.prompt ?? generated : person[doc.key] ?? "")} missing={"No " + doc.file} hint={doc.tip} onEdit={() => open(doc)} />
      ))}
    </Card>
  );
}

// The exported agent's settings. An LLM agent runs on them in this browser, so they show open; other bodies show a
// one-line summary that opens the same controls.
export function MindRuntime({ society, person, llm }: { society: Society; person: Person; llm: boolean }): React.JSX.Element {
  const memory = memorySettings(person);
  const [shown, setShown] = React.useState(false);
  const open = llm || shown;
  const summary = "Exports on " + runtimeLabel(person) + " with Mneme memory " + (memory.enabled ? "on" : "off") + ".";
  return (
    <>
      <Section title="Exported agent" action={llm ? undefined : (
        <button type="button" className="insp-link" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "Hide settings" : "Show settings"}</button>
      )}>
        {open && <RuntimeCard person={person} />}
        <p className="insp-note" data-export-memory={memory.enabled ? "on" : "off"}>
          {summary} {llm ? "Browser memories below stay in this browser." : "Only an LLM agent body runs on these settings in this browser."}
        </p>
      </Section>
      {open && <Section title="Documents"><Documents society={society} person={person} /></Section>}
    </>
  );
}
