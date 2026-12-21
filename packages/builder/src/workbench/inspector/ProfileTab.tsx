// An agent's Profile tab: who the agent is, edited in place. Identity, portrait, personality, goal and story, and the
// places and groups it belongs to. Long text opens the focused editor. Its body is in the Look tab, its mind in Mind.
import * as React from "react";
import { AGE_GROUPS, AGE_GROUP_LABELS, isStandInRole, jobOf, civicRoles, isAgeGroup, setAge, setAgeGroup, dropNode, entity, isHousehold, isSimulation, startingCivics, workplaceRoles, type CivicRole, portraitOf, tone, traitsOf, withAppearance, type Person, type Society, type Team } from "@noopolis/model";
import { CanvasIcon, Card, DocRow, Empty, Icon, InlineText, PanelBody, Row, Section } from "@noopolis/ui/react";
import { householdRole } from "../../worlds/contract/index.ts";
import { Whereabouts } from "./Whereabouts.tsx";
import { Portrait, confirmChange, editProject, robotFacesOf, groupIcon, openTextEditor } from "../shared/index.ts";
import { RecentLines } from "./RecentLines.tsx";

// Applies a change to this agent in the open project.
// Names, faces, homes and groups are drawn on the map and canvas, so those edits redraw them.
const editAgent = (id: string, change: (person: Person, society: Society) => string | void, redraw = false): void =>
  editProject((society) => {
    const person = society.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    return change(person, society);
  }, { redraw });

export function PortraitPicker({ society, person }: { society: Society; person: Person }): React.JSX.Element | null {
  if (robotFacesOf(society)) return null;
  const current = portraitOf(person);
  return (
    <div className="insp-portraits" role="radiogroup" aria-label="Portrait">
      {Array.from({ length: 10 }, (_, i) => {
        const index = i - 1, title = i ? "Portrait " + i : "Initials";
        return (
          <button key={index} type="button" role="radio" aria-checked={index === current} aria-label={title} title={title}
            onClick={() => editAgent(person.id, (p) => { p.portrait = index; }, true)}>
            <Portrait agent={{ id: "portrait-" + index, name: person.name || "Aa", portrait: index }} society={society} />
          </button>
        );
      })}
    </div>
  );
}

export function TraitsEditor({ person }: { person: Person }): React.JSX.Element {
  const traits = traitsOf(person);
  const [draft, setDraft] = React.useState("");
  const save = (next: string[]): void => editAgent(person.id, (p) => { p.traits = [...new Set(next)]; });
  const add = (): void => {
    const words = draft.split(",").map((t) => t.trim()).filter(Boolean);
    if (words.length) save([...traits, ...words]);
    setDraft("");
  };
  return (
    <div className="insp-chips" role="list" aria-label="Personality traits">
      {traits.map((trait) => (
        <span key={trait} role="listitem" className="insp-chip">
          {trait}
          <button type="button" aria-label={"Remove trait " + trait} onClick={() => save(traits.filter((t) => t !== trait))}><Icon name="x" /></button>
        </span>
      ))}
      <input className="insp-chip-input" aria-label="Add a trait" placeholder={traits.length ? "Add" : "Add a trait"} value={draft}
        onChange={(event) => setDraft(event.target.value)} onBlur={add}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(); } }} />
    </div>
  );
}

const placeLabel = (team: Team): string => (isHousehold(team) ? "Home" : team.groupType || "Team");

