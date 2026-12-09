// An agent's Mind tab: where it is now, its body and voice for this browser's runs, the agent it exports as, and
// what its mind did here (Moltnet messages, Mneme memories). Loaded on demand.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { SegmentedTabs, ToggleSwitch } from "../../ui/components.ts";
import { agentMinds, askMind, defaultMind, liveWhereabouts, onLiveFrame, onMindEvent, saveAgentMind, type AgentMind, type MindBody, type MindHistory, type MindMemory, type ViewState } from "../shared/index.ts";
import { Card, Row, Section, TabFrame } from "./kit.tsx";
import { Conversations, Memories } from "./MindActivity.tsx";
import { MindRuntime } from "./MindRuntime.tsx";
import { RecallPacket } from "./Overview.tsx";

const BODIES = [
  { value: "mechanical", label: "Mechanical" },
  { value: "custom", label: "Custom code" },
  { value: "llm", label: "LLM agent" },
] as const;

const BODY_NOTES: Record<MindBody, string> = {
  mechanical: "Follows fixed or seeded rules. No model.",
  custom: "A small habit model in the browser. No reasoning.",
  llm: "A model decides, talks on Moltnet and keeps memories.",
};

const isBody = (value: string): value is MindBody => BODIES.some((body) => body.value === value);

// Where the agent is in the running city, from the last live frame.
function Now({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onLiveFrame((projectId) => { if (projectId === society.id) redraw(); }), [society.id]);
  const seen = liveWhereabouts(society.id, person.id);
  const where = seen?.where;
  const name = (id: string | undefined): string =>
    [...society.teams, ...(society.outdoorPlaces ?? [])].find((place) => place.id === id)?.name ?? id ?? "";
  const text = !where ? "Not in the running city" : where.place ? "At " + name(where.place) : "Walking to " + name(where.to);
  const progress = where && !where.place && where.progress !== undefined ? Math.round(where.progress * 100) : null;
  return (
    <div className="mind-now" data-mind-now data-tick={seen?.tick ?? ""} data-place={where?.place ?? ""} data-to={where?.to ?? ""}
      data-progress={where?.progress ?? ""} data-state={!where ? "away" : where.place ? "at" : "moving"}>
      <span className="mind-now-dot" aria-hidden="true" />
      <b className="t-clip" title={text}>{text}</b>
      {progress !== null && <span className="mind-now-bar" aria-label={progress + "% of the way"}><i style={{ width: progress + "%" }} /></span>}
      {seen?.time && <time>{seen.time}</time>}
    </div>
  );
}

export function MindProfile({ society, person, ui }: { society: Society; person: Person; ui: ViewState }): React.JSX.Element {
  const [mind, setMind] = React.useState<AgentMind>(() => ({ ...defaultMind, ...agentMinds(society.id)[person.id] }));
  const [history, setHistory] = React.useState<MindHistory>({ messages: [], contacts: [] });
  const [memories, setMemories] = React.useState<MindMemory[] | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => setMind({ ...defaultMind, ...agentMinds(society.id)[person.id] }), [society.id, person.id]);
  const loadHistory = React.useCallback(() => {
    void askMind(society.id, { op: "history", agent: person.id }).then((value) => setHistory(value as MindHistory), (failure: unknown) => setError(String(failure)));
  }, [society.id, person.id]);
  const loadMemories = React.useCallback(() => {
    void askMind(society.id, { op: "memories", agent: person.id }).then((value) => setMemories(value as MindMemory[]), (failure: unknown) => setError(String(failure)));
  }, [society.id, person.id]);
  React.useEffect(() => { loadHistory(); loadMemories(); }, [loadHistory, loadMemories]);
  React.useEffect(() => onMindEvent((projectId, event) => {
    if (projectId !== society.id || event.kind !== "act") return;
    loadHistory();
    if (event.agent === person.id) loadMemories();
  }), [society.id, person.id, loadHistory, loadMemories]);

  function change(next: Partial<AgentMind>): void {
    const updated = { ...mind, ...next };
    setMind(updated);
    saveAgentMind(society.id, person.id, updated);
  }
  async function saveMemory(id: string, text: string): Promise<void> {
    try {
      await askMind(society.id, { op: "edit-memory", agent: person.id, memoryId: id, text });
      setError("");
    } finally {
      loadMemories();
    }
  }
  async function addMemory(text: string): Promise<void> {
    await askMind(society.id, { op: "add-memory", agent: person.id, text });
    loadMemories();
  }

  return (
    <TabFrame label="Mind">
      <section className="mind-profile insp-stack" aria-label={"Mind of " + person.name} data-mind-body={mind.body} data-mind-voice={mind.voice ? "narrator" : "none"}>
        <Now society={society} person={person} />
        <Section title="Body" label="Body">
          <SegmentedTabs label="Body" value={mind.body} options={BODIES} onChange={(value) => { if (isBody(value)) change({ body: value }); }} />
          <Card>
            <p className="insp-card-note">{BODY_NOTES[mind.body]}</p>
            {mind.body === "mechanical" && (
              <Row label="Rules" htmlFor="mind-rules">
                <select id="mind-rules" className="insp-inline" aria-label="Rules" value={mind.rules}
                  onChange={(event) => change({ rules: event.target.value === "stochastic" ? "stochastic" : "deterministic" })}>
                  <option value="deterministic">Deterministic</option>
                  <option value="stochastic">Seeded stochastic</option>
                </select>
              </Row>
            )}
            <div className="insp-switches">
              <ToggleSwitch label="Narrator voice" description="A model says in one short line what the body just did and why."
                checked={mind.voice} onCheckedChange={(checked) => change({ voice: checked })} />
            </div>
          </Card>
          <p className="insp-note">Body and voice are saved in this browser and drive its mind runs.</p>
        </Section>
        <MindRuntime society={society} person={person} llm={mind.body === "llm"} />
        <Conversations society={society} history={history} />
        <Memories person={person} memories={memories} onSave={saveMemory} onAdd={addMemory} />
        <RecallPacket n={person} ui={ui} />
        {error && <p className="insp-error" role="alert">{error}</p>}
      </section>
    </TabFrame>
  );
}
