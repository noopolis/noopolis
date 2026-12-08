// The right-hand Inspector sidebar: pinned compact identity header (with Follow, Edit, Save, Close),
// pinned tab bar, and independently scrolling tab content (or pinned status + scrolling feed on Live).
import * as React from "react";
import { entity, kind, type GraphNode, type Person, type Relation, type Society, type Team, type Workspace } from "@noopolis/model";
import { Action, Icon } from "../../ui/components.ts";
import { Portrait, groupIcon, type InspectorTab, type ViewState } from "../shared/index.ts";
import { AgentPovPanel } from "./AgentPovPanel.tsx";
import { Memory, Overview, Relationships } from "./Overview.tsx";
import { Routine } from "./Routine.tsx";
import { SimulationPanel } from "./SimulationPanel.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";

const MindProfile = React.lazy(() => import("./MindProfile.tsx").then((module) => ({ default: module.MindProfile })));

interface SavedEntry { source?: unknown }
const savedFrom = (list: unknown[], source: string): boolean =>
  list.some((entry) => !!entry && typeof entry === "object" && (entry as SavedEntry).source === source);

interface ContentProps { s: Society; n: GraphNode; ui: ViewState; type: "society" | "person" | "team"; relations: Relation[] }

function Content({ s, n, ui, type, relations }: ContentProps): React.JSX.Element {
  const person = type === "person" ? n as Person : null;
  if (ui.tab === "simulation" && (n === s || n.id === s.rootGroupId)) return <SimulationPanel s={s} />;
  if (ui.tab === "tools") return <ToolsPanel s={s} n={n} />;
  if (ui.tab === "relations") return <Relationships s={s} n={n} relations={relations} />;
  if (ui.tab === "memory" && person) return <Memory n={person} ui={ui} />;
  if (ui.tab === "routine" && person) return <Routine society={s} person={person} />;
  if (ui.tab === "mind" && person) return <React.Suspense fallback={<p aria-busy="true">Loading mind</p>}><MindProfile society={s} person={person} /></React.Suspense>;
  return <Overview s={s} n={n} folder={ui.folder} showInterior={ui.view !== "map"} />;
}

export function Inspector({ data, project, ui }: { data: Workspace; project: Society; ui: ViewState }): React.JSX.Element {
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

  const node = entity(project, ui.selected) || project;
  const type = kind(project, node),
    agent = type === "person",
    team = type === "team";
  const person = agent ? node as Person : null;
  const group = team ? node as Team : null;
  const relations = project.relations.filter((r) => r.from === node.id || r.to === node.id);
  const saved = savedFrom(agent ? data.savedAgents : data.favourites, project.id + "/" + node.id);
  const noun = agent ? "agent" : group ? (group.groupType || "group").toLowerCase() : "society";
  const subtitle = person ? person.role || "Agent" : group ? group.groupType || "Team" : "Society";
  const isFollowing = Boolean(person && followingId === person.id);
  const isLive = ui.tab === "live" && !!person;

  const tabs: [InspectorTab, string][] = [
    ["about", agent ? "Profile" : "Overview"],
    ...(agent ? [["live", "Live"] as [InspectorTab, string]] : []),
    ["relations", "Ties"],
    ["tools", "Tools"],
  ];
  if (node === project || node.id === project.rootGroupId) tabs.push(["simulation", "Simulation"]);
  if (agent) tabs.push(["routine", "Routine"], ["memory", "Memory"], ["mind", "Mind"]);

  function toggleFollow(): void {
    if (!person) return;
    window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: person.id, name: person.name } }));
  }

  return (
    <aside className="inspector" id="inspector" data-entity={ui.selected ?? undefined} data-tab={ui.tab} aria-label="Inspector">
      <header className="inspect-bar">
        <div className="inspect-who">
          {person ? (
            <span className="inspect-avatar"><Portrait agent={person} /></span>
          ) : (
            <span className="inspect-avatar inspect-avatar-glyph"><Icon name={group ? groupIcon(group) : "globe"} /></span>
          )}
          <div className="inspect-titles">
            <h2 className="t-clip">{node.name}</h2>
            <p className="t-clip">{subtitle}</p>
          </div>
        </div>
        <div className="inspect-actions">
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
          <Action
            action={team ? "edit-team" : agent ? "edit-person" : "edit-society"}
            label={agent ? "Edit profile" : "Edit " + noun}
            icon="edit"
            id={node.id}
            only
          />
          <Action
            action={agent ? "save-agent" : "favourite"}
            id={node.id}
            icon="star"
            label={saved ? "Update saved " + noun : "Save " + noun + " to My library"}
            className={saved ? "starred" : ""}
            only
          />
          <Action action="close-inspector" icon="x" label="Close inspector" only />
        </div>
      </header>
      <div className="tabs" aria-label="Inspector sections">
        {tabs.map(([id, label]) => (
          <button type="button" key={id} data-action="tab" data-id={id} className={ui.tab === id ? "current" : ""}>
            {label}
          </button>
        ))}
      </div>
      {isLive ? (
        <AgentPovPanel society={project} person={person} />
      ) : (
        <div className="inspect-scroll">
          <div className="inspect-content">
            <Content s={project} n={node} ui={ui} type={type} relations={relations} />
          </div>
        </div>
      )}
    </aside>
  );
}
