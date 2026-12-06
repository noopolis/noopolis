// The hierarchy world view: walks the group tree (open, zoom in and out, path, pages), keeps the node
// buttons over the three.js drawing and hands live frames to the sprite overlay.
import { orbitScope, projectCamera, type OrbitNode, type OrbitScope, type Society } from "@noopolis/model";
import type { WorldActions, WorldInspect, WorldUi, WorldView } from "../../../contract/world-engine.ts";
import { drawIcons } from "../../../../ui/index.ts";
import { bindOrbitInput } from "../../../shared/view/orbit-input.ts";
import { orbitFloorPivot, panForOrbitPivot } from "../../../shared/three/orbit-camera.ts";
import { cameraFlight } from "../../../shared/view/camera-flight.ts";
import { drawRobotAvatars } from "../../../shared/view/robot-avatars.ts";
import { orbitLayout, type OrbitLayoutResult } from "../layout/orbit-layout.ts";
import { orbitFrame, type DrawnNode, type OrbitPose } from "../three/orbit-frame.ts";
import { orbitRenderer } from "../three/orbit-renderer.ts";
import { nodeControl, pathControls } from "./orbit-controls.ts";
import { placeNodes } from "./orbit-labels.ts";
import { graphLive } from "./live.ts";

// The view state fields this engine keeps its camera and place in.
export interface OrbitUi extends WorldUi, OrbitPose { zoom: number; orbitPage: number; orbitMembers: boolean }
interface Flight { start(pose: (t: number) => void, done?: () => void): void; cancel(): void }

const call = (action: unknown, ...args: unknown[]): unknown => (typeof action === "function" ? action(...args) : undefined);
const find = <T extends Element>(root: Element | null | undefined, selector: string, type: new () => T, up = false): T => {
  const el = up ? root?.closest(selector) : root?.querySelector(selector);
  if (!(el instanceof type)) throw Error("The world pane has no " + selector);
  return el;
};

