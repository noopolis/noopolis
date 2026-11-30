import { CANVAS_LIMIT, descendants } from "@noopolis/model";
import { absolute, arrangeOverview, bounds, compactCanvasWidth, moveFrame, savedPosition } from "@noopolis/model";
import { drawEdges } from "./wires.js";
import { wheelZoomStep } from "../worlds/contract/index.ts";
import { handles } from "../workbench/shared/index.ts";

const bounded = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export function mountCanvas(view, s, scene, u, callbacks) {
  const world = view.querySelector(".world"),
    stage = view.parentElement,
    edges = drawEdges(world, scene, u);
  const nodeEls = new Map(
    [...world.querySelectorAll("[data-node], [data-frame]")].map((el) => [el.dataset.node || el.dataset.frame, el]),
  );
  const sharedEls = new Map([...world.querySelectorAll("[data-shared]")].map((el) => [el.dataset.shared, el]));
  const camera = u.camera;
  let drag = null,
    suppress = false,
    last = { x: 0, y: 0 },
    pending = u.pendingPort;
  function rect() {
    return view.getBoundingClientRect();
  }
  function point(x, y) {
    const r = rect();
    return { x: (x - r.left - camera.x) / u.canvasZoom, y: (y - r.top - camera.y) / u.canvasZoom };
  }
  function groupAt(p) {
    return [...scene.frames].reverse().find((v) => {
      const { x, y } = absolute(v);
      return v.node && p.x >= x && p.x <= x + v.w && p.y >= y && p.y <= y + v.h;
    });
  }
  function applyCamera() {
    world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${u.canvasZoom})`;
    view.style.backgroundPosition = `${camera.x}px ${camera.y}px`;
    const unit = Math.max(8, 20 * u.canvasZoom);
    view.style.backgroundSize = `${unit}px ${unit}px`;
    stage.querySelector("[data-zoom]").textContent = Math.round(u.canvasZoom * 100) + "%";
  }
  function fit(initial = false) {
    const r = rect(),
      b = bounds(scene),
      compact = r.width < compactCanvasWidth;
    const overview = scene.frames.some((f) => f.summary);
    let slice = initial && compact && scene.frames.length && !overview ? scene.frames[0] : b;
    if (u.reveal && scene.byId.has(u.reveal)) {
      const ids = descendants(s, u.reveal);
      const frames = scene.frames.filter((f) => ids.has(f.id)),
        within = (n) => ids.has(n.group.id);
      slice = compact
        ? scene.byId.get(u.reveal)
        : bounds({ frames, actors: scene.actors.filter(within), shared: scene.shared.filter(within) });
    }
    if (slice.node) slice = { ...slice, ...absolute(slice) };
    u.reveal = null;
    const top = 64,
      bottom = 54;
    u.canvasZoom = bounded(
      Math.min((r.width - (compact ? 22 : 48)) / slice.w, (r.height - top - bottom) / slice.h),
      0.15,
      1.16,
    );
    camera.x = Math.round((r.width - slice.w * u.canvasZoom) / 2 - slice.x * u.canvasZoom);
    camera.y = Math.round(top + (r.height - top - bottom - slice.h * u.canvasZoom) / 2 - slice.y * u.canvasZoom);
    u.autoFit = true;
    applyCamera();
  }
  function zoom(step, x, y) {
    const r = rect(),
      cx = x ?? r.left + r.width / 2,
      cy = y ?? r.top + r.height / 2;
    const p = point(cx, cy);
    u.canvasZoom = bounded(u.canvasZoom + step, 0.15, 2.6);
    camera.x = cx - r.left - p.x * u.canvasZoom;
    camera.y = cy - r.top - p.y * u.canvasZoom;
    u.autoFit = false;
    applyCamera();
  }
  function draw() {
    for (const node of [...scene.frames, ...scene.actors, ...scene.shared]) {
      const el = node.shared ? sharedEls.get(node.group.id + "/" + node.id) : nodeEls.get(node.id);
      const pos = node.parent && !scene.byId.has(node.parent.id) ? absolute(node) : node;
      if (node.children) {
        el.style.width = node.w + "px";
        el.style.height = node.h + "px";
      }
      el.style.left = pos.x + "px";
      el.style.top = pos.y + "px";
    }
    edges.draw();
    if (u.autoFit) fit(true);
    else applyCamera();
  }
  function clear() {
    pending = null;
    u.pendingPort = null;
    view.classList.remove("connecting");
    for (const el of view.querySelectorAll(".port.armed")) el.classList.remove("armed");
    edges.draft(null);
  }
  function connect(origin, id) {
    clear();
    if (!id || origin.id === id || id === s.id) return;
    callbacks.connect(origin.side === "out" ? origin.id : id, origin.side === "out" ? id : origin.id);
  }
  function showPending() {
    const pins = [...world.querySelectorAll(`.port[data-id="${CSS.escape(pending.id)}"][data-port="${pending.side}"]`)];
    const pin = pins.find((el) => el.dataset.side === pending.flank) || pins[0];
    if (!pin) return clear();
    pending.flank = pin.dataset.side;
    view.classList.add("connecting");
    pin.classList.add("armed");
  }
  function arm(origin) {
    clear();
    pending = u.pendingPort = origin;
    showPending();
    callbacks.toast("Choose the other agent or group to connect.");
  }
  const under = (e) =>
    document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-port], [data-drag], [data-shared], [data-frame]");
  const targetId = (el) => el?.dataset.id || el?.dataset.drag || el?.dataset.frame;
  view.addEventListener(
    "click",
    (e) => {
      if (suppress) {
        suppress = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const el = e.target.closest("[data-port]");
      if (pending) {
        e.stopPropagation();
        e.preventDefault();
        connect(pending, targetId(e.target.closest("[data-port], [data-drag], [data-shared], [data-frame]")));
        return;
      }
      if (el) {
        e.stopPropagation();
        arm({ id: el.dataset.id, side: el.dataset.port, flank: el.dataset.side });
      }
    },
    true,
  );
  view.onpointerdown = (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    suppress = false;
    const portEl = e.target.closest("[data-port]"),
      grip = e.target.closest("[data-drag]");
    const box = grip && scene.byId.get(grip.dataset.drag);
    if (pending || (e.target.closest("button") && !box && !portEl && e.button === 0)) return;
    const mode = e.button === 1 ? "pan" : portEl ? "link" : u.tool === "pan" || !box ? "pan" : "node";
    if (mode === "pan" && e.button === 1) e.preventDefault();
    drag = {
      x: e.clientX,
      y: e.clientY,
      cx: camera.x,
      cy: camera.y,
      box,
      id: e.pointerId,
      moved: false,
      mode,
      source: portEl ? { id: portEl.dataset.id, side: portEl.dataset.port, flank: portEl.dataset.side } : null,
      ox: box?.x || 0,
      oy: box?.y || 0,
    };
  };
  view.onpointermove = (e) => {
    last = point(e.clientX, e.clientY);
    if (pending) edges.draft(pending, last);
    if (!drag) return;
    if (!e.buttons) {
      view.onpointercancel();
      return;
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      view.setPointerCapture(e.pointerId);
      view.classList.add("dragging");
    }
    if (drag.mode === "pan") {
      camera.x = drag.cx + dx;
      camera.y = drag.cy + dy;
      u.autoFit = false;
      applyCamera();
    }
    if (drag.mode === "link") edges.draft(drag.source, last);
    if (drag.mode === "node") {
      u.autoFit = false;
      const x = bounded(Math.round(drag.ox + dx / u.canvasZoom), -CANVAS_LIMIT, CANVAS_LIMIT);
      const y = bounded(Math.round(drag.oy + dy / u.canvasZoom), -CANVAS_LIMIT, CANVAS_LIMIT);
      if (drag.box.children) moveFrame(drag.box, x, y);
      else Object.assign(drag.box, { x, y });
      draw();
    }
  };
  view.onpointerup = (e) => {
    const op = drag;
    drag = null;
    view.classList.remove("dragging");
    if (!op?.moved) return;
    suppress = true;
    if (view.hasPointerCapture(e.pointerId)) view.releasePointerCapture(e.pointerId);
    if (op.mode === "link") {
      edges.draft(null);
      connect(op.source, targetId(under(e)));
    }
    if (op.mode === "node" && op.box.node) {
      const node = op.box.node,
        dest = groupAt(point(e.clientX, e.clientY));
      if (op.box.group && dest && dest.id !== (node.teamIds[0] || s.id)) {
        const placed = absolute(op.box);
        node.teamIds = [dest.id, ...node.teamIds.filter((id) => id !== dest.id)];
        const base = absolute(dest);
        node.position = { x: Math.round(placed.x - base.x), y: Math.round(placed.y - base.y) };
        callbacks.toast(node.name + " placed in " + dest.node.name + ".");
      } else if (op.box.parent) {
        // Freeze sibling offsets together when an older canvas first gets a local group position.
        for (const sibling of op.box.parent.children)
          sibling.node[sibling.summary ? "overviewPosition" : "position"] = savedPosition(sibling);
      } else node[op.box.summary ? "overviewPosition" : "position"] = { x: op.box.x, y: op.box.y };
      callbacks.persist();
    }
  };
  view.onpointercancel = () => {
    if (drag?.mode === "node") {
      if (drag.box.children) moveFrame(drag.box, drag.ox, drag.oy);
      else Object.assign(drag.box, { x: drag.ox, y: drag.oy });
      draw();
    }
    drag = null;
    view.classList.remove("dragging");
    edges.draft(null);
  };
  view.onwheel = (e) => {
    e.preventDefault();
    const step = wheelZoomStep(u.canvasZoom, e, view.clientHeight);
    if (step) zoom(step, e.clientX, e.clientY);
  };
  view.onkeydown = (e) => {
    if (e.key === "Escape") {
      clear();
      return;
    }
    if (e.target !== view) return;
    const key = e.key;
    if (["+", "=", "-", "Home", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) e.preventDefault();
    if (key === "Home") fit();
    else if (["+", "=", "-"].includes(key)) zoom(key === "-" ? -0.12 : 0.12);
    else if (key.startsWith("Arrow")) {
      u.autoFit = false;
      camera.x += key === "ArrowLeft" ? 40 : key === "ArrowRight" ? -40 : 0;
      camera.y += key === "ArrowUp" ? 40 : key === "ArrowDown" ? -40 : 0;
      applyCamera();
    }
  };
  function addDrop(e) {
    e.preventDefault();
    const action = e.dataTransfer.getData("application/x-noopolis");
    const p = point(e.clientX, e.clientY),
      frame = groupAt(p);
    if (action.startsWith("skin:")) {
      callbacks.dropSkin(action.slice(5), frame?.node?.id || u.focus);
      return;
    }
    if (action.startsWith("asset:")) {
      const actor = e.target.closest("[data-node], [data-shared]");
      callbacks.dropAsset(action.slice(6), actor?.dataset.node || actor?.dataset.id || frame?.node?.id || u.focus);
      return;
    }
    if (action.startsWith("preset:")) {
      callbacks.dropPreset(action.slice(7), frame?.id || (u.focus === s.id ? null : u.focus), frame ? null : p);
      return;
    }
    if (!["new-person", "new-team"].includes(action)) return;
    callbacks.drop(action, frame?.node?.id || s.id, (node) => {
      if (!node.teamIds) {
        const parent = scene.byId.get(node.parentId);
        if (!parent) return { x: Math.round(p.x), y: Math.round(p.y) };
        if (parent.id !== frame?.id) return undefined;
        const base = absolute(parent);
        return { x: Math.round(p.x - base.x), y: Math.round(p.y - base.y), space: "parent" };
      }
      const parent = scene.byId.get(node.teamIds[0] || s.id);
      if (!parent || (node.teamIds[0] || s.id) !== (frame?.id || s.id)) return undefined;
      const base = absolute(parent);
      return { x: Math.round(p.x - base.x - 71), y: Math.round(p.y - base.y - 39) };
    });
  }
  const dropSurface = (e) => e.target.closest(".viewport, .empty-canvas");
  stage.ondragover = (e) => {
    if (dropSurface(e) && e.dataTransfer.types.includes("application/x-noopolis")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };
  stage.ondrop = (e) => {
    if (dropSurface(e)) addDrop(e);
  };
  function reflow() {
    const overview = arrangeOverview(scene, view.clientWidth, view.clientHeight);
    view.classList.toggle("compact-overview", !!overview && view.clientWidth < compactCanvasWidth);
    if (overview) {
      for (const b of [...scene.frames, ...scene.actors]) {
        if (!b.node) continue;
        const el = nodeEls.get(b.id);
        for (const pin of el.querySelectorAll(":scope > .port")) pin.remove();
        el.insertAdjacentHTML("beforeend", handles(b, b.node.name));
      }
    }
    if (pending) showPending();
  }
  function sync() {
    view.classList.toggle("pan-mode", u.tool === "pan");
    for (const button of stage.querySelectorAll("[data-action=tool]"))
      button.classList.toggle("on", button.dataset.id === u.tool);
    for (const [id, el] of nodeEls) el.classList.toggle("chosen", id === u.selected);
    for (const el of stage.parentElement.querySelectorAll(".cast-btn"))
      el.classList.toggle("picked", el.dataset.id === u.selected);
    edges.draw();
  }
  function resize() {
    const size = { width: view.clientWidth, height: view.clientHeight };
    if (!size.width || !size.height) return;
    if (u.canvasSize && !u.autoFit) {
      camera.x += (size.width - u.canvasSize.width) / 2;
      camera.y += (size.height - u.canvasSize.height) / 2;
    }
    u.canvasSize = size;
    reflow();
    draw();
  }
  resize();
  return { draw, fit, zoom, clear, sync, resize };
}
