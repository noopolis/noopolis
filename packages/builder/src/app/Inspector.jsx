import * as React from "react";
import { entity, kind, portraitOf } from "@noopolis/model";
import { drawIcons } from "../ui/index.ts";
import { groupIcon } from "../workbench/shared/index.ts";
import { drawRobotAvatars } from "../worlds/manifest.ts";
import { Portrait } from "../workbench/shared/index.ts";
import { panelContent } from "../editor/index.js";
import { Action, Icon } from "../ui/components.ts";

export function Inspector({ data, project, ui }) {
  const ref = React.useRef(null);
  const node = entity(project, ui.selected) || project;
  const type = kind(project, node),
    agent = type === "person",
    team = type === "team";
  const relations = project.relations.filter((r) => r.from === node.id || r.to === node.id);
  const saved = (agent ? data.savedAgents : data.favourites).some((f) => f.source === project.id + "/" + node.id);
  const noun = agent ? "agent" : team ? (node.groupType || "group").toLowerCase() : "society";
  const group = team ? node : project.teams.find((t) => node.teamIds?.[0] === t.id);
  const tabs = [
    ["about", agent ? "Profile" : "Overview"],
    ["relations", "Ties"],
    ["tools", "Tools"],
  ];
  if (node === project || node.id === project.rootGroupId) tabs.push(["simulation", "Simulation"]);
  if (agent) tabs.push(["routine", "Routine"], ["memory", "Memory"]);
  const body = panelContent(project, node, ui, type, relations);
  React.useLayoutEffect(() => {
    const content = ref.current.querySelector(".inspect-content");
    drawIcons(content);
    drawRobotAvatars(content);
  }, [body, node.id, ui.tab]);
  return (
    <aside
      ref={ref}
      className="inspector"
      id="inspector"
      data-entity={ui.selected}
      data-tab={ui.tab}
      aria-label="Inspector"
    >
      <header className="inspect-bar">
        <div>
          <Icon name={agent ? "agent" : team ? "layers" : "globe"} />
          <b>
            {agent ? "Agent profile" : team ? (node.groupType || "Group") + " settings" : "Society settings"}
          </b>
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
        <div
          className={"identity " + (agent ? "character " : "group-identity ") + (group?.color || "gold")}
          data-look={agent ? portraitOf(node) : -1}
        >
          {agent ? (
            <>
              <div className="hero-art">
                <Portrait agent={node} />
              </div>
              <div className="hero-shade" />
              <div className="hero-diamond" aria-hidden="true">
                <Icon name="diamond" />
              </div>
            </>
          ) : (
            <i className="hero-glyph">
              <Icon name={team ? groupIcon(node) : "globe"} />
            </i>
          )}
          <div className="identity-name">
            <h2>{node.name}</h2>
            <p>{agent ? node.role || "Agent" : team ? node.groupType || "Team" : "Society"}</p>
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
        </div>
        <div className="tabs" aria-label="Inspector sections">
          {tabs.map(([id, label]) => (
            <button
              type="button"
              key={id}
              data-action="tab"
              data-id={id}
              className={ui.tab === id ? "current" : ""}
            >
              {label}
              {id === "relations" && <small>{relations.length}</small>}
            </button>
          ))}
        </div>
        <div className="inspect-content" dangerouslySetInnerHTML={{ __html: body }} />
      </div>
    </aside>
  );
}
