import { castStrip, mapContent } from "./canvas-content.js";
import { entity } from "./model.js";
import { btn, count } from "./elements.js";
import { orbitView } from "./orbit-view.js";
import { esc, icon } from "./visuals.js";

const modes = [
  ["3d", "World", "cube"],
  ["map", "Canvas", "nodes"],
  ["split", "Split", "split"],
];
export function viewPicker(view) {
  return `<div class="view-picker" role="group" aria-label="Workspace view">${modes.map(([id, label, symbol]) =>
    `<button type="button" data-action="view" data-id="${id}" aria-pressed="${view === id}" class="${view === id ? "chosen" : ""}">${icon(symbol)}${label}</button>`,
  ).join("")}</div>`;
}
export function editorLayout() {
  return '<div class="editor-deck"><section class="map-panel" data-pane="world" aria-label="World view" hidden></section><section class="map-panel" data-pane="canvas" aria-label="Canvas view" hidden></section></div>';
}
export function editorPane(s, u, pane, scene) {
  const canvas = pane === "canvas", focus = entity(s, u.focus) || s;
  const parent = entity(s, focus.parentId) || s;
  const back = canvas && focus !== s ? btn("up", "Back to " + parent.name, "undo", "", "", true) : "";
  const summary = [count(s.people.length, "agent"), count(s.teams.length, "group")].join(" · ");
  return `<header class="map-title"><div class="title-line">${back}<h1 class="canvas-heading">${esc(focus.name)}</h1></div><p>${summary}</p></header>
    <div class="map-stage"><div class="stage-tools">${canvas ? btn("tool", "Select and move nodes", "pointer", u.tool === "select" ? "on" : "", "select", true) + btn("tool", "Pan canvas", "hand", u.tool === "pan" ? "on" : "", "pan", true) + "<i></i>" : ""}${btn("fit", "Fit view", "fit", "", "", true)}</div>
    <div class="add-wrap">${btn("shelf", "Add node", "plus", "button coral-action")}</div>
    ${canvas ? mapContent(s, u, scene) : orbitView() + (!s.teams.length && !s.people.length ?
      `<div class="empty-canvas"><h2>Build your society</h2>${btn("shelf", "Place your first group", "plus", "button outline")}</div>` : "")}
    <div class="stage-bottom"><div class="canvas-tools">${btn("zoom-out", "Zoom out", "minus", "", "", true)}<button data-action="fit" data-zoom title="Fit view">100%</button>${btn("zoom-in", "Zoom in", "plus", "", "", true)}</div>
      <span class="gesture-hint">${canvas ? "Drag a port to connect" : '<span data-camera-hint>Drag to pan</span>'}<i></i>Scroll to zoom</span></div></div>${canvas ? castStrip(s, u) : ""}`;
}
