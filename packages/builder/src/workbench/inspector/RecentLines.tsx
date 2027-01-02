// What the agent's mind said and decided lately in this browser's run, newest first. The Profile and Mind tabs show the
// conversation its lines were in (each line with its speaker, the one a clicked speech bubble showed marked and in
// view); the Live tab shows its decisions too, each named and timed. In the Talk tab a line opens what was behind it.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { Chip, Section, type ChipTone } from "@noopolis/ui/react";
import { conversation, onLines, onReplayTick, openedLine, recentDeeds, type MindDeed, type SaidLine } from "../shared/index.ts";

const DEEDS: Record<MindDeed, [string, ChipTone]> = {
  heard: ["Heard", "blue"], narrated: ["Narrator", "neutral"],
  said: ["Said", "green"], went: ["Went", "blue"], used: ["Used", "gold"], read: ["Read", "brand"], waited: ["Waited", "strong"], did: ["Did", "strong"],
};

const when = (line: SaidLine): string => {
  const source = line.body === "mechanical" ? "Rules" : line.body === "llm" ? "LLM agent" : "";
  const clarity = line.heard?.band === "partial" ? "Partly heard" : line.heard?.band === "gist" ? "Gist" : "";
  return [line.time, line.where, source, clarity].filter(Boolean).join(" · ");
};

export function RecentLines({ society, person, deeds = false, onOpen }: {
  society: Society; person: Person; deeds?: boolean;
  /** Opens what was behind a line the mind run said: its prompt, the parts' votes and the raw reply. */
  onOpen?: (line: SaidLine & { beat: number }) => void;
}): React.JSX.Element | null {
  const [, setVersion] = React.useState(0);
  const marked = React.useRef<HTMLLIElement | null>(null);
  React.useEffect(() => onLines(() => setVersion((n) => n + 1)), []);
  React.useEffect(() => onReplayTick(() => setVersion(n => n + 1)), []);
  const entries = deeds ? recentDeeds(society.id, person.id) : conversation(society.id, person.id);
  const opened = openedLine();
  const at = !deeds && opened?.agent === person.id ? entries.findLast((line) => !line.heard && line.agent === person.id && line.text === opened.text)?.id : undefined;
  React.useEffect(() => { marked.current?.scrollIntoView({ block: "nearest" }); }, [at]);
  if (!entries.length) return null;
  const name = (id: string): string => society.people.find((p) => p.id === id)?.name ?? id;
  const title = deeds ? "Mind decisions" : "Conversation";
  return (
    <Section title={title}>
      <ol className={deeds ? "said-lines is-deeds" : "said-lines"} aria-label={title + " of " + person.name} data-said-lines={entries.length}>
        {[...entries].reverse().map((line) => (
          <li key={line.id} ref={line.id === at ? marked : undefined} className={"said-line" + (line.id === at ? " is-opened" : "")}
            data-deed={line.deed} data-speaker={line.heard ? undefined : line.agent} data-heard-by={line.heard && line.agent} aria-current={line.id === at ? "true" : undefined}>
            {deeds
              ? <Chip tone={DEEDS[line.deed][1]}>{DEEDS[line.deed][0]}</Chip>
              : <b className={!line.heard && line.deed === "said" ? "said-by is-self" : "said-by"}>
                  {line.heard?.as ?? (line.deed === "narrated" ? "Narrator" : name(line.agent))}
                </b>}
            <p>{line.deed === "said" || (line.heard && line.heard.band !== "gist") ? "“" + line.text + "”" : line.text}</p>
            {when(line) && <small>{when(line)}</small>}
            {onOpen && !deeds && line.beat !== undefined && (
              <button type="button" className="said-line-open" data-line-open={line.beat} aria-label={"See the prompt behind " + name(line.agent) + "'s line"}
                onClick={() => onOpen({ ...line, beat: line.beat ?? 0 })}>See prompt</button>
            )}
          </li>
        ))}
      </ol>
    </Section>
  );
}
