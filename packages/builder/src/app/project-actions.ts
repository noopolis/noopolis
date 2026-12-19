import { forgetRun } from "../simulation/live/index.ts";
// Saving and opening projects: browser storage writes, the folder draft, and opening or removing a project.
import {
  chosenSkin, isSimulation, nativeWorld, sceneHash, sceneKind, settledNote, settledState, settleSince, withoutProject, type SettledState, type Society,
} from "@noopolis/model";
import { readFolderDraft, draftKey } from "../simulation/export/index.ts";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { markNewOffer } from "./page-state.ts";
import type { Shell } from "./shell.ts";

export interface ProjectActions {
  writeLibrary(next: LibraryWorkspace): void;
  // Saves the workspace after an edit; a draft replaces the project it names first. Returns what settling the people
  // just added made (homes, jobs), in plain words, or "".
  writeChanges(project: Society | undefined, markDirty: boolean, geometryChanged?: boolean, keepPlaying?: boolean, draft?: Society): string;
  persist(markDirty?: boolean, draft?: Society): void;
  openProject(project: Society | undefined, dirty?: boolean, view?: string): void;
  openNew(project: Society): void;
  removeProject(id: string): void;
}

// The people each open project had when it was last saved. Anyone new since then is someone the user just added.
const knownPeople = new Map<string, SettledState>();

// A whole city plays at a minute per second, so its day is watchable; a scene that opens on one place (a newsroom, a
// café, a flat) plays in real time, so what its people say can be read as they say it.
const CITY_SPEED = 60, SCENE_SPEED = 1;

/** A new city's first session opens at 07:00, before the morning commute, at its pace: a minute per second for a city,
 * real time for a scene set in one place. Settings a design already has, and organizations, are left as they are. */
export function morningStart(project: Society): void {
  if (!isSimulation(project) || project.newsReplay || project.worldFiles?.Simfile !== undefined) return;
  if (nativeWorld(project)?.variables?.local_minute?.initial !== undefined) return;
  const settings = project.liveSession ?? {};
  const speed = settings.speed ?? (project.worldFocus?.place ? SCENE_SPEED : CITY_SPEED);
  project.liveSession = { ...settings, startMinute: settings.startMinute ?? 7 * 60, speed };
}

/** Notes who an open project has before the user edits it; the page calls it on every render. */
export function noteKnownPeople(project: Society): void {
  if (!knownPeople.has(project.id)) knownPeople.set(project.id, settledState(project));
}

/** Gives the people added since the last save a home and a workplace (whereabouts-defaults.ts in the model), so what a
 * user adds lives a day as soon as it plays, and says what it made. People already there never move unasked.
 * Opening a project only notes what is there. While a group or agent is still being set up nothing settles: its people
 * get homes and jobs when it is added, and nothing is made for a draft that is cancelled. */
export function settleAdded(project: Society, drafting = false): string {
  if (drafting) return "";
  const known = knownPeople.get(project.id);
  const note = known && sceneKind(project) !== "hierarchy" ? settledNote(settleSince(project, known)) : "";
  knownPeople.set(project.id, settledState(project));
  return note;
}

export function createProjectActions({ session, ui, app, dialog, society, render, navigate, toast }: Shell): ProjectActions {
  function writeLibrary(next: LibraryWorkspace): void {
    if (session.readError) throw Error(session.readError);
    try { session.data = session.store.write(next); }
    catch { throw Error("Browser storage is full or unavailable. The library was not saved."); }
    render();
  }
  function writeChanges(project: Society | undefined, markDirty: boolean, geometryChanged = true, keepPlaying = false, draft?: Society): string {
    const saving = draft ?? project;
    const settled = saving ? settleAdded(saving, !!ui.draft) : "";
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
    return settled;
  }
  function persist(markDirty = true, draft?: Society): void {
    const settled = writeChanges(society(), markDirty, true, false, draft);
    render();
    if (settled) toast(settled);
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
    markNewOffer(project.id);
    openProject(project, fillFolder, chosenSkin(project) ? sceneHash(project, undefined) : "");
    ui.cityTourOffer = true;
  }
  function removeProject(id: string): void {
    if (session.readError) throw Error(session.readError);
    session.data = session.store.write(withoutProject(session.data, id, session.folderState));
    void forgetRun(id).catch(() => {});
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
