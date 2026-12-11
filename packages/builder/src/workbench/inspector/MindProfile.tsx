// An agent's Mind tab: where it is now, its body, voice and starting memory (saved in the project), the agent it exports as, and
// what its mind did here (Moltnet messages, Mneme memories). Loaded on demand.
import * as React from "react";
import { isSimulation, setAgentMind, type AgentBody, type Person, type Society } from "@noopolis/model";
import { Card, PanelBody, Row, Section, SegmentedTabs, ToggleSwitch } from "@noopolis/ui/react";
import { agentMind, askMind, editProject, liveWhereabouts, onLiveFrame, onMindEvent, useTechnicalDetails, type AgentMind, type MindHistory, type MindMemory, type ViewState } from "../shared/index.ts";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Conversations, Memories } from "./MindActivity.tsx";
import { MindPresets } from "./MindPresets.tsx";
import { MindRuntime } from "./MindRuntime.tsx";
import { RecallPacket } from "./Overview.tsx";
import { RecentLines } from "./RecentLines.tsx";

// Plain names by default; the technical ones with Settings > General > Technical details.
const bodies = (technical: boolean): { value: AgentBody; label: string }[] => [
  { value: "mechanical", label: technical ? "Mechanical" : "Routine" },
  { value: "llm", label: technical ? "LLM agent" : "AI model" },
];

const BODY_NOTES: Record<AgentBody, string> = {
  mechanical: "Follows its daily routine by set rules. No model.",
  llm: "A model decides what it does, talks with others and keeps memories.",
};

const isBody = (value: string): value is AgentBody => value === "mechanical" || value === "llm";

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

export function MindProfile({ society, person, ui, data }: { society: Society; person: Person; ui: ViewState; data: LibraryWorkspace }): React.JSX.Element {
  const mind = agentMind(society, person);
  const technical = useTechnicalDetails();
  const [history, setHistory] = React.useState<MindHistory>({ messages: [], contacts: [] });
  const [memories, setMemories] = React.useState<MindMemory[] | null>(null);
  const [error, setError] = React.useState("");

  const loadHistory = React.useCallback(() => {
    void askMind(society.id, { op: "history", agent: person.id }).then((value) => setHistory(value as MindHistory), (failure: unknown) => setError(String(failure)));
  }, [society.id, person.id]);
  const loadMemories = React.useCallback(() => {
    void askMind(society.id, { op: "memories", agent: person.id }).then((value) => setMemories(value as MindMemory[]), (failure: unknown) => setError(String(failure)));
  }, [society.id, person.id]);
  React.useEffect(() => { loadHistory(); loadMemories(); }, [loadHistory, loadMemories]);
  React.useEffect(() => onMindEvent((projectId, event) => {
    // A run starts once starting memories are planted.
    if (projectId === society.id && event.kind === "state" && event.note === "started") loadMemories();
    if (projectId !== society.id || event.kind !== "act") return;
    loadHistory();
    if (event.agent === person.id) loadMemories();
  }), [society.id, person.id, loadHistory, loadMemories]);

  // Saved in the project: promoting to an LLM agent gives it Daimon, a mechanical body drops its runtime.
  function change(next: Partial<AgentMind>): void {
    try {
      editProject((draft) => {
        const agent = draft.people.find((p) => p.id === person.id);
        if (!agent) throw Error("This agent is no longer in the project.");
        setAgentMind(agent, { ...mind, ...next });
      });
      setError("");
    } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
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
    <PanelBody label="Mind">
      <section className="mind-profile ds-stack" aria-label={"Mind of " + person.name} data-mind-body={mind.body} data-mind-voice={mind.voice ? "narrator" : "none"}>
        <Now society={society} person={person} />
        <RecentLines society={society} person={person} />
        {isSimulation(society) && <Section title="Body" label="Body">
          <SegmentedTabs label="Body" value={mind.body} options={bodies(technical)} onChange={(value) => { if (isBody(value)) change({ body: value }); }} />
          <Card>
            <p className="ds-card-note">{BODY_NOTES[mind.body]}</p>
            {mind.body === "mechanical" && (
              <Row label="Rules" htmlFor="mind-rules">
                <select id="mind-rules" className="ds-inline" aria-label="Rules" value={mind.rules}
                  onChange={(event) => change({ rules: event.target.value === "stochastic" ? "stochastic" : "deterministic" })}>
                  <option value="deterministic">{technical ? "Deterministic" : "Fixed"}</option>
                  <option value="stochastic">{technical ? "Seeded stochastic" : "Varied"}</option>
                </select>
              </Row>
            )}
            <div className="ds-switches">
              <ToggleSwitch label="Narrator voice" description="A model says in one short line what the body just did and why."
                checked={mind.voice} onCheckedChange={(checked) => change({ voice: checked })} />
            </div>
          </Card>
          <p className="ds-note">Body and voice are saved in the project and drive its mind runs.</p>
        </Section>}
        <MindPresets person={person} data={data} />
        <MindRuntime society={society} person={person} llm={mind.body === "llm"} />
        <Conversations society={society} history={history} />
        <Memories person={person} memories={memories} onSave={saveMemory} onAdd={addMemory} />
        <RecallPacket n={person} ui={ui} />
        {error && <p className="ds-error" role="alert">{error}</p>}
      </section>
    </PanelBody>
  );
}
