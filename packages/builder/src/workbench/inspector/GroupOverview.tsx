// A group's Overview tab: its name, purpose, colour, who leads it and which group it is part of, edited in place, with
// the ways to look at it and the button that removes it.
import * as React from "react";
import {
  COLORS, children, descendants, dropNode, isOrganization, isPerson, organizationRemoval, removeOrganization, tone, type Society, type Team,
} from "@noopolis/model";
import { Action, Card, Icon, InlineText, PanelBody, Row, Section } from "@noopolis/ui/react";
import { editProject } from "../shared/index.ts";
import { isDistrictGroup } from "./world-edit.ts";

const colourNames: Record<string, string> = { blue: "Blue", coral: "Coral", green: "Green", gold: "Gold" };

/** Applies a change to one group of the open project; `redraw` draws the map and canvas again. */
export const editGroup = (id: string, change: (team: Team, society: Society) => string | void, redraw = false): void =>
  editProject((society) => {
    const team = society.teams.find((group) => group.id === id);
    if (!team) throw Error("This group is no longer in the project.");
    return change(team, society);
  }, { redraw });

function Colours({ team }: { team: Team }): React.JSX.Element {
  return <span className="group-colours" role="radiogroup" aria-label="Colour">
    {COLORS.map((colour) => <button key={colour} type="button" role="radio" aria-checked={team.color === colour} aria-label={colourNames[colour] ?? colour}
      title={colourNames[colour] ?? colour} className={"group-colour " + colour} onClick={() => editGroup(team.id, (t) => { t.color = colour; }, true)}>
      {team.color === colour && <Icon name="check" />}
    </button>)}
  </span>;
}

export function GroupOverview({ s, team, showInterior }: { s: Society; team: Team; showInterior: boolean }): React.JSX.Element {
  const members = children(s, team.id), people = members.filter(isPerson);
  const inside = descendants(s, team.id);
  const parents = [...s.rootGroupId ? [] : [{ id: "", name: s.name }], ...s.teams.filter((group) => !inside.has(group.id))];
  // An organization leaves with its groups and the people who belong only to it; any other group's members move up
  // one level. Either way the message offers Undo.
  const remove = (): void => editProject((society) => {
    const node = society.teams.find((group) => group.id === team.id);
    if (!node) return;
    if (!isOrganization(node)) {
      dropNode(society, node);
      return team.name + " removed. Its members moved up one level.";
    }
    const gone = organizationRemoval(society, node.id).removedPeople.length;
    removeOrganization(society, node.id);
    return team.name + " removed" + (gone ? ", with " + gone + (gone === 1 ? " person" : " people") + " who belonged only to it." : ".");
  }, { redraw: true, undo: true });
  return <PanelBody label="Overview" foot={<button type="button" className="button quiet insp-remove" onClick={remove}><Icon name="trash" />Remove group</button>}>
    <Section title="About">
      <Card>
        <Row label="Name" htmlFor="group-name">
          <InlineText id="group-name" label="Name" value={team.name} required onCommit={(name) => editGroup(team.id, (t) => { t.name = name; }, true)} />
        </Row>
        <Row label="Purpose" htmlFor="group-purpose" hint="What it is for, in a sentence.">
          <InlineText id="group-purpose" label="Purpose" value={team.description ?? ""} placeholder="What it is for"
            onCommit={(text) => editGroup(team.id, (t) => { t.description = text; })} />
        </Row>
        <Row label="Colour" hint="Its colour on the map and the canvas."><Colours team={team} /></Row>
        <Row label="Leader" htmlFor="group-lead" hint="Who has the last word, or nobody.">
          <select id="group-lead" className="ds-inline" aria-label="Leader" value={team.leadId ?? ""}
            onChange={(event) => editGroup(team.id, (t) => {
              const lead = event.target.value;
              Object.assign(t, lead ? { leadId: lead, mode: "hierarchical" } : { leadId: null, mode: "swarm" });
            }, true)}>
            <option value="">Nobody, they decide together</option>
            {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </Row>
        <Row label="Part of" htmlFor="group-parent" hint="The group it sits inside.">
          <select id="group-parent" className="ds-inline" aria-label="Part of" value={team.parentId || s.rootGroupId || ""}
            onChange={(event) => editGroup(team.id, (t, society) => {
              t.parentId = event.target.value || society.rootGroupId || null;
              delete t.position;
              return "Moved " + t.name + ".";
            }, true)}>
            {parents.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </Row>
      </Card>
    </Section>
    <Section title="See it">
      <div className={"group-views " + tone(s, team)}>
        {showInterior && !isDistrictGroup(team) && team.mapSymbol !== "park" && (
          <Action action="visit-place" label="Show inside" icon="open" className="button outline" id={team.id} canvas />
        )}
        <Action action="focus" label="Focus on it" icon="fit" className="button outline" id={team.id} canvas />
        <Action action="new-team" label="Add a group inside" icon="plus" className="button subtle" id={team.id} canvas />
      </div>
    </Section>
  </PanelBody>;
}
