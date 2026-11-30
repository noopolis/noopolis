import { avatar } from "../ui/index.js";
import { tone } from "@noopolis/model";
import { esc, icon } from "../core/index.js";

// The HUD holds the title card and the toolbox; the group path floats at the top center.
// The view dock at the bottom holds the camera mode and the layers the render can show.
export function orbitView(card = "") {
  return (
    '<div class="orbit-pane"><div class="world-hud">' + card + '</div><nav class="orbit-path" aria-label="Group path" hidden></nav>' +
    '<div class="orbit-space" tabindex="0" role="group" aria-label="3D hierarchy. Choose Pan or Orbit. Scroll to explore.">' +
    '<canvas id="orbit" aria-hidden="true"></canvas><div class="orbit-nodes"></div></div>' +
    '<div class="orbit-pages" role="group" aria-label="More nodes" hidden><button data-orbit-page="-1" aria-label="Previous nodes">' +
    icon("left") +
    '</button><output aria-live="polite"></output><button data-orbit-page="1" aria-label="Next nodes">' +
    icon("right") +
    '</button></div><div class="view-dock"><div class="orbit-tools" role="group" aria-label="3D camera">' +
    '<button type="button" data-orbit-tool="pan" aria-pressed="true" title="Drag to pan. Hold Command to orbit.">' +
    icon("hand") +
    "Pan</button>" +
    '<button type="button" data-orbit-tool="orbit" aria-pressed="false" title="Drag to orbit. Hold Command to pan.">' +
    icon("orbit") +
    'Orbit</button></div><div class="view-layers" role="group" aria-label="Show on the map"></div></div></div>'
  );
}

export function nodeControl(s, n, owner) {
  const person = n.type === "person";
  const info = person ? n.node.role || "Member" : n.count + (n.count === 1 ? " member" : " members");
  const verb = person || owner || (!n.count && !s.teams.some((t) => t.parentId === n.id)) ? "Inspect " : "Open ";
  return (
    '<button type="button" class="orbit-hit ' +
    tone(s, n.node) +
    (person ? " is-person" : "") +
    '" data-orbit-id="' +
    esc(n.id) +
    '" data-landmark="' +
    n.type +
    '" aria-label="' +
    esc(verb + n.node.name) +
    '" title="' +
    esc(n.node.name + " · " + info) +
    '">' +
    (person ? avatar(s, n.node) : "") +
    '<span class="orbit-caption"><b>' +
    esc(n.node.name) +
    "</b><small>" +
    esc(info) +
    "</small></span></button>"
  );
}

export function pathControls(scene) {
  const trail = scene.membersOnly ? [...scene.trail, { name: "Direct members" }] : scene.trail;
  return trail
    .map((n, i) =>
      i === trail.length - 1
        ? '<span aria-current="page">' + esc(n.name) + "</span>"
        : '<button type="button" data-orbit-path="' + esc(n.id) + '">' + esc(n.name) + "</button>",
    )
    .join(icon("right"));
}
