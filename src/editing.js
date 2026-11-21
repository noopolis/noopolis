import { entity, kind, emptySociety, repairLeads, dropNode } from "./model.js";
import { tripForm } from "./routine.js";
import { societyForm, teamForm, personForm, relationForm, confirmChange } from "./forms.js";

export function createEditing({ society, ui, getData, reset, render, persist, toast }) {
  function selectedParent() {
    const s = society(),
      n = entity(s, ui.selected);
    if (n && kind(s, n) === "team") return n.id;
    return ui.focus !== s.id ? ui.focus : null;
  }
  function saveNode(list, node, previous, relation = false) {
    const s = society();
    if (previous) {
      node = { ...previous, ...node };
      if ((node.teamIds && node.teamIds[0] !== previous.teamIds[0]) || node.parentId !== previous.parentId)
        delete node.position;
    }
    if (!previous && !relation && ui.dropPosition) node.position = ui.dropPosition(node);
    if (previous) list[list.indexOf(previous)] = node;
    else list.push(node);
    repairLeads(s);
    ui.menu = false;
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
        : "This removes the person from every team in this society and removes their relationships.",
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
  function edit(action, id) {
    const data = getData();
    const s = society(),
      n = entity(s, id);
    switch (action) {
      case "new-society":
      case "edit-society": {
        const create = action === "new-society";
        societyForm(s, create, (name, description) => {
          if (create) {
            const fresh = emptySociety(name, description);
            data.societies.push(fresh);
            data.active = fresh.id;
            reset(fresh);
          } else Object.assign(s, { name, description });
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
          n && kind(s, n) === "team" ? n.id : ui.focus === s.id ? null : ui.focus,
          (v) => saveNode(s.teams, v, t),
          () => removeNode(t),
        );
        break;
      }
      case "new-person":
      case "edit-person": {
        const p = action === "edit-person" ? n : null,
          parent = action === "new-person" && n ? (n.id === s.id ? null : n.id) : selectedParent();
        personForm(
          s,
          p,
          parent,
          (v, bundle) => {
            if (bundle) {
              data.toolBundles = (data.toolBundles || []).filter((b) => b.name !== bundle.name);
              data.toolBundles.push(bundle);
            }
            saveNode(s.people, v, p);
          },
          () => removeNode(p),
          data.toolBundles || [],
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
