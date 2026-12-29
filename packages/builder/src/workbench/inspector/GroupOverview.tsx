// A group's Overview tab: V33 Place/Group hero card (interior toggle, focus, chat, residents strip),
// inline editable details (name, purpose, colour, leader, parent), and removal actions at the end.
import * as React from "react";
import {
  COLORS, children, descendants, isHousehold, isOrganization, isPerson, placeMembers, staffHomeOf, tone, type Society, type Team,
} from "@noopolis/model";
import { Action, Card, Icon, InlineText, PanelBody, Row, Section } from "@noopolis/ui/react";
import { Avatar, closeOpenInterior, editProject, hasChat, SHIP_SHOW, startShipShow, toggleAwning, useAwning, useShipShow, useOpenInterior } from "../shared/index.ts";
import { removeGroup } from "./group-removal.ts";
import { groupKindTitle } from "./place-kind.ts";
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
  const parents = [...s.rootGroupId ? [] : [{ id: "", name: s.name }], ...s.teams.filter((group) => !inside.has(group.id)
    && (group.id === team.parentId || !staffHomeOf(s, group)))];
  const remove = (withPeople: boolean) => (): void => editProject((society) => removeGroup(society, team.id, withPeople), { redraw: true, undo: true });
  const takesPeople = !isOrganization(team) && placeMembers(s, team).length;
  const openInterior = useOpenInterior(), awning = useAwning(team.id), ships = useShipShow(team.id);
  const canInterior = showInterior && !isDistrictGroup(team) && team.mapSymbol !== "park";
  const interiorOpen = canInterior && openInterior === team.id;
  const chatAvailable = hasChat(s, team);
  const kindLabel = groupKindTitle(team);
  const countWord = isHousehold(team) ? (people.length === 1 ? "resident" : "residents") : (people.length === 1 ? "member" : "members");

  return <PanelBody label="Overview">
    <div className={"v33-place-hero " + tone(s, team)}>
      <div className="v33-place-hero-head">
        <strong>{kindLabel}</strong>
        <span className="v33-place-count">{people.length} {countWord}</span>
      </div>
      <small className="v33-place-status">
        {interiorOpen ? "Interior open · Use the floor selector to switch storeys" : team.description || "Inspect interior, focus camera, or edit below"}
      </small>
      <div className="v33-place-actions">
        {canInterior && (
          interiorOpen ? (
            <button type="button" className="button outline" onClick={closeOpenInterior}>
              <Icon name="x" />
              <span>Close interior</span>
            </button>
          ) : (
            <Action action="visit-place" label="Show inside" icon="open" className="button outline" id={team.id} canvas />
          )
        )}
        {canInterior && awning !== undefined && (
          <button type="button" className="button outline" onClick={toggleAwning}><Icon name="layers" /><span>{awning ? "Close awning" : "Open awning"}</span></button>
        )}
        {canInterior && ships && (
          <button type="button" className="button outline" disabled={ships !== "ready"} title={SHIP_SHOW.known} onClick={startShipShow}><Icon name="ticket" /><span>{SHIP_SHOW.label[ships]}</span></button>
        )}
        <Action action="focus" label="Focus on it" icon="fit" className="button outline" id={team.id} canvas />
        {chatAvailable && <Action action="chat" label="Chat" icon="chat" className="button outline" id={team.id} />}
      </div>
      {people.length > 0 && (
        <div className="v33-resident-strip" role="list" aria-label={isHousehold(team) ? "Residents" : "Members"}>
          {people.slice(0, 6).map((person) => (
            <button key={person.id} type="button" role="listitem" className="v33-resident-pill" data-action="select" data-id={person.id}>
              <Avatar society={s} agent={person} />
              <span className="t-clip">{person.name}</span>
            </button>
          ))}
          {people.length > 6 && (
            <button type="button" className="v33-resident-more" data-action="tab" data-id="members">
              +{people.length - 6} more
            </button>
          )}
        </div>
      )}
    </div>

    <Section title="About">
      <Card>
        <Row label="Name" htmlFor="group-name">
          <InlineText id="group-name" label="Name" value={team.name} required onCommit={(name) => editGroup(team.id, (t) => { t.name = name; }, true)} />
        </Row>
        <Row label="Purpose" htmlFor="group-purpose" hint="What it is for, in a sentence.">
          <InlineText id="group-purpose" label="Purpose" multiline value={team.description ?? ""} placeholder="What it is for"
            onCommit={(text) => editGroup(team.id, (t) => { t.description = text; })} />
        </Row>
        <Row label="Colour" hint="Its colour on the map and the canvas."><Colours team={team} /></Row>
        <Row label="Leader" htmlFor="group-lead" hint="Who has the last word. Nobody: they decide together.">
          <select id="group-lead" className="ds-inline" aria-label="Leader" value={team.leadId ?? ""}
            onChange={(event) => editGroup(team.id, (t) => {
              const lead = event.target.value;
              Object.assign(t, lead ? { leadId: lead, mode: "hierarchical" } : { leadId: null, mode: "swarm" });
            }, true)}>
            <option value="">Nobody</option>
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
    <Section title="Structure">
      <div className={"group-views " + tone(s, team)}>
        <Action action="new-team" label="Add a group inside" icon="plus" className="button subtle" id={team.id} canvas />
      </div>
    </Section>
    <div className="insp-remove-row">
      <button type="button" className="button quiet insp-remove" onClick={remove(false)}><Icon name="trash" />Remove group</button>
      {!!takesPeople && <button type="button" className="button quiet insp-remove" onClick={remove(true)}>
        <Icon name="trash" />Remove with its {takesPeople === 1 ? "person" : takesPeople + " people"}</button>}
    </div>
  </PanelBody>;
}
