import * as React from "react";
import { assetKinds } from "../library/index.js";
import { count } from "../ui/index.ts";
import { libraryKind } from "../simulation/catalog/index.ts";
import { transportAction } from "../simulation/world/index.ts";
import { bulletinUrl } from "../workbench/shared/index.ts";
import { AppLink } from "./AppLink.jsx";
import { Action, Icon } from "../ui/components.ts";
import { LibraryCover } from "./LibraryCover.jsx";
import { Portrait } from "../workbench/shared/index.ts";
import { SkinPreview } from "./WorldCover.jsx";

const symbols = { agent: "agent", server: "code", toolset: "layers", bundle: "library",
  personality: "person", memory: "memory", simulation: "globe" };
const groupTabs = ["societies", "organizations", "teams", "families"];

export function LibraryCard({ item, tab, project, personal, onOpen }) {
  const group = groupTabs.includes(tab);
  const skin = tab === "skins";
  const transit = React.useMemo(() => tab === "simulation" && transportAction(project, item.id), [tab, project, item.id]);
  const agent = item.kind === "agent";
  const asset = Object.hasOwn(assetKinds, item.kind);
  const root = item.teams?.find(t => t.id === item.root);
  const kind = item.kind || (group ? libraryKind(item) : tab);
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
  const color = root?.color || (agent ? "shared-card green" : "gold");
  return <article className={"preset-card " + color + (skin ? " skin-card" : "")} aria-label={item.name} {...drag}>
    {group ? <LibraryCover tab={tab} item={item} /> : skin ? <SkinPreview id={item.id} /> :
      <div className="asset-mark">
        {profile ? <span className="mini-face"><Portrait agent={profile} /></span> : <Icon name={item.icon || symbols[kind] || "layers"} />}
        <span>{label}</span>
      </div>}
    <div className="preset-info">
      <div className="preset-name"><h2>{item.name}</h2>
        {skin && <button type="button" className="skin-preview-action" aria-label={"Preview skin, " + item.name} onClick={() => onOpen(item)}>
          <Icon name="orbit" />Preview skin
        </button>}
        {personal && (agent || root) && <Action action={agent ? "remove-agent" : "remove-template"} id={ref}
          label={"Remove " + item.name + " from my library"} icon="x" only />}
      </div>
      {description && <p>{description}</p>}
      {counts && <div className="preset-counts">{counts}</div>}
      {item.id === "preset-local-newsroom" && <AppLink className="preset-bulletin" href={bulletinUrl()}>
        Explore bulletin distribution <Icon name="arrow" /></AppLink>}
      <div className="card-actions">
        {!skin && <button type="button" className="button card-open" onClick={() => onOpen(item)}>
          {agent ? "Open agent" : "View details"}<Icon name="arrow" />
        </button>}
        {project && (asset || ((group || agent) && kind !== "society")) &&
          <Action action={asset ? "assign-asset" : "use-template"} id={ref} label={asset ? "Add to…" : "Add to canvas"} icon="plus" className="button preset-add" />}
        {(group || agent) && (!project || kind === "society" || item.marketplaceSlug || (item.shared && !agent)) &&
          <Action action="start-template" id={ref} label={agent ? "Create team with agent" : "Create " + noun} icon="plus" className="button preset-add" />}
        {asset && !item.shared && <Action action="configure-asset" id={ref}
          label={(personal ? "Edit " : "Customize ") + item.name} icon="settings" only />}
        {transit?.note && <small>{transit.note}</small>}
        {project && (skin || tab === "simulation") && !transit?.note &&
          <Action action={skin ? "apply-skin" : transit?.action || "world-package"}
            id={ref} label={skin ? "Apply skin" : transit?.label || "Add to simulation"}
            icon={transit?.icon || "plus"} className="button preset-add" />}
      </div>
    </div>
  </article>;
}
