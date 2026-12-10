// What the agent's mind said and decided lately in this browser's run, newest first: its lines (as its speech bubbles
// showed them over the world) and, on the Live tab, its decisions too, each named and timed.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { Chip, Section, type ChipTone } from "@noopolis/ui/react";
import { onLines, recentLines, type MindDeed } from "../shared/index.ts";

const DEEDS: Record<MindDeed, [string, ChipTone]> = {
  said: ["Said", "green"], went: ["Went", "blue"], used: ["Used", "gold"], read: ["Read", "brand"], waited: ["Waited", "strong"], did: ["Did", "strong"],
};

export function RecentLines({ society, person, deeds = false }: { society: Society; person: Person; deeds?: boolean }): React.JSX.Element | null {
  const [, setVersion] = React.useState(0);
  React.useEffect(() => onLines(() => setVersion((n) => n + 1)), []);
  const entries = recentLines(society.id, person.id, !deeds);
  if (!entries.length) return null;
  const title = deeds ? "Mind decisions" : "Recent lines";
  return (
    <Section title={title}>
      <ol className={deeds ? "said-lines is-deeds" : "said-lines"} aria-label={title + " of " + person.name} data-said-lines={entries.length}>
        {[...entries].reverse().map((entry) => (
          <li key={entry.id} className="said-line" data-deed={entry.deed}>
            {deeds && <Chip tone={DEEDS[entry.deed][1]}>{DEEDS[entry.deed][0]}</Chip>}
            <p>{entry.deed === "said" ? "“" + entry.text + "”" : entry.text}</p>
            {(entry.time || entry.where) && <small>{[entry.time, entry.where].filter(Boolean).join(" · ")}</small>}
          </li>
        ))}
      </ol>
    </Section>
  );
}
