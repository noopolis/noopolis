// The inspector's Overview tab for groups and the society, and the Memory tab's recall file.
import * as React from "react";
import { children, descendants, entity, jobOf, roomSummaries, staffHomeOf, tone, type GraphNode, type Person, type Society, type Team } from "@noopolis/model";
import { Action, CanvasIcon, Kicker } from "@noopolis/ui/react";
import { Avatar, closeOpenInterior, editProject, groupIcon, useOpenInterior, type FolderState, type ViewState } from "../shared/index.ts";
import { isDistrictGroup } from "./world-edit.ts";

const isPerson = (n: GraphNode): n is Person => "teamIds" in n;
const isTeam = (n: GraphNode): n is Team => "parentId" in n;

function MemberRow({ s, n }: { s: Society; n: GraphNode }): React.JSX.Element {
  const subtitle = isPerson(n) ? jobOf(s, n) : isTeam(n) ? n.groupType : undefined;
  return (
    <button className="member-row" data-action="select" data-id={n.id}>
      {isPerson(n) ? <Avatar society={s} agent={n} /> : (
        <i className={"group-glyph " + tone(s, n)}><CanvasIcon name={isTeam(n) ? groupIcon(n) : "globe"} /></i>
      )}
      <span><b>{n.name}</b><small>{subtitle || (n === s ? "Society" : "Team")}</small></span>
      <CanvasIcon name="right" />
    </button>
  );
}

// A room as the folder reports it or as the project declares it.
interface Outlet { teamId: string; network: string; room: string; members: string[]; visibility?: unknown; publicRead?: unknown; writePolicy?: unknown }

const access = (r: Outlet): string =>
  r.visibility === "public" && r.publicRead === true
    ? "Anonymous readers can open the history."
    : r.visibility === "private"
      ? "Private room. Readers need access."
      : r.visibility === "public"
        ? "Public room. Reader access depends on the server."
        : "Reader access follows the server’s room policy.";

function Room({ s, r }: { s: Society; r: Outlet }): React.JSX.Element {
  const groupMembers = children(s, r.teamId);
  const members = r.members.map((id) => {
    const member = groupMembers.find((m) => m.id === id);
    return member && member.name !== id ? member.name + " (" + id + ")" : id;
  });
  return (
    <div className="outlet-room">
      <b>#{r.room}</b><small>{r.network} · {entity(s, r.teamId)?.name || r.teamId}</small>
      <p>{access(r)}</p>
      {r.writePolicy ? <p>Write policy <b>{String(r.writePolicy)}</b></p> : null}
      {r.members.length > 0 && <p>Declared members · {members.join(", ")}</p>}
    </div>
  );
}

export function Distribution({ s, n, folder }: { s: Society; n: GraphNode; folder: FolderState | null | undefined }): React.JSX.Element | null {
  const scope = descendants(s, n.id);
  const groups: (Society | Team)[] = [s, ...s.teams].filter((g) => n === s || scope.has(g.id));
  const authored: Outlet[] = groups.flatMap((g) => roomSummaries(g.networks, g.id));
  const imported: Outlet[] = (folder?.outlets || []).filter((r) => n === s || scope.has(r.teamId));
  const unique = new Map([...imported, ...authored].map((r) => [JSON.stringify([r.teamId, r.network, r.room]), r]));
  const rooms = [...unique.values()];
  const hasFolderOrOrgRoot = n === s && (!!folder || s.projectType === "organization");
  if (!rooms.length && !hasFolderOrOrgRoot) return null;
  const rows = rooms.map((r) => <Room key={JSON.stringify([r.teamId, r.network, r.room])} s={s} r={r} />);
  return (
    <section className="outlet-summary">
      <Kicker>Distribution</Kicker>
      {rows.length > 1 ? <details><summary>{rows.length} rooms</summary>{rows}</details> : rows[0] || <p>No Moltnet rooms are declared here.</p>}
    </section>
  );
}

