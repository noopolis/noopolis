// The inspector's Overview, Ties and Memory tabs.
import * as React from "react";
import { children, descendants, entity, roomSummaries, tone, traitsOf, type GraphNode, type Person, type Relation, type Society, type Team } from "@noopolis/model";
import { Action, CanvasIcon } from "../../ui/components.ts";
import { Avatar, Kicker, bulletinUrl, groupIcon, memorySettings, runtimeLabel, runtimeName, type FolderState, type ViewState } from "../shared/index.ts";
import { isDistrictGroup } from "./world-edit.ts";

const isPerson = (n: GraphNode): n is Person => "teamIds" in n;
const isTeam = (n: GraphNode): n is Team => "parentId" in n;

function MemberRow({ s, n }: { s: Society; n: GraphNode }): React.JSX.Element {
  const subtitle = isPerson(n) ? n.role : isTeam(n) ? n.groupType : undefined;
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

function Distribution({ s, n, folder }: { s: Society; n: GraphNode; folder: FolderState | null | undefined }): React.JSX.Element | null {
  const scope = descendants(s, n.id);
  const groups: (Society | Team)[] = [s, ...s.teams].filter((g) => n === s || scope.has(g.id));
  const authored: Outlet[] = groups.flatMap((g) => roomSummaries(g.networks, g.id));
  const imported: Outlet[] = (folder?.outlets || []).filter((r) => n === s || scope.has(r.teamId));
  const unique = new Map([...imported, ...authored].map((r) => [JSON.stringify([r.teamId, r.network, r.room]), r]));
  const rooms = [...unique.values()];
  const hasFolderOrOrgRoot = n === s && (!!folder || s.projectType === "organization");
  if (!rooms.length && !hasFolderOrOrgRoot) return null;
  const rows = rooms.map((r) => <Room key={JSON.stringify([r.teamId, r.network, r.room])} s={s} r={r} />);
  const showBulletin = rooms.some((r) => r.visibility === "public" || r.publicRead === true || /newsroom|bulletin|press/i.test(r.room))
    || (isTeam(n) && n.buildingUse === "press")
    || /newsroom|press/i.test(`${s.id} ${s.name} ${n.name}`);
  return (
    <section className="outlet-summary">
      <Kicker>Distribution</Kicker>
      {rows.length > 1 ? <details><summary>{rows.length} rooms</summary>{rows}</details> : rows[0] || <p>No Moltnet rooms are declared here.</p>}
      {showBulletin && <a data-app-link="" href={bulletinUrl()}>Explore the newsroom bulletin <CanvasIcon name="arrow" /></a>}
    </section>
  );
}

function AgentOverview({ s, n }: { s: Society; n: Person }): React.JSX.Element {
  const traits = traitsOf(n);
  const m = memorySettings(n);
  const dreaming = m.dreams ? (runtimeName(n) === "daimon" ? "Dream request every " : "Dreams every ") + m.interval : "Dreaming off";
  return (
    <>
      <section className="runtime-summary"><Kicker>Agent settings</Kicker><b>{runtimeLabel(n)}</b><p>Mneme {m.enabled ? "on" : "off"} · {dreaming}</p></section>
      {traits.length > 0 && <section><Kicker>Personality</Kicker><div className="trait-list">{traits.map((t) => <span key={t}>{t}</span>)}</div></section>}
      <section className="goal"><div className="section-label"><CanvasIcon name="target" /><Kicker>Current goal</Kicker></div><p>{n.goal || "Add a goal in this agent’s profile."}</p></section>
      <section><Kicker>Storyline</Kicker><p>{n.story || "Add a storyline in this agent’s profile."}</p></section>
      <section>
        <Kicker>Groups</Kicker>
        {n.teamIds.length ? n.teamIds.map((id) => {
          const group = entity(s, id);
          return group && <MemberRow key={id} s={s} n={group} />;
        }) : <p>Independent</p>}
      </section>
      {n.instructions && <section><Kicker>Operating instructions</Kicker><p>{n.instructions}</p></section>}
      {n.tools.length > 0 && <section><Kicker>Tools</Kicker><p>{n.tools.map((t) => t.name).join(", ")}</p></section>}
    </>
  );
}

export function Overview({ s, n, folder, showInterior = false }: { s: Society; n: GraphNode; folder: FolderState | null | undefined; showInterior?: boolean }): React.JSX.Element {
  if (isPerson(n)) return <AgentOverview s={s} n={n} />;
  const team = isTeam(n) ? n : null;
  const members = children(s, n.id);
  const lead = team?.leadId ? entity(s, team.leadId) : undefined;
  return (
    <>
      {n.description && <section><Kicker>Purpose</Kicker><p>{n.description}</p></section>}
      {team && (
        <section>
          <Kicker>Group dynamics</Kicker><p>{team.dynamics || "Describe how this group works together."}</p>
          <span className="mode-chip"><CanvasIcon name={team.leadId ? "map" : "people"} />{team.leadId ? "Led by " + lead?.name : "Peer-led"}</span>
        </section>
      )}
      {!team && s.sourceNotes?.length ? <section><Kicker>Source folder dependencies</Kicker>{s.sourceNotes.map((line, i) => <p key={i}>{line}</p>)}</section> : null}
      <Distribution s={s} n={n} folder={folder} />
      <section>
        <div className="section-line"><Kicker>Members</Kicker><Action action="new-person" label="Add member" icon="plus" id={n.id} only canvas /></div>
        {members.length ? members.map((m) => <MemberRow key={m.id} s={s} n={m} />) : <p>No members yet.</p>}
      </section>
      {team && (
        <>
          {showInterior && !isDistrictGroup(team) && team.mapSymbol !== "park" && (
            <Action action="visit-place" label="Show interior" icon="open" className="button outline" id={n.id} canvas />
          )}
          <Action action="focus" label="Focus on group" icon="fit" className="button outline" id={n.id} canvas />
          <Action action="new-team" label="Add subgroup" icon="plus" className="button subtle" id={n.id} canvas />
        </>
      )}
    </>
  );
}

export function Relationships({ s, n, relations }: { s: Society; n: GraphNode; relations: Relation[] }): React.JSX.Element {
  return (
    <section>
      <Kicker>Relationships</Kicker>
      {relations.length ? relations.map((r) => (
        <button key={r.id} className="tie-row" data-action="edit-relation" data-id={r.id}>
          <small>{entity(s, r.from)?.name}<i>→</i>{r.type}</small><b>{entity(s, r.to)?.name}</b>{r.note && <p>{r.note}</p>}
        </button>
      )) : <p>No relationships recorded.</p>}
      {n.id !== s.id && <Action action="new-relation" label="Add relationship" icon="plus" className="button outline" id={n.id} canvas />}
    </section>
  );
}

export function Memory({ n, ui }: { n: Person; ui: ViewState }): React.JSX.Element {
  const record = ui.memories.get(ui.societyId + "/" + n.id);
  return (
    <section>
      <Kicker>In the exported project</Kicker>
      <p data-export-memory={memorySettings(n).enabled ? "on" : "off"}>
        When this society is exported, Mneme memory is {memorySettings(n).enabled ? "on" : "off"} for {n.name}. The memories above
        belong to this browser's runs only.
      </p>
      {record ? (
        <>
          <div className="memory-scope"><CanvasIcon name="memory" />{record.scope}</div>
          <p>{record.source}</p>
          {record.sections.length ? record.sections.map((b, i) => (
            <article key={i} className="memory-entry"><b>{b.heading}</b><p>{b.text}</p></article>
          )) : <p>No recalled sections.</p>}
        </>
      ) : <p>Open a prepared Mneme memory packet for <b>{n.name}</b> to see what this agent could recall.</p>}
      <Action action="memory-file" label={record ? "Open another packet" : "Open memory packet"} icon="open" className="button outline" id={n.id} canvas />
    </section>
  );
}
