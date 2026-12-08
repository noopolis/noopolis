// An agent's mind: its body and voice, who it talked to on Moltnet, and its Mneme memories. Loaded on demand.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { SegmentedTabs, SelectField, ToggleSwitch } from "../../ui/components.ts";
import { Kicker, agentMinds, askMind, defaultMind, liveWhereabouts, onLiveFrame, onMindEvent, saveAgentMind, type AgentMind, type MindBody, type MindHistory, type MindMemory } from "../shared/index.ts";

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

function MemoryRow({ memory, onSave }: { memory: MindMemory; onSave: (text: string) => Promise<void> }): React.JSX.Element {
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState(memory.text);
  if (!editing) {
    return (
      <li className="mind-memory" data-memory-id={memory.id}>
        <p>{memory.text}</p>
        <button type="button" className="button outline" aria-label={"Edit memory: " + memory.text} onClick={() => setEditing(true)}>Edit</button>
      </li>
    );
  }
  return (
    <li className="mind-memory" data-memory-id={memory.id}>
      <label className="field">
        <span>Memory</span>
        <textarea aria-label="Memory text" rows={2} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <span className="live-fields">
        <button type="button" className="button ink" onClick={() => { void onSave(text).then(() => setEditing(false)); }}>Save memory</button>
        <button type="button" className="button outline" onClick={() => { setText(memory.text); setEditing(false); }}>Cancel</button>
      </span>
    </li>
  );
}

// Where the agent is in the running city, from the last live frame.
function Now({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onLiveFrame((projectId) => { if (projectId === society.id) redraw(); }), [society.id]);
  const seen = liveWhereabouts(society.id, person.id);
  const where = seen?.where;
  const name = (id: string | undefined): string =>
    [...society.teams, ...(society.outdoorPlaces ?? [])].find((place) => place.id === id)?.name ?? id ?? "";
  const text = !where ? "Not in the running city." : where.place ? "At " + name(where.place)
    : "Walking to " + name(where.to) + (where.progress !== undefined ? " (" + Math.round(where.progress * 100) + "%)" : "");
  return (
    <p data-mind-now data-tick={seen?.tick ?? ""} data-place={where?.place ?? ""} data-to={where?.to ?? ""}
      data-progress={where?.progress ?? ""}>{seen?.time ? seen.time + " \u00b7 " : ""}{text}</p>
  );
}

export function MindProfile({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const [mind, setMind] = React.useState<AgentMind>(() => ({ ...defaultMind, ...agentMinds(society.id)[person.id] }));
  const [history, setHistory] = React.useState<MindHistory>({ messages: [], contacts: [] });
  const [memories, setMemories] = React.useState<MindMemory[] | null>(null);
  const [error, setError] = React.useState("");
  const [note, setNote] = React.useState("");
  const names = React.useMemo(() => new Map(society.people.map((other) => [other.id, other.name])), [society.people]);
  const nameOf = (id: string): string => names.get(id) ?? id;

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
    } catch (failure) {
      setError(String(failure));
    }
    loadMemories();
  }
  async function addNote(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const text = note.trim();
    if (!text) return;
    await askMind(society.id, { op: "add-memory", agent: person.id, text });
    setNote("");
    loadMemories();
  }

  return (
    <section className="mind-profile" aria-label={"Mind of " + person.name} data-mind-body={mind.body} data-mind-voice={mind.voice ? "narrator" : "none"}>
      <Kicker>Body</Kicker>
      <SegmentedTabs label="Body" value={mind.body} options={BODIES} onChange={(value) => { if (isBody(value)) change({ body: value }); }} />
      <p>{BODY_NOTES[mind.body]}</p>
      {mind.body === "mechanical" && (
        <SelectField
          title="Rules"
          name="rules"
          value={mind.rules}
          choices={[["deterministic", "Deterministic"], ["stochastic", "Seeded stochastic"]]}
          onChange={(event) => change({ rules: event.target.value === "stochastic" ? "stochastic" : "deterministic" })}
        />
      )}
      <Kicker>Now</Kicker>
      <Now society={society} person={person} />
      <Kicker>Voice</Kicker>
      <ToggleSwitch
        label="Narrator voice"
        description="A model says in one short line what the body just did and why."
        checked={mind.voice}
        onCheckedChange={(checked) => change({ voice: checked })}
      />
      <Kicker>Talked to</Kicker>
      <ul className="mind-contacts" data-mind-contacts>
        {history.contacts.length ? history.contacts.map((id) => <li key={id}>{nameOf(id)}</li>) : <li>No one yet.</li>}
      </ul>
      <Kicker>Messages</Kicker>
      <ul className="live-log" data-mind-messages>
        {history.messages.length
          ? history.messages.map((message, index) => <li key={message.room + index}><span>{nameOf(message.from)}</span>{message.text}</li>)
          : <li>No messages in this run.</li>}
      </ul>
      <Kicker>Memories in this browser</Kicker>
      <ul className="mind-memories" data-mind-memories={memories === null ? "loading" : String(memories.length)}>
        {memories?.map((memory) => <MemoryRow key={memory.id} memory={memory} onSave={(text) => saveMemory(memory.id, text)} />)}
        {memories?.length === 0 && <li>No memories yet.</li>}
      </ul>
      <form className="live-fields" onSubmit={(event) => { void addNote(event); }}>
        <input aria-label="New memory" value={note} placeholder="Add a memory" onChange={(event) => setNote(event.target.value)} />
        <button type="submit" className="button outline">Add</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
