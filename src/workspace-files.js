import { download, pickFile, openDesign, readMemory, folderWrite, draftKey } from "./io.js";
import { modal, confirmChange } from "./forms.js";
import { savePackets } from "./page-state.js";
import { kindOfProject } from "./projects.js";

export async function fileAction(
  name,
  id,
  { data, s, n, ui, dialog, render, reset, persist, navigate, toast, setFolder, removeProject },
) {
  switch (name) {
    case "delete-project": {
      const project = data.societies.find((p) => p.id === id);
      if (!project) break;
      const kind = kindOfProject(project);
      const detail = "This deletes the " + kind + " and its contents from this browser." +
        (ui.folder?.society?.id === id ? " You can reopen the saved folder copy." : "");
      confirmChange("Delete “" + project.name + "”?", detail, "Delete " + kind, () => removeProject(id));
      dialog.querySelector("button.cancel.button").focus();
      break;
    }
    case "export": {
      try {
        download(s);
        toast("Spawnfile project exported.");
      } catch (error) {
        modal("Save an editable draft", "<p class='form-note'></p>", "Download design", () => download(s, true));
        dialog.querySelector(".form-note").textContent = error.message;
      }
      break;
    }
    case "import": {
      const f = await pickFile(".zip,.json");
      if (!f) break;
      const imported = await openDesign(f);
      const existing = data.societies.find((x) => x.id === imported.id);
      const apply = () => {
        if (existing) data.societies[data.societies.indexOf(existing)] = imported;
        else data.societies.push(imported);
        data.active = imported.id;
        reset(imported);
        persist();
        if (ui.page === "home") navigate("map");
        toast("Design opened.");
      };
      if (existing)
        confirmChange(
          "Replace this project?",
          "A design with this identity is already open. Replace it with the imported version?",
          "Replace design",
          apply,
        );
      else apply();
      break;
    }
    case "memory-file": {
      const f = await pickFile(".json");
      if (!f) break;
      ui.memories.set(s.id + "/" + id, await readMemory(f, n));
      savePackets(ui.memories);
      render();
      break;
    }
    case "save-folder": {
      const save = async () => {
        const result = await folderWrite(ui.folder, s);
        setFolder(result);
        ui.dirty = false;
        localStorage.removeItem(draftKey(result));
        persist(false);
        toast(result.message || "Saved to " + (result.target || result.name) + ".");
      };
      if (ui.folder.source === "imported" || ui.folder.source === "spawnfile")
        confirmChange(
          "Save editable copy?",
          ui.folder.target
            ? "Save this design to " + ui.folder.target + "."
            : "Keep the original Spawnfiles and save an editable copy in this folder.",
          "Save copy",
          save,
        );
      else await save();
      break;
    }
  }
}
