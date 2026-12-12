// The right-hand Inspector sidebar: pinned compact identity header (with Follow, Save, Close), pinned tab bar, and
// independently scrolling tab content (or pinned status + scrolling feed on Live). A new group or agent being set up
// holds the sidebar with its setup panel until it is added or cancelled.
import * as React from "react";
import { entity, innerParts, isSimulation, kind, personTitle, type GraphNode, type Person, type Relation, type Society, type Team } from "@noopolis/model";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon, PanelBody, PanelHeader, PanelTabs } from "@noopolis/ui/react";
import { Portrait, groupIcon, hasChat, installLiveObserve, type InspectorTab, type ViewState } from "../shared/index.ts";
import { enrichLiveFrame, recordLiveFrame, resumeProfiles, showProfileReplay } from "./agent-pov.ts";
import { AgentPovPanel } from "./AgentPovPanel.tsx";
import { Overview } from "./Overview.tsx";
import { NewAgentPanel } from "./AgentStep.tsx";
import { cancelDraft } from "./draft-actions.ts";
import { GroupMembers } from "./GroupMembers.tsx";
import { GroupOverview } from "./GroupOverview.tsx";
import { GroupPlaceTab } from "./GroupPlaceTab.tsx";
import { GroupWork } from "./GroupWork.tsx";
import { NewGroupPanel, typeWord } from "./NewGroupPanel.tsx";
import { groupKindTitle } from "./place-kind.ts";
import { ProfileTab } from "./ProfileTab.tsx";
import { Routine } from "./Routine.tsx";
import { TiesTab } from "./TiesTab.tsx";
import { SimulationPanel } from "./SimulationPanel.tsx";
import { BodyLooksCard } from "./BodyLooksCard.tsx";
import { LookTab } from "./LookTab.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";

// Here, not in the barrel: the build drops a module's load-time calls unless one of its exports is used.
installLiveObserve({ enrich: enrichLiveFrame, record: recordLiveFrame, resume: resumeProfiles, replay: showProfileReplay });

const MindProfile = React.lazy(() => import("./MindProfile.tsx").then((module) => ({ default: module.MindProfile })));
const MemoryTab = React.lazy(() => import("./MemoryTab.tsx").then((module) => ({ default: module.MemoryTab })));
const InsideHead = React.lazy(() => import("./InsideHead.tsx").then((module) => ({ default: module.InsideHead })));
const TalkTab = React.lazy(() => import("./MindActivity.tsx").then((module) => ({ default: module.TalkTab })));
const PhoneTab = React.lazy(() => import("./PhoneTab.tsx").then((module) => ({ default: module.PhoneTab })));
const loading = (what: string): React.JSX.Element => <PanelBody><p aria-busy="true">{"Loading " + what}</p></PanelBody>;

interface SavedEntry { source?: unknown }
const savedFrom = (list: unknown[], source: string): boolean =>
  list.some((entry) => !!entry && typeof entry === "object" && (entry as SavedEntry).source === source);

interface ContentProps { s: Society; n: GraphNode; ui: ViewState; type: "society" | "person" | "team"; relations: Relation[]; data: LibraryWorkspace }

