import { projectTemplates, captureTemplate, placeTemplate, presetParent } from "../simulation/catalog/index.ts";
import { descendants, sceneKind, sceneBranch, sceneHash } from "@noopolis/model";
import { sceneUrl } from "../workbench/shared/index.ts";
import { cityLayout } from "../worlds/contract/index.ts";
import { createElement } from "react";
import { modal, confirmChange } from "../workbench/shared/index.ts";

export function presetAction(name, id, { data, s, n, ui, persist, toast, render, navigate, writeLibrary }, options = {}) {
  const dialog = document.querySelector("#dialog");
  switch (name) {
    case "preset-tab":
      ui.presetTab = id;
      render();
      break;
    case "favourite": {
      if (n.id === s.id && !s.teams.length && !s.people.length)
        throw new Error("Add an agent or group before saving a society preset.");
      ui.navOpen = false;
      const rootId = id === s.id ? s.rootGroupId || id : id;
      const existing = data.favourites.find((f) => f.source === s.id + "/" + rootId);
      const save = () => {
        const f = captureTemplate(s, n, existing?.id);
        writeLibrary({ ...data, favourites: [...data.favourites.filter((item) => item.id !== f.id), f] });
        toast(n.name + " saved to My library.");
      };
      if (existing)
        modal(
          "Saved library entry",
          createElement("p", null, "Replace the saved copy with the current agents, groups and relationships."),
          "Update saved entry",
          save,
          () => {
            writeLibrary({ ...data, favourites: data.favourites.filter((f) => f.id !== existing.id) });
            dialog.close();
            toast("Entry removed from My library.");
          },
        );
      else save();
      break;
    }
    case "use-template": {
      const preset = options.template || projectTemplates(data, s.id).find((a) => a.id === id);
      const parent = options.drop ? options.parent : presetParent(s, ui);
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
          ? {
              focus: place,
              zoom: 1,
              cityFloor: 0,
              cityScope: null,
              buildingFloor: null,
              buildingRoom: null,
              orbitPan: { x: 0, y: 0 },
            }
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
      toast(preset.name + " added to " + (s.teams.find((t) => t.id === parent)?.name || s.name) + ".");
      break;
    }
    case "remove-agent":
    case "remove-template":
      confirmChange(
        "Remove saved entry?",
        "Remove this entry from My library?",
        "Remove entry",
        () => {
          const field = name === "remove-agent" ? "savedAgents" : "favourites";
          writeLibrary({ ...data, [field]: data[field].filter((entry) => entry.id !== id) });
        },
      );
      break;
  }
}
