// Reloads the workspace from disk after a targeted Live Run agent Spawnfile edit so the editor
// never adopts a new folder revision without also adopting any external disk edits.
import { sceneHash, type Society } from "@noopolis/model";
import { restoreFolder, type WorkspaceFolder } from "../simulation/export/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import type { ProjectActions } from "./project-actions.ts";
import type { Session } from "./shell.ts";

export interface LiveRunSyncDeps {
  session: Session;
  ui: ViewState;
  readFolder: () => Promise<WorkspaceFolder | null>;
  writeChanges: ProjectActions["writeChanges"];
  render: (keepWorld?: boolean) => void;
  toast: (message: string) => void;
}

export async function syncLiveRunAgentFolder(project: Society, deps: LiveRunSyncDeps): Promise<void> {
  const { session, ui, readFolder, writeChanges, render, toast } = deps;
  if (ui.dirty) {
    // Keep the unsaved local draft anchored to the original revision so a later Save to folder
    // surfaces a 409 conflict instead of silently overwriting external disk edits.
    writeChanges(project, true, false, true);
    render(true);
    return;
  }
  const fresh = await readFolder().catch(() => null);
  if (fresh?.society && session.folderId === project.id) {
    const geometryChanged = sceneHash(project, ui.focus) !== sceneHash(fresh.society, ui.focus);
    session.folderState = fresh;
    ui.folder = fresh;
    const restored = restoreFolder(fresh, session.data, toast);
    session.folderId = restored.s?.id || session.folderId;
    ui.dirty = restored.dirty && restored.s?.id === session.folderId;
    writeChanges(restored.s ?? project, false, geometryChanged, !geometryChanged);
    render(!geometryChanged);
    return;
  }
  // Never adopt a new revision without reloading the project from disk.
  writeChanges(project, false, false, true);
  render(true);
}
