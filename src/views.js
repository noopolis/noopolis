import { children, entity, kind, tone } from "./model.js";
import { esc as e, icon, emblem, brand } from "./visuals.js";
import { btn, count, kicker, avatar } from "./elements.js";
import { inspector, catalogue } from "./panels.js";

export function workspace(data, s, u) {
  const tabs = [
    ["map", "map", "Society map"],
    ["people", "people", "People"],
    ["library", "library", "Team library"],
  ];
  return `<div class="shell ${u.navOpen ? "nav-open" : ""}">
    <aside class="rail"><div class="wordmark">${brand}<span>Noopolis</span></div>
    <div class="rail-section">Workspace</div><nav aria-label="Workspace">${tabs.map(([page, sym, name]) => btn("page", name, sym, "nav-item " + (u.page === page ? "active" : ""), page)).join("")}</nav>
    <div class="rail-section spaced"><span>Societies</span>${btn("new-society", "New society", "plus", "", "", true)}</div>
    <nav aria-label="Societies">${data.societies.map((v) => `<button class="soc-link ${v.id === s.id ? "current" : ""}" data-action="society" data-id="${e(v.id)}"><i></i><span>${e(v.name)}</span></button>`).join("")}</nav>
    <div class="rail-foot">${icon("desk")}<div><b>${u.folder ? "Folder workspace" : "Local workspace"}</b><small>${u.folder ? (u.dirty ? "Unsaved folder edits" : "Folder connected") : "On this device"}</small></div></div></aside>
    <main><header class="topbar"><div class="crumb">${btn("nav", "Open navigation", "menu", "mobile-only", "", true)}${icon("layers")}<span>Workspace</span>${icon("right")}<strong>Society builder</strong></div>
    <div class="top-actions">${u.folder ? btn("save-folder", "Save to folder", "open", "quiet") : btn("import", "Open design", "open", "quiet")}${btn("export", "Export Spawnfile", "export", "button ink")}</div></header>
    <div class="heading"><div>${kicker("Society builder")}<h1>${e(s.name)} ${btn("edit-society", "Edit society", "edit", "name-edit", "", true)}</h1><p>${e(s.description || "Organization workspace")}</p></div>
    <div class="create-wrap">${btn("add", "Add to society", "plus", "button lime")}${u.menu ? `<div class="menu">${btn("new-team", "Team", "team")}${btn("new-person", "Person", "person")}${btn("new-relation", "Relationship", "relation")}</div>` : ""}</div></div>
    <div class="work-area">${u.page === "map" ? mapPanel(s, u) : catalogue(s, data, u)}${inspector(s, data, u)}</div></main></div>`;
}
function mapPanel(s, u) {
  const focus = entity(s, u.focus) || s;
  return `<section class="map-panel panel"><div class="panel-head"><h2>${icon("map")}Organization map</h2>
    <div class="segments" aria-label="Map view">${btn("view", "Map", "map", u.view === "map" ? "chosen" : "", "map")}${btn("view", "3D", "cube", u.view === "3d" ? "chosen" : "", "3d")}</div></div>
  <div class="map-stage ${u.view === "3d" ? "orbit-stage" : ""}">
  <div class="canvas-breadcrumb">${u.view === "3d" ? icon("cube") : icon("layers")}${focus.id !== s.id && u.view === "map" ? btn("up", s.name, "", "text-link") + icon("right") + e(focus.name) : "Society overview"}</div>
  ${u.view === "3d" ? '<canvas id="orbit" aria-label="Rotatable 3D organization map. Arrow keys rotate, plus and minus zoom. Browse individual profiles in People." tabindex="0"></canvas><div class="orbit-help">Drag to rotate · Scroll to zoom</div>' : mapTree(s, focus, u)}
  <div class="canvas-tools">${btn("zoom-out", "Zoom out", "minus", "", "", true)}<span data-zoom>${Math.round(u.zoom * 100)}%</span>${btn("zoom-in", "Zoom in", "plus", "", "", true)}<i></i>${btn("fit", "Fit view", "fit", "", "", true)}</div>
  </div><footer class="map-footer"><span><i class="solid-line"></i>Membership</span><span><i class="dash-line"></i>Relationship</span><span class="counts">${count(s.teams.length, "team")} · ${count(s.people.length, "person", "people")}</span></footer></section>`;
}
function mapTree(s, focus, u) {
  const members = children(s, focus.id);
  return `<div class="map-scroll"><div class="tree" style="--nodes:${Math.max(members.length, 1)};--zoom:${u.zoom}">
    <canvas id="wires" aria-hidden="true"></canvas>
    <button class="root-node" data-node="${e(focus.id)}" data-action="select" data-id="${e(focus.id)}">
      <span class="root-symbol">${brand}</span><span><small>${focus.id === s.id ? "Society" : "Team"}</small><b>${e(focus.name)}</b></span></button>
    <div class="children">${members.map((n) => nodeCard(s, n, u)).join("")}</div>
    ${members.length ? "" : `<div class="empty-map">${btn("new-team", "Add a team", "team", "button soft")}${btn("new-person", "Add a person", "person", "button soft")}</div>`}
    </div></div>`;
}
function nodeCard(s, n, u) {
  const type = kind(s, n),
    color = tone(s, n),
    isTeam = type === "team";
  const members = isTeam ? children(s, n.id) : [];
  return `<article class="node ${color} ${u.selected === n.id ? "selected" : ""}" data-node="${e(n.id)}">
    <button class="node-select" data-action="select" data-id="${e(n.id)}" aria-label="Inspect ${e(n.name)}">
    ${isTeam ? emblem(color) : `<span class="person-art">${avatar(s, n)}</span>`}
    <span class="node-body"><small>${isTeam ? "Team" : "Person"}</small><b>${e(n.name)}</b>
    <span class="node-detail">${isTeam ? icon("people") + e(count(members.length, "member")) : e(n.role || "Agent")}</span></span></button>
    ${isTeam ? btn("focus", "Open " + n.name, "right", "node-open", n.id, true) : ""}</article>`;
}
export function drawWires(s) {
  const c = document.querySelector("#wires");
  if (!c) return;
  const t = c.parentElement,
    cells = [...t.querySelectorAll(".node")],
    root = t.querySelector(".root-node");
  if (!root || !cells.length) return;
  const w = t.offsetWidth,
    h = t.offsetHeight,
    dpr = Math.min(devicePixelRatio || 1, 2);
  c.width = w * dpr;
  c.height = h * dpr;
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  const pos = (el) => {
    const a = el.getBoundingClientRect(),
      b = t.getBoundingClientRect(),
      z = b.width / w || 1;
    return { x: (a.x - b.x + a.width / 2) / z, y: (a.y - b.y) / z, h: a.height / z };
  };
  const a = pos(root),
    points = cells.map(pos);
  const from = a.y + a.h,
    mid = (from + points[0].y) / 2;
  g.lineWidth = 1.35;
  g.strokeStyle = "#7d8c80";
  g.beginPath();
  g.moveTo(a.x, from);
  g.lineTo(a.x, mid);
  for (const p of points) {
    g.moveTo(a.x, mid);
    g.lineTo(p.x, mid);
    g.lineTo(p.x, p.y);
  }
  g.stroke();
  const port = (x, y) => {
    g.fillStyle = "#fafbf4";
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  };
  port(a.x, from);
  for (const p of points) port(p.x, p.y);
  for (const r of s.relations) {
    const i = cells.findIndex((n) => n.dataset.node === r.from),
      j = cells.findIndex((n) => n.dataset.node === r.to);
    if (i < 0 || j < 0) continue;
    const p = points[i],
      q = points[j],
      end = Math.max(p.y + p.h, q.y + q.h) + 20;
    g.strokeStyle = "#947e9b";
    g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(p.x, p.y + p.h);
    g.lineTo(p.x, end);
    g.lineTo(q.x, end);
    g.lineTo(q.x, q.y + q.h + 2);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(q.x - 3, q.y + q.h + 6);
    g.lineTo(q.x, q.y + q.h + 2);
    g.lineTo(q.x + 3, q.y + q.h + 6);
    g.stroke();
    const label = r.type;
    g.font = "12px 'DM Sans', sans-serif";
    const width = g.measureText(label).width + 12;
    const center = (p.x + q.x) / 2;
    g.fillStyle = "#f4f5ee";
    g.fillRect(center - width / 2, end - 8, width, 15);
    g.fillStyle = "#6c576f";
    g.textAlign = "center";
    g.fillText(label, center, end + 4);
  }
}
