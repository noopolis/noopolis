import { pageUrl } from "./routes.js";
import { libraryView } from "./library-view.js";
import { home } from "./home.js";
import { entity, tone } from "./model.js";
import { esc as e, icon, brand } from "./visuals.js";
import { btn, count, avatar, groupIcon } from "./elements.js";
import { bindPresetPanel } from "./preset-panel.js";
import { inspector, peopleDirectory } from "./panels.js";
import { absolute } from "./layout.js";

const navItems = [
  ["home", "home", "Home"],
  ["map", "nodes", "Society canvas"],
  ["people", "people", "People"],
  ["library", "library", "Library"],
];
const viewTab = (u, id, title, sym) => btn("view", title, sym, u.view === id ? "chosen" : "", id);
function projectMenu(data, s) {
  return `<div class="project-menu popover"><h3>Societies</h3>${data.societies.map((v) => btn("society", v.name, v.id === s.id ? "check" : "globe", "", v.id)).join("")}<hr>${btn("new-society", "New society", "plus")}${btn("favourite", "Save society as preset", "star", "", s.id)}${btn("import", "Open design", "open")}${btn("edit-society", "Society settings", "settings", "", s.id)}</div>`;
}
function palette() {
  const items = [
    ["new-person", "person", "Person", "Profile, story and goals"],
    ["new-team", "layers", "Group", "Team, household or circle"],
    ["new-relation", "relation", "Relationship", "A directed tie between two nodes"],
  ];
  return `<div class="node-palette popover"><div class="palette-head"><h3>Add to canvas</h3>${btn("add", "Close add menu", "x", "", "", true)}</div>${items.map(([a, sym, label, hint]) => `<button data-action="${a}" ${a !== "new-relation" ? 'draggable="true" data-new="' + a + '"' : ""}><i class="palette-symbol">${icon(sym)}</i><span><b>${label}</b><small>${hint}</small></span>${icon("plus")}</button>`).join("")}</div>`;
}
function rail(u, s) {
  return `<aside class="rail"><nav aria-label="Workspace">${navItems.map(([id, sym, label]) => `<a href="${e(pageUrl(id))}" class="rail-btn icon-btn ${u.page === id ? "active" : ""}" ${u.page === id ? 'aria-current="page"' : ""} aria-label="${e(label)}" title="${e(label)}">${icon(sym)}</a>`).join("")}</nav>
    <div class="rail-bottom">${btn("import", "Open design", "open", "rail-btn", "", true)}${btn("edit-society", "Society settings", "settings", "rail-btn", s.id, true)}</div></aside>`;
}
export function workspace(data, s, u, scene) {
  if (u.page === "home") return home(data, s);
  const library = u.page === "library";
  const shelf = u.page === "map" && u.shelf;
  return `<div class="shell ${!library && (u.inspectorOpen || shelf) ? "inspect-open" : ""} ${!library && (u.mobileInspector || shelf) ? "show-mobile-inspector" : ""}">
    <header class="topbar"><a class="brand" href="${e(pageUrl("home"))}">${brand}<b>Noopolis</b></a><i class="header-divider"></i><div class="society-chooser">
      <span class="crumb-root">Societies<span>/</span></span><button class="project-button" data-action="nav" aria-expanded="${u.navOpen}">${e(s.name)}${icon("down")}</button>${u.navOpen ? projectMenu(data, s) : ""}</div>
      <div class="header-actions"><span class="save-state"><i class="status-dot ${u.dirty ? "pending" : ""}"></i>${u.folder ? (u.dirty ? "Local draft" : "Folder connected") : "Local workspace"}</span>
      ${u.folder ? btn("save-folder", "Save to folder", "open", "button subtle save-button") : ""}${btn("export", "Export", "export", "button outline")}</div></header>
    ${rail(u, s)}<main class="work-area">${library ? libraryView(data, s, u) : u.page === "people" ? peopleDirectory(s, u) : mapPanel(s, u, scene)}</main>
    ${shelf ? libraryView(data, s, u, true) : !library && u.inspectorOpen ? inspector(s, data, u) : ""}</div>`;
}
function mapPanel(s, u, scene) {
  const f = entity(s, u.focus) || s;
  const one = u.view === "map";
  return `<section class="map-panel"><header class="map-title"><div><div class="title-line"><h1>${u.focus !== s.id && one ? e(f.name) : "Society canvas"}</h1>${u.focus !== s.id && one ? btn("up", "Back to society", "undo", "", "", true) : ""}</div>
    <p>${count(s.people.length, "person", "people")} <i></i> ${count(s.teams.length, "group")} <i></i> ${count(s.relations.length, "relationship")}</p></div>
    <div class="view-picker" aria-label="Canvas view">${viewTab(u, "map", "Canvas", "nodes")}${viewTab(u, "3d", "3D", "cube")}</div></header>
    <div class="map-stage"><div class="stage-tools">${one ? btn("tool", "Select and move nodes", "pointer", u.tool === "select" ? "on" : "", "select", true) + btn("tool", "Pan canvas", "hand", u.tool === "pan" ? "on" : "", "pan", true) + "<i></i>" : ""}${btn("fit", "Fit view", "fit", "", "", true)}</div>
    <div class="add-wrap"><div class="add-controls">${btn("shelf", "Library", "library", "button preset-toggle " + (u.shelf ? "active" : ""))}${btn("add", "Add node", "plus", "button coral-action")}</div>${u.menu ? palette() : ""}</div>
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
    <div class="group-meta">${b.nested ? btn("focus", count(b.nested, "group"), "layers", "subgroup-link", b.id) : ""}${b.tiles.length || !b.nested ? `<span class="group-count" title="${count(b.tiles.length, "member")}">${icon("people")}${b.tiles.length}</span>` : ""}</div></div>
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
    ${!scene.frames.length ? `<div class="empty-canvas"><i>${icon("nodes")}</i><h2>Build your society</h2><p>Start with a person or a group.</p>${btn("new-person", "Create a person", "plus", "button outline", s.id)}</div>` : ""}`;
}

export function bindWorkspace(app, dialog, ui, { action, render, clear, toast }) {
  bindPresetPanel(app, ui);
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
      if (ui.menu || ui.navOpen) {
        ui.menu = false;
        ui.navOpen = false;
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
    if (dialog.open) return;
    if (event.key === "Escape") clear();
    if (event.key === "Escape" && (ui.menu || ui.navOpen || ui.mobileInspector || ui.shelf)) {
      ui.mobileInspector = false;
      ui.shelf = false;
      ui.menu = false;
      ui.navOpen = false;
      render();
    }
  });
}
