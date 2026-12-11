// One inner part drilled into: who it is, and everything it said in this run's councils, newest first, each with what
// the person had just heard, whether the person followed it, and on demand the prompt the part got and its raw reply.
import * as React from "react";
import { innerParts, type Person, type Society } from "@noopolis/model";
import { Chip, Empty } from "@noopolis/ui/react";
import { askMind, momentOf, type InnerTalk, type MindLineTrace } from "../shared/index.ts";
import { PartFace, roleOf } from "./mind-faces.tsx";
import { useInnerTalks } from "./InnerRoom.tsx";

type Ask = MindLineTrace["asks"][number];

/** The part's own prompt and raw reply in one council, read from the run in this browser. */
function PartAsk({ society, agent, beat, part }: { society: Society; agent: string; beat: number; part: string }): React.JSX.Element {
  const [ask, setAsk] = React.useState<Ask | null | undefined>(undefined);
  React.useEffect(() => {
    let live = true;
    void askMind(society.id, { op: "line", agent, beat }).then((value) => {
      const trace = value && typeof value === "object" ? value as MindLineTrace : null;
      if (live) setAsk(trace?.asks.findLast((each) => each.who === part) ?? null);
    }, () => { if (live) setAsk(null); });
    return () => { live = false; };
  }, [society.id, agent, beat, part]);
  if (ask === undefined) return <p aria-busy="true">Reading the run</p>;
  if (!ask) return <p className="ds-note">Nothing is kept for this council. Councils from before this page opened, or whose line was turned down, keep no prompt.</p>;
  return (
    <div className="line-prompt-block" data-part-ask={part}>
      <div className="line-prompt-text"><small>Instructions (system)</small><pre>{ask.system}</pre></div>
      <div className="line-prompt-text"><small>Message (user)</small><pre>{ask.prompt}</pre></div>
      <div className="line-prompt-text"><small>Raw reply</small><pre>{ask.reply || "(empty)"}</pre></div>
    </div>
  );
}

interface Said { talk: InnerTalk; text: string; followed: boolean }

export function InnerPart({ society, person, partId }: { society: Society; person: Person; partId: string }): React.JSX.Element {
  const talks = useInnerTalks(society.id, person.id);
  const [open, setOpen] = React.useState<number | null>(null);
  const part = innerParts(person).find((each) => each.id === partId) ?? { id: partId, name: partId, voice: "" };
  const said: Said[] = talks.flatMap((talk) => {
    const moment = momentOf(talk);
    const voice = moment.voices.find((step) => step.part === part.name);
    return voice?.text ? [{ talk, text: voice.text, followed: moment.said?.part === part.name }] : [];
  }).reverse();
  const followed = said.filter((entry) => entry.followed).length;
  return (
    <section className="inner-part-view" data-inner-part-view={person.id + "/" + part.id} aria-label={part.name + " inside " + person.name + "'s head"}>
      <header className="inner-part-hero">
        <PartFace part={part} size={72} />
        <div>
          <h3>{part.name}</h3>
          <small>{roleOf(part) + " · inside " + person.name}</small>
          {part.voice && <p>{part.voice}</p>}
        </div>
      </header>
      <p className="inner-part-count" data-said={said.length}>
        {said.length ? "Spoke in " + said.length + (said.length === 1 ? " council" : " councils") + ", followed " + followed + (followed === 1 ? " time" : " times") + "." : ""}
      </p>
      {said.length ? (
        <ol className="inner-part-said" aria-label={"What " + part.name + " said"}>
          {said.map(({ talk, text, followed: won }) => (
            <li key={talk.beat} data-beat={talk.beat}>
              <div className="inner-voice-head"><time>{talk.time ?? ""}</time>{won && <Chip tone="green">{person.name} followed</Chip>}</div>
              {talk.heard.at(-1) && <small className="inner-part-heard">{"After " + talk.heard.at(-1)}</small>}
              <p>{text}</p>
              <button type="button" className="said-line-open" aria-expanded={open === talk.beat} data-part-prompt={talk.beat}
                onClick={() => setOpen(open === talk.beat ? null : talk.beat)}>{open === talk.beat ? "Hide prompt" : "Prompt and raw reply"}</button>
              {open === talk.beat && <PartAsk society={society} agent={person.id} beat={talk.beat} part={part.name} />}
            </li>
          ))}
        </ol>
      ) : <Empty icon="people">{part.name + " has not spoken yet at this moment of the run."}</Empty>}
    </section>
  );
}
