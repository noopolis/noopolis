import { drawRobotAvatars } from "./robot-avatars.js";
import { pageUrl, paletteUrl } from "./routes.js";
import { editorLayout, viewPicker } from "./editor-view.js";
import { libraryView } from "./library-view.js";
import { welcome } from "./home.js";
import { isSummitReplay } from "./summit-replay.js";
import { componentPalette, bindPalette } from "./palette.js";
import { kindOfProject, projectKinds } from "./projects.js";
import { esc as e, icon, brand, drawIcons } from "./visuals.js";
import { btn } from "./elements.js";
import { bindPresetPanel } from "./preset-panel.js";
import { inspector, peopleDirectory } from "./panels.js";

const navItems = [
  ["home", "home", "Home"],
  ["map", "nodes", "Project canvas"],
  ["people", "agent", "Agents"],
  ["library", "library", "Library"],
];

function projectMenu(data, s) {
  const choices = data.societies.map((v) =>
    btn("open-society", v.name, v.id === s.id ? "check" : projectKinds[kindOfProject(v)].icon, "", v.id),
  ).join("");
  return `<div class="project-menu popover"><h3>Projects</h3>${choices}<hr>${btn("start-project", "New project", "plus")}${btn("favourite", "Save as preset", "star", "", s.rootGroupId || s.id)}${btn("import", "Import design", "open")}${btn("project-settings", "Project settings", "settings", "", s.id)}<hr>${btn("delete-project", "Delete " + kindOfProject(s), "trash", "project-delete", s.id)}</div>`;
}
function rail(u, s) {
  const items = navItems.map(([id, sym, label]) => {
    if (!s && (id === "map" || id === "people"))
      return `<button class="rail-btn icon-btn" disabled aria-label="${e(label)}" title="Open a project to use ${e(label)}">${icon(sym)}</button>`;
    if (id === "library" && u.page === "map")
      return btn("shelf", label, sym, "rail-btn" + (u.shelf ? " active" : ""), "", true);
    const current = u.page === id;
    return `<a href="${e(id === "library" && !current && u.page !== "home" ? paletteUrl() : pageUrl(id))}" class="rail-btn icon-btn ${current ? "active" : ""}" ${current ? 'aria-current="page"' : ""} aria-label="${e(label)}" title="${e(label)}">${icon(sym)}</a>`;
  });
  return `<aside class="rail"><nav aria-label="Workspace">${items.join("")}</nav>
    </aside>`;
}
function projectAction(action, label, sym, cls = "") {
  return `<button type="button" class="button project-action ${cls}" data-action="${action}" aria-label="${label}" title="${label}">${icon(sym)}<span>${label}</span></button>`;
}
export function workspaceHeader(data, s, u) {
  const editing = s && u.page !== "home";
  return `<a class="brand" href="${e(pageUrl("home"))}" aria-label="Noopolis home">${brand}<b>Noopolis</b></a>
    ${editing ? `<span class="project-nameplate" title="${e(s.name)}">${e(s.name)}</span>` : ""}
    ${u.page === "map" ? viewPicker(u.view) : ""}
    ${editing ? `<div class="header-actions"><div class="society-chooser"><button class="button project-action project-button" data-action="nav" aria-label="Open" title="Open project" aria-expanded="${!!u.navOpen}">${icon("open")}<span>Open</span></button>${u.navOpen ? projectMenu(data, s) : ""}</div>
      ${projectAction("project-settings", "Settings", "settings")}${isSummitReplay(s) ? projectAction("summit-replay", "Open replay", "globe", "replay-open") : ""}${u.folder ? projectAction("save-folder", "Save to folder", "open", u.dirty ? "save-button pending" : "save-button") : ""}${projectAction("export", "Export", "export", "outline")}</div>` : ""}`;
}
export function workspaceAside(data, s, u) {
  if (u.page === "map" && u.shelf) return componentPalette(data, s, u);
  if (s && u.page !== "home" && u.inspectorOpen) return inspector(s, data, u);
  return "";
}
export function workspace(data, s, u) {
  const home = u.page === "home";
  const aside = workspaceAside(data, s, u);
  return `<div class="shell ${aside ? "inspect-open" : ""} ${!home && (u.mobileInspector || u.shelf) ? "show-mobile-inspector" : ""}" data-page="${u.page}">
    <header class="topbar">${workspaceHeader(data, s, u)}</header>${rail(u, s)}
    <main class="work-area ${home ? "welcome-workbench" : ""}">${home ? welcome(data, u) : u.page === "library" ? libraryView(data, s, u) : u.page === "people" ? peopleDirectory(s, u) : editorLayout()}</main>${aside}</div>`;
}

