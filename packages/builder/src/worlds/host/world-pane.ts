// The world pane every engine draws into: the HUD, the canvas, node buttons and the view dock.
import { iconMarkup as icon } from "../../ui/index.ts";

// The HUD holds the title card and the toolbox; the group path floats at the top center.
// The view dock at the bottom holds the camera mode and the layers the render can show.
export function orbitView(card = ""): string {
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
