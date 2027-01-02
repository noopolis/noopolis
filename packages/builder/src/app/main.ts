// Boot: reads the saved workspace and the open folder, binds navigation and input, and paints the shell.
import { entity, isPerson, prepareExample, type Society } from "@noopolis/model";
import { applyTheme, installTooltips, readTheme } from "@noopolis/ui";
import { setPreferenceStorage } from "../worlds/contract/index.ts";
import { draftKey, folderDismissed, folderRead, readFolderDraft, restoreFolder } from "../simulation/export/index.ts";
import { isSceneStart, loadNewSimulation, showStarter } from "../workbench/home/index.ts";
import { createLibraryStore } from "../workbench/library/index.ts";
import {
  bindNavigation, closeWorldBuilder, provideLinkWorlds, debugRequested, hasChat, loadWorlds, notifyWorldMode, openSidebar, openUrl, pageUrl, projectForUrl, syncBuilderUrl, syncPlace, visitScene,
  yieldToPage, type BuilderPage, type ViewState,
} from "../workbench/shared/index.ts";
import { mountBuilder } from "./App.tsx";
import { loadWorkbench, loadedWorkbench, needsWorkbench, type Workbench } from "./lazy-workbench.ts";
import type { EditorHandle, EditorTools } from "./EditorSurface.tsx";
import { bindWorkspaceSession, canvasViews, forgetProjectView, memoryPackets, newState, saveView } from "./page-state.ts";
import { createProjectActions, noteKnownPeople } from "./project-actions.ts";
import { syncLiveRunAgentFolder } from "./live-run-sync.ts";
import type { Dispatch, Session, Shell } from "./shell.ts";
import { bindWorkspace } from "./workspace-events.ts";
import { browserPreferenceStorage, openWorkspaceData, workspaceStorage } from "./workspace-storage.ts";
import { readCardData } from "./picker-boot.ts";
import { clearOpeningEditor, handoffOpeningEditor, warmOpeningFrame } from "./picker-opening.ts";
import { launchPublishedCard, projectLauncher } from "./project-launch.ts";

const pageElement = <T extends Element>(selector: string, type: new () => T): T => {
  const el = document.querySelector(selector);
  if (!(el instanceof type)) throw Error("The page has no " + selector + ".");
  return el;
};
const app = pageElement("#app", HTMLElement),
  dialog = pageElement("#dialog", HTMLDialogElement);
const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// The static shell stays visible while module evaluation and the workspace read use separate tasks.
// The address as opened: a debug pointer's project may be missing here, and the app then moves on before the panel loads.
const openedAt = location.href;
type SceneStarter = Awaited<ReturnType<typeof loadNewSimulation>>["NewSimulation"];
let sceneStarter: SceneStarter | undefined;
let sceneLoading: Promise<SceneStarter> | undefined;
function loadSceneStarter(): Promise<SceneStarter> {
  if (!sceneLoading) void warmOpeningFrame();
  return sceneLoading ??= loadNewSimulation().then(({ NewSimulation }) => (sceneStarter = NewSimulation));
}
if (document.documentElement.dataset["openingScene"] && !app.querySelector('[data-picker-intent="launch"]')) void loadSceneStarter().catch(() => {});
await yieldToPage();
setPreferenceStorage(browserPreferenceStorage);
const opened = openWorkspaceData();
applyTheme(readTheme(), false);
installTooltips();
// The page is set by the first reset, once navigation has read the address.
const ui: ViewState = { memories: memoryPackets(), page: "home", focus: "" };
const session: Session = {
  data: opened.data,
  readError: opened.readError,
  page: "home",
  store: workspaceStorage(opened.data, (id) => {
    forgetProjectView(ui, id);
    const folder = session.folderState;
    if (session.folderId !== id || !folder) return;
    if (readFolderDraft(folder)?.society.id === id) localStorage.removeItem(draftKey(folder));
    session.folderId = "";
    ui.dirty = false;
  }),
  folderId: "",
  folderState: null,
  graph: null,
  revision: 0,
  liveRevision: 0,
};
const society = (): Society | undefined => projectForUrl(session.data.societies, new URL(location.href));
provideLinkWorlds(() => session.data.societies);
let redraw = (): void => {};
let toastTimer: ReturnType<typeof setTimeout> | undefined;

