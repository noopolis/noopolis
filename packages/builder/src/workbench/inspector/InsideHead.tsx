// Inside people's heads, in the sidebar beside the live world: breadcrumbs (World, the person, the part) with one Back
// that steps out a level at a time, one head or two side by side, and a part drilled into in place of its head.
import * as React from "react";
import { innerParts, type Person, type Society } from "@noopolis/model";
import { Action, Icon } from "@noopolis/ui/react";
import { insideTrail, type InsideView } from "../shared/index.ts";
import { InnerPart } from "./InnerPart.tsx";
import { InnerRoom } from "./InnerRoom.tsx";

export function InsideHead({ society, view }: { society: Society; view: InsideView }): React.JSX.Element {
  const people = new Map(society.people.map((person) => [person.id, person]));
  const heads = view.heads.flatMap((id) => people.get(id) ?? []);
  const name = (id: string): string => people.get(id)?.name ?? id;
  const partName = (agent: string, part: string): string => innerParts(people.get(agent) ?? {}).find((each) => each.id === part)?.name ?? part;
  const trail = insideTrail(view, name, partName);
  const primaryHead = heads[0];
  const sharedTeam = (person: Person): boolean => !!primaryHead && person.teamIds.some((id) => primaryHead.teamIds.includes(id));
  const others = society.people
    .filter((person) => innerParts(person).length && !view.heads.includes(person.id))
    .sort((a, b) => Number(sharedTeam(b)) - Number(sharedTeam(a)));
  const direct = others.slice(0, 2);
  const extra = others.slice(2);
  const column = (person: Person): React.JSX.Element => view.part?.agent === person.id
    ? <InnerPart key={person.id + "/" + view.part.part} society={society} person={person} partId={view.part.part} />
    : <InnerRoom key={person.id} society={society} person={person} paired={heads.length > 1} />;
  return (
    <>
      <header className="inside-bar">
        <button type="button" className="button quiet inside-back" data-action="inside" data-id="back"
          aria-label={"Back to " + (trail.at(-2)?.label ?? "World")}><Icon name="left" />Back</button>
        <nav className="inside-crumbs" aria-label="Where you are">
          <ol>
            {trail.map((step, index) => (
              <li key={index}>
                {step.move ? <button type="button" data-action="inside" data-id={step.move}>{step.label}</button>
                  : <span aria-current="location">{step.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
        {heads.length < 2 && direct.map((other) => (
          <button key={other.id} type="button" className="button outline inside-pair" data-action="inside" data-id={"pair:" + other.id}
            title={"Watch " + other.name + "'s head beside this one"}><Icon name="split" />{"With " + other.name}</button>
        ))}
        {heads.length < 2 && extra.length > 0 && (
          <details className="inside-more">
            <summary className="button quiet inside-pair"><Icon name="people" />{"More (" + extra.length + ")"}</summary>
            <div className="inside-more-menu" role="menu" aria-label="Compare another head">
              {extra.map((other) => (
                <button key={other.id} type="button" className="button quiet inside-pair" role="menuitem"
                  data-action="inside" data-id={"pair:" + other.id} title={"Watch " + other.name + "'s head beside this one"}>
                  {"With " + other.name}
                </button>
              ))}
            </div>
          </details>
        )}
        <Action action="close-inspector" icon="x" label="Close" only />
      </header>
      <div className="inside-heads" data-heads={heads.length}>{heads.map(column)}</div>
    </>
  );
}
