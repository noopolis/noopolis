import * as React from "react";
import { entity, kind, portraitOf, type GraphNode, type Person, type Relation, type Society, type Team, type Workspace } from "@noopolis/model";
import { Action, Icon } from "../../ui/components.ts";
import { Portrait, groupIcon, type InspectorTab, type ViewState } from "../shared/index.ts";
import { AgentPovPanel } from "./AgentPovPanel.tsx";
import { Memory, Overview, Relationships } from "./Overview.tsx";
import { Routine } from "./Routine.tsx";
import { SimulationPanel } from "./SimulationPanel.tsx";
import { ToolsPanel } from "./ToolsPanel.tsx";

interface SavedEntry { source?: unknown }
const savedFrom = (list: unknown[], source: string): boolean =>
  list.some((entry) => !!entry && typeof entry === "object" && (entry as SavedEntry).source === source);

interface ContentProps { s: Society; n: GraphNode; ui: ViewState; type: "society" | "person" | "team"; relations: Relation[] }

function Content({ s, n, ui, type, relations }: ContentProps): React.JSX.Element {
  const person = type === "person" ? n as Person : null;
  if (ui.tab === "simulation" && (n === s || n.id === s.rootGroupId)) return <SimulationPanel s={s} />;
  if (ui.tab === "live" && person) return <AgentPovPanel society={s} person={person} />;
  if (ui.tab === "tools") return <ToolsPanel s={s} n={n} />;
  if (ui.tab === "relations") return <Relationships s={s} n={n} relations={relations} />;
  if (ui.tab === "memory" && person) return <Memory n={person} ui={ui} />;
  if (ui.tab === "routine" && person) return <Routine person={person} />;
  return <Overview s={s} n={n} folder={ui.folder} />;
}

export function Inspector({ data, project, ui }: { data: Workspace; project: Society; ui: ViewState }): React.JSX.Element {
  const node = entity(project, ui.selected) || project;
  const type = kind(project, node),
    agent = type === "person",
    team = type === "team";
  const person = agent ? node as Person : null;
  const group = team ? node as Team : null;
  const relations = project.relations.filter((r) => r.from === node.id || r.to === node.id);
  const saved = savedFrom(agent ? data.savedAgents : data.favourites, project.id + "/" + node.id);
  const noun = agent ? "agent" : group ? (group.groupType || "group").toLowerCase() : "society";
  const colour = group ?? project.teams.find((t) => person?.teamIds[0] === t.id);
  const tabs: [InspectorTab, string][] = [
    ["about", agent ? "Profile" : "Overview"],
    ...(agent ? [["live", "Live"] as [InspectorTab, string]] : []),
    ["relations", "Ties"],
    ["tools", "Tools"],
  ];
  if (node === project || node.id === project.rootGroupId) tabs.push(["simulation", "Simulation"]);
  if (agent) tabs.push(["routine", "Routine"], ["memory", "Memory"]);
  return (
    <aside className="inspector" id="inspector" data-entity={ui.selected ?? undefined} data-tab={ui.tab} aria-label="Inspector">
      <header className="inspect-bar">
        <div>
          <Icon name={agent ? "agent" : team ? "layers" : "globe"} />
          <b>{agent ? "Agent profile" : group ? (group.groupType || "Group") + " settings" : "Society settings"}</b>
        </div>
        <div>
          <Action
            action={agent ? "save-agent" : "favourite"}
            id={node.id}
            icon="star"
            label={saved ? "Update saved " + noun : "Save " + noun + " to my library"}
            className={saved ? "starred" : ""}
            only
          />
          <Action action="close-inspector" icon="x" label="Close inspector" only />
        </div>
      </header>
      <div className="inspect-scroll">
        <div className={"identity " + (agent ? "character " : "group-identity ") + (colour?.color || "gold")} data-look={person ? portraitOf(person) : -1}>
          {person ? (
            <>
              <div className="hero-art"><Portrait agent={person} /></div>
              <div className="hero-shade" />
              <div className="hero-diamond" aria-hidden="true"><Icon name="diamond" /></div>
            </>
          ) : (
            <i className="hero-glyph"><Icon name={group ? groupIcon(group) : "globe"} /></i>
          )}
          <div className="identity-name">
            <h2>{node.name}</h2>
            <p>{person ? person.role || "Agent" : group ? group.groupType || "Team" : "Society"}</p>
          </div>
        </div>
        <div className="inspect-edit">
          <Action
            action={team ? "edit-team" : agent ? "edit-person" : "edit-society"}
            label={agent ? "Edit profile" : "Edit " + noun}
            icon="edit"
            className="button outline"
            id={node.id}
          />
          {person && (
            <button
              type="button"
              data-action="tab"
              data-id={ui.tab === "live" ? "about" : "live"}
              className={"button pov-launch " + (ui.tab === "live" ? "outline" : "ink")}
            >
              <Icon name="target" />{ui.tab === "live" ? "Close POV" : "Live POV"}
            </button>
          )}
        </div>
        <div className="tabs" aria-label="Inspector sections">
          {tabs.map(([id, label]) => (
            <button type="button" key={id} data-action="tab" data-id={id} className={ui.tab === id ? "current" : ""}>
              {label}
              {id === "relations" && <small>{relations.length}</small>}
            </button>
          ))}
        </div>
        <div className="inspect-content">
          <Content key={node.id + "/" + ui.tab} s={project} n={node} ui={ui} type={type} relations={relations} />
        </div>
      </div>
    </aside>
  );
}