session.page = bindNavigation(app, (next) => {
  session.page = next;
  reset(society());
  if (dialog.open) dialog.close();
  render();
});
// A short message over the page; with `undo`, it offers to take the change back and stays a while longer, and
// while it is pointed at or focused.
function toast(text: string, undo?: () => void, label = "Undo"): void {
  const el = pageElement("#toast", HTMLElement);
  const hide = (): void => { if (!el.matches(":hover, :focus-within")) el.classList.remove("show"); else toastTimer = setTimeout(hide, 1200); };
  el.replaceChildren(text);
  if (undo) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button quiet toast-undo";
    button.textContent = label;
    button.addEventListener("click", () => { el.classList.remove("show"); undo(); }, { once: true });
    el.append(button);
  }
  el.classList.toggle("has-undo", !!undo);
  // Above a notice standing over the playback dock, so the two never cover each other.
  const notice = document.querySelector(".live-model-notice")?.getBoundingClientRect();
  el.style.bottom = notice ? Math.round(innerHeight - notice.top + 8) + "px" : "";
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, undo ? 10000 : 4400);
}
function reset(s: Society | undefined): void {
  saveView(ui);
  if (s) prepareExample(s);
  const folder = session.folderState;
  const dirty = ui.societyId === s?.id ? ui.dirty : folder && session.folderId === s?.id && readFolderDraft(folder);
  Object.assign(ui, newState(s, session.page), { dirty: !!dirty });
}
function navigate(next: BuilderPage, view?: string | null, projectId?: string): void {
  const target = pageUrl(next, location.href, projectId) + (view ? "#" + view : "");
  if (target === location.href) render();
  else openUrl(target);
}
const paint = mountBuilder(app);
function attachEditor(editor: EditorHandle | null): void {
  session.graph = editor;
  redraw = editor?.draw || (() => {});
}
function select(id: string, reveal = false, showInspector = true, keepScene = false): void {
  const s = society();
  if (!s || !entity(s, id)) return;
  openSidebar(ui);
  ui.inspectorOpen = showInspector;
  ui.selected = id === s.id ? s.rootGroupId || id : id;
  ui.tab = "about";
  ui.inside = null;
  ui.mobileInspector = reveal;
  ui.pendingPort = null;
  render(keepScene);
}

const libraries = createLibraryStore(() => session.data, (next) => projects.writeLibrary(next));
const shell: Shell = { session, ui, app, dialog, libraries, society, render, navigate, toast, select };
const projects = createProjectActions(shell);
const report = (error: unknown): void => toast(message(error));
// The handlers come with the workbench chunk, so the first action on a browsing page waits for it. They are set up as
// soon as the chunk draws a page, so the sidebar's inline edits work before any action.
let dispatch: Dispatch | undefined;
const handlers = (workbench: Workbench): Dispatch => (dispatch ??= workbench.createDispatcher(shell, projects));
const sceneError = (start = ui.start): void => {
  clearOpeningEditor();
  const frame = app.querySelector<HTMLElement>(".v34-scene-canvas:is(.projects-skeleton, .early-projects)");
  const failure = frame?.querySelector<HTMLElement>(".ns-load-error");
  if (frame?.getClientRects().length && failure) {
    failure.hidden = false;
    frame.querySelector("[role=status]")?.setAttribute("hidden", "");
    failure.querySelector("button")?.focus({ preventScroll: true });
    return;
  }
  toast("Could not load the simulation choices.", () => {
    const target = new URL(location.href);
    if (start) target.searchParams.set("start", start);
    location.assign(target.href);
  }, "Retry");
};
const action: Dispatch = async (name, id, options) => {
  if (name === "starter" && session.page === "home" && id && !["folder", "presets"].includes(id)) {
    if (isSceneStart({ start: id }) && !sceneStarter && !readCardData().length) {
      const previous = ui.start;
      const status = document.getElementById("picker-status");
      if (status) status.textContent = "Loading projects…";
      const ready = await loadSceneStarter().catch(() => undefined);
      if (status) status.textContent = "";
      if (session.page !== "home" || ui.start !== previous) return;
      if (!ready) { sceneError(id); return; }
    }
    showStarter(id, ui, render, app);
    return;
  }
  if (name === "open-society") await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  return handlers(await loadWorkbench())(name, id, options);
};
const createBlank = projectLauncher((name, type, world, template, area) => template
  ? action("start-template", template, { name })
  : loadWorkbench().then(({ startSimulation }) => projects.openNew(startSimulation(name, type, world, area))), report);
