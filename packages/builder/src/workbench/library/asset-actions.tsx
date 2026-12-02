// Library asset actions: create or edit a server, toolset, bundle or preset, and add one to a project node.
import * as React from "react";
import { assetKinds, attachAsset, entities, entity, isAssetKind, isProfileAsset, uid, type GraphNode, type Society } from "@noopolis/model";
import { assetConnections, catalog, saveAsset, type CatalogItem, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { SelectField, type Choices } from "../../ui/components.ts";
import { modal, type ViewState } from "../shared/index.ts";
import { AssetFields } from "./AssetFields.tsx";

// What a Library action needs from the page.
export interface LibraryContext {
  data: LibraryWorkspace;
  s: Society | undefined;
  ui: ViewState;
  persist: (dirty?: boolean) => void;
  render: () => void;
  toast: (message: string) => void;
}

const rows = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
const choices = (items: readonly { id: string; name: string }[]): Choices => items.map((n) => [n.id, n.name]);
const isPerson = (node: GraphNode | undefined): boolean => !!node && "teamIds" in node;

function editAsset(data: LibraryWorkspace, entry: CatalogItem | undefined, kind: string, done: () => void): void {
  if (!isAssetKind(kind)) throw TypeError("No library item kind " + kind + ".");
  const title = assetKinds[kind];
  const server = entry?.server || (entry?.kind === "server" ? entry.connections?.[0] : undefined);
  const candidates = catalog(data).filter((a) => a.kind === (kind === "toolset" ? "server" : "toolset"));
  const legacy = kind !== "server" && !!entry?.connections;
  const label = title.startsWith("MCP") ? title : title.toLowerCase();
  modal(
    (entry ? "Edit " : "New ") + label,
    <AssetFields kind={kind} entry={entry} server={server} candidates={candidates} profile={isProfileAsset({ kind })} legacy={legacy} />,
    "Save to My library",
    (f) => {
      const get = (key: string): string => String(f.get(key) || "").trim();
      const a: CatalogItem = { ...entry, id: entry?.id || uid("asset"), kind, name: get("name"), description: get("description") };
      if (!isProfileAsset(a)) a.notes = String(f.get("notes") || "");
      if (!a.name) throw Error("Enter a name.");
      if (!legacy) {
        if (kind === "server") {
          delete a.connections;
          const transport = get("transport"),
            tools = rows(get("tools"));
          a.server = {
            name: get("server"),
            transport,
            ...(transport === "stdio" ? { command: get("command"), args: rows(get("args")) } : { url: get("url") }),
            ...(tools.length ? { tools } : {}),
          };
        } else if (isProfileAsset(a)) {
          a.text = String(f.get("text"));
          if (!a.text.trim()) throw Error("Enter the content for this preset.");
        } else {
          a.members = f.getAll("member").map(String).map((id) => {
            const selected = f.getAll("tools-" + id).map(String);
            if (kind === "toolset" && candidates.find((c) => c.id === id)?.server?.tools?.length) {
              if (!selected.length) throw Error("Choose at least one tool for each included server.");
              return { id, tools: selected };
            }
            return { id };
          });
          if (!a.members.length) throw Error("Choose at least one component.");
        }
      }
      saveAsset(data, a);
      done();
    },
  );
}

export function catalogAction(
  name: string,
  id: string | undefined,
  { data, s, ui, persist, toast }: LibraryContext,
  targetId?: string,
  suppliedAsset?: CatalogItem,
): void {
  const all = catalog(data);
  const builtin = id?.startsWith("builtin:") ? catalog({}).find((item) => item.id === id.slice(8)) : undefined;
  const a = suppliedAsset || builtin || all.find((v) => v.id === id);
  const apply = (asset: CatalogItem | undefined, target: GraphNode | undefined): void => {
    if (!asset || !target || !s) throw Error("Choose an item and a destination.");
    if (isProfileAsset(asset)) {
      if (!isPerson(target)) throw Error("Choose an agent for this preset.");
      target[asset.kind === "memory" ? "seed" : "soul"] = asset.text;
    } else attachAsset(s, target, { ...asset, connections: assetConnections(builtin ? {} : data, asset) });
    ui.selected = target.id;
    ui.tab = isProfileAsset(asset) ? "about" : "tools";
    ui.inspectorOpen = true;
    ui.shelf = false;
    persist();
    toast(asset.name + " added to " + target.name + ".");
  };
  if (name === "configure-asset" || name === "create-asset") {
    editAsset(data, builtin ? { ...builtin, id: uid("asset") } : a, a?.kind || id || "", () => {
      persist(false);
      toast("Saved to My library.");
    });
    return;
  }
  if (!s) throw Error("Open a project first.");
  if (name === "detach-asset") {
    const n = entity(s, ui.selected);
    if (n) n.toolsets = (n.toolsets || []).filter((asset) => asset.id !== id);
    return persist();
  }
  if (name === "choose-asset") {
    const assets = all.filter((asset) => !isProfileAsset(asset));
    modal(
      "Connect to " + entity(s, id)?.name,
      <SelectField title="Library item" name="item" choices={choices(assets)} value="" />,
      "Connect",
      (f) => apply(all.find((asset) => asset.id === f.get("item")), entity(s, id)),
    );
    return;
  }
  if (targetId) return apply(a, entity(s, targetId === s.id ? s.rootGroupId || s.id : targetId));
  const targets = isProfileAsset(a) ? s.people : entities(s).filter((n) => !s.rootGroupId || n !== s);
  if (!targets.length) throw Error("Create an agent first.");
  modal(
    "Add " + a?.name,
    <SelectField title="Destination" name="target" choices={choices(targets)} value={ui.selected} />,
    "Add to destination",
    (f) => apply(a, entity(s, String(f.get("target")))),
  );
}
