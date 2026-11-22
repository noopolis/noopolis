import { societies } from "./library-view.js";
import { descendants, emptySociety } from "./model.js";
import { captureTemplate, placeTemplate } from "./templates.js";
import { lookupTemplate, presetParent } from "./presets.js";
import { modal, confirmChange } from "./forms.js";

export function libraryAction(name, id, { data, s, n, ui, persist, toast, render, reset, navigate }, options = {}) {
  const dialog = document.querySelector("#dialog");
  switch (name) {
    case "preset-tab":
      ui.presetTab = id;
      render();
      break;
    case "favourite": {
      if (n.id === s.id && !s.teams.length && !s.people.length)
        throw new Error("Add a person or group before saving a society preset.");
      ui.navOpen = false;
      const existing = data.favourites.find((f) => f.source === s.id + "/" + id);
      const save = () => {
        const f = captureTemplate(s, n, existing?.id);
        if (existing) data.favourites[data.favourites.indexOf(existing)] = f;
        else data.favourites.push(f);
        ui.presetTab = "saved";
        persist(false);
        toast(n.name + " saved to the preset library.");
      };
      if (existing)
        modal(
          "Saved preset",
          "<p>Replace the saved copy with the current people, groups and relationships.</p>",
          "Update preset",
          save,
          () => {
            data.favourites = data.favourites.filter((f) => f !== existing);
            dialog.close();
            persist(false);
            toast("Preset removed from Saved.");
          },
        );
      else save();
      break;
    }
    case "use-society": {
      const preset = [...societies, ...data.favourites].find((a) => a.id === id);
      if (!preset) throw Error("Choose a society preset.");
      const fresh = emptySociety(preset.name);
      const base = preset.societyPreset;
      if (base) Object.assign(fresh, structuredClone(base), { id: fresh.id });
      else placeTemplate(fresh, preset);
      data.societies.push(fresh);
      data.active = fresh.id;
      reset(fresh);
      persist(false);
      navigate("map");
      break;
    }
    case "use-template": {
      const preset = lookupTemplate(data, id) || societies.find((a) => a.id === id);
      const parent = options.drop ? options.parent : presetParent(s, ui);
      const root = placeTemplate(s, preset, parent, options.point);
      if (ui.focus !== s.id && !descendants(s, ui.focus).has(root)) ui.focus = parent || s.id;
      Object.assign(ui, {
        shelf: false,
        view: "map",
        selected: root,
        tab: "about",
        inspectorOpen: true,
        mobileInspector: false,
        menu: false,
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
    case "remove-template":
      confirmChange(
        "Remove saved preset?",
        "Remove this entry from your personal preset library?",
        "Remove preset",
        () => {
          data.favourites = data.favourites.filter((f) => f.id !== id);
          persist(false);
        },
      );
      break;
  }
}
