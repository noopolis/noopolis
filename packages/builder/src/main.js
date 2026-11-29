import { openWorkspaceData, withoutProject, workspaceStorage } from "./shared-state.js";
import { canvasViews, newState, saveView, memoryPackets, forgetProjectView, bindWorkspaceSession } from "./page-state.js";
import { createLibraryStore } from "./library-store.js";
import { togglePalette } from "./palette.js";
import { portableItems } from "./library-items.js";
import { saveAgent, useLibraryItem } from "./library-actions.js";
import { bindNavigation, openUrl } from "./navigation.js";
import { pageUrl, projectForUrl, syncPlace, visitScene } from "./routes.js";
import { catalogAction, changeAccess } from "./catalog-ui.js";
import { installWorldPackage, removeTransportPackage } from "./simulation.js";
import { editSimulation } from "./simulation-panel.js";
import { setToolContext } from "./access.js";
import { presetAction } from "./preset-actions.js";
import { createEditing } from "./editing.js";
import { prepareExample, entity, kind } from "./model.js";
import { bindWorkspace } from "./workspace-events.js";
import { mountBuilder } from "./app/index.jsx";
import { sceneHash, chosenSkin } from "./scene-kind.js";
import { fileAction } from "./workspace-files.js";
import { chooseWardPreset, showStarter } from "./home.js";
import { openReplay } from "./replay-panel.js";
import { availableProjectName, blankProject, projectFromTemplate, projectTemplates } from "./projects.js";
import { draftKey, folderRead, folderDismissed, readFolderDraft, restoreFolder } from "./io.js";

let { data, readError } = openWorkspaceData();
const society = () => projectForUrl(data.societies, new URL(location.href));
const ui = { memories: memoryPackets() };
let redraw = () => {}, graph, toastTimer;
let revision = 0, liveRevision = 0;
let folderId = "", folderState = null;
const store = workspaceStorage(data, (id) => {
  forgetProjectView(ui, id);
  if (folderId !== id) return;
  if (readFolderDraft(folderState)?.society.id === id) localStorage.removeItem(draftKey(folderState));
  folderId = "";
  ui.dirty = false;
});
function writeLibrary(next) {
  if (readError) throw Error(readError);
  try { data = store.write(next); }
  catch { throw Error("Browser storage is full or unavailable. The library was not saved."); }
  render();
}
const libraries = createLibraryStore(() => data, writeLibrary);
const app = document.querySelector("#app"),
  dialog = document.querySelector("#dialog");
let page = bindNavigation(app, (next) => {
  page = next;
  reset(society());
  if (dialog.open) dialog.close();
  render();
});
function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4400);
}
function reset(s) {
  saveView(ui);
  if (s) prepareExample(s);
  const dirty = ui.societyId === s?.id ? ui.dirty : folderState && folderId === s?.id && readFolderDraft(folderState);
  Object.assign(ui, newState(s, page), { dirty: !!dirty });
}
function navigate(next, view, projectId) {
  const target = pageUrl(next, location.href, projectId) + (view ? "#" + view : "");
  if (target === location.href) render();
  else openUrl(target);
}
const paint = mountBuilder(app);
function attachEditor(editor) {
  graph = editor;
  redraw = editor?.draw || (() => {});
}
const canvasActions = {
    persist, visitScene, persistLive: (placesChanged = false, { keepPlaying = false } = {}) => {
      writeChanges(society(), true, placesChanged, keepPlaying);
      render(true);
    },
    toast,
    focusChanged: () => {
      syncPlace(society(), ui.focus);
      if (ui.view === "split") render(true);
    },
    dropSkin: (id, target) => action("apply-skin", id, { target }).catch((e) => toast(e.message)),
    dropAsset: (id, target) => action("assign-asset", id, { target }).catch((e) => toast(e.message)),
    dropPreset: (id, parent, point) =>
      action("use-template", id, { drop: true, parent, point }).catch((e) => toast(e.message)),
    connect: (from, to) => action("new-relation", from, { target: to }).catch((e) => toast(e.message)),
    drop: (type, parent, position) => action(type, parent, { position }).catch((e) => toast(e.message)),
  };