// Each tab renders its own frame (pinned head, one scrolling body, docked footer); plain panels get the default one.
function Content({ s, n, ui, type, relations, data }: ContentProps): React.JSX.Element {
  const person = type === "person" ? n as Person : null;
  if (ui.tab === "live" && person) return <AgentPovPanel society={s} person={person} />;
  if (ui.tab === "relations") return <TiesTab s={s} n={n} relations={relations} target={ui.connectTarget} />;
  if (ui.tab === "routine" && person) return <Routine society={s} person={person} />;
  if (ui.tab === "memory" && person) return <React.Suspense fallback={loading("mind")}><MindProfile society={s} person={person} data={data} /></React.Suspense>;
  if (ui.tab === "memories" && person) return <React.Suspense fallback={loading("memories")}><MemoryTab society={s} person={person} ui={ui} data={data} /></React.Suspense>;
  if (ui.tab === "talk" && person) return <React.Suspense fallback={loading("conversations")}><TalkTab society={s} person={person} /></React.Suspense>;
  if (ui.tab === "phone" && person) return <React.Suspense fallback={loading("the phone")}><PhoneTab society={s} person={person} /></React.Suspense>;
  if ((ui.tab === "look" || ui.tab === "tools") && person) return <LookTab society={s} person={person} data={data} />;
  if (person) return <ProfileTab society={s} person={person} />;
  const group = type === "team" && n.id !== s.rootGroupId ? n as Team : null;
  if (group && ui.tab === "place") return <GroupPlaceTab s={s} team={group} ui={ui} />;
  if (type === "team" && ui.tab === "members") return <GroupMembers s={s} team={n as Team} ui={ui} />;
  if (type === "team" && ui.tab === "dynamics") return <GroupWork s={s} team={n as Team} folder={ui.folder} data={data} />;
  if (ui.tab === "simulation" && (n === s || n.id === s.rootGroupId)) return <PanelBody><SimulationPanel s={s} /><BodyLooksCard s={s} /></PanelBody>;
  if (ui.tab === "tools") return <PanelBody><ToolsPanel s={s} n={n} data={data} /></PanelBody>;
  if (group) return <GroupOverview s={s} team={group} showInterior={ui.view !== "map"} />;
  return <PanelBody><Overview s={s} n={n} folder={ui.folder} showInterior={ui.view !== "map"} /></PanelBody>;
}

// The setup panel of the new group or agent being added, with Cancel in the header.
function DraftPanel({ s, ui }: { s: Society; ui: ViewState }): React.JSX.Element | null {
  const draft = ui.draft;
  const node = draft && (draft.kind === "group" ? s.teams.find((team) => team.id === draft.id) : s.people.find((p) => p.id === draft.id));
  if (!draft || !node) return null;
  const group = draft.kind === "group" ? node as Team : null;
  return (
    <aside className="inspector is-draft" id="inspector" data-entity={draft.id} data-draft={draft.kind} aria-label="Inspector">
      <PanelHeader title={group ? "New " + typeWord(s, group) : "New agent"} subtitle={node.name + " · not added yet"}
        icon={group ? groupIcon(group) : "person"}>
        <button type="button" className="icon-btn" aria-label="Cancel" title="Cancel" onClick={() => cancelDraft(ui)}><Icon name="x" /></button>
      </PanelHeader>
      {draft.kind === "group" ? <NewGroupPanel s={s} ui={ui} draft={draft} /> : <NewAgentPanel s={s} ui={ui} draft={draft} />}
    </aside>
  );
}

