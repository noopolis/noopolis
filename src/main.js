import { withoutProject, workspaceStorage } from "./shared-state.js";
import { page, canvasViews, newState, saveView, memoryPackets, firstFolderVisit, forgetProjectView, bindWorkspaceSession } from "./page-state.js";
import { pageUrl, syncPlace } from "./routes.js";
import { catalogAction, changeAccess } from "./catalog-ui.js";
import { installWorldPackage } from "./simulation.js";
import { editSimulation } from "./simulation-panel.js";
import { setToolContext } from "./access.js";
import { libraryAction } from "./library.js";
import { createEditing } from "./editing.js";
import { emptyWorkspace, prepareExample, readWorkspace, entity, kind } from "./model.js";
import { workspace, bindWorkspace, updateWorkspaceChrome } from "./views.js";
import { mountEditor } from "./editor-host.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { drawIcons } from "./visuals.js";
import { sceneHash, chosenSkin } from "./scene-kind.js";
import { fileAction } from "./workspace-files.js";
import { bindWelcome, chooseWardPreset, filterProjects, showStarter } from "./home.js";
import { openReplay } from "./replay-panel.js";
import { blankProject, projectFromTemplate, projectTemplates } from "./projects.js";
import { draftKey, folderRead, folderDismissed, readFolderDraft, restoreFolder } from "./io.js";

let data,
  readError = "";
try {
  data = readWorkspace();
} catch (error) {
  readError = "Saved workspace could not be opened. Export a design to keep this session.";
  data = emptyWorkspace();
}
const society = () => data.societies.find((s) => s.id === data.active) || data.societies[0];
document.title = ({ map: "Workspace", people: "Agents", home: "Welcome", library: "Library" }[page]) + " | Noopolis";
const ui = { memories: memoryPackets() };
let redraw = () => {},
  graph,
  revision = 0,
  toastTimer,
  folderId = "",
  folderState = null;
