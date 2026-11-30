// One Library card: its cover or mark, name, description and the actions that apply to it.
import * as React from "react";
import { assetKinds, isAssetKind, type Society } from "@noopolis/model";
import { libraryKind, skinExample, type LibraryItem } from "../../simulation/catalog/index.ts";
import { transportAction } from "../../simulation/world/index.ts";
import { Action, Icon } from "../../ui/components.ts";
import { count, iconPaths, type IconName } from "../../ui/index.ts";
import { AppLink, Portrait, SkinPreview, bulletinUrl } from "../shared/index.ts";
import { LibraryCover } from "./LibraryCover.tsx";

const symbols: Partial<Record<string, IconName>> = { agent: "agent", server: "code", toolset: "layers", bundle: "library",
  personality: "person", memory: "memory", simulation: "globe" };
const tabLabels: Partial<Record<string, string>> = { agents: "Agent", skins: "Visual skin", simulation: "Simulation package" };
const groupTabs = ["societies", "organizations", "teams", "families"];
const isIconName = (name: unknown): name is IconName => typeof name === "string" && Object.hasOwn(iconPaths, name);

export interface LibraryCardProps {
  item: LibraryItem;
  tab: string;
  project: Society | null | undefined;
  personal: boolean;
  onOpen: (item: LibraryItem) => void;
}

export function LibraryCard({ item, tab, project, personal, onOpen }: LibraryCardProps): React.JSX.Element {
  const group = groupTabs.includes(tab);
  const skin = tab === "skins";
  const transit = React.useMemo(() => (tab === "simulation" ? transportAction(project, item.id) : undefined), [tab, project, item.id]);
  const agent = item.kind === "agent";
  const asset = isAssetKind(item.kind);
  const root = item.teams?.find((t) => t.id === item.root);
  const kind = item.kind || (group ? libraryKind(item) : tab);
  const ref = asset && !personal && !item.shared ? "builtin:" + item.id : item.id;
  const definition = item.definition || item.cached;
  const profile = definition && "agent" in definition ? definition.agent : undefined;
  const description = item.description || root?.description;
  const label = (isAssetKind(kind) ? assetKinds[kind] : undefined) || tabLabels[tab];
  const noun = kind === "family" ? "family team" : kind;
  const draggable = group || agent || asset;
  const drag = draggable ? { draggable: true, [asset ? "data-asset" : "data-preset"]: ref } : {};
  const counts = root && item.teams && [item.teams.length > 1 && count(item.teams.length - 1, "subgroup"),
    count(item.people?.length ?? 0, "agent"), count(item.relations?.length ?? 0, "tie")].filter(Boolean).join(" · ");
  const note = transit && "note" in transit ? transit.note : undefined;
  const install = transit && "action" in transit ? transit : undefined;
  const color = root?.color || (agent ? "shared-card green" : "gold");
  const icon: IconName = (isIconName(item.icon) ? item.icon : undefined) || symbols[kind] || "layers";
  return <article className={"preset-card " + color + (skin ? " skin-card" : "")} aria-label={item.name} {...drag}>
    {group ? <LibraryCover tab={tab} item={item} /> : skin ? <SkinPreview id={item.id} findExample={skinExample} /> :
      <div className="asset-mark">
        {profile ? <span className="mini-face"><Portrait agent={profile} /></span> : <Icon name={icon} />}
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
        {note && <small>{note}</small>}
        {project && (skin || tab === "simulation") && !note &&
          <Action action={skin ? "apply-skin" : install?.action || "world-package"}
            id={ref} label={skin ? "Apply skin" : install?.label || "Add to simulation"}
            icon={install?.icon || "plus"} className="button preset-add" />}
      </div>
    </div>
  </article>;
}
