import { openUrl } from "./navigation.js";
import { entity, kind, repairLeads, dropNode, chosenSkin, setSkin, sceneHash } from "@noopolis/model";
import { pageUrl, sceneUrl } from "../workbench/shared/index.ts";
import { skins } from "../worlds/contract/index.ts";
import { tripForm } from "./routine.js";
import { societyForm, teamForm, personForm, relationForm, confirmChange } from "../forms/index.js";

export function createEditing({ society, ui, persist, toast }) {
  function changeSkin(s, node, skin) {
    if ((chosenSkin(s, node) || "") === skin) return;
    setSkin(s, node, skin);
    if (ui.page !== "map") return;
    ui.focus = node.id === s.rootGroupId ? s.id : node.id;
    Object.assign(ui, {
      view: ui.view === "split" ? "split" : "3d",
      zoom: 1,
      orbitPan: { x: 0, y: 0 },
      cityPlan: false,
      buildingFloor: null,
      buildingRoom: null,
    });
    history.replaceState(null, "", sceneUrl(ui.focus === s.id ? null : ui.focus, sceneHash(s, ui.focus)));
  }
  function selectedParent() {
    const s = society(),
      n = entity(s, ui.selected);
    if (n && kind(s, n) === "team") return n.id;
    return ui.focus !== s.id ? ui.focus : s.rootGroupId || null;
  }
  function saveNode(list, node, previous, relation = false) {
    const s = society();
    if (previous) {
      node = { ...previous, ...node };
      if (node.teamIds && node.toolContext && !node.teamIds.includes(node.toolContext)) node.toolContext = "@none";
      if ((node.teamIds && node.teamIds[0] !== previous.teamIds[0]) || node.parentId !== previous.parentId)
        delete node.position;
    }
    if (!previous && !relation && ui.dropPosition) node.position = ui.dropPosition(node);
    if (previous) list[list.indexOf(previous)] = node;
    else list.push(node);
    if (node.id === s.rootGroupId) Object.assign(s, { name: node.name, description: node.description });
    repairLeads(s);
    if (relation) {
      ui.selected = node.from;
      ui.tab = "relations";
    } else {
      ui.selected = node.id;
      ui.tab = "about";
      if (!previous && !ui.dropPosition) ui.autoFit = true;
    }
    persist();
    toast(previous ? "Changes saved." : relation ? "Relationship created." : node.name + " added.");
  }
  function removeNode(node) {
    const s = society();
    confirmChange(
      "Remove " + node.name + "?",
      kind(s, node) === "team"
        ? "Its members move up one level. Its own relationships will be removed."
        : "This removes the agent from every team in this society and removes their relationships.",
      "Remove",
      () => {
        dropNode(s, node);
        ui.focus = s.id;
        ui.selected = s.id;
        ui.tab = "about";
        persist();
      },
    );
  }
  function edit(action, id, target) {
    const s = society(),
      n = entity(s, id);
    switch (action) {
      case "apply-skin": {
        const group = entity(s, target ?? ui.presetParent ?? ui.focus) || s;
        if (group.teamIds) throw Error("Choose a group to apply a visual skin.");
        changeSkin(s, group, id);
        ui.shelf = false;
        persist();
        toast(skins.all.find((skin) => skin.id === id).name + " applied to " + group.name + ".");
        if (ui.page === "library") openUrl(sceneUrl(group.id, sceneHash(s, group.id), pageUrl("map")));
        break;
      }
      case "edit-society": {
        if (s.rootGroupId) return edit("edit-team", s.rootGroupId);
        societyForm(s, (name, description, prompt, cityLandscape, skin, cityArchitecture) => {
          changeSkin(s, s, skin);
          Object.assign(s, { name, description, prompt, cityLandscape, cityArchitecture });
          persist();
        });
        break;
      }
      case "new-team":
      case "edit-team": {
        const t = action === "edit-team" ? n : null;
        teamForm(
          s,
          t,
          n && kind(s, n) === "team" ? n.id : ui.focus === s.id ? s.rootGroupId || null : ui.focus,
          (v, skin) => {
            if (t) {
              changeSkin(s, t, skin);
              v.sceneRenderer = t.sceneRenderer;
              if (t.id === s.rootGroupId) {
                s.cityArchitecture = v.cityArchitecture;
                v.cityArchitecture = undefined;
              }
            } else if (skin) v.sceneRenderer = skin;
            saveNode(s.teams, v, t);
          },
          () => removeNode(t),
        );
        break;
      }
      case "new-person":
      case "edit-person": {
        const p = action === "edit-person" ? n : null,
          parent =
            action === "new-person" && n ? (n.id === s.id ? s.rootGroupId || null : n.id) : selectedParent();
        personForm(
          s,
          p,
          parent,
          (v) => saveNode(s.people, v, p),
          () => removeNode(p),
        );
        break;
      }
      case "new-trip":
      case "edit-trip": {
        const person = entity(s, ui.selected);
        if (!person?.teamIds) return;
        tripForm(person, action === "edit-trip" ? person.trips?.find((t) => t.id === id) : null, persist);
        break;
      }
      case "new-relation":
      case "edit-relation": {
        const r = action === "edit-relation" ? s.relations.find((v) => v.id === id) : null;
        relationForm(
          s,
          r,
          id || ui.selected,
          (v) => saveNode(s.relations, v, r, true),
          () =>
            confirmChange("Remove relationship?", "Both profiles will lose this relationship.", "Remove", () => {
              s.relations = s.relations.filter((v) => v.id !== id);
              persist();
            }),
          ui.connectTarget,
        );
        break;
      }
    }
  }
  return edit;
}
