// Inside one person's head: their inner parts sit in a ring, each its own character, and speak in turn as the
// council happens (the one thinking now pulses, its line comes up in the middle), then the person follows one and says
// a line aloud. The council shown follows the live run, or the moment the timeline replays; an earlier one can be
// pinned from the list below. A mind that holds no council shows its latest private thought in the middle and its
// stream of thoughts below. A face opens what that part said over time.
import * as React from "react";
import { agentBody, innerParts, type MindPart, type Person, type Society } from "@noopolis/model";
import { Empty, Icon } from "@noopolis/ui/react";
import { Avatar, innerTalks, momentOf, onInnerTalk, onReplayTick, type InnerMoment, type InnerStep, type InnerTalk, type CognitionEvent } from "../shared/index.ts";
import { CognitionStream, quietMind, useMindCognition } from "./MindCognitionFeed.tsx";
import { PartFace, roleOf } from "./mind-faces.tsx";

/** A person's councils at the moment the timeline shows, kept current as steps arrive and the timeline moves. */
export function useInnerTalks(projectId: string, agent: string): InnerTalk[] {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onInnerTalk(bump), []);
  React.useEffect(() => onReplayTick(bump), []);
  return innerTalks(projectId, agent);
}

/** The part a step names (councils name parts by name), or a stand-in for a part since removed. */
export const partNamed = (parts: readonly MindPart[], name: string): MindPart => parts.find((part) => part.name === name) ?? { id: name.toLowerCase(), name, voice: "" };

const quote = (text = ""): string => "“" + text + "”";

// Who holds the floor: the part thinking or speaking last while the council runs, the followed part once it ended.
const floorOf = (moment: InnerMoment): string | undefined => moment.said?.part ?? moment.thinking?.part ?? moment.voices.at(-1)?.part;

/** A private thought as a moment of the ring: the part its lens names speaks it, else the person. */
function thoughtMoment(person: Person, parts: readonly MindPart[], thought: CognitionEvent): InnerMoment {
  const lens = thought.lens?.toLowerCase();
  const part = parts.find((each) => each.id.toLowerCase() === lens || each.name.toLowerCase() === lens);
  return { voices: [{ kind: "voice", part: part?.name ?? person.name, text: thought.text || thought.title, tick: thought.tick }] };
}

function Ring({ person, parts, moment }: { person: Person; parts: readonly MindPart[]; moment: InnerMoment }): React.JSX.Element {
  const floor = floorOf(moment);
  const spoke = new Set(moment.voices.map((step) => step.part));
  const stage: InnerStep | undefined = moment.said ?? moment.dropped ?? moment.thinking ?? moment.voices.at(-1);
  const speaker = stage?.kind === "said" || stage?.kind === "decide" ? person.name : stage?.kind === "dropped" ? person.name : stage?.part;
  return (
    <div className="inner-ring" data-floor={floor ?? ""}>
      {parts.map((part, index) => {
        const angle = (index / parts.length) * Math.PI * 2 - Math.PI / 2;
        const state = moment.thinking?.part === part.name ? "thinking" : moment.said?.part === part.name ? "followed" : floor === part.name && !moment.said ? "speaking" : spoke.has(part.name) ? "spoke" : "quiet";
        return (
          <button key={part.id} type="button" className="inner-seat" data-state={state} data-part={part.id}
            style={{ left: 50 + Math.cos(angle) * 40 + "%", top: 50 + Math.sin(angle) * 38 + "%" }}
            data-action="inside" data-id={"part:" + person.id + "/" + part.id}
            aria-label={part.name + ", " + roleOf(part).toLowerCase() + ": see what it said"} title={part.name + ": " + roleOf(part)}>
            <PartFace part={part} size={44} />
            <b>{part.name}</b>
          </button>
        );
      })}
      <div className="inner-stage" key={stage ? stage.kind + stage.part + stage.tick : "empty"} data-stage={stage?.kind ?? "empty"} aria-hidden="true">
        {!stage ? <small>Quiet</small> : <>
          <small>{stage.kind === "said" ? person.name + " says aloud" : stage.kind === "decide" ? person.name + " decides" : stage.kind === "dropped" ? "Turned down" : speaker}</small>
          {stage.text ? <p>{quote(stage.text)}</p> : <span className="inner-dots"><i /><i /><i /></span>}
        </>}
      </div>
    </div>
  );
}

function Voice({ person, part, step }: { person: Person; part: MindPart; step: InnerStep }): React.JSX.Element {
  return (
    <li className="inner-voice" data-part={part.id} data-kind={step.kind}>
      <button type="button" className="inner-voice-face" data-action="inside" data-id={"part:" + person.id + "/" + part.id} aria-label={"See what " + part.name + " said over time"}>
        <PartFace part={part} size={32} />
      </button>
      <div>
        <div className="inner-voice-head"><b>{part.name}</b><small>{roleOf(part)}</small></div>
        {step.kind === "voice" ? <p>{step.text}</p> : <p className="inner-thinking"><span className="inner-dots"><i /><i /><i /></span>thinking</p>}
      </div>
    </li>
  );
}

