import { teamSnapshot, useSnapshot } from "./model.js";
import { bounds, buildScene } from "./layout.js";
import { modal, templateForm, confirmChange } from "./forms.js";

function capture(s, team) {
  const template = teamSnapshot(s, team),
    scene = buildScene(s);
  const boxes = template.teams.map((t) => scene.byId.get(t.id));
  const left = Math.min(...boxes.map((v) => v.x)),
    top = Math.min(...boxes.map((v) => v.y));
  template.teams.forEach((t, i) => {
    t.position = { x: boxes[i].x - left, y: boxes[i].y - top };
  });
  return template;
}
function place(s, template, parent) {
  const copy = structuredClone(template),
    scene = buildScene(s),
    extent = bounds(scene);
  for (const t of copy.teams) {
    if (!t.position) continue;
    t.position.x = Math.min(100000, t.position.x + (scene.frames.length ? extent.x + extent.w + 120 : 0));
    t.position.y = Math.min(100000, t.position.y + extent.y);
  }
  return useSnapshot(s, copy, parent);
}

export function libraryAction(name, id, { data, s, n, ui, persist, toast }) {
  const dialog = document.querySelector("#dialog");
  switch (name) {
    case "favourite": {
      const existing = data.favourites.find((f) => f.source === s.id + "/" + id);
      if (existing)
        modal(
          "Saved team",
          "<p>Replace the saved copy with this team’s current members and dynamics.</p>",
          "Update favourite",
          () => {
            Object.assign(existing, capture(s, n), { id: existing.id });
            persist(false);
            toast("Favourite updated.");
          },
          () => {
            data.favourites = data.favourites.filter((f) => f !== existing);
            dialog.close();
            persist(false);
            toast("Favourite removed.");
          },
        );
      else {
        data.favourites.push(capture(s, n));
        persist(false);
        toast(n.name + " saved to the team library.");
      }
      break;
    }
    case "use-template": {
      const f = data.favourites.find((v) => v.id === id);
      templateForm(s, f, null, (parent) => {
        const root = place(s, f, parent);
        ui.page = "map";
        ui.view = "map";
        ui.autoFit = true;
        ui.inspectorOpen = true;
        ui.selected = root;
        ui.focus = parent || s.id;
        ui.tab = "about";
        persist();
      });
      break;
    }
    case "remove-template":
      confirmChange(
        "Remove favourite?",
        "Teams already added to societies keep their members and settings.",
        "Remove favourite",
        () => {
          data.favourites = data.favourites.filter((f) => f.id !== id);
          persist(false);
        },
      );
      break;
  }
}
