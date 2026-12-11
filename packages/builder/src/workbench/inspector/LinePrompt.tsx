// What was behind one line said aloud, opened from the Talk tab in place: the prompt the model got, what each inner
// part pushed for and whom the person followed, the model's raw reply, each part's own prompt, and the tries turned
// down before it. Read from the run in this browser; nothing here reaches the world.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { Empty, Icon, Section } from "@noopolis/ui/react";
import { askMind, type MindLineTrace } from "../shared/index.ts";

/** The line to open: who said it, on which beat of the run, its words, and when and where, as the talk shows them. */
export interface OpenLine { agent: string; beat: number; text: string; time?: string | undefined; where?: string | undefined }

function Text({ label, text }: { label: string; text: string }): React.JSX.Element {
  return <div className="line-prompt-text"><small>{label}</small><pre>{text || "(empty)"}</pre></div>;
}

export function LinePrompt({ society, person, line, onBack }: { society: Society; person: Person; line: OpenLine; onBack: () => void }): React.JSX.Element {
  const [trace, setTrace] = React.useState<MindLineTrace | null | undefined>(undefined);
  React.useEffect(() => {
    let live = true;
    void askMind(society.id, { op: "line", agent: line.agent, beat: line.beat, text: line.text })
      .then((value) => { if (live) setTrace(value && typeof value === "object" ? value as MindLineTrace : null); }, () => { if (live) setTrace(null); });
    return () => { live = false; };
  }, [society.id, line.agent, line.beat, line.text]);
  const name = society.people.find((p) => p.id === line.agent)?.name ?? line.agent;
  const final = trace?.asks.at(-1);
  const parts = trace ? trace.asks.slice(0, -1) : [];
  return (
    <div className="line-prompt" data-line-prompt={line.agent + "@" + line.beat} aria-label={"How " + name + "'s line came about"}>
      <button type="button" className="button quiet line-prompt-back" data-line-back onClick={onBack}><Icon name="left" />{"Back to " + person.name + "'s talk"}</button>
      <Section title="The line">
        <div className="line-prompt-said">
          <b>{name}</b>
          <p>{"“" + line.text + "”"}</p>
          {(line.time || line.where) && <small>{[line.time, line.where].filter(Boolean).join(" · ")}</small>}
          {trace?.note && <small data-line-note>{trace.note}.</small>}
        </div>
      </Section>
      {trace === undefined ? null : !trace || !final ? (
        <Empty icon="document">Nothing is kept for this line. Lines said before this page opened, or in an earlier run, have no prompt here.</Empty>
      ) : (
        <>
          {trace.pushes.length > 0 && (
            <Section title={"Inner parts' votes · " + trace.pushes.length}>
              <ul className="line-prompt-votes" aria-label="Inner parts' votes">
                {trace.pushes.map((push) => (
                  <li key={push.part} className="inner-push" data-winner={push.part === trace.winner ? "true" : undefined}>
                    <b>{push.part + (push.part === trace.winner ? " (followed)" : "")}</b> {push.text}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Prompt">
            <div className="line-prompt-block" data-line-final>
              <Text label="Instructions (system)" text={final.system} />
              <Text label="Message (user)" text={final.prompt} />
            </div>
          </Section>
          <Section title="Raw reply">
            <div className="line-prompt-block" data-line-reply><Text label={"What the model answered for " + final.who} text={final.reply} /></div>
          </Section>
          {parts.length > 0 && (
            <Section title="Each part's prompt">
              <ul className="line-prompt-parts" aria-label="Each part's prompt">
                {parts.map((ask, index) => (
                  <li key={ask.who + index}>
                    <details className="mind-saw">
                      <summary>{ask.who}</summary>
                      <Text label="Instructions (system)" text={ask.system} />
                      <Text label="Message (user)" text={ask.prompt} />
                      <Text label="Raw reply" text={ask.reply} />
                    </details>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {trace.turnedDown.length > 0 && (
            <Section title="Turned down first">
              <ul className="line-prompt-parts" aria-label="Turned down first">
                {trace.turnedDown.map((tried, index) => <li key={index} className="inner-push"><b>{"“" + tried.text + "”"}</b> {tried.why}.</li>)}
              </ul>
            </Section>
          )}
        </>
      )}
    </div>
  );
}
