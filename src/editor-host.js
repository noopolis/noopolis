import { editorPane } from "./editor-view.js";
import { buildCanvasScene } from "./layout.js";
import { mountCanvas } from "./canvas.js";
import { mountScene } from "./scene-views.js";
import { drawIcons } from "./visuals.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { skinOwner } from "./scene-kind.js";

function lastWorldFrame(entry) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const source = entry.panel.querySelector("#orbit");
  if (!source?.width || !source.height) return;
  // WebGL releases its drawing buffer after compositing. Copy the last pose
  // before disposing the outgoing renderer and its graphics resources.
  entry.graph.draw();
  const frame = document.createElement("canvas");
  frame.className = "world-handoff";
  frame.setAttribute("aria-hidden", "true");
  frame.width = source.width;
  frame.height = source.height;
  const context = frame.getContext("2d");
  if (!context) return;
  context.drawImage(source, 0, 0);
  return frame;
}

// Each surface owns its camera, listeners and resize observer. Opening the
// inspector or adding the second view keeps the first surface mounted.
export function mountEditor(deck, project, ui, inspect, actions, { previewTitle } = {}) {
  const mounted = new Map();
  function unmount(pane) {
    const entry = mounted.get(pane);
    if (!entry) return;
    entry.panel.querySelector(".world-handoff")?.getAnimations().forEach(animation => animation.cancel());
    entry.observer.disconnect();
    entry.graph.dispose?.();
    entry.panel.replaceChildren();
    mounted.delete(pane);
  }
  function sync(revision, keepWorld = false) {
    deck.dataset.view = ui.view;
    for (const panel of deck.children) {
      panel.hidden = ui.view !== "split" && ui.view !== (panel.dataset.pane === "canvas" ? "map" : "3d");
      if (panel.hidden) unmount(panel.dataset.pane);
    }
    for (const panel of deck.children) {
      if (panel.hidden) continue;
      const pane = panel.dataset.pane, canvas = pane === "canvas";
      const entry = mounted.get(pane);
      if (entry && entry.revision === revision && (entry.focus === ui.focus || (!canvas && keepWorld))) {
        entry.focus = ui.focus;
        entry.resize();
        if (canvas) {
          if (entry.selected !== ui.selected || entry.tool !== ui.tool) entry.graph.sync();
        } else if (entry.selected !== ui.selected) {
          entry.graph.select?.();
          entry.graph.draw();
        }
        entry.selected = ui.selected;
        entry.tool = ui.tool;
        continue;
      }
      const previousOwner = !canvas && entry?.revision === revision && entry.focus !== ui.focus
        && entry.graph.owner !== skinOwner(project, ui.focus).id ? entry.graph.owner : null;
      const outgoing = previousOwner && lastWorldFrame(entry);
      unmount(pane);
      const scene = canvas ? buildCanvasScene(project, ui.focus) : null;
      panel.innerHTML = editorPane(project, ui, pane, scene, previewTitle);
      drawIcons(panel);
      drawRobotAvatars(panel);
      const graph = canvas ? mountCanvas(panel.querySelector(".viewport"), project, scene, ui, actions)
        : mountScene(panel.querySelector("#orbit"), project, ui, inspect, { ...actions, previousOwner });
      if (outgoing) {
        panel.querySelector(".orbit-space").append(outgoing);
        const dissolve = outgoing.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-out" });
        dissolve.onfinish = dissolve.oncancel = () => outgoing.remove();
      }
      const stage = panel.querySelector(".map-stage");
      let width = stage.clientWidth, height = stage.clientHeight;
      function resize() {
        if (panel.hidden || !panel.isConnected || (width === stage.clientWidth && height === stage.clientHeight)) return;
        width = stage.clientWidth;
        height = stage.clientHeight;
        graph.resize();
      }
      const observer = new ResizeObserver(resize);
      observer.observe(stage);
      mounted.set(pane, { panel, graph, resize, observer, revision, focus: ui.focus, selected: ui.selected, tool: ui.tool });
    }
  }
  const graphFor = (pane) => mounted.get(pane || (ui.view === "map" ? "canvas" : "world"))?.graph;
  return {
    project, sync,
    draw: () => { for (const { graph } of mounted.values()) graph.draw(); },
    clear: () => graphFor("canvas")?.clear(),
    follow: (id) => graphFor("world")?.follow?.(id),
    zoom: (step, pane) => graphFor(pane)?.zoom(step),
    fit: (pane) => graphFor(pane)?.fit(),
    dispose: () => { for (const pane of mounted.keys()) unmount(pane); },
  };
}