// Which group this one is part of: the add form puts a group where it was added, and this moves it.
function PartOf({ s, team }: { s: Society; team: Team }): React.JSX.Element | null {
  if (team.id === s.rootGroupId) return null;
  const inside = descendants(s, team.id);
  const options = [...s.rootGroupId ? [] : [{ id: "", name: s.name }], ...s.teams.filter((group) => !inside.has(group.id)
    && (group.id === team.parentId || !staffHomeOf(s, group)))];
  const move = (to: string): void => editProject((society) => {
    const moved = society.teams.find((group) => group.id === team.id);
    if (!moved) throw Error("This group is no longer in the project.");
    moved.parentId = to || society.rootGroupId || null;
    delete moved.position;
    return "Moved " + moved.name + ".";
  }, { redraw: true });
  return (
    <section className="part-of">
      <label className="section-line"><Kicker>Part of</Kicker>
        <select className="ds-inline" aria-label="Part of" value={team.parentId || s.rootGroupId || ""} onChange={(event) => move(event.currentTarget.value)}>
          {options.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
        </select>
      </label>
    </section>
  );
}

export function Overview({ s, n, folder, showInterior = false }: { s: Society; n: GraphNode; folder: FolderState | null | undefined; showInterior?: boolean }): React.JSX.Element {
  const team = isTeam(n) ? n : null;
  const members = children(s, n.id);
  const lead = team?.leadId ? entity(s, team.leadId) : undefined;
  return (
    <>
      {!isPerson(n) && n.description && <section><Kicker>Purpose</Kicker><p>{n.description}</p></section>}
      {team && (
        <section>
          <Kicker>Group dynamics</Kicker>{team.dynamics ? <p>{team.dynamics}</p> : <p className="form-note">Not described yet.</p>}
          <span className="mode-chip"><CanvasIcon name={team.leadId ? "map" : "people"} />{team.leadId ? "Led by " + lead?.name : "Peer-led"}</span>
        </section>
      )}
      {!team && s.sourceNotes?.length ? <section><Kicker>Source folder dependencies</Kicker>{s.sourceNotes.map((line, i) => <p key={i}>{line}</p>)}</section> : null}
      <Distribution s={s} n={n} folder={folder} />
      <section>
        <div className="section-line"><Kicker>Members</Kicker><Action action="new-person" label="Add member" icon="plus" id={n.id} only canvas /></div>
        {members.length ? members.map((m) => <MemberRow key={m.id} s={s} n={m} />)
          : <Action action="new-person" label="Add the first person" icon="plus" className="button outline" id={n.id} canvas />}
      </section>
      {team && <PartOf s={s} team={team} />}
      {team && (
        <>
          {showInterior && !isDistrictGroup(team) && team.mapSymbol !== "park" && <InteriorToggle id={n.id} />}
          <Action action="focus" label="Focus on group" icon="fit" className="button outline" id={n.id} canvas />
          <Action action="new-team" label="Add subgroup" icon="plus" className="button subtle" id={n.id} canvas />
        </>
      )}
    </>
  );
}

// A saved recall file (a prepared Mneme memory packet): what this agent could recall, opened from a file.
export function RecallPacket({ n, ui }: { n: Person; ui: ViewState }): React.JSX.Element {
  const record = ui.memories.get(ui.societyId + "/" + n.id);
  return (
    <section className="ds-section" aria-label="Recall file">
      <header className="ds-section-head">
        <Kicker>Recall file</Kicker>
        <Action action="memory-file" label={record ? "Open another" : "Open a file"} icon="open" className="ds-link" id={n.id} canvas />
      </header>
      {record ? (
        <div className="ds-card insp-packet">
          <div className="memory-scope"><CanvasIcon name="memory" />{record.scope}</div>
          <p className="ds-note">{record.source}</p>
          {record.sections.length ? record.sections.map((b, i) => (
            <article key={i} className="memory-entry"><b>{b.heading}</b><p>{b.text}</p></article>
          )) : <p className="ds-note">No recalled sections.</p>}
        </div>
      ) : <p className="ds-note">Open a saved recall file to see what {n.name} could remember from it.</p>}
    </section>
  );
}

// One interior control that matches the world pane: it closes the interior this place shows, or opens it.
function InteriorToggle({ id }: { id: string }): React.JSX.Element {
  return useOpenInterior() === id
    ? <button type="button" className="button outline" onClick={closeOpenInterior}><CanvasIcon name="x" />Close interior</button>
    : <Action action="visit-place" label="Show interior" icon="open" className="button outline" id={id} canvas />;
}
