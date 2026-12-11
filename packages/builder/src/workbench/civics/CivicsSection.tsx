// The Government and rules section of the project outline: the town hall, who governs and the rules at a glance,
// with the panel that edits them one click away.
import * as React from "react";
import { governmentPlaceKinds, type Society } from "@noopolis/model";

export interface CivicsSectionProps {
  project: Society;
  // Saves the edited project; the live session carries on with it.
  persist(): void;
}

const count = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");

export function CivicsSection({ project }: CivicsSectionProps): React.JSX.Element {
  const civics = project.civics;
  const seat = project.teams.find((team) => team.id === civics?.government?.seat);
  const hall = project.teams.some((team) => governmentPlaceKinds.includes(team.buildingUse ?? ""));
  const mayor = project.people.find((person) => person.civicRole === "mayor");
  const council = project.people.filter((person) => person.civicRole === "legislator").length;
  const rules = civics?.rulebook.rules ?? [];
  return <details className="outline-section civic-section" data-section="government" open>
    <summary><span>Government and rules</span><span className="outline-count">{rules.length}</span></summary>
    <div className="civic-summary">
      {civics?.government
        ? <p><b>{civics.government.name}</b>{seat && <> · meets in {seat.name}</>}</p>
        : <p className="outline-empty">No government yet: seat a mayor and council in the town hall, and write the city's rules.</p>}
      {civics && <p className="civic-hint">{[mayor && "Mayor " + mayor.name, council && count(council, "council member"), count(rules.length, "rule")].filter(Boolean).join(" · ")}</p>}
      {rules.length > 0 && <ul className="civic-rule-names">{rules.map((rule) => <li key={rule.id}>{rule.title} <small>version {rule.version}</small></li>)}</ul>}
      <div className="civic-row">
        {!hall && <button type="button" className="button outline" data-action="add-place" data-id="city-hall">Add a city hall</button>}
        <button type="button" className="button outline" data-action="government" data-id="start">Open government and rules</button>
      </div>
    </div>
  </details>;
}
