import { libraryAction } from "./library.js";
import { createEditing } from "./editing.js";
import { demo, prepareExample, uid, readWorkspace, STORAGE, entity, kind, emptySociety } from "./model.js";
import { workspace, bindWorkspace, syncPresetLink } from "./views.js";
import { buildScene } from "./layout.js";
import { mountCanvas } from "./canvas.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { drawIcons } from "./visuals.js";
import { orbit } from "./orbit.js";
import { modal, confirmChange } from "./forms.js";
import { download, pickFile, openDesign, readMemory, folderRead, folderWrite, readFolderDraft, draftKey } from "./io.js";

let data,
  readError = "";
try {
  data = readWorkspace();
} catch (error) {
  readError = "Saved workspace could not be opened. Export a design to keep this session.";
  data = { version: 1, active: "common-ground", societies: [demo()], favourites: [] };
}
const society = () => data.societies.find((s) => s.id === data.active) || data.societies[0];
const ui = {
  page: "map",
  view: "map",
  tab: "about",
  focus: "",
  selected: "",
  query: "",
  zoom: 1,
  yaw: -0.56,
  tilt: 0.28,
  menu: false,
  navOpen: false,
  memories: new Map(),
  folder: null,
  societyId: "",
  dirty: false,
  autoFit: true,
  camera: { x: 0, y: 0 },
  tool: "select",
  inspectorOpen: true,
  mobileInspector: false,
  pendingPort: null,
};
let redraw = () => {},
  graph,
  observer,
  frame,
  toastTimer,
  folderId = "",
  folderState = null;
const app = document.querySelector("#app"),
  dialog = document.querySelector("#dialog");
