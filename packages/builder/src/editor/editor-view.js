import { castStrip, mapContent } from "./canvas-content.js";
import { entity } from "@noopolis/model";
import { esc, iconMarkup as icon } from "../ui/index.ts";
import { btn } from "../workbench/shared/index.ts";
import { count } from "../ui/index.ts";
import { orbitView } from "../worlds/manifest.ts";

export function editorPane(s, u, pane, scene, previewTitle) {
  const canvas = pane === "canvas", focus = entity(s, u.focus) || s;
  const parent = entity(s, focus.parentId) || s;
  const back = canvas && focus !== s ? btn("up", "Back to " + parent.name, "undo", "", "", true) : "";
  const summary = [count(s.people.length, "agent"), count(s.teams.length, "group")].join(" · ");
  const previewNav = previewTitle ? `<button type="button" class="skin-preview-back" data-action="close-preview" aria-label="Back to Library">${icon("left")}<span>Library</span></button><strong class="skin-preview-title">${esc(previewTitle)}</strong>` : "";
  const add = previewTitle ? "" : `<div class="add-wrap">${btn("shelf", "Add node", "plus", "button coral-action")}</div>`;
  const title = `<header class="map-title${canvas ? "" : " world-card"}">${previewNav}<div class="title-line">${back}<h1 class="canvas-heading">${esc(focus.name)}</h1></div><p>${summary}</p></header>`;
  // The canvas only names the group you opened; the project name already sits in the page header.
  return `${canvas && focus !== s ? title : ""}
    ${!canvas && !previewTitle ? '<div class="live-mount"></div>' : ""}
    <div class="map-stage"><div class="stage-tools">${canvas ? btn("tool", "Select and move nodes", "pointer", u.tool === "select" ? "on" : "", "select", true) + btn("tool", "Pan canvas", "hand", u.tool === "pan" ? "on" : "", "pan", true) + "<i></i>" : ""}${btn("fit", "Fit view", "fit", "", "", true)}</div>
    ${add}
    ${canvas ? mapContent(s, u, scene) : orbitView(title) + (!previewTitle && !s.teams.length && !s.people.length ?
      `<div class="empty-canvas"><h2>Build your society</h2>${btn("shelf", "Place your first group", "plus", "button outline")}</div>` : "")}
    <div class="stage-bottom"><div class="canvas-tools">${btn("zoom-out", "Zoom out", "minus", "", "", true)}<button data-action="fit" data-zoom title="Fit view">100%</button>${btn("zoom-in", "Zoom in", "plus", "", "", true)}</div>
      <span class="gesture-hint">${canvas ? "Drag a port to connect" : '<span data-camera-hint>Drag to pan</span>'}<i></i>Scroll to zoom</span></div></div>${canvas ? castStrip(s, u) : ""}`;
}
