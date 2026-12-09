// Library asset actions: create or edit a voice or memory preset and add one to an agent, and install a network
// recipe on a place.
import * as React from "react";
import { assetKinds, entity, isAssetKind, isNetworkRecipe, isProfileAsset, networkRecipes, recipesFor, setPlaceNetwork, uid, type GraphNode, type Society } from "@noopolis/model";
import { catalog, saveAsset, type CatalogItem, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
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

const choices = (items: readonly { id: string; name: string }[]): Choices => items.map((n) => [n.id, n.name]);
const isPerson = (node: GraphNode | undefined): boolean => !!node && "teamIds" in node;

function editAsset(data: LibraryWorkspace, entry: CatalogItem | undefined, kind: string, done: () => void): void {
  if (!isAssetKind(kind)) throw TypeError("No library item kind " + kind + ".");
  modal(
    (entry ? "Edit " : "New ") + assetKinds[kind].toLowerCase(),
    <AssetFields kind={kind} entry={entry} />,
    "Save to My library",
    (f) => {
      const get = (key: string): string => String(f.get(key) || "").trim();
      const a: CatalogItem = { ...entry, id: entry?.id || uid("asset"), kind, name: get("name"), description: get("description"), text: String(f.get("text") || "") };
      if (!a.name) throw Error("Enter a name.");
      if (!a.text?.trim()) throw Error("Enter the content for this preset.");
      saveAsset(data, a);
      done();
    },
  );
}

// Installs a network recipe on a place the user picks, then shows that place's Tools tab.
function installNetwork(recipe: string, { s, ui, persist, toast }: LibraryContext): void {
  if (!s) throw Error("Open a project first.");
  if (!isNetworkRecipe(recipe)) throw TypeError("No network " + recipe + ".");
  const places = s.teams.filter((t) => recipesFor(s, t).includes(recipe));
  if (!places.length) throw Error("Add a home or an organization first.");
  const { name, does, reach } = networkRecipes[recipe];
  modal(
    "Install " + name.toLowerCase(),
    <>
      <p>{does} {reach}</p>
      <SelectField title="Place" name="place" choices={choices(places)} value={places.some((p) => p.id === ui.selected) ? ui.selected : places[0]?.id} />
    </>,
    "Install",
    (f) => {
      const place = places.find((p) => p.id === f.get("place"));
      if (!place) throw Error("Choose a place.");
      setPlaceNetwork(s, place, recipe, true);
      Object.assign(ui, { selected: place.id, tab: "tools", inspectorOpen: true, shelf: false });
      persist();
      toast(name + " installed at " + place.name + ".");
    },
  );
}

export function catalogAction(
  name: string,
  id: string | undefined,
  context: LibraryContext,
  targetId?: string,
  suppliedAsset?: CatalogItem,
): void {
  const { data, s, ui, persist, toast } = context;
  const all = catalog(data);
  const builtin = id?.startsWith("builtin:") ? catalog({}).find((item) => item.id === id.slice(8)) : undefined;
  const a = suppliedAsset || builtin || all.find((v) => v.id === id);
  const apply = (asset: CatalogItem | undefined, target: GraphNode | undefined): void => {
    if (!asset || !target || !s) throw Error("Choose an item and a destination.");
    if (!isProfileAsset(asset) || !isPerson(target)) throw Error("Choose an agent for this preset.");
    target[asset.kind === "memory" ? "seed" : "soul"] = asset.text;
    ui.selected = target.id;
    ui.tab = "about";
    ui.inspectorOpen = true;
    ui.shelf = false;
    persist();
    toast(asset.name + " added to " + target.name + ".");
  };
  if (name === "install-network") return installNetwork(id ?? "", context);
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
  if (targetId) return apply(a, entity(s, targetId === s.id ? s.rootGroupId || s.id : targetId));
  const targets = s.people;
  if (!targets.length) throw Error("Create an agent first.");
  modal(
    "Add " + a?.name,
    <SelectField title="Destination" name="target" choices={choices(targets)} value={ui.selected} />,
    "Add to destination",
    (f) => apply(a, entity(s, String(f.get("target")))),
  );
}
