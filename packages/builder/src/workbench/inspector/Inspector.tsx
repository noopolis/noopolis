// The right-hand Inspector sidebar: pinned compact identity header (with Follow, Edit, Save, Close),
// pinned tab bar, and independently scrolling tab content (or pinned status + scrolling feed on Live).
import * as React from "react";
import { entity, kind, type GraphNode, type Person, type Relation, type Society, type Team } from "@noopolis/model";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon } from "../../ui/components.ts";
import { Portrait, groupIcon, installLiveObserve, type InspectorTab, type ViewState } from "../shared/index.ts";
import { enrichLiveFrame, recordLiveFrame } from "./agent-pov.ts";
import { AgentPovPanel } from "./AgentPovPanel.tsx";
import { TabFrame } from "./kit.tsx";
import { Overview } from "./Overview.tsx";
import { ProfileTab } from "./ProfileTab.tsx";
import { Routine } from "./Routine.tsx";
import { TiesTab } from "./TiesTab.tsx";
import { SimulationPanel } from "./SimulationPanel.tsx";
import { BodyLooksCard } from "./BodyLooksCard.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";

// Here, not in the barrel: the build drops a module's load-time calls unless one of its exports is used.
installLiveObserve({ enrich: enrichLiveFrame, record: recordLiveFrame });

const MindProfile = React.lazy(() => import("./MindProfile.tsx").then((module) => ({ default: module.MindProfile })));

interface SavedEntry { source?: unknown }
const savedFrom = (list: unknown[], source: string): boolean =>
  list.some((entry) => !!entry && typeof entry === "object" && (entry as SavedEntry).source === source);

interface ContentProps { s: Society; n: GraphNode; ui: ViewState; type: "society" | "person" | "team"; relations: Relation[]; data: LibraryWorkspace }

// Each tab renders its own frame (pinned head, one scrolling body, docked footer); plain panels get the default one.
function Content({ s, n, ui, type, relations, data }: ContentProps): React.JSX.Element {
  const person = type === "person" ? n as Person : null;
  if (ui.tab === "live" && person) return <AgentPovPanel society={s} person={person} />;
  if (ui.tab === "relations") return <TiesTab s={s} n={n} relations={relations} />;
  if (ui.tab === "routine" && person) return <Routine society={s} person={person} />;
  if (ui.tab === "memory" && person) {
    return <React.Suspense fallback={<TabFrame><p aria-busy="true">Loading mind</p></TabFrame>}><MindProfile society={s} person={person} ui={ui} data={data} /></React.Suspense>;
  }
  if (person && ui.tab !== "tools") return <ProfileTab society={s} person={person} />;
  if (ui.tab === "simulation" && (n === s || n.id === s.rootGroupId)) return <TabFrame><SimulationPanel s={s} /><BodyLooksCard s={s} /></TabFrame>;
  if (ui.tab === "tools") return <TabFrame><ToolsPanel s={s} n={n} data={data} /></TabFrame>;
  return <TabFrame><Overview s={s} n={n} folder={ui.folder} showInterior={ui.view !== "map"} /></TabFrame>;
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

  const tabs: [InspectorTab, string][] = [
    ["about", agent ? "Profile" : "Overview"],
    ...(agent ? [["live", "Live"] as [InspectorTab, string]] : []),
    ["relations", "Ties"],
    ["tools", "Tools"],
  ];
  if (node === project || node.id === project.rootGroupId) tabs.push(["simulation", "Simulation"]);
  if (agent) tabs.push(["routine", "Routine"], ["memory", "Mind"]);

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
            <h2 className="t-clip" title={node.name}>{node.name}</h2>
            <p className="t-clip" title={subtitle}>{subtitle}</p>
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
          {!agent && <Action action={team ? "edit-team" : "edit-society"} label={"Edit " + noun} icon="edit" id={node.id} only />}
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
      <Content s={project} n={node} ui={ui} type={type} relations={relations} data={data} />
    </aside>
  );
}
