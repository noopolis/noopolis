// The canvas controller: camera, node dragging, wire drawing between ports and drops from the Add panel.
// React renders the canvas markup; this owns pointer handling on it.
import {
  CANVAS_LIMIT, absolute, arrangeOverview, bounds, compactCanvasWidth, descendants, moveFrame, savedPosition,
  type CanvasBox, type CanvasFrame, type CanvasScene, type Point, type Position, type Rect, type Society,
} from "@noopolis/model";
import { wheelZoomStep } from "../../worlds/contract/index.ts";
import type { PendingPort, ProjectView } from "../shared/index.ts";
import { drawEdges } from "./wires.ts";

// A node the app is about to add, asked where it lands.
export interface DroppedNode { id: string; teamIds?: string[]; parentId?: string | null }
export type DropPosition = (node: DroppedNode) => Position | undefined;

// What the canvas asks of the app.
export interface CanvasActions {
  persist(): void;
  toast(message: string): void;
  connect(from: string, to: string): void;
  drop(action: string, parent: string, position: DropPosition): void;
  dropSkin(id: string, target: string): void;
  dropAsset(id: string, target: string): void;
  dropPreset(id: string, parent: string | null, point: Point | null): void;
}

export interface CanvasGraph {
  draw(): void;
  fit(initial?: boolean): void;
  zoom(step: number, x?: number, y?: number): void;
  clear(): void;
  sync(): void;
  resize(): void;
  // The ports were rendered again after an overview layout: arm the pending one again.
  portsRendered(): void;
}

interface Drag {
  x: number; y: number; cx: number; cy: number; box: CanvasBox | undefined; id: number; moved: boolean;
  mode: "pan" | "link" | "node"; source: PendingPort | null; ox: number; oy: number;
}

const bounded = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const isFrame = (box: CanvasBox): box is CanvasFrame => "children" in box;
const elementOf = (target: EventTarget | null): Element | null => (target instanceof Element ? target : null);
const portSide = (value: string | undefined): PendingPort["side"] => (value === "in" ? "in" : "out");
const pinOf = (el: HTMLElement): PendingPort => ({ id: el.dataset["id"] ?? "", side: portSide(el.dataset["port"]), flank: el.dataset["side"] ?? "" });