function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4400);
}
function reset(s, page = "map") {
  prepareExample(s);
  Object.assign(ui, {
    societyId: s.id,
    focus: s.id,
    selected: s.people[0]?.id || s.teams[0]?.id || s.id,
    tab: "about",
    page,
    menu: false,
    query: "",
    navOpen: false,
    autoFit: true,
    presetParent: null,
    reveal: null,
    zoom: 1,
    view: "map",
    inspectorOpen: true,
    mobileInspector: false,
    pendingPort: null,
    camera: { x: 0, y: 0 },
  });
}
function render() {
  const s = society();
  syncPresetLink(ui.page === "library");
  ui.folder = folderId === s.id ? folderState : null;
  ui.societyId = s.id;
  if (!entity(s, ui.focus) || kind(s, entity(s, ui.focus)) === "person") ui.focus = s.id;
  if (!entity(s, ui.selected)) ui.selected = ui.focus;
  if (["memory", "routine"].includes(ui.tab) && kind(s, entity(s, ui.selected)) !== "person") ui.tab = "about";
  const focused = document.activeElement?.closest("button[data-action]"),
    previous = focused && [focused.dataset.action, focused.dataset.id];
  const scrollTop = app.querySelector(".inspect-scroll")?.scrollTop || 0;
  const prior = app.querySelector("#inspector")?.dataset;
  observer?.disconnect();
  cancelAnimationFrame(frame);
  const scene = ui.page !== "people" && ui.view === "map" ? buildScene(s, ui.focus) : null;
  app.innerHTML = workspace(data, s, ui, scene);
  const sheet = app.querySelector("#inspector");
  if (sheet) {
    sheet.dataset.entity = ui.selected;
    sheet.dataset.tab = ui.tab;
    if (ui.selected === prior?.entity && ui.tab === prior?.tab) sheet.querySelector(".inspect-scroll").scrollTop = scrollTop;
  }
  drawIcons(app);
  drawRobotAvatars(app);
  const c = app.querySelector("#orbit"),
    view = app.querySelector(".viewport");
  graph = view
    ? mountCanvas(view, s, scene, ui, {
        persist,
        toast,
        dropPreset: (id, parent, point) =>
          action("use-template", id, { drop: true, parent, point }).catch((e) => toast(e.message)),
        connect: (from, to) => action("new-relation", from, { target: to }).catch((e) => toast(e.message)),
        drop: (type, parent, position) => action(type, parent, { position }).catch((e) => toast(e.message)),
      })
    : null;
  redraw = c ? orbit(c, s, ui, (id) => select(id, true), changeZoom) : graph?.draw || (() => {});
  const panel = app.querySelector(".map-stage");
  if (panel) {
    let width = panel.clientWidth,
      height = panel.clientHeight;
    observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (graph && (width !== panel.clientWidth || height !== panel.clientHeight)) graph.fit(true);
        else redraw();
        width = panel.clientWidth;
        height = panel.clientHeight;
      });
    });
    observer.observe(panel);
  }
  if (previous)
    Array.from(app.querySelectorAll("button[data-action]"))
      .find((b) => b.dataset.action === previous[0] && b.dataset.id === previous[1])
      ?.focus({ preventScroll: true });
  redraw();
}
function persist(markDirty = true) {
  if (markDirty && folderId === society().id) ui.dirty = true;
  try {
    if (!readError) localStorage.setItem(STORAGE, JSON.stringify(data));
    if (markDirty && ui.folder && folderId === society().id) {
      localStorage.setItem(draftKey(ui.folder), JSON.stringify({ revision: ui.folder.revision, society: society() }));
    }
  } catch {
    toast("Browser storage is full or unavailable. Export your design to keep it.");
  }
  render();
}
function select(id, reveal = false) {
  if (!entity(society(), id)) return;
  if (ui.page === "library") ui.page = "map";
  ui.selected = id;
  ui.tab = "about";
  ui.menu = false;
  ui.inspectorOpen = true;
  ui.mobileInspector = reveal;
  ui.pendingPort = null;
  render();
}
function changeZoom(step) {
  if (graph) {
    graph.zoom(step);
    return;
  }
  ui.zoom = Math.max(0.35, Math.min(2.5, Math.round((ui.zoom + step) * 100) / 100));
  const badge = app.querySelector("[data-zoom]");
  if (badge) badge.textContent = Math.round(ui.zoom * 100) + "%";
  redraw();
}
const edit = createEditing({ society, ui, getData: () => data, reset, render, persist, toast });
async function action(name, id, options = {}) {
  const s = society(),
    n = entity(s, id);
  if (/^(new|edit)-/.test(name)) {
    if (ui.page === "library") ui.page = "map";
    ui.connectTarget = options.target;
    ui.dropPosition = options.position;
    ui.pendingPort = null;
    ui.navOpen = false;
    ui.menu = false;
    render();
    edit(name, id);
    return;
  }
  switch (name) {
    case "tool":
      ui.tool = id;
      ui.pendingPort = null;
      render();
      break;
    case "close-inspector":
      ui.inspectorOpen = false;
      ui.mobileInspector = false;
      ui.autoFit = true;
      render();
      break;
    case "nav":
      ui.menu = false;
      ui.navOpen = !ui.navOpen;
      render();
      break;
    case "page":
      ui.page = id;
      ui.mobileInspector = false;
      ui.pendingPort = null;
      ui.presetParent = null;
      if (id === "library" && ui.view !== "map") {
        ui.view = "map";
        ui.autoFit = true;
      }
      ui.menu = false;
      ui.navOpen = false;
      ui.query = "";
      render();
      if (id === "library") app.querySelector(".preset-filters .chosen")?.focus({ preventScroll: true });
      break;
    case "society":
      data.active = id;
      reset(society());
      persist(false);
      break;
    case "add":
      ui.navOpen = false;
      ui.menu = !ui.menu;
      render();
      break;
    case "select":
      select(id, true);
      break;
    case "focus":
      ui.page = "map";
      ui.view = "map";
      ui.focus = id;
      ui.zoom = 1;
      ui.autoFit = true;
      select(id);
      break;
    case "up": {
      const f = entity(s, ui.focus);
      ui.focus = f?.parentId || s.id;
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
      if (id === "3d" && ui.page === "library") ui.page = "map";
      ui.pendingPort = null;
      ui.view = id;
      ui.zoom = 1;
      ui.autoFit = true;
      render();
      break;
    case "zoom-in":
      changeZoom(0.15);
      break;
    case "zoom-out":
      changeZoom(-0.15);
      break;
    case "fit": {
      if (graph) graph.fit();
      else {
        ui.yaw = -0.56;
        ui.tilt = 0.28;
        ui.zoom = 1;
        changeZoom(0);
      }
      break;
    }
    case "preset-tab":
    case "favourite":
    case "use-template":
    case "remove-template":
      return libraryAction(name, id, { data, s, n, ui, persist, toast, render }, options);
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
        toast("Design opened.");
      };
      if (existing)
        confirmChange(
          "Replace this society?",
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
      render();
      break;
    }
    case "save-folder": {
      const save = async () => {
        const result = await folderWrite(ui.folder, s);
        folderState = result;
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
bindWorkspace(app, dialog, ui, { action, render, clear: () => graph?.clear(), toast });
window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE || dialog.open) return;
  try {
    const current = data.active;
    data = readWorkspace();
    if (data.societies.some((x) => x.id === current)) data.active = current;
    render();
  } catch {}
});
reset(society(), location.hash === "#presets" ? "library" : "map");
render();
document.fonts.ready.then(() => redraw());
if (readError) toast(readError);
folderRead()
  .then((folder) => {
    if (!folder) return;
    folderState = folder;
    let s = folder.society || { ...emptySociety(folder.name || "New society"), id: "folder-" + folder.key };
    const draft = readFolderDraft(folder);
    if (draft && draft.revision === folder.revision) {
      s = draft.society;
      ui.dirty = true;
    } else if (draft) {
      const recovered = { ...draft.society, id: uid("recovered"), name: draft.society.name + " (recovered)" };
      data.societies.push(recovered);
      toast("A local draft was recovered as a separate society.");
      localStorage.removeItem(draftKey(folder));
    }
    folderId = s.id;
    const local = data.societies.findIndex((x) => x.id === s.id);
    if (local < 0) data.societies.push(s);
    else data.societies[local] = s;
    data.active = s.id;
    reset(s, location.hash === "#presets" ? "library" : "map");
    persist(false);
  })
  .catch((error) => toast(error.message));