function render(keepWorld = false) {
  const s = society();
  if (!s && (page === "map" || page === "agents")) {
    const chooser = new URL(pageUrl("home"));
    if (data.societies.length) chooser.hash = "saved-projects";
    openUrl(chooser.href, true);
    return;
  }
  ui.folder = page === "home" || folderId === s?.id ? folderState : null;
  ui.societyId = s?.id;
  if (s && (page === "map" || page === "agents" || page === "library")) {
    if (!entity(s, ui.focus) || kind(s, entity(s, ui.focus)) === "person") ui.focus = s.id;
    if (!entity(s, ui.selected)) ui.selected = ui.focus;
    if (["memory", "routine"].includes(ui.tab) && kind(s, entity(s, ui.selected)) !== "person") ui.tab = "about";
  }
  const focusable = "button[data-action],button[data-orbit-id],.orbit-space";
  const previousElement = document.activeElement?.closest(focusable);
  const previous = previousElement?.dataset;
  const scrollTop = app.querySelector(".inspect-scroll")?.scrollTop || 0;
  const prior = app.querySelector("#inspector")?.dataset;
  if (page === "map") syncPlace(s, ui.focus);
  paint({ data, libraries, project: s, ui, onAction: action, onCreate: createBlank, editor: { tools: canvasActions, revision, liveRevision, keepWorld, inspect: select, onMount: attachEditor } });
  const sheet = app.querySelector("#inspector");
  if (sheet && ui.selected === prior?.entity && ui.tab === prior?.tab)
    sheet.querySelector(".inspect-scroll").scrollTop = scrollTop;
  if (previous && !previousElement.isConnected)
    Array.from(app.querySelectorAll(focusable))
      .find(({ dataset: b }) => b.action === previous.action && b.id === previous.id && b.orbitId === previous.orbitId)
      ?.focus({ preventScroll: true });
}
function writeChanges(project, markDirty, geometryChanged = true, keepPlaying = false, draft) {
  if (draft) {
    if (readError) throw Error(readError);
    if (draft.id !== project?.id) throw Error("Open this project again before saving.");
    try { data = store.write({ ...data, societies: data.societies.map(p => p.id === draft.id ? draft : p) }); }
    catch { throw Error("The world could not be saved in this browser. Check available storage."); }
  }
  if (!keepPlaying) liveRevision++;
  if (geometryChanged) revision++;
  const editFolder = markDirty && project && folderId === project.id;
  if (editFolder) ui.dirty = true;
  try {
    if (!draft && !readError) data = store.write(data);
    if (editFolder && folderId) {
      const saved = data.societies.find((p) => p.id === folderId);
      localStorage.setItem(draftKey(folderState), JSON.stringify({ revision: folderState.revision, society: saved }));
    }
  } catch {
    toast("Browser storage is full or unavailable. Export your design to keep it.");
  }
}
function persist(markDirty = true, draft) {
  writeChanges(society(), markDirty, true, false, draft);
  render();
}
function select(id, reveal = false, showInspector = true, keepScene = false) {
  if (!entity(society(), id)) return;
  ui.shelf = false;
  ui.selected = id === society().id ? society().rootGroupId || id : id;
  ui.tab = "about";
  ui.inspectorOpen = showInspector;
  ui.mobileInspector = reveal;
  ui.pendingPort = null;
  render(keepScene);
}
function openProject(project, dirty = false, view) {
  if (!project) return;
  ui.navOpen = false;
  data.active = project.id;
  writeChanges(project, dirty);
  navigate("map", view, project.id);
}
function openNew(project) {
  const fillFolder = folderState?.source === "empty" && !folderId && !readFolderDraft(folderState);
  if (fillFolder) folderId = project.id;
  data.societies.push(project);
  openProject(project, fillFolder, chosenSkin(project) ? sceneHash(project) : "");
}
const createBlank = (name, type, skin, kit) => openNew(blankProject(name, type, skin, kit));
const edit = createEditing({ society, ui, persist, toast });
async function action(name, id, options = {}) {
  const s = society(),
    n = s && entity(s, id);
  if (name === "library-project") return navigate("library", null, id);
  if (name === "save-agent") {
    writeLibrary(saveAgent(data, s, n));
    return toast(n.name + " saved to My library.");
  }
  if (["assign-asset", "use-template", "start-template"].includes(name)) {
    const item = portableItems(data).find((entry) => entry.id === id);
    if (item) return useLibraryItem(item, name, options, { getData: () => data, getProject: society, libraries, ui, openNew, navigate, persist, render, toast, select });
  }
  if (name === "apply-skin") return edit(name, id, options.target);
  if (name === "choose-asset" && page === "map")
    return action("group-palette", n?.teamIds ? n.teamIds[0] || s.id : id, { assetTarget: id });
  if (["assign-asset", "choose-asset", "detach-asset", "create-asset", "configure-asset"].includes(name))
    return catalogAction(
      name,
      id,
      { data, s, ui, persist, render, toast },
      options.target || (name === "assign-asset" && ui.shelf ? ui.assetTarget : undefined),
    );
  if (/^(new|edit)-/.test(name)) {
    ui.shelf = false;
    ui.connectTarget = options.target;
    ui.dropPosition = options.position;
    ui.pendingPort = null;
    ui.navOpen = false;
    render();
    edit(name, id);
    return;
  }
  switch (name) {
    case "reopen-folder": {
      if (!folderState?.society) return;
      delete data.dismissedFolders[folderState.key];
      folderId = restoreFolder(folderState, data, toast).s.id;
      return action("open-society", folderId);
    }
    case "summit-replay":
      return openReplay(society, persist);
    case "tool":
      ui.tool = id;
      ui.pendingPort = null;
      render();
      break;
    case "close-inspector":
      Object.assign(ui, { inspectorOpen: false, mobileInspector: false });
      render();
      break;
    case "simulation-settings":
      return editSimulation(s, persist);
    case "remove-world-package":
    case "world-package":
      (name === "world-package" ? installWorldPackage : removeTransportPackage)(s, id);
      Object.assign(ui, { selected: s.rootGroupId || s.id, tab: "simulation", inspectorOpen: true, mobileInspector: true, shelf: false });
      persist();
      if (page === "library") navigate("map");
      break;
    case "project-settings":
      ui.navOpen = false;
      select(s.rootGroupId || s.id, true);
      break;
    case "nav":
      ui.navOpen = !ui.navOpen;
      render();
      break;
    case "starter":
      return showStarter(id, ui, render, app);
    case "starter-type":
      ui.starterType = id;
      render();
      break;
    case "start-project":
      if (page === "home") return action("starter", "welcome");
      navigate("home");
      break;
    case "start-template":
    case "use-society": {
      const preset = projectTemplates(data).find((p) => p.id === id);
      if (!preset) throw Error("Choose a project preset.");
      const create = (template) => openNew(projectFromTemplate(template, availableProjectName(data, template.name)));
      if (!chooseWardPreset(preset, create)) create(preset);
      break;
    }
    case "group-palette":
    case "shelf":
      return togglePalette(name, id, options, ui, app, render);
    case "access":
      changeAccess(s, entity(s, ui.selected), id, options.key, options.enabled);
      persist();
      break;
    case "tool-context":
      try { setToolContext(s, entity(s, ui.selected), id); }
      catch (error) { render(); throw error; }
      persist();
      break;
    case "open-society":
      return openProject(data.societies.find((project) => project.id === id));
    case "configure-node": {
      if (!n) break;
      return action("edit-" + kind(s, n), id);
    }
    case "select":
      if (!options.pane && graph?.follow(id)) break;
      select(id, true);
      break;
    case "focus":
      if (page !== "map") ui.view = "map";
      Object.assign(ui, { orbitMembers: false, orbitPage: 0, orbitPan: { x: 0, y: 0 } });
      ui.focus = id === s.rootGroupId ? s.id : id;
      ui.zoom = 1;
      ui.autoFit = true;
      select(id);
      if (page !== "map") navigate("map");
      break;
    case "up": {
      const f = entity(s, ui.focus);
      ui.focus = f?.parentId && f.parentId !== s.rootGroupId ? f.parentId : s.id;
      ui.zoom = 1;
      ui.autoFit = true;
      select(ui.focus);
      break;
    }
    case "tab":
      ui.tab = id;
      render();
      break;
    case "view":
      ui.pendingPort = null;
      ui.view = id;
      {
        const url = new URL(location.href);
        url.hash = id === "3d" ? sceneHash(s, ui.focus) : id === "split" ? "split" : "2d";
        if (ui.focus !== s.id) url.searchParams.set("place", ui.focus);
        else url.searchParams.delete("place");
        history.replaceState(null, "", url);
      }
      saveView(ui);
      render();
      break;
    case "zoom-in":
    case "zoom-out":
      graph?.zoom(name === "zoom-in" ? 0.15 : -0.15, options.pane);
      break;
    case "fit":
      graph?.fit(options.pane);
      break;
    case "preset-tab":
    case "favourite":
    case "use-template":
    case "remove-agent":
    case "remove-template":
      return presetAction(name, id, { data, s, n, ui, persist, toast, render, navigate, writeLibrary }, options);
    case "export":
    case "delete-project":
    case "import":
    case "memory-file":
    case "save-folder":
      return fileAction(name, id, {
        data,
        s,
        n,
        ui,
        dialog,
        render,
        openProject,
        persist,
        toast,
        removeProject: (id) => {
          if (readError) throw Error(readError);
          data = store.write(withoutProject(data, id, folderState));
          ui.navOpen = false;
          if (page !== "home") return navigate("home");
          render();
          dialog.addEventListener("close", () => {
            const target = app.querySelector('#saved-search, .project-row:not([hidden]) .recent-project, .welcome-action');
            target?.focus({ preventScroll: true });
          }, { once: true });
        },
        setFolder: (f) => {
          folderState = f;
        },
      });
  }
}
bindWorkspace(app, dialog, ui, { action, render, clear: () => graph?.clear?.(), toast });
window.addEventListener("hashchange", () => {
  const view = canvasViews[location.hash];
  if (page === "map" && view && ui.view !== view) action("view", view);
});
function reloadWorkspace() {
  try {
    const prior = ui.societyId;
    data = store.read();
    if (!folderId && folderState && !folderDismissed(folderState, data)) {
      const linked = readFolderDraft(folderState)?.society.id || folderState.society?.id;
      if (data.societies.some((p) => p.id === linked)) folderId = linked;
    }
    if (prior !== society()?.id) reset(society());
    render();
  } catch {}
}
bindWorkspaceSession(dialog, ui, reloadWorkspace, society);
reset(society());
if (document.querySelector('meta[name="noopolis-folder"]')) app.textContent = "Opening workspace…";
folderRead()
  .then((folder) => {
    if (!folder) {
      render();
      return;
    }
    folderState = folder;
    const restored = restoreFolder(folder, data, toast);
    folderId = restored.s?.id || "";
    if (ui.societyId !== society()?.id) reset(society());
    ui.dirty = restored.dirty && society()?.id === folderId;
    persist(false);
  })
  .catch((error) => {
    render();
    toast(error.message);
  })
  .finally(() => {
    document.fonts.ready.then(() => redraw());
    if (readError) toast(readError);
  });