export function updateWorkspaceChrome(app, data, s, u) {
  const shell = app.querySelector(".shell"), header = shell.querySelector(".topbar");
  header.innerHTML = workspaceHeader(data, s, u);
  drawIcons(header);
  shell.querySelector(".rail [data-action=shelf]")?.classList.toggle("active", !!u.shelf);
  shell.querySelector(".inspector")?.remove();
  const aside = workspaceAside(data, s, u);
  shell.classList.toggle("inspect-open", !!aside);
  shell.classList.toggle("show-mobile-inspector", !!(u.mobileInspector || u.shelf));
  if (aside) {
    shell.insertAdjacentHTML("beforeend", aside);
    const panel = shell.lastElementChild;
    drawIcons(panel);
    drawRobotAvatars(panel);
  }
}

export function bindWorkspace(app, dialog, ui, { action, render, clear, toast }) {
  bindPresetPanel(app, ui);
  bindPalette(app, ui);
  let lastNodeClick;
  const run = (name, id, pane) => action(name, id, { pane }).catch((error) => toast(error.message));
  app.addEventListener("change", (event) => {
    if (event.target.name === "toolContext") run("tool-context", event.target.value);
    const input = event.target.closest("[data-access]");
    if (input)
      action("access", input.dataset.access, { key: input.value, enabled: input.checked }).catch((err) =>
        toast(err.message),
      );
  });
  app.addEventListener("click", (event) => {
    const b = event.target.closest("button[data-action]");
    if (!b) {
      if (ui.navOpen) {
        ui.navOpen = false;
        render();
      }
      return;
    }
    if (b.matches(".viewport [data-action=select]") && event.detail > 0) {
      const now = performance.now();
      if (lastNodeClick?.id === b.dataset.id && now - lastNodeClick.at < 400) {
        lastNodeClick = null;
        run("configure-node", b.dataset.id);
        return;
      }
      lastNodeClick = { id: b.dataset.id, at: now };
    } else lastNodeClick = null;
    run(b.dataset.action, b.dataset.id, b.closest("[data-pane]")?.dataset.pane);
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
    if (dialog.open || event.ctrlKey || event.altKey || event.metaKey) return;
    const typing = event.target.matches("input,textarea,select,[contenteditable=true]");
    if (ui.page === "map" && !typing && !event.repeat) {
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        if (ui.shelf) app.querySelector("#component-search")?.focus();
        else run("shelf");
      } else if (
        event.key === "Enter" &&
        (event.target.matches(".viewport") || event.target.closest(".viewport [data-action=select]"))
      ) {
        event.preventDefault();
        run("configure-node", event.target.closest("[data-id]")?.dataset.id || ui.selected);
      }
    }
    if (event.key === "Escape" && ui.page === "home" && ui.start !== "welcome") {
      event.preventDefault();
      return run("starter", "welcome");
    }
    if (event.key === "Escape") clear();
    if (event.key === "Escape" && (ui.navOpen || ui.mobileInspector || ui.shelf)) {
      const wasOpen = ui.shelf;
      ui.mobileInspector = false;
      ui.shelf = false;
      ui.navOpen = false;
      render();
      if (wasOpen) app.querySelector(".add-wrap button")?.focus({ preventScroll: true });
    }
  });
}