const canvasActions: EditorTools & { visitScene: typeof visitScene } = {
  persist: projects.persist,
  visitScene,
  persistLive: (placesChanged = false, { keepPlaying = false } = {}) => {
    const settled = projects.writeChanges(society(), true, placesChanged, keepPlaying);
    render(true);
    if (settled) toast(settled);
  },
  setSessionActivity: (open: boolean) => {
    if (open) {
      // The panel grows from the clock inside the world, so an open profile stays open beside it.
      ui.shelf = false;
      ui.liveRunOpen = false;
      closeWorldBuilder(ui);
      ui.sessionActivityOpen = true;
    } else {
      ui.sessionActivityOpen = false;
    }
    render(true);
  },
  setWorldBuilder: (open: boolean) => {
    const changed = open !== !!ui.worldBuilderOpen;
    syncBuilderUrl(open);
    if (open) {
      ui.inspectorOpen = false;
      ui.mobileInspector = false;
      ui.shelf = false;
      ui.sessionActivityOpen = false;
        ui.liveRunOpen = false;
      ui.selected = null;
      ui.worldBuilderOpen = true;
    } else {
      ui.worldBuilderOpen = false;
    }
    if (changed) notifyWorldMode(open);
    render(true);
  },
  setLiveRun: (open: boolean) => {
    if (open) {
      ui.inspectorOpen = false;
      ui.mobileInspector = false;
      ui.shelf = false;
      ui.sessionActivityOpen = false;
      closeWorldBuilder(ui);
      ui.chatOpen = null;
      ui.liveRunOpen = true;
    } else {
      ui.liveRunOpen = false;
    }
    render(true);
  },
  syncLiveRunAgent: (project: Society) =>
    syncLiveRunAgentFolder(project, {
      session,
      ui,
      readFolder: folderRead,
      writeChanges: projects.writeChanges,
      render,
      toast,
    }),
  toast,
  focusChanged: () => {
    const s = society();
    if (s) syncPlace(s, ui.focus);
    if (ui.view === "split") render(true);
  },
  dropSkin: (id, target) => void action("apply-skin", id, { target }).catch(report),
  dropAsset: (id, target) => void action("assign-asset", id, { target }).catch(report),
  dropPreset: (id, parent, point) => void action("use-template", id, { drop: true, parent, point }).catch(report),
  connect: (from, to) => void action("new-relation", from, { target: to }).catch(report),
  drop: (type, parent, position) => void action(type, parent, { position }).catch(report),
};