const store = workspaceStorage(data, (id) => {
  forgetProjectView(ui, id);
  if (folderId !== id) return;
  if (readFolderDraft(folderState)?.society.id === id) localStorage.removeItem(draftKey(folderState));
  folderId = "";
  ui.dirty = false;
});
const app = document.querySelector("#app"),
  dialog = document.querySelector("#dialog");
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
  Object.assign(ui, newState(s));
}
function navigate(next, view) {
  saveView(ui);
  location.assign(pageUrl(next) + (view ? "#" + view : ""));
}
function render(keepWorld = false) {
  const s = society();
  if (!s && page !== "home" && page !== "library") {
    location.replace(pageUrl("home"));
    return;
  }
  ui.folder = page === "home" || folderId === s?.id ? folderState : null;
  ui.societyId = s?.id;
  if (s && page !== "home") {
    if (!entity(s, ui.focus) || kind(s, entity(s, ui.focus)) === "person") ui.focus = s.id;
    if (!entity(s, ui.selected)) ui.selected = ui.focus;
    if (["memory", "routine"].includes(ui.tab) && kind(s, entity(s, ui.selected)) !== "person") ui.tab = "about";
  }
  const focusable = "button[data-action],button[data-orbit-id],.orbit-space";
  const previous = document.activeElement?.closest(focusable)?.dataset;
  const scrollTop = app.querySelector(".inspect-scroll")?.scrollTop || 0;
  const prior = app.querySelector("#inspector")?.dataset;
  if (page === "map" && graph?.project === s) {
    updateWorkspaceChrome(app, data, s, ui);
  } else {
    graph?.dispose();
    graph = null;
    app.innerHTML = workspace(data, s, ui);
    drawIcons(app);
    drawRobotAvatars(app);
  }
  if (page === "home" && ui.start === "saved" && ui.savedQuery) filterProjects(app, ui.savedQuery);
  const sheet = app.querySelector("#inspector");
  if (sheet && ui.selected === prior?.entity && ui.tab === prior?.tab)
    sheet.querySelector(".inspect-scroll").scrollTop = scrollTop;
  const canvasActions = {
    persist,
    toast,
    focusChanged: () => {
      syncPlace(s, ui.focus);
      if (ui.view === "split") render(true);
    },
    dropSkin: (id, target) => action("apply-skin", id, { target }).catch((e) => toast(e.message)),
    dropAsset: (id, target) => action("assign-asset", id, { target }).catch((e) => toast(e.message)),
    dropPreset: (id, parent, point) =>
      action("use-template", id, { drop: true, parent, point }).catch((e) => toast(e.message)),
    connect: (from, to) => action("new-relation", from, { target: to }).catch((e) => toast(e.message)),
    drop: (type, parent, position) => action(type, parent, { position }).catch((e) => toast(e.message)),
  };
  if (page === "map") {
    graph ??= mountEditor(app.querySelector(".editor-deck"), s, ui, select, canvasActions);
    graph.sync(revision, keepWorld);
    syncPlace(s, ui.focus);
  }
  redraw = graph?.draw || (() => {});
  if (previous)
    Array.from(app.querySelectorAll(focusable))
      .find(({ dataset: b }) => b.action === previous.action && b.id === previous.id && b.orbitId === previous.orbitId)
      ?.focus({ preventScroll: true });
}
function persist(markDirty = true) {
  revision++;
  const editFolder = markDirty && folderState && folderId === society()?.id;
  if (editFolder) ui.dirty = true;
  try {
    if (!readError) data = store.write(data);
    if (editFolder && folderId) {
      const project = data.societies.find((p) => p.id === folderId);
      localStorage.setItem(draftKey(folderState), JSON.stringify({ revision: folderState.revision, society: project }));
    }
  } catch {
    toast("Browser storage is full or unavailable. Export your design to keep it.");
  }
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
function openNew(project) {
  const fillFolder = folderState?.source === "empty" && !folderId && !readFolderDraft(folderState);
  if (fillFolder) folderId = project.id;
  data.societies.push(project);
  data.active = project.id;
  reset(project);
  persist(fillFolder);
  navigate("map", chosenSkin(project) ? sceneHash(project) : "");
}
bindWelcome(app, ui, (name, type, skin) => openNew(blankProject(name, type, skin)));
const edit = createEditing({ society, ui, persist, toast });
async function action(name, id, options = {}) {
  const s = society(),
    n = s && entity(s, id);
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
      ui.inspectorOpen = false;
      ui.mobileInspector = false;
      render();
      break;
    case "simulation-settings":
      return editSimulation(s, persist);
    case "world-package":
      installWorldPackage(s, id);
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
      const create = (template) => {
        let name = template.name;
        for (let i = 2; data.societies.some((s) => s.name === name); i++) name = template.name + " " + i;
        openNew(projectFromTemplate(template, name));
      };
      if (!chooseWardPreset(preset, create)) create(preset);
      break;
    }
    case "group-palette":
    case "shelf":
      ui.shelf = name === "group-palette" || !ui.shelf;
      ui.presetParent = name === "group-palette" ? id : ui.focus;
      ui.assetTarget = options.assetTarget;
      render();
      if (ui.shelf && options.assetTarget) {
        const category = app.querySelector("#component-category");
        category.value = "Infrastructure";
        category.dispatchEvent(new Event("change", { bubbles: true }));
      }
      app.querySelector(ui.shelf ? "#component-search" : ".add-wrap button")?.focus({ preventScroll: true });
      break;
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
      data.active = id;
      reset(society());
      persist(false);
      navigate("map");
      break;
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
    case "remove-template":
      return libraryAction(name, id, { data, s, n, ui, persist, toast, render, navigate }, options);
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
        reset,
        persist,
        navigate,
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
    const firstVisit = firstFolderVisit(folder.key);
    if (restored.s && (firstVisit || !data.societies.some((p) => p.id === data.active))) data.active = folderId;
    if (ui.societyId !== data.active) reset(society());
    ui.dirty = restored.dirty && data.active === folderId;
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