export function Inspector({ data, project, ui }: { data: LibraryWorkspace; project: Society; ui: ViewState }): React.JSX.Element {
  const [followingId, setFollowingId] = React.useState<string | null>(
    () => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["following"] ?? null,
  );

  React.useEffect(() => {
    const onState = (event: Event): void => {
      const detail = (event as CustomEvent<{ id?: string | null }>).detail;
      setFollowingId(detail?.id ?? null);
    };
    window.addEventListener("noopolis:follow-state", onState);
    return () => window.removeEventListener("noopolis:follow-state", onState);
  }, []);

  const draft = ui.draft;
  // An agent set up inside its group's Members tab shows there; any other draft holds the whole sidebar.
  const inline = draft?.kind === "agent" && draft.inline && ui.selected === draft.group && ui.tab === "members";
  if (draft && !inline) return <DraftPanel s={project} ui={ui} />;
  if (ui.inside?.heads.length) {
    return (
      <aside className="inspector is-inside" id="inspector" data-inside={ui.inside.heads.join(" ")} data-heads={ui.inside.heads.length} aria-label="Inside the head">
        <React.Suspense fallback={loading("the inner council")}><InsideHead society={project} view={ui.inside} /></React.Suspense>
      </aside>
    );
  }
  const node = entity(project, ui.selected) || project;
  const type = kind(project, node),
    agent = type === "person",
    team = type === "team";
  const person = agent ? node as Person : null;
  const group = team ? node as Team : null;
  const relations = project.relations.filter((r) => r.from === node.id || r.to === node.id);
  const saved = savedFrom(agent ? data.savedAgents : data.favourites, project.id + "/" + node.id);
  const noun = agent ? "agent" : group ? (group.groupType || "group").toLowerCase() : "society";
  const subtitle = person ? personTitle(project, person) || "Agent" : group ? groupKindTitle(group) : "Society";
  const isFollowing = Boolean(person && followingId === person.id);

  const own = group && group.id !== project.rootGroupId;
  // A place people talk in opens its chat window over the world.
  const chat = hasChat(project, group);
  const chatOpen = chat && ui.chatOpen === group.id;
  // An agent's tabs: who they are, what they see now, talk, their phone in a world, their body and things, ties, day, mind and memories.
  const tabs: [InspectorTab, string][] = agent
    ? [["about", "Profile"], ["live", "Live"], ["talk", "Talk"], ...(isSimulation(project) ? [["phone", "Phone"] as [InspectorTab, string]] : []), ["look", isSimulation(project) ? "Look" : "Tools"], ["relations", "Ties"], ["memory", "Mind"],
      ["memories", "Memory"], ["routine", "Routine"]]
    : [
      ["about", "Overview"],
      ...(own ? [["place", "Place"], ["members", "Members"], ["dynamics", "How they work"]] as [InspectorTab, string][] : []),
      ["relations", "Ties"],
      // A group's tools sit in its How they work tab.
      ...(own ? [] : [["tools", "Tools"] as [InspectorTab, string]]),
    ];
  if (node === project || node.id === project.rootGroupId) tabs.push(["simulation", "Simulation"]);
  const current = agent && ui.tab === "tools" ? "look" : ui.tab;

  function toggleFollow(): void {
    if (!person) return;
    window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: person.id, name: person.name } }));
  }

  return (
    <aside className="inspector" id="inspector" data-entity={ui.selected ?? undefined} data-tab={ui.tab} aria-label="Inspector">
      <PanelHeader title={node.name} subtitle={subtitle} avatar={person && <Portrait agent={person} society={project} />} icon={group ? groupIcon(group) : "globe"}>
          {person && (
            <button
              type="button"
              className={"inspect-follow-btn" + (isFollowing ? " is-active" : "")}
              aria-pressed={isFollowing}
              aria-label={(isFollowing ? "Stop following " : "Follow ") + person.name}
              title={(isFollowing ? "Stop following " : "Follow ") + person.name}
              onClick={toggleFollow}
            >
              <Icon name="target" />
              <span>{isFollowing ? "Following" : "Follow"}</span>
            </button>
          )}
          {person && innerParts(person).length > 0 && (
            <button type="button" className="inspect-follow-btn inside-enter" data-action="inside" data-id={"enter:" + person.id}
              aria-label={"Go inside " + person.name + "'s head"} title={"Watch " + person.name + "'s inner parts talk"}>
              <Icon name="people" /><span>Inside</span>
            </button>
          )}
          {chat && (
            <button type="button" className={"inspect-follow-btn" + (chatOpen ? " is-active" : "")} data-action="chat" data-id={group.id}
              aria-pressed={chatOpen} title={(chatOpen ? "Close the chat of " : "Read everything said in ") + group.name}>
              <Icon name="chat" /><span>Chat</span>
            </button>
          )}
          {!agent && !own && <Action action="edit-society" label={"Edit " + noun} icon="edit" id={node.id} only />}
          <Action
            action={agent ? "save-agent" : "favourite"}
            id={node.id}
            icon="star"
            label={saved ? "Update saved " + noun : "Save " + noun + " to My library"}
            className={saved ? "starred" : ""}
            only
          />
          <Action action="close-inspector" icon="x" label="Close inspector" only />
      </PanelHeader>
      <PanelTabs tabs={tabs.map(([id, label]) => ({ id, label }))} current={current} label="Inspector sections" action="tab" />
      <Content s={project} n={node} ui={ui} type={type} relations={relations} data={data} />
    </aside>
  );
}