export function orbitView(canvas: HTMLCanvasElement, s: Society, u: OrbitUi, inspect: WorldInspect, actions: WorldActions): WorldView {
  const home = projectCamera(s);
  const space = find(canvas, ".orbit-space", HTMLElement, true), stage = space.parentElement?.parentElement;
  const layer = find(space, ".orbit-nodes", HTMLElement), path = find(stage, ".orbit-path", HTMLElement);
  const pages = find(stage, ".orbit-pages", HTMLElement), badge = stage?.querySelector("[data-zoom]");
  const prev = find(pages, '[data-orbit-page="-1"]', HTMLButtonElement), next = find(pages, '[data-orbit-page="1"]', HTMLButtonElement);
  const abort = new AbortController(), { signal } = abort;
  const flight: Flight = cameraFlight(signal, space.parentElement ?? undefined), live = graphLive(canvas, s), renderer = orbitRenderer(canvas);
  let scene: OrbitScope, layout: OrbitLayoutResult | null = null, sizeKey = "", hovered: string | null = null;
  let hits: DrawnNode[] = [], elements = new Map<string, HTMLElement>();

  function load(): void {
    scene = orbitScope(s, u.focus, u.orbitMembers);
    path.hidden = scene.trail.length === 1 && !scene.membersOnly;
    path.replaceChildren(...pathControls(scene));
    drawIcons(path);
    path.scrollLeft = path.scrollWidth;
    layout = null;
    hovered = null;
  }
  function relayout(w: number, h: number): HTMLElement | undefined {
    const active = document.activeElement?.closest<HTMLElement>("[data-orbit-id]")?.dataset.orbitId;
    hovered = null;
    const fresh = orbitLayout(scene, w, h, u.orbitPage, home);
    layout = fresh;
    u.orbitPage = fresh.page;
    sizeKey = w + "/" + h + "/" + fresh.page;
    const entries = new Map(scene.nodes.map((n) => [n.id, n]));
    const shown = fresh.points.flatMap((p, i) => {
      const entry: OrbitNode | undefined = entries.get(p.id);
      return entry ? [nodeControl(s, entry, i === 0)] : [];
    });
    layer.replaceChildren(...shown);
    elements = new Map(shown.map((el) => [el.dataset.orbitId ?? "", el]));
    drawRobotAvatars(layer);
    pages.hidden = fresh.pages <= 1;
    prev.disabled = !fresh.page;
    next.disabled = fresh.page >= fresh.pages - 1;
    const output = pages.querySelector("output");
    if (output) output.textContent = fresh.first + 1 + "–" + (fresh.first + fresh.points.length - 1) + " of " + fresh.total;
    return active ? elements.get(active) ?? space : undefined;
  }
  function draw(): void {
    const w = space.clientWidth, h = space.clientHeight;
    if (!w || !h) return;
    const restoreFocus = !layout || w + "/" + h + "/" + u.orbitPage !== sizeKey ? relayout(w, h) : undefined;
    if (!layout) return;
    const frame = orbitFrame(u, scene, layout, w, h, hovered);
    renderer.paint(frame, u, w, h);
    placeNodes(frame, elements, w, h, canvas);
    hits = frame.visible;
    live.paint(u, hits, scene.owner.id, elements);
    if (badge) badge.textContent = Math.round(u.zoom * 100) + "%";
    restoreFocus?.focus({ preventScroll: true });
  }
  function go(id: string, members = false, scale = 1, origin?: DrawnNode): void {
    flight.cancel();
    u.focus = id === scene.root.id ? s.id : id;
    u.orbitMembers = members;
    u.orbitPage = 0;
    u.orbitPan = { x: 0, y: 0 };
    u.zoom = scale;
    load();
    draw();
    const owner = origin && hits.find((hit) => hit.id === scene.owner.id);
    if (origin && owner) {
      const startZoom = (scale * origin.body.w) / owner.body.w;
      const cx = space.clientWidth / 2, cy = space.clientHeight / 2;
      const dx = origin.x - cx - ((owner.x - cx) * startZoom) / scale;
      const dy = origin.y - cy - ((owner.y - cy) * startZoom) / scale;
      flight.start((t) => {
        u.zoom = startZoom * (scale / startZoom) ** t;
        u.orbitPan = { x: dx * (1 - t), y: dy * (1 - t) };
        draw();
      });
    }
    call(actions.focusChanged);
  }
  function up(): boolean {
    const parent = scene.trail.at(-2);
    if (scene.membersOnly) go(scene.owner.id, false, 1.12);
    else if (parent) go(parent.id, false, 1.12);
    else return false;
    return true;
  }
  const expandable = (n: OrbitNode | undefined): boolean =>
    !!n && n.id !== scene.owner.id && n.type !== "person" && !!(n.count || s.teams.some((t) => t.parentId === n.id));
  function enter(n: { id: string; type: string }, origin?: DrawnNode): void {
    go(n.type === "members" ? scene.owner.id : n.id, n.type === "members", 1, origin);
  }
  function open(id: string): void {
    const n = scene.nodes.find((node) => node.id === id);
    if (!n) return;
    const origin = hits.find((hit) => hit.id === id);
    if (origin && n.type !== "person" && n.type !== "members" && !call(actions.sameSkin, id)) {
      const zoom = u.zoom, pan = { ...u.orbitPan };
      const dx = origin.x - space.clientWidth / 2 - pan.x, dy = origin.y - space.clientHeight / 2 - pan.y;
      flight.start((t) => {
        const gain = 1.6 ** t;
        u.zoom = zoom * gain;
        u.orbitPan = { x: pan.x * (1 - t) - dx * gain * t, y: pan.y * (1 - t) - dy * gain * t };
        draw();
      }, () => {
        u.focus = id;
        inspect(id, false);
      });
      return;
    }
    if (!expandable(n)) {
      inspect(id, true);
      return;
    }
    enter(n, origin);
    inspect(scene.owner.id, false, true, true);
  }
  function zoom(delta: number, pivot?: { x: number; y: number }, targetId?: string): void {
    flight.cancel();
    if (!delta) return;
    const w = space.clientWidth, h = space.clientHeight, p = pivot || { x: w / 2, y: h / 2 };
    const scale = Math.min(3.1, Math.max(0.48, u.zoom + delta));
    if (delta < 0 && scale <= 0.8 && up()) return;
    if (delta > 0 && scale >= 1.55 && !scene.tiny) {
      const candidates = hits.filter((hit) => expandable(hit.entry));
      const distance = (n: DrawnNode): number => Math.hypot(n.x - p.x, n.y - p.y) + 0.12 * Math.hypot(n.x - w / 2, n.y - h / 2) - 0.08 * n.z;
      const target = candidates.find((n) => n.id === targetId) || candidates.sort((a, b) => distance(a) - distance(b))[0];
      if (target) return enter(target);
    }
    const ratio = scale / u.zoom;
    u.orbitPan.x += (p.x - w / 2 - u.orbitPan.x) * (1 - ratio);
    u.orbitPan.y += (p.y - h / 2 - u.orbitPan.y) * (1 - ratio);
    u.zoom = scale;
    draw();
  }
  function fit(): void {
    Object.assign(u, home);
    go(scene.root.id);
  }
  function highlight(e: Event): void {
    const id = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-orbit-id]")?.dataset.orbitId ?? null : null;
    if (hovered !== id && !space.classList.contains("dragging")) {
      hovered = id;
      draw();
    }
  }
  function clearHighlight(e: Event): void {
    const to = e instanceof FocusEvent || e instanceof MouseEvent ? e.relatedTarget : null;
    if (!(to instanceof Element && to.closest("[data-orbit-id]")) && hovered) {
      hovered = null;
      draw();
    }
  }
  for (const type of ["pointerover", "focusin"]) layer.addEventListener(type, highlight, { signal });
  for (const type of ["pointerout", "focusout"]) layer.addEventListener(type, clearHighlight, { signal });
  path.addEventListener("click", (e) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-orbit-path]") : null;
    if (!button) return;
    go(button.dataset.orbitPath ?? "");
    space.focus({ preventScroll: true });
  }, { signal });
  pages.addEventListener("click", (e) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("[data-orbit-page]") : null;
    if (!button || button.disabled) return;
    u.orbitPage += Number(button.dataset.orbitPage);
    draw();
    (button.disabled ? (button === prev ? next : prev) : button).focus();
  }, { signal });
  const tools = stage?.querySelector<HTMLElement>(".orbit-tools");
  if (!tools) throw Error("The world pane has no camera tools");
  let orbitPivot: { x: number; y: number; z: number } | null = null;
  function orbitStart(): void {
    orbitPivot = layout ? orbitFloorPivot(u, layout.unit * u.zoom, u.orbitPan) : null;
  }
  function orbit(): void {
    if (!orbitPivot || !layout) return;
    const pan = panForOrbitPivot(orbitPivot, u, layout.unit * u.zoom);
    if (pan) u.orbitPan = pan;
  }
  bindOrbitInput(space, u, tools, { draw, zoom, open, fit, up, interrupt: flight.cancel, orbitStart, orbit }, signal);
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
    followAgent(id) {
      const person = s.people.find((p) => p.id === id);
      if (!person) return false;
      const teamId = person.teamIds[0];
      if (teamId) go(teamId, true);
      inspect(person.id, true, true, true);
      return true;
    },
    visitPlace(id) {
      if (id !== s.id && !s.teams.some((t) => t.id === id)) return false;
      go(id);
      inspect(id, false, true, true);
      return true;
    },
    memory: renderer.memory,
    dispose() {
      abort.abort();
      live.dispose();
      renderer.dispose();
    },
  };
}
