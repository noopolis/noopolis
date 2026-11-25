import * as React from "react";
import { assetKinds } from "../catalog.js";
import { count } from "../elements.js";
import { templateType } from "../projects.js";
import { bulletinUrl } from "../routes.js";
import { AppLink } from "./AppLink.jsx";
import { Action, Icon } from "./Controls.jsx";
import { LibraryCover } from "./LibraryCover.jsx";
import { Portrait } from "./Portrait.jsx";

const symbols = { agent: "agent", server: "code", toolset: "layers", bundle: "library",
  personality: "person", memory: "memory", simulation: "globe" };
const groupTabs = ["societies", "organizations", "teams", "families"];

export function LibraryCard({ item, tab, project, personal, onOpen }) {
  const group = groupTabs.includes(tab);
  const agent = item.kind === "agent";
  const asset = Object.hasOwn(assetKinds, item.kind);
  const root = item.teams?.find(t => t.id === item.root);
  const kind = item.kind || (group ? templateType(item) : tab);
  const ref = asset && !personal && !item.shared ? "builtin:" + item.id : item.id;
  const definition = item.definition || item.cached;
  const profile = definition?.agent;
  const description = item.description || root?.description;
  const label = assetKinds[kind] || ({ agents: "Agent", skins: "Visual skin", simulation: "Simulation package" })[tab];
  const noun = kind === "family" ? "family team" : kind;
  const draggable = group || agent || asset;
  const drag = draggable ? { draggable: true, [asset ? "data-asset" : "data-preset"]: ref } : {};
  const counts = root && [item.teams.length > 1 && count(item.teams.length - 1, "subgroup"),
    count(item.people.length, "agent"), count(item.relations.length, "tie")].filter(Boolean).join(" · ");
  return <article className={"preset-card " + (root?.color || (agent ? "shared-card green" : "gold"))} aria-label={item.name} {...drag}>
    {group ? <LibraryCover tab={tab} item={item} /> :
      <div className="asset-mark">
        {profile ? <span className="mini-face"><Portrait agent={profile} /></span> : <Icon name={item.icon || symbols[kind] || "layers"} />}
        <span>{label}</span>
      </div>}
    <div className="preset-info">
      <div className="preset-name"><h2>{item.name}</h2>
        {personal && (agent || root) && <Action action={agent ? "remove-agent" : "remove-template"} id={ref}
          label={"Remove " + item.name + " from my library"} icon="x" only />}
      </div>
      {description && <p>{description}</p>}
      {counts && <div className="preset-counts">{counts}</div>}
      {item.id === "preset-local-newsroom" && <AppLink className="preset-bulletin" href={bulletinUrl()}>
        Explore bulletin distribution <Icon name="arrow" /></AppLink>}
      <div className="card-actions">
        <button type="button" className="button card-open" onClick={() => onOpen(item)}>
          {agent ? "Open agent" : "View details"}<Icon name="arrow" />
        </button>
        {project && (asset || ((group || agent) && kind !== "society")) &&
          <Action action={asset ? "assign-asset" : "use-template"} id={ref} label={asset ? "Add to…" : "Add to canvas"} icon="plus" className="button preset-add" />}
        {(group || agent) && (!project || kind === "society" || item.marketplaceSlug || (item.shared && !agent)) &&
          <Action action="start-template" id={ref} label={agent ? "Create team with agent" : "Create " + noun} icon="plus" className="button preset-add" />}
        {asset && !item.shared && <Action action="configure-asset" id={ref}
          label={(personal ? "Edit " : "Customize ") + item.name} icon="settings" only />}
        {project && ["skins", "simulation"].includes(tab) && <Action action={tab === "skins" ? "apply-skin" : "world-package"}
          id={ref} label={tab === "skins" ? "Apply skin" : "Add to simulation"} icon="plus" className="button preset-add" />}
      </div>
    </div>
  </article>;
}