export function mountCanvas(
  view: HTMLElement, s: Society, scene: CanvasScene, ui: ProjectView, callbacks: CanvasActions, portsMoved: () => void,
): CanvasGraph {
  const u = ui;
  const scale = (): number => u.canvasZoom ?? 1;
  const world = view.querySelector<HTMLElement>(".world"),
    stage = view.parentElement;
  if (!world || !stage) throw Error("The canvas markup is missing its world or stage.");
  const edges = drawEdges(world, scene, u);
  const nodeEls = new Map(
    [...world.querySelectorAll<HTMLElement>("[data-node], [data-frame]")].map((el) => [el.dataset["node"] || el.dataset["frame"] || "", el]),
  );
  const sharedEls = new Map([...world.querySelectorAll<HTMLElement>("[data-shared]")].map((el) => [el.dataset["shared"] ?? "", el]));
  const camera = (u.camera ??= { x: 0, y: 0 });
  let drag: Drag | null = null,
    suppress = false,
    last: Point = { x: 0, y: 0 },
    pending: PendingPort | null = u.pendingPort ?? null;
  function rect(): DOMRect {
    return view.getBoundingClientRect();
  }
  function point(x: number, y: number): Point {
    const r = rect();
    return { x: (x - r.left - camera.x) / scale(), y: (y - r.top - camera.y) / scale() };
  }
  function groupAt(p: Point): CanvasFrame | undefined {
    return [...scene.frames].reverse().find((v) => {
      const { x, y } = absolute(v);
      return v.node && p.x >= x && p.x <= x + v.w && p.y >= y && p.y <= y + v.h;
    });
  }
  function applyCamera(): void {
    if (!world || !stage) return;
    world.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${scale()})`;
    view.style.backgroundPosition = `${camera.x}px ${camera.y}px`;
    const unit = Math.max(8, 20 * scale());
    view.style.backgroundSize = `${unit}px ${unit}px`;
    const zoomLabel = stage.querySelector("[data-zoom]");
    if (zoomLabel) zoomLabel.textContent = Math.round(scale() * 100) + "%";
  }
  function fit(initial = false): void {
    const r = rect(),
      b = bounds(scene),
      compact = r.width < compactCanvasWidth;
    const overview = scene.frames.some((f) => f.summary);
    let slice: Rect | CanvasBox = initial && compact && scene.frames[0] && !overview ? scene.frames[0] : b;
    const reveal = u.reveal;
    if (reveal && scene.byId.has(reveal)) {
      const ids = descendants(s, reveal);
      const frames = scene.frames.filter((f) => ids.has(f.id)),
        within = (n: { group: CanvasFrame }): boolean => ids.has(n.group.id);
      slice = (compact ? scene.byId.get(reveal) : undefined)
        ?? bounds({ frames, actors: scene.actors.filter(within), shared: scene.shared.filter(within) });
    }
    if ("node" in slice && slice.node) slice = { ...slice, ...absolute(slice) };
    u.reveal = null;
    const top = 64,
      bottom = 54;
    u.canvasZoom = bounded(
      Math.min((r.width - (compact ? 22 : 48)) / slice.w, (r.height - top - bottom) / slice.h),
      0.15,
      1.16,
    );
    camera.x = Math.round((r.width - slice.w * scale()) / 2 - slice.x * scale());
    camera.y = Math.round(top + (r.height - top - bottom - slice.h * scale()) / 2 - slice.y * scale());
    u.autoFit = true;
    applyCamera();
  }
  function zoom(step: number, x?: number, y?: number): void {
    const r = rect(),
      cx = x ?? r.left + r.width / 2,
      cy = y ?? r.top + r.height / 2;
    const p = point(cx, cy);
    u.canvasZoom = bounded(scale() + step, 0.15, 2.6);
    camera.x = cx - r.left - p.x * scale();
    camera.y = cy - r.top - p.y * scale();
    u.autoFit = false;
    applyCamera();
  }
  function draw(): void {
    for (const node of [...scene.frames, ...scene.actors, ...scene.shared]) {
      const el = !isFrame(node) && node.shared ? sharedEls.get(node.group.id + "/" + node.id) : nodeEls.get(node.id);
      if (!el) continue;
      const parent = isFrame(node) ? node.parent : null;
      const pos = parent && !scene.byId.has(parent.id) ? absolute(node) : node;
      if (isFrame(node)) {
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
  function clear(): void {
    pending = null;
    u.pendingPort = null;
    view.classList.remove("connecting");
    for (const el of view.querySelectorAll(".port.armed")) el.classList.remove("armed");
    edges.draft(null);
  }
  function connect(origin: PendingPort, id: string | undefined): void {
    clear();
    if (!id || origin.id === id || id === s.id) return;
    callbacks.connect(origin.side === "out" ? origin.id : id, origin.side === "out" ? id : origin.id);
  }
  function showPending(): void {
    if (!pending || !world) return;
    const pins = [...world.querySelectorAll<HTMLElement>(`.port[data-id="${CSS.escape(pending.id)}"][data-port="${pending.side}"]`)];
    const pin = pins.find((el) => el.dataset["side"] === pending?.flank) || pins[0];
    if (!pin) return clear();
    pending.flank = pin.dataset["side"] ?? "";
    view.classList.add("connecting");
    pin.classList.add("armed");
  }
  function arm(origin: PendingPort): void {
    clear();
    pending = u.pendingPort = origin;
    showPending();
    callbacks.toast("Choose the other agent or group to connect.");
  }
  const target = (el: Element | null | undefined): HTMLElement | null =>
    el?.closest<HTMLElement>("[data-port], [data-drag], [data-shared], [data-frame]") ?? null;
  const under = (e: PointerEvent): HTMLElement | null => target(document.elementFromPoint(e.clientX, e.clientY));
  const targetId = (el: HTMLElement | null): string | undefined => el?.dataset["id"] || el?.dataset["drag"] || el?.dataset["frame"];
  view.addEventListener(
    "click",
    (e) => {
      if (suppress) {
        suppress = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const clicked = elementOf(e.target);
      const el = clicked?.closest<HTMLElement>("[data-port]");
      if (pending) {
        e.stopPropagation();
        e.preventDefault();
        connect(pending, targetId(target(clicked)));
        return;
      }
      if (el) {
        e.stopPropagation();
        arm(pinOf(el));
      }
    },
    true,
  );
  view.onpointerdown = (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    suppress = false;
    const clicked = elementOf(e.target);
    const portEl = clicked?.closest<HTMLElement>("[data-port]"),
      grip = clicked?.closest<HTMLElement>("[data-drag]");
    const box = grip ? scene.byId.get(grip.dataset["drag"] ?? "") : undefined;
    if (pending || (clicked?.closest("button") && !box && !portEl && e.button === 0)) return;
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
      source: portEl ? pinOf(portEl) : null,
      ox: box?.x || 0,
      oy: box?.y || 0,
    };
  };
  function cancel(): void {
    if (drag?.mode === "node" && drag.box) {
      if (isFrame(drag.box)) moveFrame(drag.box, drag.ox, drag.oy);
      else Object.assign(drag.box, { x: drag.ox, y: drag.oy });
      draw();
    }
    drag = null;
    view.classList.remove("dragging");
    edges.draft(null);
  }
  view.onpointermove = (e) => {
    last = point(e.clientX, e.clientY);
    if (pending) edges.draft(pending, last);
    if (!drag) return;
    if (!e.buttons) {
      cancel();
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
    if (drag.mode === "node" && drag.box) {
      u.autoFit = false;
      const x = bounded(Math.round(drag.ox + dx / scale()), -CANVAS_LIMIT, CANVAS_LIMIT);
      const y = bounded(Math.round(drag.oy + dy / scale()), -CANVAS_LIMIT, CANVAS_LIMIT);
      if (isFrame(drag.box)) moveFrame(drag.box, x, y);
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
    if (op.mode === "link" && op.source) {
      edges.draft(null);
      connect(op.source, targetId(under(e)));
    }
    if (op.mode === "node" && op.box?.node) dropNode(op.box, point(e.clientX, e.clientY));
  };
  // A dragged node lands: an agent moves into the group under it, or the node keeps its new position.
  function dropNode(box: CanvasBox, at: Point): void {
    const dest = groupAt(at);
    if (!isFrame(box)) {
      const node = box.node;
      if (dest?.node && dest.id !== (node.teamIds[0] || s.id)) {
        const placed = absolute(box);
        node.teamIds = [dest.id, ...node.teamIds.filter((id) => id !== dest.id)];
        const base = absolute(dest);
        node.position = { x: Math.round(placed.x - base.x), y: Math.round(placed.y - base.y) };
        callbacks.toast(node.name + " placed in " + dest.node.name + ".");
      } else node.position = { x: box.x, y: box.y };
    } else if (box.parent) {
      // Freeze sibling offsets together when an older canvas first gets a local group position.
      for (const sibling of box.parent.children)
        if (sibling.node) sibling.node[sibling.summary ? "overviewPosition" : "position"] = savedPosition(sibling);
    } else if (box.node) box.node[box.summary ? "overviewPosition" : "position"] = { x: box.x, y: box.y };
    callbacks.persist();
  }
  view.onpointercancel = cancel;
  view.onwheel = (e) => {
    e.preventDefault();
    const step = wheelZoomStep(scale(), e, view.clientHeight);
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
  function addDrop(e: DragEvent): void {
    e.preventDefault();
    const action = e.dataTransfer?.getData("application/x-noopolis") ?? "";
    const p = point(e.clientX, e.clientY),
      frame = groupAt(p);
    if (action.startsWith("skin:")) {
      callbacks.dropSkin(action.slice(5), frame?.node?.id || u.focus);
      return;
    }
    if (action.startsWith("asset:")) {
      const actor = elementOf(e.target)?.closest<HTMLElement>("[data-node], [data-shared]");
      callbacks.dropAsset(action.slice(6), actor?.dataset["node"] || actor?.dataset["id"] || frame?.node?.id || u.focus);
      return;
    }
    if (action.startsWith("preset:")) {
      callbacks.dropPreset(action.slice(7), frame?.id || (u.focus === s.id ? null : u.focus), frame ? null : p);
      return;
    }
    if (!["new-person", "new-team"].includes(action)) return;
    callbacks.drop(action, frame?.node?.id || s.id, (node) => {
      if (!node.teamIds) {
        const parent = scene.byId.get(node.parentId ?? "");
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
  const dropSurface = (e: DragEvent): Element | null | undefined => elementOf(e.target)?.closest(".viewport, .empty-canvas");
  stage.ondragover = (e) => {
    if (dropSurface(e) && e.dataTransfer?.types.includes("application/x-noopolis")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };
  stage.ondrop = (e) => {
    if (dropSurface(e)) addDrop(e);
  };
  function reflow(): void {
    const overview = arrangeOverview(scene, view.clientWidth, view.clientHeight);
    view.classList.toggle("compact-overview", !!overview && view.clientWidth < compactCanvasWidth);
    // The overview moved the ports: the pane renders them again and then calls portsRendered.
    if (overview) portsMoved();
    if (pending) showPending();
  }
  function sync(): void {
    if (!stage) return;
    view.classList.toggle("pan-mode", u.tool === "pan");
    for (const button of stage.querySelectorAll<HTMLElement>("[data-action=tool]"))
      button.classList.toggle("on", button.dataset["id"] === u.tool);
    for (const [id, el] of nodeEls) el.classList.toggle("chosen", id === u.selected);
    for (const el of stage.parentElement?.querySelectorAll<HTMLElement>(".cast-btn") ?? [])
      el.classList.toggle("picked", el.dataset["id"] === u.selected);
    edges.draw();
  }
  function resize(): void {
    const size = { width: view.clientWidth, height: view.clientHeight };
    if (!size.width || !size.height) return;
    const previous = u.canvasSize;
    if (isSize(previous) && !u.autoFit) {
      camera.x += (size.width - previous.width) / 2;
      camera.y += (size.height - previous.height) / 2;
    }
    u.canvasSize = size;
    reflow();
    draw();
  }
  function portsRendered(): void {
    if (pending) showPending();
  }
  resize();
  return { draw, fit, zoom, clear, sync, resize, portsRendered };
}

const isSize = (value: unknown): value is { width: number; height: number } =>
  typeof value === "object" && value !== null && "width" in value && "height" in value
  && typeof value.width === "number" && typeof value.height === "number";
