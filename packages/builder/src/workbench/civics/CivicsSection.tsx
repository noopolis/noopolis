// The Government section of the project outline: the government and its seat, the roles and the rulebook at a
// glance, with the role and rulebook editors one click away.
import * as React from "react";
import { civicRoles, governmentPlaceKinds, roleOf, type Society } from "@noopolis/model";
import { openRoleEditor } from "./RoleEditor.tsx";
import { openRulebookEditor } from "./RulebookEditor.tsx";

export interface CivicsSectionProps {
  project: Society;
  // Saves the edited project and restarts the live session from it.
  persist(): void;
}

const count = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");

export function CivicsSection({ project, persist }: CivicsSectionProps): React.JSX.Element {
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  const saved = () => { persist(); redraw(); };
  const civics = project.civics;
  const seat = project.teams.find((team) => team.id === civics?.government?.seat);
  const hall = project.teams.some((team) => governmentPlaceKinds.includes(team.buildingUse ?? ""));
  const held = project.people.filter((person) => roleOf(project, person)).length;
  return <details className="outline-section civic-section" data-section="government" open>
    <summary><span>Government</span></summary>
    <div className="civic-summary">
      {civics?.government
        ? <p><b>{civics.government.name}</b>{seat && <> · seated in {seat.name}</>}</p>
        : <p className="outline-empty">{hall ? "No government seated yet." : "No city hall yet. A government sits in one."}</p>}
      {civics && <p className="civic-hint">{count(civicRoles(project).length, "role")} · {count(held, "agent")} with a role ·{" "}
        {count(civics.rulebook.rules.length, "rule")} · {count(civics.agenda.length, "agenda item")}</p>}
      <div className="civic-row">
        {!hall && <button type="button" className="button outline" data-action="add-place" data-id="city-hall">Add a city hall</button>}
        <button type="button" className="button outline" onClick={() => openRoleEditor(project, saved)}>Roles</button>
        <button type="button" className="button outline" onClick={() => openRulebookEditor(project, saved)}>
          {civics ? "Rulebook" : "Set up a government"}</button>
      </div>
    </div>
  </details>;
}