/** One council as a conversation: what was heard, each part in turn, then the line said aloud or turned down. */
function Transcript({ person, parts, talk, moment }: { person: Person; parts: readonly MindPart[]; talk: InnerTalk; moment: InnerMoment }): React.JSX.Element {
  const heard = talk.heard.at(-1);
  return (
    <ol className="inner-transcript" aria-label={"What " + person.name + "'s parts said"} data-voices={moment.voices.length}>
      {heard && <li className="inner-heard"><small>Heard</small> {heard}</li>}
      {moment.voices.map((step) => <Voice key={step.part + step.tick} person={person} part={partNamed(parts, step.part)} step={step} />)}
      {moment.thinking?.kind === "think" && <Voice person={person} part={partNamed(parts, moment.thinking.part)} step={moment.thinking} />}
      {moment.thinking?.kind === "decide" && <li className="inner-out is-deciding"><span className="inner-dots"><i /><i /><i /></span>{person.name} weighs the voices</li>}
      {moment.said && (
        <li className="inner-out" data-inner-said>
          <small>{person.name + " follows " + (moment.said.part || "no one") + " and says aloud"}{moment.said.why ? " (" + moment.said.why + ")" : ""}</small>
          <p>{quote(moment.said.text)}</p>
        </li>
      )}
      {moment.dropped && <li className="inner-out is-dropped"><small>{"Turned down: " + (moment.dropped.why ?? "")}</small>{moment.dropped.text && <p>{quote(moment.dropped.text)}</p>}</li>}
    </ol>
  );
}

function History({ talks, current, live, onPick }: { talks: readonly InnerTalk[]; current: InnerTalk | undefined; live: boolean; onPick: (beat: number | null) => void }): React.JSX.Element | null {
  if (talks.length < 2) return null;
  return (
    <details className="inner-history">
      <summary>{"Earlier councils · " + (talks.length - 1)}</summary>
      {!live && <button type="button" className="button quiet inner-live" onClick={() => onPick(null)}><Icon name="clock" />Back to the latest</button>}
      <ol>
        {[...talks].reverse().map((talk) => {
          const said = momentOf(talk).said;
          return (
            <li key={talk.beat}>
              <button type="button" aria-current={talk === current ? "true" : undefined} onClick={() => onPick(talk.beat)}>
                <time>{talk.time ?? ""}</time><span className="t-clip">{said ? said.part + ": " + quote(said.text) : "still talking"}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

export function InnerRoom({ society, person, paired }: { society: Society; person: Person; paired: boolean }): React.JSX.Element {
  const talks = useInnerTalks(society.id, person.id);
  const parts = innerParts(person);
  const [pinned, setPinned] = React.useState<number | null>(null);
  const talk = (pinned === null ? undefined : talks.find((each) => each.beat === pinned)) ?? talks.at(-1);
  // Body notes are vitals, shown in the Mind panel; everything else passes through the head.
  const inner = useMindCognition(society.id, person.id).entries.filter((entry) => entry.kind !== "body");
  const thought = inner.find((entry) => entry.kind === "s2") ?? inner[0];
  const moment: InnerMoment = talk ? momentOf(talk) : thought ? thoughtMoment(person, parts, thought) : { voices: [] };
  return (
    <section className="inner-room" data-inner-room={person.id} data-council-beat={talk?.beat ?? ""} data-council-tick={talk?.tick ?? ""} aria-label={"Inside " + person.name + "'s head"}>
      <header className="inner-room-head">
        <Avatar society={society} agent={person} />
        <div>
          <b>{"Inside " + person.name + "'s head"}</b>
          <small>{talk ? (talk.time ? talk.time + " · " : "") + (moment.said || moment.dropped ? "council ended" : "council in session") : thought ? thought.time + " · thinking privately" : parts.length + " inner parts"}</small>
        </div>
        {paired && <button type="button" className="icon-btn" data-action="inside" data-id={"unpair:" + person.id} aria-label={"Close " + person.name + "'s head"} title="Close this head"><Icon name="x" /></button>}
      </header>
      <Ring person={person} parts={parts} moment={moment} />
      {talk ? <Transcript person={person} parts={parts} talk={talk} moment={moment} />
        : inner.length ? <CognitionStream person={person} entries={inner} />
          : <Empty icon="people">{agentBody(society, person) === "llm" ? quietMind(society, person) : "No council yet. " + person.name + "'s parts meet before each line once the session plays with a chat model."}</Empty>}
      <History talks={talks} current={talk} live={pinned === null} onPick={setPinned} />
    </section>
  );
}
