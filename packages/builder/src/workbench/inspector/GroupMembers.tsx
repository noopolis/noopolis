// A group's Members tab: who is in it, each opened with a click or taken out with x, the groups inside it, and two ways
// to add someone: a new person through the short agent step, shown right here, or someone already in the project, who
// keeps the groups they are in (a household, a workplace and a club at once).
import * as React from "react";
import { children, isPerson, isSchool, jobOf, lookingForWork, tone, type Person, type Society, type Team } from "@noopolis/model";
import { AddRow, CanvasIcon, ChipButton, Empty, Icon, PanelBody, Row, Section } from "@noopolis/ui/react";
import { Avatar, editProject, groupIcon, openSidebar, type ViewState } from "../shared/index.ts";
import { AgentStep } from "./AgentStep.tsx";
import { startAgent } from "./agent-draft.ts";
import { cancelDraft, confirmDraft } from "./draft-actions.ts";
import { joinGroup } from "./group-draft.ts";
import { HouseholdTies } from "./HouseholdTies.tsx";

/** Starts a new person in `group` (none: the project itself), set up inline in the Members tab or on its own. */
export function addPerson(ui: ViewState, groupId: string | null, inline: boolean): void {
  if (ui.draft) confirmDraft(ui);
  editProject((society) => {
    const group = society.teams.find((team) => team.id === groupId);
    const { draft } = startAgent(society, group, inline, { selected: ui.selected, tab: ui.tab, mobile: !!ui.mobileInspector });
    ui.draft = draft;
    if (inline) return;
    openSidebar(ui);
    Object.assign(ui, { selected: draft.id, tab: "about", mobileInspector: true });
  }, { redraw: true });
}

function MemberItem({ s, person, team, editing }: { s: Society; person: Person; team: Team; editing: boolean }): React.JSX.Element {
  const leave = (): void => editProject((society) => {
    const p = society.people.find((each) => each.id === person.id);
    if (!p) return;
    p.teamIds = p.teamIds.filter((id) => id !== team.id);
    if (!p.teamIds.length && society.rootGroupId) p.teamIds = [society.rootGroupId];
    delete p.position;
    return p.name + " left " + team.name + ".";
  }, { redraw: true });
  return <li className={"insp-item" + (editing ? " is-new" : "")}>
    <Avatar society={s} agent={person} />
    <button type="button" className="insp-item-main" data-action="select" data-id={person.id}>
      <b className="t-clip" title={person.name}>{person.name}</b><small>{jobOf(s, person) || "No role yet"}</small>
    </button>
    {!editing && <button type="button" className="icon-btn insp-item-x" aria-label={"Take " + person.name + " out of " + team.name} onClick={leave}>
      <Icon name="x" /></button>}
  </li>;
}

/** Someone already in the project to add to `team`: anyone not in it yet, from any group. */
export function JoinSomeone({ s, team, onJoin }: { s: Society; team: Team; onJoin: (id: string) => void }): React.JSX.Element | null {
  const [joining, setJoining] = React.useState("");
  // Its organization's people first for a department, people with no home yet first for a household.
  const home = (p: Person): boolean => p.teamIds.some((id) => s.teams.find((group) => group.id === id)?.groupType === "Household");
  const near = (p: Person): boolean => (!!team.parentId && team.parentId !== s.rootGroupId && p.teamIds.includes(team.parentId))
    || (team.groupType === "Household" && !home(p));
  const others = s.people.filter((p) => !p.teamIds.includes(team.id)).sort((a, b) => Number(near(b)) - Number(near(a)));
  if (!others.length) return null;
  const groupOf = (p: Person): string => s.teams.find((group) => group.id !== s.rootGroupId && p.teamIds.includes(group.id))?.name ?? p.role;
  return <AddRow addLabel={"Add to " + team.name} canAdd={!!joining} onAdd={() => { onJoin(joining); setJoining(""); }}>
    <select className="insp-add-select" aria-label="Someone already here" title="They keep the groups they are in" value={joining} onChange={(event) => setJoining(event.target.value)}>
      <option value="">Someone already here…</option>
      {others.map((p) => <option key={p.id} value={p.id}>{p.name}{groupOf(p) ? " · " + groupOf(p) : ""}</option>)}
    </select>
  </AddRow>;
}

/** The people already here with no job (or, for a school, no school) yet, each offered with one press: nobody is
 *  moved to a new workplace without being asked for. */
export function LookingForWork({ s, team, onJoin }: { s: Society; team: Team; onJoin: (id: string) => void }): React.JSX.Element | null {
  const people = lookingForWork(s, team);
  if (!people.length) return null;
  const school = isSchool(team);
  return <Row label={school ? "No school yet" : "No job yet"} hint={school ? "Press a name to send them to school here." : "Press a name to give them a job here."}>
    <span className="draft-looking">{people.map((p) => <ChipButton key={p.id} onClick={() => onJoin(p.id)}
      aria-label={(school ? "Send " + p.name + " to school at " : "Give " + p.name + " a job at ") + team.name}>
      <Icon name="plus" />{p.name}</ChipButton>)}</span>
  </Row>;
}

export function GroupMembers({ s, team, ui }: { s: Society; team: Team; ui: ViewState }): React.JSX.Element {
  const members = children(s, team.id), people = members.filter(isPerson), groups = members.filter((n): n is Team => !isPerson(n));
  const draft = ui.draft?.kind === "agent" && ui.draft.inline && ui.draft.group === team.id ? ui.draft : null;
  const join = (id: string): void => editProject((society) => {
    const p = society.people.find((each) => each.id === id);
    if (!p) return;
    const moved = joinGroup(society, p, team.id);
    return p.name + (moved?.key === "work" ? " now works at " : moved?.key === "home" ? " now lives at " : " joins ") + team.name + ".";
  }, { redraw: true });
  return <PanelBody label="Members">
    <Section title={"People · " + people.length} action={!draft &&
      <button type="button" className="ds-link" onClick={() => addPerson(ui, team.id, true)}><Icon name="plus" />Add someone new</button>}>
      {draft && <div className="member-step" role="group" aria-label="New person">
        <AgentStep s={s} ui={ui} draft={draft} />
        <div className="draft-foot">
          <button type="button" className="button quiet" onClick={() => cancelDraft(ui)}>Cancel</button>
          <button type="button" className="button ink" onClick={() => confirmDraft(ui)}>Add to {team.name}</button>
        </div>
      </div>}
      {people.length ? <ul className="insp-list" aria-label="People">
        {people.map((person) => <MemberItem key={person.id} s={s} person={person} team={team} editing={person.id === draft?.id} />)}
      </ul> : !draft && <Empty icon="people">Nobody yet.</Empty>}
      {!draft && <LookingForWork s={s} team={team} onJoin={join} />}
      {!draft && <JoinSomeone s={s} team={team} onJoin={join} />}
    </Section>
    {!draft && <HouseholdTies s={s} team={team} />}
    {groups.length > 0 && <Section title="Groups inside">
      <ul className="insp-list" aria-label="Groups inside">
        {groups.map((group) => <li key={group.id} className="insp-item">
          <i className={"insp-glyph " + tone(s, group)}><CanvasIcon name={groupIcon(group)} /></i>
          <button type="button" className="insp-item-main" data-action="select" data-id={group.id}>
            <b className="t-clip" title={group.name}>{group.name}</b><small>{group.groupType || "Team"}</small>
          </button>
        </li>)}
      </ul>
    </Section>}
  </PanelBody>;
}
