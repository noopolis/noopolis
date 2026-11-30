import { editorPane } from "./editor-view.js";
import { skinOwner } from "@noopolis/model";
import { buildCanvasScene } from "@noopolis/model";
import { drawIcons } from "../ui/index.ts";
import { mountCanvas } from "./canvas.js";
import { mountScene } from "../worlds/manifest.ts";
import { drawRobotAvatars } from "../worlds/manifest.ts";

// Each surface owns its camera, listeners and resize observer. Opening the
// inspector or adding the second view keeps the first surface mounted.
export function mountEditor(deck, project, ui, inspect, actions, { previewTitle } = {}) {
  const mounted = new Map();
  let liveFrame = null;
  function unmount(pane) {
    const entry = mounted.get(pane);
    if (!entry) return;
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
      const canFocus = !canvas && entry?.graph.focus && entry.graph.owner === skinOwner(project, ui.focus).id;
      if (entry && entry.revision === revision && (entry.focus === ui.focus || (!canvas && keepWorld) || canFocus)) {
        if (entry.focus !== ui.focus && !keepWorld && canFocus) entry.graph.focus(ui.focus);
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
      unmount(pane);
      const scene = canvas ? buildCanvasScene(project, ui.focus) : null;
      panel.innerHTML = editorPane(project, ui, pane, scene, previewTitle);
      drawIcons(panel);
      drawRobotAvatars(panel);
      const graph = canvas ? mountCanvas(panel.querySelector(".viewport"), project, scene, ui, actions)
        : mountScene(panel.querySelector("#orbit"), project, ui, inspect, { ...actions, previousOwner });
      const surface = panel.querySelector(canvas ? ".map-stage" : ".orbit-space");
      let width = surface.clientWidth, height = surface.clientHeight;
      function resize() {
        if (panel.hidden || !panel.isConnected || (width === surface.clientWidth && height === surface.clientHeight)) return;
        width = surface.clientWidth;
        height = surface.clientHeight;
        graph.resize();
      }
      const observer = new ResizeObserver(resize);
      observer.observe(surface);
      mounted.set(pane, { panel, graph, resize, observer, revision, focus: ui.focus, selected: ui.selected, tool: ui.tool });
      if (!canvas && liveFrame) graph.setLiveFrame?.(liveFrame);
    }
  }
  const graphFor = (pane) => mounted.get(pane || (ui.view === "map" ? "canvas" : "world"))?.graph;
  return {
    project, sync,
    liveMount: () => mounted.get("world")?.panel.querySelector(".live-mount") || null,
    setLiveFrame: (frame, animate) => { liveFrame = frame; graphFor("world")?.setLiveFrame?.(frame, animate); },
    draw: () => { for (const { graph } of mounted.values()) graph.draw(); },
    clear: () => graphFor("canvas")?.clear(),
    follow: (id) => graphFor("world")?.follow?.(id),
    zoom: (step, pane) => graphFor(pane)?.zoom(step),
    fit: (pane) => graphFor(pane)?.fit(),
    dispose: () => { for (const pane of mounted.keys()) unmount(pane); },
  };
}