function render(keepWorld = false): void {
  const s = society(), page = session.page;
  if (s) noteKnownPeople(s);
  if (!s && (page === "map" || page === "agents")) {
    const chooser = new URL(pageUrl("home"));
    if (session.data.societies.length) chooser.hash = "saved-projects";
    // On file:// (opaque origin), reloading drops localStorage in plain Chrome and re-parses the offline bundle.
    if (location.protocol === "file:" && chooser.pathname === location.pathname) {
      try { history.replaceState(history.state, "", chooser.href); } catch { /* ignore opaque-origin SecurityError */ }
      session.page = "home";
      reset(undefined);
      document.title = "Projects | Noopolis";
      render(keepWorld);
      return;
    }
    openUrl(chooser.href, true);
    return;
  }
  const scene = page === "home" && isSceneStart(ui);
  const frame = scene && app.querySelector<HTMLElement>("[data-early-picker]");
  if (frame && !frame.hasAttribute("data-boot-pending") && launchPublishedCard(frame, createBlank, session.data.favourites.length > 0)) return;
  if (scene && !sceneStarter) {
    void loadSceneStarter().then(() => render(keepWorld), () => sceneError());
    if (!readCardData().length || (frame && frame.closest("[data-shell=static]"))) return;
  }
  if (frame && frame.hasAttribute("data-boot-pending")) return;
  if (sceneStarter && frame) {
    const intent = frame.dataset["pickerIntent"];
    ui.earlyPicker = { choice: frame.dataset["pickerIntentChoice"] ?? frame.dataset["pickerChoice"],
      filter: intent === "launch" ? "all" : frame.dataset["pickerFilter"], intent };
    delete frame.dataset["pickerIntent"];
    delete frame.dataset["pickerIntentChoice"];
  }
  if (!loadedWorkbench() && needsWorkbench(ui)) {
    if (s && page === "map" && ui.view !== "map") {
      void import("../simulation/live/index.ts").then(({ prepareWorldMap }) => prepareWorldMap(s)).catch(() => {});
    }
    // Let the browser finish evaluating the workbench before laying out its first view.
    void loadWorkbench().then(() => setTimeout(() => render(keepWorld)), report);
    return;
  }
  const workbench = loadedWorkbench();
  if (workbench) handlers(workbench);
  ui.folder = page === "home" || session.folderId === s?.id ? session.folderState : null;
  ui.societyId = s?.id;
  if (s && (page === "map" || page === "agents" || page === "library")) {
    const focused = entity(s, ui.focus);
    if (!focused || isPerson(focused)) ui.focus = s.id;
    if (!entity(s, ui.selected)) ui.selected = ui.focus;
    if (ui.chatOpen && !hasChat(s, s.teams.find((team) => team.id === ui.chatOpen))) ui.chatOpen = null;
    const selected = entity(s, ui.selected);
    const agentTab = ["memory", "memories", "talk", "phone", "routine", "live", "look"].includes(ui.tab ?? ""),
      groupTab = ui.tab === "place" || ui.tab === "members" || ui.tab === "dynamics";
    if (agentTab ? !(selected && isPerson(selected)) : groupTab && !!selected && isPerson(selected)) ui.tab = "about";
    // A group's tools sit in its How they work tab.
    if (ui.tab === "tools" && selected && !isPerson(selected) && selected.id !== s.id && selected.id !== s.rootGroupId) ui.tab = "dynamics";
  }
  const focusable = "button[data-action],button[data-orbit-id],.orbit-space";
  const previousElement = document.activeElement?.closest<HTMLElement>(focusable);
  const previous = previousElement?.dataset;
  const scrollTop = app.querySelector(".ds-panel-scroll")?.scrollTop || 0;
  const prior = app.querySelector<HTMLElement>("#inspector")?.dataset;
  if (page === "map" && s) syncPlace(s, ui.focus);
  ui.prioritizeGround = page === "map" && !!document.querySelector("#opening-editor[data-prioritize-ground]");
  paint({ data: session.data, libraries, project: s, ui, onAction: action, onCreate: createBlank, sceneStarter, editor: {
    tools: canvasActions, revision: session.revision, liveRevision: session.liveRevision, keepWorld, inspect: select, onMount: attachEditor,
  } });
  if (!scene) handoffOpeningEditor();
  if (sceneStarter && frame && ui.earlyPicker?.intent === "launch") {
    app.querySelector<HTMLButtonElement>("[data-start-scene]")?.click();
  }
  const scroll = app.querySelector("#inspector")?.querySelector(".ds-panel-scroll");
  if (scroll && ui.selected === prior?.["entity"] && ui.tab === prior?.["tab"]) scroll.scrollTop = scrollTop;
  if (previous && previousElement && !previousElement.isConnected)
    Array.from(app.querySelectorAll<HTMLElement>(focusable))
      .find(({ dataset: b }) => b["action"] === previous["action"] && b["id"] === previous["id"] && b["orbitId"] === previous["orbitId"])
      ?.focus({ preventScroll: true });
}

