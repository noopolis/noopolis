// Saving and opening projects: browser storage writes, the folder draft, and opening or removing a project.
import { chosenSkin, isSimulation, nativeWorld, sceneHash, sceneKind, settleWhereabouts, withoutProject, type Society } from "@noopolis/model";
import { readFolderDraft, draftKey } from "../simulation/export/index.ts";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import type { Shell } from "./shell.ts";

export interface ProjectActions {
  writeLibrary(next: LibraryWorkspace): void;
  // Saves the workspace after an edit; a draft replaces the project it names first.
  writeChanges(project: Society | undefined, markDirty: boolean, geometryChanged?: boolean, keepPlaying?: boolean, draft?: Society): void;
  persist(markDirty?: boolean, draft?: Society): void;
  openProject(project: Society | undefined, dirty?: boolean, view?: string): void;
  openNew(project: Society): void;
  removeProject(id: string): void;
}

// The people each open project had when it was last saved. Anyone new since then is someone the user just added.
const knownPeople = new Map<string, Set<string>>();

/** A new city's first session opens at 07:00, before the morning commute, and plays at a minute per second, so the
 * day is watchable from the first Play. Settings a design already has, and organizations, are left as they are. */
export function morningStart(project: Society): void {
  if (!isSimulation(project) || project.newsReplay || project.worldFiles?.Simfile !== undefined) return;
  if (nativeWorld(project)?.variables?.local_minute?.initial !== undefined) return;
  const settings = project.liveSession ?? {};
  project.liveSession = { ...settings, startMinute: settings.startMinute ?? 7 * 60, speed: settings.speed ?? 60 };
}

/** Notes who an open project has before the user edits it; the page calls it on every render. */
export function noteKnownPeople(project: Society): void {
  if (!knownPeople.has(project.id)) knownPeople.set(project.id, new Set(project.people.map((person) => person.id)));
}

/** Gives the people added since the last save a home and a workplace (whereabouts-defaults.ts in the model), so what
 * a user adds lives a day as soon as it plays. Opening a project only notes who is there. */
function settleAdded(project: Society): void {
  const known = knownPeople.get(project.id);
  knownPeople.set(project.id, new Set(project.people.map((person) => person.id)));
  if (!known || sceneKind(project) === "hierarchy") return;
  const added = project.people.filter((person) => !known.has(person.id));
  if (added.length) settleWhereabouts(project, added);
}

export function createProjectActions({ session, ui, app, dialog, society, render, navigate, toast }: Shell): ProjectActions {
  function writeLibrary(next: LibraryWorkspace): void {
    if (session.readError) throw Error(session.readError);
    try { session.data = session.store.write(next); }
    catch { throw Error("Browser storage is full or unavailable. The library was not saved."); }
    render();
  }
  function writeChanges(project: Society | undefined, markDirty: boolean, geometryChanged = true, keepPlaying = false, draft?: Society): void {
    const saving = draft ?? project;
    if (saving) settleAdded(saving);
    if (draft) {
      if (session.readError) throw Error(session.readError);
      if (draft.id !== project?.id) throw Error("Open this project again before saving.");
      try { session.data = session.store.write({ ...session.data, societies: session.data.societies.map(p => p.id === draft.id ? draft : p) }); }
      catch { throw Error("The world could not be saved in this browser. Check available storage."); }
    }
    if (!keepPlaying) session.liveRevision++;
    if (geometryChanged) session.revision++;
    const editFolder = markDirty && project && session.folderId === project.id;
    if (editFolder) ui.dirty = true;
    try {
      if (!draft && !session.readError) session.data = session.store.write(session.data);
      const folder = session.folderState;
      if (editFolder && session.folderId && folder) {
        const saved = session.data.societies.find((p) => p.id === session.folderId);
        localStorage.setItem(draftKey(folder), JSON.stringify({ revision: folder.revision, society: saved }));
      }
    } catch {
      toast("Browser storage is full or unavailable. Export your design to keep it.");
    }
  }
  function persist(markDirty = true, draft?: Society): void {
    writeChanges(society(), markDirty, true, false, draft);
    render();
  }
  function openProject(project: Society | undefined, dirty = false, view?: string): void {
    if (!project) return;
    ui.navOpen = false;
    session.data.active = project.id;
    writeChanges(project, dirty);
    navigate("map", view, project.id);
  }
  function openNew(project: Society): void {
    morningStart(project);
    const folder = session.folderState;
    const fillFolder = folder?.source === "empty" && !session.folderId && !readFolderDraft(folder);
    if (fillFolder) session.folderId = project.id;
    session.data.societies.push(project);
    openProject(project, fillFolder, chosenSkin(project) ? sceneHash(project, undefined) : "");
  }
  function removeProject(id: string): void {
    if (session.readError) throw Error(session.readError);
    session.data = session.store.write(withoutProject(session.data, id, session.folderState));
    ui.navOpen = false;
    if (session.page !== "home") return navigate("home");
    render();
    dialog.addEventListener("close", () => {
      const target = app.querySelector<HTMLElement>('#saved-search, .project-row:not([hidden]) .recent-project, .welcome-action');
      target?.focus({ preventScroll: true });
    }, { once: true });
  }
  return { writeLibrary, writeChanges, persist, openProject, openNew, removeProject };
}
