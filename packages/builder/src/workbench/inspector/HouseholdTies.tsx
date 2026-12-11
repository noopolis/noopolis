// A household's ties at home, in its Members tab: each pair of its people, tied as partners or family with one press,
// or all at once. Both kinds hold both ways, so a pair has one tie, seen from either profile.
import * as React from "react";
import { addTie, householdPairs, isHousehold, tieSentence, type HouseholdPair, type Society, type Team } from "@noopolis/model";
import { ChipButton, LinkButton, Section } from "@noopolis/ui/react";
import { editProject } from "../shared/index.ts";

const KINDS = ["Partner", "Family"] as const;
const first = (name: string): string => name.trim().split(/\s+/u)[0] || name;

// Ties a pair as `kind`, or turns the tie they have into it.
function tie({ a, b, tie: had }: HouseholdPair, kind: string): void {
  editProject((project) => {
    const existing = had && project.relations.find((r) => r.id === had.id);
    if (existing) existing.type = kind;
    else addTie(project, a.id, b.id, kind);
    return tieSentence(a.name, kind, b.name);
  }, { redraw: true });
}

function tieAll(home: Team): void {
  editProject((project) => {
    const open = householdPairs(project, home).filter((pair) => !pair.tie);
    for (const pair of open) addTie(project, pair.a.id, pair.b.id, pair.suggested);
    return "Tied " + open.length + " pairs at home as family" + (open.some((pair) => pair.suggested === "Partner") ? " and partners." : ".");
  }, { redraw: true });
}

export function HouseholdTies({ s, team }: { s: Society; team: Team }): React.JSX.Element | null {
  if (!isHousehold(team)) return null;
  const pairs = householdPairs(s, team);
  if (!pairs.length) return null;
  const open = pairs.filter((pair) => !pair.tie).length;
  return (
    <Section title="Ties at home" action={open > 1 ? <LinkButton onClick={() => tieAll(team)}>Tie everyone</LinkButton> : undefined}>
      <ul className="home-ties" aria-label="Ties at home">
        {pairs.map((pair) => {
          const kinds = pair.suggested === "Partner" ? KINDS : [...KINDS].reverse();
          return (
            <li key={pair.a.id + "/" + pair.b.id} className="home-tie">
              <span className="home-tie-who t-clip" title={pair.a.name + " and " + pair.b.name}>{first(pair.a.name)} and {first(pair.b.name)}</span>
              <span className="home-tie-kinds" role="group" aria-label={pair.a.name + " and " + pair.b.name}>
                {kinds.map((kind) => {
                  const on = pair.tie?.type === kind;
                  return <ChipButton key={kind} selected={on} aria-pressed={on} onClick={() => { if (!on) tie(pair, kind); }}
                    aria-label={(on ? pair.a.name + " and " + pair.b.name + " are " : "Tie " + pair.a.name + " and " + pair.b.name + " as ")
                      + (kind === "Partner" ? "partners" : "family")}>{kind}</ChipButton>;
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
