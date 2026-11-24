import { projectCamera } from "./orbit-camera.js";
import { bindOrbitInput } from "./orbit-input.js";
import { orbitLayout } from "./orbit-layout.js";
import { paintOrbit } from "./orbit-paint.js";
import { orbitScope } from "./orbit-scope.js";
import { nodeControl, pathControls } from "./orbit-view.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { drawIcons } from "./visuals.js";

export function orbit(canvas, s, u, inspect, actions) {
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
    badge.textContent = Math.round(u.zoom * 100) + "%";
    restoreFocus?.focus({ preventScroll: true });
  }
  function go(id, members = false, scale = 1) {
    u.focus = id === scene.root.id ? s.id : id;
    u.orbitMembers = members;
    u.orbitPage = 0;
    u.orbitPan = { x: 0, y: 0 };
    u.zoom = scale;
    load();
    draw();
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
  function enter(n) {
    go(n.type === "members" ? scene.owner.id : n.id, n.type === "members");
  }
  function open(id) {
    const n = scene.nodes.find((node) => node.id === id);
    if (!n) return;
    if (!expandable(n)) {
      inspect(id, true);
      return;
    }
    enter(n);
    inspect(scene.owner.id, false);
  }
  function zoom(delta, pivot, targetId) {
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
  bindOrbitInput(space, u, stage.querySelector(".orbit-tools"), { draw, zoom, open, fit, up }, signal);
  load();
  draw();
  return { draw, zoom, fit, resize: draw, dispose: () => abort.abort() };
}
