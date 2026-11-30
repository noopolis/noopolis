import { projectCamera } from "@noopolis/model";
import { orbitScope } from "@noopolis/model";
import { drawIcons } from "../../../../ui/index.ts";
import { bindOrbitInput } from "../../../shared/canvas2d/orbit-input.js";
import { cameraFlight } from "../../../shared/canvas2d/camera-flight.js";
import { orbitLayout } from "../layout/orbit-layout.ts";
import { paintOrbit } from "./orbit-paint.js";
import { nodeControl, pathControls } from "./orbit-view.js";
import { graphLive } from "./hierarchy-live.ts";
import { drawRobotAvatars } from "../../../shared/canvas2d/robot-avatars.js";

export function orbit(canvas, s, u, inspect, actions, dressing) {
  const home = projectCamera(s);
  const space = canvas.closest(".orbit-space"),
    pane = space.parentElement,
    stage = pane.parentElement;
  const layer = space.querySelector(".orbit-nodes"),
    path = pane.querySelector(".orbit-path");
  const pages = pane.querySelector(".orbit-pages"),
    [prev, next] = pages.querySelectorAll("button");
  const badge = stage.querySelector("[data-zoom]");
  const abort = new AbortController(),
    { signal } = abort;
  const flight = cameraFlight(signal),
    live = graphLive(canvas, s);
  let scene,
    layout,
    sizeKey,
    hits = [],
    elements = new Map(),
    hovered;
  function load() {
    scene = orbitScope(s, u.focus, u.orbitMembers);
    path.hidden = scene.trail.length === 1 && !scene.membersOnly;
    path.innerHTML = pathControls(scene);
    drawIcons(path);
    path.scrollLeft = path.scrollWidth;
    layout = null;
    hovered = null;
  }
  function draw() {
    const w = space.clientWidth,
      h = space.clientHeight;
    if (!w || !h) return;
    const key = w + "/" + h + "/" + u.orbitPage;
    let restoreFocus;
    if (!layout || key !== sizeKey) {
      const focused = document.activeElement?.closest("[data-orbit-id]")?.dataset.orbitId;
      hovered = null;
      layout = orbitLayout(scene, w, h, u.orbitPage, home);
      u.orbitPage = layout.page;
      sizeKey = w + "/" + h + "/" + layout.page;
      layer.innerHTML = layout.points.map((p, i) => nodeControl(s, p, i === 0)).join("");
      elements = new Map([...layer.children].map((el) => [el.dataset.orbitId, el]));
      if (focused) restoreFocus = elements.get(focused) || space;
      drawRobotAvatars(layer);
      pages.hidden = layout.pages <= 1;
      prev.disabled = !layout.page;
      next.disabled = layout.page >= layout.pages - 1;
      pages.querySelector("output").textContent =
        layout.first + 1 + "–" + (layout.first + layout.points.length - 1) + " of " + layout.total;
    }
    hits = paintOrbit(canvas, u, scene, layout, elements, hovered);
    live.paint(u, hits, scene.owner.id, elements);
    badge.textContent = Math.round(u.zoom * 100) + "%";
    restoreFocus?.focus({ preventScroll: true });
  }
  function go(id, members = false, scale = 1, origin) {
    flight.cancel();
    u.focus = id === scene.root.id ? s.id : id;
    u.orbitMembers = members;
    u.orbitPage = 0;
    u.orbitPan = { x: 0, y: 0 };
    u.zoom = scale;
    load();
    draw();
    const owner = origin && hits.find(hit => hit.id === scene.owner.id);
    if (owner) {
      const startZoom = scale * origin.body.w / owner.body.w;
      const cx = space.clientWidth / 2, cy = space.clientHeight / 2;
      const dx = origin.x - cx - (owner.x - cx) * startZoom / scale;
      const dy = origin.y - cy - (owner.y - cy) * startZoom / scale;
      flight.start(t => {
        u.zoom = startZoom * (scale / startZoom) ** t;
        u.orbitPan = { x: dx * (1 - t), y: dy * (1 - t) };
        draw();
      });
    }
    actions.focusChanged();
  }
  function up() {
    if (scene.membersOnly) go(scene.owner.id, false, 1.12);
    else if (scene.trail.length > 1) go(scene.trail.at(-2).id, false, 1.12);
    else return false;
    return true;
  }
  function expandable(n) {
    return (
      n && n.id !== scene.owner.id && n.type !== "person" && (n.count || s.teams.some((t) => t.parentId === n.id))
    );
  }
  function enter(n, origin) {
    go(n.type === "members" ? scene.owner.id : n.id, n.type === "members", 1, origin);
  }
  function open(id) {
    const n = scene.nodes.find((node) => node.id === id);
    if (!n) return;
    const origin = hits.find(hit => hit.id === id);
    if (origin && n.type !== "person" && n.type !== "members" && !actions.sameSkin(id)) {
      const zoom = u.zoom, pan = { ...u.orbitPan };
      const dx = origin.x - space.clientWidth / 2 - pan.x;
      const dy = origin.y - space.clientHeight / 2 - pan.y;
      flight.start(t => {
        const gain = 1.6 ** t;
        u.zoom = zoom * gain;
        u.orbitPan = { x: pan.x * (1 - t) - dx * gain * t, y: pan.y * (1 - t) - dy * gain * t };
        draw();
      }, () => { u.focus = id; inspect(id, false); });
      return;
    }
    if (!expandable(n)) {
      inspect(id, true);
      return;
    }
    enter(n, origin);
    inspect(scene.owner.id, false, true, true);
  }
  function zoom(delta, pivot, targetId) {
    flight.cancel();
    if (!delta) return;
    const w = space.clientWidth,
      h = space.clientHeight;
    const p = pivot || { x: w / 2, y: h / 2 };
    const scale = Math.min(3.1, Math.max(0.48, u.zoom + delta));
    if (delta < 0 && scale <= 0.8 && up()) return;
    if (delta > 0 && scale >= 1.55 && !scene.tiny) {
      const candidates = hits.filter(expandable);
      const distance = (n) =>
        Math.hypot(n.x - p.x, n.y - p.y) + 0.12 * Math.hypot(n.x - w / 2, n.y - h / 2) - 0.08 * n.z;
      const target =
        candidates.find((n) => n.id === targetId) || candidates.sort((a, b) => distance(a) - distance(b))[0];
      if (target) {
        enter(target);
        return;
      }
    }
    const ratio = scale / u.zoom;
    u.orbitPan.x += (p.x - w / 2 - u.orbitPan.x) * (1 - ratio);
    u.orbitPan.y += (p.y - h / 2 - u.orbitPan.y) * (1 - ratio);
    u.zoom = scale;
    draw();
  }
  function fit() {
    Object.assign(u, home);
    go(scene.root.id);
  }
  function highlight(e) {
    const id = e.target.closest("[data-orbit-id]")?.dataset.orbitId;
    if (hovered !== id && !space.classList.contains("dragging")) {
      hovered = id;
      draw();
    }
  }
  layer.addEventListener("pointerover", highlight, { signal });
  layer.addEventListener("focusin", highlight, { signal });
  function clearHighlight(e) {
    if (!e.relatedTarget?.closest?.("[data-orbit-id]") && hovered) {
      hovered = null;
      draw();
    }
  }
  layer.addEventListener("pointerout", clearHighlight, { signal });
  layer.addEventListener("focusout", clearHighlight, { signal });
  path.addEventListener(
    "click",
    (e) => {
      const button = e.target.closest("[data-orbit-path]");
      if (button) {
        go(button.dataset.orbitPath);
        space.focus({ preventScroll: true });
      }
    },
    { signal },
  );
  pages.addEventListener(
    "click",
    (e) => {
      const button = e.target.closest("[data-orbit-page]");
      if (button && !button.disabled) {
        u.orbitPage += Number(button.dataset.orbitPage);
        draw();
        (button.disabled ? (button === prev ? next : prev) : button).focus();
      }
    },
    { signal },
  );
  bindOrbitInput(space, u, stage.querySelector(".orbit-tools"), { draw, zoom, open, fit, up, interrupt: flight.cancel }, signal);
  load();
  draw();
  return {
    draw, zoom, fit, resize: draw,
    // The node whose drawn body holds a point in canvas pixels, front most first.
    pick: ({ x, y }) => hits.findLast(({ body }) => x >= body.x && x <= body.x + body.w && y >= body.y && y <= body.y + body.h)?.id ?? null,
    setLiveFrame(frame) {
      live.set(frame);
      draw();
    },
    dispose() {
      abort.abort();
      live.dispose();
    },
  };
}
