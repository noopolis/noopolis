// File actions: export a project, import a design, attach a memory packet, save to the open folder and
// delete a project.
import { createElement } from "react";
import { isPerson, type GraphNode, type Society } from "@noopolis/model";
import { kindOfProject, type LibraryWorkspace } from "../simulation/catalog/index.ts";
import { download, draftKey, loadExportTools, folderWrite, openDesign, openDesignFolder, pickFile, pickFolder, readMemory, type WorkspaceFolder } from "../simulation/export/index.ts";
import { confirmChange, modal, type ViewState } from "../workbench/shared/index.ts";
import { savePackets } from "./page-state.ts";

export interface FileContext {
  data: LibraryWorkspace;
  s: Society | undefined;
  n: GraphNode | undefined;
  ui: ViewState;
  dialog: HTMLDialogElement;
  render: () => void;
  openProject: (project: Society, dirty?: boolean) => void;
  persist: (markDirty?: boolean) => void;
  toast: (message: string) => void;
  setFolder: (folder: WorkspaceFolder) => void;
  removeProject: (id: string) => void;
}

const opened = (s: Society | undefined): Society => {
  if (!s) throw Error("Open a project first.");
  return s;
};

export async function fileAction(
  name: string,
  id: string,
  { data, s, n, ui, dialog, render, openProject, persist, toast, setFolder, removeProject }: FileContext,
): Promise<void> {
  switch (name) {
    case "delete-project": {
      const project = data.societies.find((p) => p.id === id);
      if (!project) break;
      const kind = kindOfProject(project);
      const detail = "This deletes the " + kind + " and its contents from this browser." +
        (ui.folder?.society?.id === id ? " You can reopen the saved folder copy." : "");
      confirmChange("Delete “" + project.name + "”?", detail, "Delete " + kind, () => removeProject(id));
      dialog.querySelector<HTMLElement>("button.cancel.button")?.focus();
      break;
    }
    case "export": {
      const project = opened(s);
      try {
        // The checks and engines an export carries load on first use.
        await loadExportTools(project);
        download(project);
        toast("Spawnfile project exported.");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        modal("Save an editable draft", createElement("p", { className: "form-note" }, message), "Download design", () => download(project, true));
      }
      break;
    }
    case "send-github": {
      const project = opened(s);
      const { openSendToGitHub } = await import("./SendToGitHubForm.tsx");
      openSendToGitHub(project, toast);
      break;
    }
    case "open-folder":
    case "import": {
      const imported = name === "open-folder"
        ? await (async () => {
            const files = await pickFolder();
            return files ? openDesignFolder(files) : null;
          })()
        : await (async () => {
            const f = await pickFile(".zip,.json");
            return f ? openDesign(f) : null;
          })();
      if (!imported) break;
      const existing = data.societies.find((x) => x.id === imported.id);
      const apply = (): void => {
        if (existing) data.societies[data.societies.indexOf(existing)] = imported;
        else data.societies.push(imported);
        openProject(imported, true);
        toast(name === "open-folder" ? "Folder opened." : "Design opened.");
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
      const project = opened(s);
      if (!n || !isPerson(n)) throw Error("Choose an agent for this memory packet.");
      const f = await pickFile(".json");
      if (!f) break;
      ui.memories.set(project.id + "/" + id, await readMemory(f, n));
      savePackets(ui.memories);
      render();
      break;
    }
    case "save-folder": {
      const project = opened(s);
      const folder = ui.folder;
      if (!folder) throw Error("Open a folder first.");
      const save = async (): Promise<void> => {
        const result = await folderWrite(folder, project);
        setFolder(result);
        ui.dirty = false;
        localStorage.removeItem(draftKey(result));
        persist(false);
        toast(result.message || "Saved to " + String(result.target || result.name) + ".");
      };
      if (folder.source === "imported" || folder.source === "spawnfile")
        confirmChange(
          "Save editable copy?",
          folder.target
            ? "Save this design to " + folder.target + "."
            : "Keep the original Spawnfiles and save an editable copy in this folder.",
          "Save copy",
          save,
        );
      else await save();
      break;
    }
  }
}
