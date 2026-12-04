// One Library card: unified anatomy across all 12 categories with compact headers, technical meta
// pills, consistent footer buttons, and visible labels on every action.
import * as React from "react";
import { blueprintRegistry, isAssetKind, type Person, type Society } from "@noopolis/model";
import { libraryKind, skinExample, type LibraryItem } from "../../simulation/catalog/index.ts";
import { transportAction } from "../../simulation/world/index.ts";
import { Action, Icon } from "../../ui/components.ts";
import { count, iconPaths, type IconName } from "../../ui/index.ts";
import { layouts } from "../../worlds/contract/index.ts";
import { AppLink, Portrait, SkinPreview, bulletinUrl } from "../shared/index.ts";
import { LibraryCover } from "./LibraryCover.tsx";

const symbols: Partial<Record<string, IconName>> = { agent: "agent", server: "code", toolset: "layers", bundle: "library",
  personality: "person", memory: "memory", simulation: "globe" };
const transportNames: Record<string, string> = { streamable_http: "HTTP", sse: "SSE", stdio: "stdio" };
const groupTabs = ["societies", "organizations", "teams", "families"];
const isIconName = (name: unknown): name is IconName => typeof name === "string" && Object.hasOwn(iconPaths, name);

export interface LibraryCardProps {
  item: LibraryItem;
  tab: string;
  project: Society | null | undefined;
  personal: boolean;
  onOpen: (item: LibraryItem) => void;
}

function cardMeta(item: LibraryItem, tab: string, profile: Person | undefined): string {
  const runtime = typeof profile?.runtime === "string" ? profile.runtime : profile?.runtime?.name;
  if (runtime) return "Runtime: " + runtime;
  if (item.kind === "server" && item.server) {
    const parts = [
      item.server.transport && (transportNames[item.server.transport] || item.server.transport),
      item.server.tools?.length ? count(item.server.tools.length, "tool") : undefined,
    ].filter(Boolean);
    return parts.join(" · ");
  }
  if (item.kind === "toolset" && item.members?.length) return count(item.members.length, "server");
  if (item.kind === "bundle" && item.members?.length) return count(item.members.length, "toolset");
  if (item.kind === "personality") return "SOUL.md";
  if (item.kind === "memory") return "MEMORY.md";
  if (tab === "simulation") {
    const vars = item.variables && typeof item.variables === "object" ? Object.keys(item.variables).length : 0;
    return vars ? count(vars, "variable") : "World rule pack";
  }
  return "";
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
  const dynamics = typeof root?.dynamics === "string" && root.dynamics ? root.dynamics : undefined;
  const description = item.description || root?.description || dynamics;
  const noun = kind === "family" ? "family team" : kind;
  const draggable = group || agent || asset;
  const drag = draggable ? { draggable: true, [asset ? "data-asset" : "data-preset"]: ref } : {};
  const counts = root && item.teams && [item.teams.length > 1 && count(item.teams.length - 1, "subgroup"),
    count(item.people?.length ?? 0, "agent"), count(item.relations?.length ?? 0, "tie")].filter(Boolean).join(" · ");
  const meta = counts || cardMeta(item, tab, profile);
  const note = transit && "note" in transit ? transit.note : undefined;
  const install = transit && "action" in transit ? transit : undefined;
  const color = root?.color || (agent ? "shared-card green" : "gold");
  const icon: IconName = (isIconName(item.icon) ? item.icon : undefined) || symbols[kind] || "layers";
  const canUseOnCanvas = Boolean(project && (asset || ((group || agent) && kind !== "society")));
  const canStartTemplate = Boolean((group || agent) && (!project || kind === "society" || item.marketplaceSlug || (item.shared && !agent)));
  const canApplySimOrSkin = Boolean(project && (skin || tab === "simulation") && !note);
  // A skin with a world preset of its name applies the preset (layout and skin) first; the skin alone is second.
  const preset = skin ? blueprintRegistry.get(item.id) : undefined;
  return <article className={"preset-card " + color + (skin ? " skin-card" : "")} aria-label={item.name} {...drag}>
    {group ? <LibraryCover tab={tab} item={item} /> : skin ? <SkinPreview id={item.id} layout={preset?.layout} findExample={skinExample} /> : null}
    <div className="preset-info">
      <div className="preset-name">
        <div className="preset-title-row">
          {!group && !skin && (profile
            ? <span className="mini-face card-inline-avatar"><Portrait agent={profile} /></span>
            : <span className="card-inline-icon"><Icon name={icon} /></span>)}
          <h2>{item.name}</h2>
        </div>
        {personal && (agent || root) && <Action action={agent ? "remove-agent" : "remove-template"} id={ref}
          label={"Remove " + item.name + " from My library"} icon="x" only />}
      </div>
      {description && <p>{description}</p>}
      {meta && <div className="preset-counts">{meta}</div>}
      {preset && <div className="preset-counts">World preset · {layouts.get(preset.layout)?.name} layout</div>}
      {item.id === "preset-local-newsroom" && <AppLink className="preset-bulletin" href={bulletinUrl()}>
        Explore bulletin distribution <Icon name="arrow" /></AppLink>}
      <div className="card-actions">
        {canUseOnCanvas &&
          <Action action={asset ? "assign-asset" : "use-template"} id={ref} label={asset ? "Add to…" : "Add to canvas"} icon="plus" className="button ink preset-add" />}
        {canStartTemplate &&
          <Action action="start-template" id={ref} label={agent ? "Create team with agent" : "Create " + noun} icon="plus"
            className={canUseOnCanvas ? "button outline preset-add" : "button ink preset-add"} />}
        {canApplySimOrSkin && preset &&
          <Action action="apply-blueprint" id={preset.id} label="Apply world" icon="plus" className="button ink preset-add" />}
        {canApplySimOrSkin &&
          <Action action={skin ? "apply-skin" : install?.action || "world-package"}
            id={ref} label={skin ? (preset ? "Skin only" : "Apply skin") : install?.label || "Add to simulation"}
            icon={install?.icon || "plus"} className={preset ? "button outline preset-add" : "button ink preset-add"} />}
        {asset && !item.shared && <Action action="configure-asset" id={ref}
          label={personal ? "Edit" : "Customize"} icon="settings" className="button outline card-customize" />}
        {skin ? (
          <button type="button" className={canApplySimOrSkin ? "button outline card-open skin-preview-hit" : "button ink skin-preview-hit"} aria-label={"Preview skin, " + item.name} onClick={() => onOpen(item)}>
            <Icon name="orbit" />Preview skin
          </button>
        ) : (
          <button type="button" className="button subtle card-open" onClick={() => onOpen(item)}>
            View details<Icon name="arrow" />
          </button>
        )}
        {note && <small>{note}</small>}
      </div>
    </div>
  </article>;
}