export function Memberships({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const joined = person.teamIds.map((id) => entity(society, id)).filter((team): team is Team => !!team && "parentId" in team);
  const open = society.teams.filter((team) => !person.teamIds.includes(team.id));
  function change(next: string[]): void {
    editAgent(person.id, (p, s) => {
      const first = p.teamIds[0];
      p.teamIds = next.length ? next : s.rootGroupId ? [s.rootGroupId] : [];
      // A new first group moves the agent there on the canvas, as the edit form did.
      if (p.teamIds[0] !== first) delete p.position;
      if (p.toolContext && p.toolContext !== "@none" && !p.teamIds.includes(p.toolContext)) p.toolContext = "@none";
    }, true);
  }
  return (
    <>
      {joined.length ? (
        <ul className="insp-list" aria-label="Groups">
          {joined.map((team) => (
            <li key={team.id} className="insp-item">
              <i className={"insp-glyph " + tone(society, team)}><CanvasIcon name={groupIcon(team)} /></i>
              <button type="button" className="insp-item-main" data-action="select" data-id={team.id}>
                <b className="t-clip" title={team.name}>{team.name}</b><small>{placeLabel(team)}</small>
              </button>
              <button type="button" className="icon-btn insp-item-x" aria-label={"Leave " + team.name}
                onClick={() => change(person.teamIds.filter((id) => id !== team.id))}><Icon name="x" /></button>
            </li>
          ))}
        </ul>
      ) : <Empty icon="people">Independent: not in any group.</Empty>}
      {open.length > 0 && (
        <select className="insp-add-select" aria-label="Join a group" value=""
          onChange={(event) => { if (event.target.value) change([...person.teamIds, event.target.value]); }}>
          <option value="">Join a place or group…</option>
          {open.map((team) => <option key={team.id} value={team.id}>{team.name} · {placeLabel(team)}</option>)}
        </select>
      )}
    </>
  );
}

export const openPersonProse = (person: Person, field: "story" | "instructions", title: string, hint: string): void => {
  openTextEditor({
    title, subtitle: person.name, value: person[field], hint,
    onSave: (text) => editAgent(person.id, (p) => { p[field] = text.trim(); }),
  });
};

// How they look, in plain words ("short black hair, a beard, a grey t-shirt"); the Look tab's picks win over it.
export const openAppearanceDescription = (person: Person): void => {
  openTextEditor({
    title: "Appearance", subtitle: person.name, value: person.appearance?.description ?? "",
    hint: "Hair, skin, glasses and clothes in plain words. The world dresses them to match; the Look tab's picks win.",
    onSave: (text) => editAgent(person.id, (p) => {
      const appearance = withAppearance(p.appearance, "description", text);
      if (appearance) p.appearance = appearance;
      else delete p.appearance;
    }, true),
  });
};

export function RemoveAgentButton({ person }: { person: Person }): React.JSX.Element {
  const remove = (): void => {
    confirmChange("Remove " + person.name + "?", "This removes the agent from every team in this society and removes their relationships.", "Remove",
      () => editProject((s) => {
        const node = s.people.find((p) => p.id === person.id);
        if (node) dropNode(s, node);
        return person.name + " removed.";
      }, { redraw: true, undo: true }));
  };
  return <button type="button" className="button quiet insp-remove" onClick={remove}><Icon name="trash" />Remove agent</button>;
}

// The catalog role a person holds. Picking one gives a project without a civic order its starting one.
function RolePicker({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const roles = civicRoles(society);
  const workplace = new Set(workplaceRoles.map((role) => role.id));
  const group = (inWorkplace: boolean) => roles.filter((role) => workplace.has(role.id) === inWorkplace);
  const option = (role: CivicRole) => <option key={role.id} value={role.id}>{role.name}</option>;
  return (
    <select id="agent-role" className="ds-inline" aria-label="Role" value={person.civicRole && roles.some((r) => r.id === person.civicRole) ? person.civicRole : ""}
      onChange={(event) => editAgent(person.id, (p, s) => {
        const id = event.target.value;
        if (id && !s.civics) s.civics = startingCivics(s);
        if (id) p.civicRole = id;
        else delete p.civicRole;
      }, true)}>
      <option value="">No role</option>
      {group(true).length > 0 && <optgroup label="Work">{group(true).map(option)}</optgroup>}
      {group(false).length > 0 && <optgroup label={workplace.size && group(true).length ? "City" : "Roles"}>{group(false).map(option)}</optgroup>}
    </select>
  );
}

export function IdentityCard({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const households = society.teams.some(isHousehold);
  return (
    <Card>
      <Row label="Name" htmlFor="agent-name">
        <InlineText id="agent-name" label="Name" value={person.name} required
          onCommit={(name) => editAgent(person.id, (p) => { p.name = name; }, true)} />
      </Row>
      <Row label="Job" htmlFor="agent-job">
        <InlineText id="agent-job" label="Job" value={isStandInRole(person.role) ? "" : person.role}
          placeholder={jobOf(society, person) || "Editor, baker, student…"}
          onCommit={(role) => editAgent(person.id, (p) => { p.role = role; }, true)} />
      </Row>
      <Row label="Role" htmlFor="agent-role" hint="Their place in the city or the company: who they answer to and what they may do.">
        <RolePicker society={society} person={person} />
      </Row>
      <Row label="Goal" htmlFor="agent-goal">
        <InlineText id="agent-goal" label="Goal" multiline value={person.goal} placeholder="What they want, such as Open a bakery"
          onCommit={(goal) => editAgent(person.id, (p) => { p.goal = goal; })} />
      </Row>
      {households && (
        <Row label="Age group" htmlFor="agent-household" hint="A child or a teen goes to school; an adult goes to work.">
          <select id="agent-household" className="ds-inline" aria-label="Age group" value={householdRole(person, society.relations)}
            onChange={(event) => editAgent(person.id, (p) => { if (isAgeGroup(event.target.value)) setAgeGroup(p, event.target.value); }, true)}>
            {AGE_GROUPS.map((group) => <option key={group} value={group}>{AGE_GROUP_LABELS[group]}</option>)}
          </select>
        </Row>
      )}
      {households && (
        <Row label="Age" htmlFor="agent-age">
          <InlineText id="agent-age" label="Age" value={person.age === undefined ? "" : String(person.age)} placeholder="Years, such as 14"
            onCommit={(age) => editAgent(person.id, (p) => { setAge(p, age.trim() ? Number(age) : undefined); }, true)} />
        </Row>
      )}
    </Card>
  );
}

export function ProfileTab({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  return (
    <PanelBody label="Profile" foot={<RemoveAgentButton person={person} />}>
      <RecentLines society={society} person={person} />
      <Section title="Identity">
        <IdentityCard society={society} person={person} />
        <PortraitPicker society={society} person={person} />
      </Section>
      {isSimulation(society) && <Section title="Home and work"><Whereabouts society={society} person={person} /></Section>}
      <Section title="Personality"><TraitsEditor person={person} /></Section>
      <Section title="Background">
        <Card className="insp-docs">
          <DocRow title="Story" preview={person.story} missing="No story yet" hint="Their background and how they see things."
            onEdit={() => openPersonProse(person, "story", "Story", "Their background and how they see things. They read it before they act.")} />
          <DocRow title="Appearance" preview={person.appearance?.description ?? ""} missing="Not described" hint="How they look and dress, in plain words."
            onEdit={() => openAppearanceDescription(person)} />
          <DocRow title="Standing instructions" preview={person.instructions} missing="No instructions" hint="What they always do or avoid."
            onEdit={() => openPersonProse(person, "instructions", "Standing instructions", "What they always do or avoid. They read it before they act.")} />
        </Card>
      </Section>
      <Section title="Places and groups"><Memberships society={society} person={person} /></Section>
    </PanelBody>
  );
}
