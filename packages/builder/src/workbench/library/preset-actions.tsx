// Library template actions: switch category, save a group to My library, add a template to the project and
// remove saved entries.
import * as React from "react";
import { descendants, restoreSociety, sceneBranch, sceneHash, sceneKind, type Position, type Society, type Team } from "@noopolis/model";
import { captureTemplate, placeTemplate, presetParent, projectTemplates, type LibraryWorkspace, type Template } from "../../simulation/catalog/index.ts";
import { cityLayout } from "../../worlds/contract/index.ts";
import { confirmChange, editProject, modal, sceneUrl, type BuilderPage, type ViewState } from "../shared/index.ts";

export interface PresetContext {
  data: LibraryWorkspace;
  s: Society | undefined;
  n?: Society | Team | undefined;
  ui: ViewState;
  persist: (dirty?: boolean) => void;
  toast: (message: string, undo?: () => void) => void;
  render: () => void;
  navigate: (page: BuilderPage) => void;
  writeLibrary?: ((next: LibraryWorkspace) => void) | undefined;
}

export interface PresetOptions { template?: Template; drop?: boolean; parent?: string | null; point?: Position }

function saveFavourite(id: string, { data, s, n, ui, toast, writeLibrary }: PresetContext): void {
  if (!s || !n || !writeLibrary) throw Error("Choose a group to save.");
  if (n.id === s.id && !s.teams.length && !s.people.length) throw new Error("Add an agent or group before saving a society preset.");
  ui.navOpen = false;
  const rootId = id === s.id ? s.rootGroupId || id : id;
  const existing = data.favourites.find((f) => f.source === s.id + "/" + rootId);
  const save = (): void => {
    const f = captureTemplate(s, n, existing?.id);
    writeLibrary({ ...data, favourites: [...data.favourites.filter((item) => item.id !== f.id), f] });
    toast(n.name + " saved to My library.");
  };
  if (!existing) return save();
  const dialog = modal(
    "Saved library entry",
    <p>Replace the saved copy with the current agents, groups and relationships.</p>,
    "Update saved entry",
    save,
    () => {
      writeLibrary({ ...data, favourites: data.favourites.filter((f) => f.id !== existing.id) });
      dialog.close();
      toast("Entry removed from My library.");
    },
  );
}

// A Library entry this big (a whole society or city) is added only once the user has seen what it brings.
const BIG = { people: 12, groups: 6 };
const count = (n: number, one: string, many: string): string => n + " " + (n === 1 ? one : many);

function addTemplate(id: string, context: PresetContext, options: PresetOptions, asked = false): void {
  const { data, s, ui, persist, toast, navigate } = context;
  if (!s) throw Error("Open a project first.");
  const preset = options.template || projectTemplates(data, s.id).find((a) => a.id === id);
  if (!preset) throw Error("Choose a Library entry.");
  const parent = options.drop ? options.parent ?? null : presetParent(s, ui);
  const into = s.teams.find((t) => t.id === parent)?.name || s.name;
  if (!asked && (preset.people.length > BIG.people || preset.teams.length > BIG.groups)) {
    const what = count(preset.people.length, "person", "people") + " in " + count(preset.teams.length, "group", "groups");
    confirmChange("Add all of " + preset.name + "?", "This adds " + what + " to " + into + ". " +
      "You can undo it right after, or remove it later from its Overview.", "Add " + what, () => addTemplate(id, context, options, true));
    return;
  }
  const before = structuredClone(s);
  const root = placeTemplate(s, preset, parent, options.point);
  const branch = sceneBranch(s, ui.focus);
  const scene = sceneKind(branch),
    spatial = ui.page === "map" && ui.view !== "map" && scene !== "hierarchy";
  const place = scene === "city" && !cityLayout(branch).places.has(root) ? parent || s.id : root;
  if (spatial) history.replaceState(null, "", sceneUrl(place === s.id ? null : place, sceneHash(s, place)));
  if (ui.focus !== s.id && !descendants(s, ui.focus).has(root)) ui.focus = parent || s.id;
  Object.assign(ui, {
    shelf: false,
    view: ui.page === "map" ? ui.view : "map",
    ...(spatial
      ? { focus: place, zoom: 1, cityFloor: 0, cityScope: null, buildingFloor: null, buildingRoom: null, orbitPan: { x: 0, y: 0 } }
      : {}),
    selected: root,
    tab: "about",
    inspectorOpen: true,
    mobileInspector: false,
    navOpen: false,
    pendingPort: null,
    presetParent: null,
    autoFit: !options.point,
    reveal: options.point ? null : root,
  });
  persist();
  if (ui.page !== "map") navigate("map");
  toast(preset.name + " added to " + into + ".", () => editProject((society) => {
    restoreSociety(society, before);
    return preset.name + " taken back out.";
  }, { redraw: true }));
}

export function presetAction(name: string, id: string, context: PresetContext, options: PresetOptions = {}): void {
  const { data, ui, render, writeLibrary } = context;
  switch (name) {
    case "preset-tab":
      ui.presetTab = id;
      render();
      break;
    case "favourite":
      saveFavourite(id, context);
      break;
    case "use-template":
      addTemplate(id, context, options);
      break;
    case "remove-agent":
    case "remove-template":
      confirmChange("Remove saved entry?", "Remove this entry from My library?", "Remove entry", () => {
        if (name === "remove-agent") writeLibrary?.({ ...data, savedAgents: data.savedAgents.filter((entry) => entry.id !== id) });
        else writeLibrary?.({ ...data, favourites: data.favourites.filter((entry) => entry.id !== id) });
      });
      break;
  }
}