bindWorkspace(app, dialog, ui, { action, render, clear: () => session.graph?.clear(), toast });
window.addEventListener("hashchange", () => {
  const view = canvasViews[location.hash];
  if (session.page === "map" && view && ui.view !== view) void action("view", view);
});
function reloadWorkspace(): void {
  try {
    const prior = ui.societyId;
    session.data = session.store.read();
    const folder = session.folderState;
    if (!session.folderId && folder && !folderDismissed(folder, session.data)) {
      const linked = readFolderDraft(folder)?.society.id || folder.society?.id;
      if (linked && session.data.societies.some((p) => p.id === linked)) session.folderId = linked;
    }
    if (prior !== society()?.id) reset(society());
    render();
  } catch { /* an unreadable workspace leaves the page as it is */ }
}
bindWorkspaceSession(dialog, ui, reloadWorkspace, society);
// Pointing at or focusing a way into a project, the Library or a starter prefetches the workbench chunk, and a way
// into a project also the world engines it will draw with, so they are often ready by the time the page opens.
// Browsing pages never download them otherwise.
const intents = '[data-action="open-society"],[data-action="start-template"],[data-action="use-template"],a[href*="canvas"]';
const prefetch = (event: Event): void => {
  if (!(event.target instanceof Element)) return;
  const starter = event.target.closest<HTMLElement>('[data-action="starter"]')?.dataset["id"];
  if (starter && isSceneStart({ start: starter })) void loadSceneStarter().catch(() => {});
  if (event.target.closest(intents + ',a[href*="library"]') || starter === "presets" || starter === "folder") {
    void loadWorkbench().catch(() => {});
  }
  if (event.target.closest(intents)) loadWorlds().catch(() => {});
};
app.addEventListener("noopolis:picker-launch", () => render());
app.addEventListener("pointerover", prefetch, { passive: true });
app.addEventListener("focusin", prefetch);
app.addEventListener("pointerdown", prefetch, { passive: true });
app.querySelector(".ns-load-error button")?.addEventListener("click", () => location.reload());
reset(society());
// Every page renders at once, except a project page of an open folder: the folder's copy of the project replaces
// the saved one when it is read, so that page keeps the static shell (its chrome and skeletons) until then
// instead of drawing the world twice.
const page = session.page;
const waitingForFolder = !!document.querySelector('meta[name="noopolis-folder"]') && (page === "map" || page === "agents");
if (!waitingForFolder) render();
folderRead()
  .then((folder) => {
    if (!folder) {
      if (waitingForFolder) render();
      return;
    }
    session.folderState = folder;
    const restored = restoreFolder(folder, session.data, toast);
    session.folderId = restored.s?.id || "";
    if (ui.societyId !== society()?.id) reset(society());
    ui.dirty = restored.dirty && society()?.id === session.folderId;
    projects.persist(false);
  })
  .catch((error: unknown) => {
    render();
    toast(message(error));
  })
  .finally(() => {
    void document.fonts.ready.then(() => redraw());
    if (session.readError || opened.notice) toast(session.readError || opened.notice);
  });
// `?debug` loads the debug pointer beside the app (workbench/debug, a chunk of its own); without it none of it loads.
if (debugRequested(openedAt)) void import("../workbench/debug/index.ts").then(({ mountDebug }) => mountDebug(openedAt, {
  ui, project: society, world: () => session.graph?.debug() ?? null, library: () => session.data,
  openNew: (project) => projects.openNew(project), openSaved: (id) => navigate("map", null, id),
}), report);
