// What a mind did in this browser's runs, read from its run: who it talked to, what was said and each decision with
// what the person saw (the Talk tab),
// and the memories it learned (read by the Memory tab). Loaded on demand.
import * as React from "react";
import { ownChoice, type Person, type Society } from "@noopolis/model";
import { Empty, PanelBody, Section } from "@noopolis/ui/react";
import { askMind, Avatar, onMindEvent, type MindHistory, type MindMemory } from "../shared/index.ts";
import { Councils } from "./InnerMind.tsx";
import { LinePrompt, type OpenLine } from "./LinePrompt.tsx";
import { RecentLines } from "./RecentLines.tsx";

/** The agent's learned memories, reloaded when a run starts or the agent acts; null while loading. */
export function useMindMemories(society: Society, person: Person): { memories: MindMemory[] | null; reload: () => void; error: string } {
  const [memories, setMemories] = React.useState<MindMemory[] | null>(null);
  const [error, setError] = React.useState("");
  const reload = React.useCallback(() => {
    void askMind(society.id, { op: "memories", agent: person.id }).then((value) => { setMemories(value as MindMemory[]); setError(""); }, (failure: unknown) => setError(String(failure)));
  }, [society.id, person.id]);
  React.useEffect(reload, [reload]);
  React.useEffect(() => onMindEvent((projectId, event) => {
    if (projectId !== society.id) return;
    // A run starts once starting memories are planted.
    if ((event.kind === "state" && event.note === "started") || ((event.kind === "act" || event.kind === "say") && event.agent === person.id)) reload();
  }), [society.id, person.id, reload]);
  return { memories, reload, error };
}

function useMindHistory(society: Society, person: Person): { history: MindHistory; error: string } {
  const [history, setHistory] = React.useState<MindHistory>({ messages: [], contacts: [] });
  const [error, setError] = React.useState("");
  const load = React.useCallback(() => {
    void askMind(society.id, { op: "history", agent: person.id }).then((value) => { setHistory(value as MindHistory); setError(""); }, (failure: unknown) => setError(String(failure)));
  }, [society.id, person.id]);
  React.useEffect(load, [load]);
  React.useEffect(() => onMindEvent((projectId, event) => {
    const finished = event.agent === person.id && (event.kind === "heard" || (event.kind === "state" && event.note === "thought"));
    if (projectId === society.id && (finished || event.kind === "act" || event.kind === "say")) load();
  }), [society.id, person.id, load]);
  return { history, error };
}

function Who({ society, id }: { society: Society; id: string }): React.JSX.Element {
  const person = society.people.find((p) => p.id === id);
  return person ? <Avatar society={society} agent={person} /> : <span className="avatar insp-initial">{id.slice(0, 1).toUpperCase() || "?"}</span>;
}

type Line = MindHistory["messages"][number];

// What the person saw when its model chose this: the wake it answered, folded until asked for.
function Saw({ who, text }: { who: string; text: string }): React.JSX.Element {
  return <details className="mind-saw"><summary>What {who} saw</summary><pre>{text}</pre></details>;
}

// A room receipt proves audibility. Only addressed chat messages identify intended recipients.
const where = (room: string): string => (room.startsWith("said:") || room.startsWith("heard:") ? "" : " in " + room);
// A chat message carries its full date; a line said aloud only the clock time.
const clock = (time: string): string => /T(\d{2}:\d{2})/u.exec(time)?.[1] ?? time;

export function TalkTab({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const { history, error } = useMindHistory(society, person);
  // A line opened in place shows what was behind it instead of the talk, until Back.
  const [opened, setOpened] = React.useState<OpenLine | null>(null);
  React.useEffect(() => setOpened(null), [person.id]);
  const decisions = history.decisions ?? [];
  const name = (id: string): string => (society.people.find((p) => p.id === id)?.name ?? id) || "Unknown voice";
  const heading = (line: Line): string => {
    if (line.room.startsWith("said:")) return line.to?.length ? "heard by " + line.to.map(name).join(", ") : "no listener recorded";
    if (line.room.startsWith("heard:")) return line.perception === "gist" ? "gist" : line.perception === "partial" ? "partly heard" : "heard";
    if (line.dir === "said") return (line.to?.length ? "sent to " + line.to.map(name).join(", ") : "sent") + where(line.room);
    return line.dir === "heard" ? "to " + person.name + where(line.room) : where(line.room).trim();
  };
  if (opened) return <PanelBody label="Talk"><LinePrompt society={society} person={person} line={opened} onBack={() => setOpened(null)} /></PanelBody>;
  return (
    <PanelBody label="Talk">
      <RecentLines society={society} person={person} onOpen={(line) => setOpened({ agent: line.agent, beat: line.beat, text: line.text, time: line.time, where: line.where })} />
      {!ownChoice(society) && <Councils society={society} person={person} onOpen={(council) => setOpened({ agent: council.agent, beat: council.beat, text: council.said, time: council.time })} />}
      <Section title="Talked to">
        <ul className="mind-contacts" data-mind-contacts aria-label="Talked to">
          {history.contacts.length
            ? history.contacts.map((id) => (
              <li key={id}><button type="button" className="mind-contact" data-action="select" data-id={id}><Who society={society} id={id} /><span className="t-clip" title={name(id)}>{name(id)}</span></button></li>
            ))
            : <li><Empty icon="people">No one yet. The people {person.name} talks with during a run show here.</Empty></li>}
        </ul>
      </Section>
      <Section title={history.messages.length ? "Messages · " + history.messages.length : "Messages"}>
        <ol className="mind-messages" data-mind-messages aria-label="Messages">
          {history.messages.length
            ? history.messages.map((message, index) => (
              <li key={message.room + index} className="mind-message">
                <Who society={society} id={message.from} />
                <div>
                  <div className="mind-message-head">
                    <b className="t-clip" title={name(message.from)}>{name(message.from)}</b>
                    <small className="t-clip">{heading(message)}</small>
                    {message.time && <time>{clock(message.time)}</time>}
                  </div>
                  <p>{message.text}</p>
                  {message.why && <Saw who={name(message.from)} text={message.why} />}
                </div>
              </li>
            ))
            : <li><Empty icon="relation">No messages yet. What {person.name} says and hears during a run shows here.</Empty></li>}
        </ol>
      </Section>
      {person.mind?.body === "llm" && <Section title={decisions.length ? "Decisions · " + decisions.length : "Decisions"}>
        <ol className="mind-messages" data-mind-decisions aria-label="Decisions">
          {decisions.length
            ? decisions.map((turn) => (
              <li key={turn.beat} className="mind-message mind-decision">
                <Who society={society} id={person.id} />
                <div>
                  <div className="mind-message-head"><b className="t-clip" title={turn.chose}>{turn.chose}</b>{turn.time && <time>{clock(turn.time)}</time>}</div>
                  {turn.said.map((line, index) => <p key={index}>Said: {line}</p>)}
                  <Saw who={person.name} text={turn.saw} />
                </div>
              </li>
            ))
            : <li><Empty icon="agent">No decisions yet. Each time {person.name}'s model chooses what to do during a run, it shows here with what they saw.</Empty></li>}
        </ol>
      </Section>}
      {error && <p className="ds-error" role="alert">{error}</p>}
    </PanelBody>
  );
}
