import { createEditing } from "./editing.js";
import { demo, uid, readWorkspace, STORAGE, entity, kind, emptySociety, teamSnapshot, useSnapshot } from "./model.js";
import { workspace, drawWires } from "./views.js";
import { drawIcons } from "./visuals.js";
import { orbit } from "./orbit.js";
import { modal, templateForm, confirmChange } from "./forms.js";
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
};
let redraw = () => {},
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
function reset(s) {
  Object.assign(ui, {
    societyId: s.id,
    focus: s.id,
    selected: s.teams[0]?.id || s.people[0]?.id || s.id,
    tab: "about",
    page: "map",
    menu: false,
    query: "",
    navOpen: false,
    autoFit: true,
    zoom: 1,
  });
}
function render() {
  const s = society();
  ui.folder = folderId === s.id ? folderState : null;
  ui.societyId = s.id;
  if (!entity(s, ui.focus) || kind(s, entity(s, ui.focus)) === "person") ui.focus = s.id;
  if (!entity(s, ui.selected)) ui.selected = ui.focus;
  if (ui.tab === "memory" && kind(s, entity(s, ui.selected)) !== "person") ui.tab = "about";
  const focused = document.activeElement?.closest("button[data-action]"),
    previous = focused && [focused.dataset.action, focused.dataset.id];
  const scroll = app.querySelector(".map-scroll"),
    scrollPos = scroll ? [scroll.scrollLeft, scroll.scrollTop] : null;
  observer?.disconnect();
  cancelAnimationFrame(frame);
  app.innerHTML = workspace(data, s, ui);
  drawIcons(app);
  const c = app.querySelector("#orbit");
  redraw = c ? orbit(c, s, ui, (id) => select(id, true), changeZoom) : () => drawWires(s);
  const panel = app.querySelector(".map-stage");
  if (panel) {
    observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(redraw);
    });
    observer.observe(panel);
  }
  if (scrollPos) app.querySelector(".map-scroll")?.scrollTo(...scrollPos);
  if (previous)
    Array.from(app.querySelectorAll("button[data-action]"))
      .find((b) => b.dataset.action === previous[0] && b.dataset.id === previous[1])
      ?.focus({ preventScroll: true });
  const tree = app.querySelector(".tree"),
    sc = app.querySelector(".map-scroll");
  if (ui.autoFit && tree && sc && matchMedia("(max-width:760px)").matches) {
    ui.autoFit = false;
    ui.zoom = Math.min(1, Math.max(0.7, (sc.clientWidth - 3) / tree.offsetWidth));
    changeZoom(0);
  } else redraw();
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
  ui.selected = id;
  ui.tab = "about";
  ui.menu = false;
  render();
  if (reveal && matchMedia("(max-width:760px)").matches)
    app.querySelector("#inspector").scrollIntoView({ behavior: "smooth", block: "start" });
}
function changeZoom(step) {
  ui.zoom = Math.max(0.45, Math.min(2.5, Math.round((ui.zoom + step) * 100) / 100));
  const badge = app.querySelector("[data-zoom]");
  if (badge) badge.textContent = Math.round(ui.zoom * 100) + "%";
  const tree = app.querySelector(".tree");
  if (tree) tree.style.setProperty("--zoom", ui.zoom);
  redraw();
}
const edit = createEditing({ society, ui, getData: () => data, reset, render, persist, toast });
async function action(name, id) {
  const s = society(),
    n = entity(s, id);
  if (/^(new|edit)-/.test(name)) {
    ui.menu = false;
    render();
    edit(name, id);
    return;
  }
  switch (name) {
    case "nav":
      ui.navOpen = !ui.navOpen;
      render();
      break;
    case "page":
      ui.page = id;
      ui.menu = false;
      ui.navOpen = false;
      ui.query = "";
      render();
      break;
    case "society":
      data.active = id;
      reset(society());
      persist(false);
      break;
    case "add":
      ui.menu = !ui.menu;
      render();
      break;
    case "select":
      select(id, true);
      break;
    case "focus":
      ui.focus = id;
      ui.zoom = 1;
      ui.autoFit = true;
      select(id);
      break;
    case "up": {
      const f = entity(s, ui.focus);
      ui.focus = f?.parentId || s.id;
      ui.zoom = 1;
      select(ui.focus);
      break;
    }
    case "tab":
      ui.tab = id;
      render();
      break;
    case "view":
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
      ui.yaw = -0.56;
      ui.tilt = 0.28;
      ui.zoom = 1;
      changeZoom(0);
      const tree = app.querySelector(".tree"),
        sc = app.querySelector(".map-scroll");
      if (tree && sc) {
        ui.zoom = Math.min(1, (sc.clientWidth - 3) / tree.offsetWidth, (sc.clientHeight - 2) / tree.offsetHeight);
        changeZoom(0);
        sc.scrollTo(0, 0);
      }
      break;
    }
    case "favourite": {
      const existing = data.favourites.find((f) => f.source === s.id + "/" + id);
      if (existing)
        modal(
          "Saved team",
          "<p>Replace the saved copy with this team’s current members and dynamics.</p>",
          "Update favourite",
          () => {
            Object.assign(existing, teamSnapshot(s, n), { id: existing.id });
            persist(false);
            toast("Favourite updated.");
          },
          () => {
            data.favourites = data.favourites.filter((f) => f !== existing);
            dialog.close();
            persist(false);
            toast("Favourite removed.");
          },
        );
      else {
        data.favourites.push(teamSnapshot(s, n));
        persist(false);
        toast(n.name + " saved to the team library.");
      }
      break;
    }
    case "use-template": {
      const f = data.favourites.find((v) => v.id === id);
      templateForm(s, f, null, (parent) => {
        const root = useSnapshot(s, f, parent);
        ui.page = "map";
        ui.view = "map";
        ui.selected = root;
        ui.focus = parent || s.id;
        ui.tab = "about";
        persist();
      });
      break;
    }
    case "remove-template":
      confirmChange(
        "Remove favourite?",
        "Teams already added to societies keep their members and settings.",
        "Remove favourite",
        () => {
          data.favourites = data.favourites.filter((f) => f.id !== id);
          persist(false);
        },
      );
      break;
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
app.addEventListener("click", (event) => {
  const b = event.target.closest("button[data-action]");
  if (!b) {
    if (ui.menu) {
      ui.menu = false;
      render();
    }
    return;
  }
  action(b.dataset.action, b.dataset.id).catch((error) => toast(error.message));
});
app.addEventListener("input", (event) => {
  if (event.target.id === "people-query") {
    ui.query = event.target.value;
    const pos = event.target.selectionStart;
    render();
    const field = app.querySelector("#people-query");
    field.focus();
    field.setSelectionRange(pos, pos);
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (ui.menu || ui.navOpen)) {
    ui.menu = false;
    ui.navOpen = false;
    render();
  }
});
window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE || dialog.open) return;
  try {
    const current = data.active;
    data = readWorkspace();
    if (data.societies.some((x) => x.id === current)) data.active = current;
    render();
  } catch {}
});
reset(society());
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
    reset(s);
    persist(false);
  })
  .catch((error) => toast(error.message));
