import { pageUrl, paletteUrl } from "./routes.js";
import { libraryView } from "./library-view.js";
import { welcome } from "./home.js";
import { isSummitReplay } from "./summit-replay.js";
import { componentPalette, bindPalette } from "./palette.js";
import { kindOfProject, projectKinds } from "./projects.js";
import { entity, tone } from "./model.js";
import { esc as e, icon, brand } from "./visuals.js";
import { btn, count, avatar, groupIcon } from "./elements.js";
import { bindPresetPanel } from "./preset-panel.js";
import { inspector, peopleDirectory } from "./panels.js";
import { absolute } from "./layout.js";

const navItems = [
  ["home", "home", "Home"],
  ["map", "nodes", "Project canvas"],
  ["people", "people", "People"],
  ["library", "library", "Library"],
];
const viewTab = (u, id, title, sym) => btn("view", title, sym, u.view === id ? "chosen" : "", id);

function projectMenu(data, s) {
  const choices = data.societies.map((v) =>
    btn("open-society", v.name, v.id === s.id ? "check" : projectKinds[kindOfProject(v)].icon, "", v.id),
  ).join("");
  return `<div class="project-menu popover"><h3>Projects</h3>${choices}<hr>${btn("start-project", "New project", "plus")}${btn("favourite", "Save as preset", "star", "", s.rootGroupId || s.id)}${btn("import", "Import design", "open")}${btn("edit-society", "Project settings", "settings", "", s.id)}<hr>${btn("delete-project", "Delete " + kindOfProject(s), "trash", "project-delete", s.id)}</div>`;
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
    <div class="rail-bottom">${btn("import", "Open design", "open", "rail-btn", "", true)}${s && u.page !== "home" ? btn("edit-society", "Project settings", "settings", "rail-btn", s.id, true) : ""}</div></aside>`;
}
export function workspace(data, s, u, scene) {
  const home = u.page === "home",
    library = u.page === "library",
    shelf = u.page === "map" && u.shelf;
  const inspect = !home && !library && u.inspectorOpen;
  return `<div class="shell ${inspect || shelf ? "inspect-open" : ""} ${!home && (u.mobileInspector || shelf) ? "show-mobile-inspector" : ""}">
    <header class="topbar"><a class="brand" href="${e(pageUrl("home"))}">${brand}<b>Noopolis</b></a><i class="header-divider"></i><div class="society-chooser">
      ${home || !s ? '<span class="workspace-name">Workspace</span>' : `<span class="crumb-root">Projects<span>/</span></span><button class="project-button" data-action="nav" aria-expanded="${u.navOpen}">${e(s.name)}${icon("down")}</button>${u.navOpen ? projectMenu(data, s) : ""}`}</div>
      <div class="header-actions"><span class="save-state"><i class="status-dot ${u.dirty ? "pending" : ""}"></i>${u.folder ? (u.dirty ? "Local draft" : "Folder connected") : "Local workspace"}</span>
      ${!home && isSummitReplay(s) ? btn("summit-replay", "Open replay", "globe", "button replay-open") : ""}${!home && u.folder ? btn("save-folder", "Save to folder", "open", "button subtle save-button") : ""}${home || !s ? "" : btn("export", "Export", "export", "button outline")}</div></header>
    ${rail(u, s)}<main class="work-area ${home ? "welcome-workbench" : ""}">${home ? welcome(data, u) : library ? libraryView(data, s, u) : u.page === "people" ? peopleDirectory(s, u) : mapPanel(s, u, scene)}</main>
    ${shelf ? componentPalette(data, s, u) : inspect ? inspector(s, data, u) : ""}</div>`;
}
function mapPanel(s, u, scene) {
  const f = entity(s, u.focus) || s;
  const one = u.view === "map";
  return `<section class="map-panel"><header class="map-title"><div><div class="title-line"><h1 class="canvas-heading">${u.focus !== s.id && one ? e(f.name) : projectKinds[kindOfProject(s)].name + " canvas"}</h1>${u.focus !== s.id && one ? btn("up", "Back to society", "undo", "", "", true) : ""}</div>
    <p>${count(s.people.length, "person", "people")} <i></i> ${count(s.teams.length, "group")} <i></i> ${count(s.relations.length, "relationship")}</p></div>
    <div class="view-picker" aria-label="Canvas view">${viewTab(u, "map", "Canvas", "nodes")}${viewTab(u, "3d", "3D", "cube")}</div></header>
    <div class="map-stage"><div class="stage-tools">${one ? btn("tool", "Select and move nodes", "pointer", u.tool === "select" ? "on" : "", "select", true) + btn("tool", "Pan canvas", "hand", u.tool === "pan" ? "on" : "", "pan", true) + "<i></i>" : ""}${btn("fit", "Fit view", "fit", "", "", true)}</div>
    <div class="add-wrap">${btn("shelf", "Add node", "plus", "button coral-action")}</div>
    ${one ? mapContent(s, u, scene) : '<canvas id="orbit" tabindex="0" aria-label="3D organization. Drag or use arrow keys to rotate."></canvas>'}
    <div class="stage-bottom"><div class="canvas-tools">${btn("zoom-out", "Zoom out", "minus", "", "", true)}<button data-action="fit" data-zoom title="Fit view">${Math.round(u.zoom * 100)}%</button>${btn("zoom-in", "Zoom in", "plus", "", "", true)}</div>
    <span class="gesture-hint">${one ? "Drag a port to connect" : "Drag to rotate"}<i></i>Scroll to zoom</span></div></div>${castStrip(s, u)}</section>`;
}
function castStrip(s, u) {
  return `<footer class="cast-strip"><div class="cast-caption">${icon("people")}<span>Cast</span><small>${s.people.length}</small></div><div class="cast-people">${s.people.map((p) => `<button class="cast-btn ${p.id === u.selected ? "picked" : ""}" data-action="select" data-id="${e(p.id)}" aria-label="Inspect ${e(p.name)}" title="${e(p.name)}">${avatar(s, p)}</button>`).join("")}${btn("new-person", "Add person", "plus", "add-cast", s.id, true)}</div><a class="view-all" href="${e(pageUrl("people"))}">View all ${icon("right")}</a></footer>`;
}
const pos = (b) => {
  return `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
};
function handles(box, name) {
  return box.ports
    .map(({ kind, side, offset }) => {
      const label = (kind === "out" ? "Connect from " : "Connect to ") + name + " (" + side + ")";
      return `<button class="port ${kind} flank-${side}" style="--pin-offset:${offset}px" data-port="${kind}" data-side="${side}" data-id="${e(box.id)}" aria-label="${e(label)}" title="${e(label)}"></button>`;
    })
    .join("");
}
function groupFrame(s, u, b, inner, position) {
  const t = b.node,
    name = t?.name || "Ungrouped",
    selected = u.selected === b.id;
  return `<article aria-label="${e(name)}" class="group-frame ${b.nested ? "container-frame" : ""} ${t?.color || "gold"} ${selected ? "chosen" : ""}" style="${pos(position)}" data-frame="${e(b.id)}"><div class="group-head" ${t ? 'data-drag="' + e(b.id) + '"' : ""}>
    <button class="group-title" ${t ? 'data-drag="' + e(b.id) + '"' : ""} data-action="select" data-id="${e(b.id)}"><i>${icon(t ? groupIcon(t) : "people")}</i><b>${e(name)}</b><small>${e(t?.groupType || (t ? "Team" : "People"))}</small></button>
    <div class="group-meta">${t && u.page === "map" ? btn("group-palette", "Add inside " + name, "plus", "group-add", b.id, true) : ""}${b.nested ? btn("focus", count(b.nested, "group"), "layers", "subgroup-link", b.id) : ""}${!b.summary && (b.tiles.length || !b.nested) ? `<span class="group-count" title="${count(b.tiles.length, "member")}">${icon("people")}${b.tiles.length}</span>` : ""}</div></div>
    ${b.summary && b.count ? `<button class="group-summary" data-action="focus" data-id="${e(b.id)}" aria-label="Open ${e(name)}"><span>${[b.summary.groups && count(b.summary.groups, "group"), count(b.summary.people, "person", "people")].filter(Boolean).join(" · ")}</span>Open group ${icon("right")}</button>` : ""}
    ${!b.count ? btn("new-person", "Add a member", "plus", "blank-group", b.id) : ""}${t ? handles(b, name) : ""}${inner}</article>`;
}
function actor(s, u, b) {
  const p = b.node,
    id = e(p.id),
    lead = b.group.node?.leadId === p.id;
  return `<div class="actor ${tone(s, p)} ${p.id === u.selected ? "chosen" : ""}" data-node="${id}" style="${pos(b)}">
    <button class="actor-select" data-drag="${id}" data-action="select" data-id="${id}" aria-label="Inspect ${e(p.name)}">
    <span class="actor-image">${avatar(s, p)}${lead ? '<i class="lead-marker" title="Group lead">◆</i>' : ""}</span><b>${e(p.name)}</b><small>${e(p.role || "Person")}</small></button>
    ${handles(b, p.name)}</div>`;
}
function sharedActor(s, b) {
  return `<button class="shared-node ${tone(s, b.node)}" style="${pos(b)}" data-shared="${e(b.group.id + "/" + b.id)}" data-action="select" data-id="${e(b.id)}">${avatar(s, b.node)}<span><b>${e(b.node.name)}</b><small>Shared member</small></span>${icon("relation")}</button>`;
}
function framesView(s, u, scene) {
  const html = new Map(),
    roots = [];
  // Build inside out so arbitrary group depth does not depend on the call stack.
  for (let i = scene.frames.length - 1; i >= 0; i--) {
    const frame = scene.frames[i];
    const visibleParent = frame.parent && scene.byId.has(frame.parent.id);
    const inner =
      frame.tiles.map((t) => (t.shared ? sharedActor(s, t) : actor(s, u, t))).join("") +
      frame.children.map((f) => html.get(f.id)).join("");
    const markup = groupFrame(s, u, frame, inner, visibleParent ? frame : { ...frame, ...absolute(frame) });
    html.set(frame.id, markup);
    if (!visibleParent) roots.push(markup);
  }
  return roots.reverse().join("");
}
function mapContent(s, u, scene) {
  return `<div class="viewport ${u.tool === "pan" ? "pan-mode" : ""}" tabindex="0" aria-label="Society node editor"><div class="world">
    ${framesView(s, u, scene)}
    <svg class="wires" aria-hidden="true" width="1" height="1"></svg><div class="wire-labels">${scene.edges
      .filter((v) => v.rel)
      .map(
        ({ rel }) =>
          `<button class="wire-label" data-action="edit-relation" data-id="${e(rel.id)}" aria-label="Edit ${e(rel.type)} relationship" title="${e(entity(s, rel.from).name)} → ${e(rel.type)} → ${e(entity(s, rel.to).name)}">${e(rel.type)}<span>›</span></button>`,
      )
      .join("")}</div></div></div>
    ${!scene.frames.length ? `<div class="empty-canvas"><i>${icon("nodes")}</i><h2>Empty canvas</h2>${btn("shelf", "Add your first node", "plus", "button outline")}</div>` : ""}`;
}

export function bindWorkspace(app, dialog, ui, { action, render, clear, toast }) {
  bindPresetPanel(app, ui);
  bindPalette(app, ui);
  let lastNodeClick;
  const run = (name, id) => action(name, id).catch((error) => toast(error.message));
  app.addEventListener("change", (event) => {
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
    run(b.dataset.action, b.dataset.id);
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
