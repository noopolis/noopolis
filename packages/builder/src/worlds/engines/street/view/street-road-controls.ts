import { roadAt, roadFurniture, roadShape, sectionPreview } from "../three/street-road-furniture.ts";
import type { RoadShape, SectionPreview } from "../three/street-road-furniture.ts";
import { drawIcons } from "@noopolis/ui";
import { iconNode } from "../../../shared/view/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";
import type { RoadSection, StreetNetwork } from "../layout/street-path-types.ts";
import type { StreetCut } from "./street-playback-types.ts";

interface RoadTool { kind: string; collection: "roads" | "walkways"; icon: string; hint: string }
// A tool with its button, every section it can close and the ones the live run lets it close now.
interface ToolState extends RoadTool { button: HTMLButtonElement; sections: RoadSection[]; allowed: RoadSection[] }

const tools: RoadTool[] = [
  { kind: "road", collection: "roads", icon: "road", hint: "Traffic reroutes around it" },
  { kind: "walkway", collection: "walkways", icon: "footsteps", hint: "People walk around it" },
];
let nextHint = 0;
const sameIds = (a: readonly string[] | undefined, b: readonly string[] | undefined): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((id, i) => id === b[i]));
const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : undefined;

// The failed section and the reason, from the detail of a noopolis-road-error event.
function roadError(detail: unknown): { id?: string; message?: string } {
  if (!detail || typeof detail !== "object") return {};
  const id: unknown = "id" in detail ? detail.id : undefined, message: unknown = "message" in detail ? detail.message : undefined;
  return { ...(typeof id === "string" && { id }), ...(typeof message === "string" && { message }) };
}

// The part of a live frame the road tools read.
export type RoadFrame = Readonly<Record<string, unknown>>;

export interface RoadControls {
  readonly editing: boolean;
  observe(frame: RoadFrame | null | undefined): void;
  hover(scene: CityMesh, camera: SceneCamera, base: StreetCut | undefined, movedCamera: boolean): void;
  tap(scene: CityMesh, camera: SceneCamera | undefined, x: number, y: number, base: StreetCut | undefined): boolean;
  decorate(base: StreetCut | undefined): StreetCut | undefined;
  dispose(): void;
}

export function streetRoadControls(canvas: HTMLCanvasElement, toolbar: HTMLElement, network: Pick<StreetNetwork, "roads" | "walkways"> | undefined,
  redraw: () => void): RoadControls {
  const wrongPlace = (): never => { throw Error("The road tools need a canvas inside its world pane"); };
  const space: HTMLElement = canvas.parentElement ?? wrongPlace(), pane: HTMLElement = space.parentElement ?? wrongPlace();
  const description = space.getAttribute("aria-describedby");
  const verb = matchMedia("(pointer: coarse)").matches ? "Tap" : "Click";
  const palette = document.createElement("div"), status = document.createElement("output");
  palette.className = "street-tool-palette";
  palette.setAttribute("role", "group"); palette.setAttribute("aria-label", "Close a section");
  const heading = document.createElement("h3"); heading.textContent = "Streets"; heading.setAttribute("aria-hidden", "true"); palette.append(heading);
  status.className = "street-edit-status"; status.id = "street-edit-status-" + ++nextHint;
  status.setAttribute("aria-live", "polite"); status.setAttribute("aria-label", "Street edit status");
  status.setAttribute("aria-atomic", "true"); status.hidden = true;
  const definitions = tools.map((def): ToolState => {
    const button = document.createElement("button");
    button.type = "button"; button.dataset["streetTool"] = def.kind;
    const label = "Close " + def.kind;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", "false"); button.setAttribute("aria-describedby", status.id);
    button.title = "Close or reopen a " + def.kind;
    const text = document.createElement("span"), title = document.createElement("b"), hint = document.createElement("small");
    title.textContent = "Close a " + def.kind;
    hint.textContent = def.hint;
    text.append(title, hint);
    button.append(iconNode(def.icon), text);
    const sections = (network?.[def.collection] || []).filter(s => s.halfWidth > 0 && s.points.some((point, i, points) =>
      i > 0 && (point[0] !== points[i - 1]![0] || point[2] !== points[i - 1]![2]))).map(s => ({ ...s, kind: def.kind }));
    const tool: ToolState = { ...def, button, sections, allowed: [] };
    button.onclick = () => activate(tool === active ? null : tool);
    return tool;
  });
  const pending = new Map<string, boolean>(), errors = new Map<string, string>(), inertLayers = new Set<HTMLElement>();
  const abort = new AbortController(), { signal } = abort;
  let active: ToolState | null | undefined, selected: RoadShape | null | undefined, cursor: [number, number] | null | undefined;
  const shapes = new WeakMap<RoadSection, RoadShape>();
  const shape = (section: RoadSection): RoadShape => {
    let ready = shapes.get(section);
    if (!ready) shapes.set(section, ready = roadShape(section));
    return ready;
  };
  let selectable: RoadShape[] = [];
  let pointerDirty = false, sections: RoadSection[] = [], ids: string[] | undefined, closures: string[] | undefined, tick: number | undefined, nextPass = false;
  let closed = new Set<string>(), barriers: CityMesh | null | undefined, preview: SectionPreview | null | undefined;
  let lastBase: StreetCut | undefined, composite: StreetCut | null | undefined;

  function report(): void {
    if (!active) return;
    const id = selected?.id, blocked = id !== undefined && closed.has(id), state = blocked ? "closed" : "open";
    let text = verb + " a " + active.kind + " to close or reopen it. Arrow keys select, Enter applies.";
    if (id && selected) {
      text = errors.get(id) || (pending.has(id) ? (pending.get(id) ? "Closing " : "Reopening ") + selected.label + "…"
        : selected.label + (nextPass ? " will be " + state + " on the next pass." : " is " + state + ".") +
          " " + verb + (blocked ? " or press Enter to reopen." : " or press Enter to close."));
    }
    status.dataset["state"] = !id ? "idle" : pending.has(id) ? "pending" : errors.has(id) ? "error" : state;
    if (status.textContent !== text) status.textContent = text;
  }
  function select(section: RoadShape | null | undefined, paint = true): void {
    const next = section || null;
    if (selected === next) return;
    selected = next;
    if (next) pane.dataset["highlightedSection"] = next.id;
    else delete pane.dataset["highlightedSection"];
    preview = sectionPreview(next, !!next && closed.has(next.id)); composite = null;
    report();
    if (paint) redraw();
  }
  function activate(tool: ToolState | null, focus = true): void {
    const before = active;
    if (before === tool) return;
    cursor = null; pointerDirty = false;
    before?.button.setAttribute("aria-pressed", "false");
    active = tool; selectable = tool?.allowed.map(shape) ?? []; select(null, false);
    if (tool) {
      pane.dataset["streetTool"] = tool.kind;
      space.setAttribute("aria-describedby", [description, status.id].filter(Boolean).join(" "));
      tool.button.setAttribute("aria-pressed", "true");
      for (const layer of space.querySelectorAll<HTMLElement>(".orbit-nodes, .floor-landings"))
        if (!layer.inert) { inertLayers.add(layer); layer.inert = true; }
      if (focus) space.focus({ preventScroll: true });
    } else {
      delete pane.dataset["streetTool"];
      if (description) space.setAttribute("aria-describedby", description); else space.removeAttribute("aria-describedby");
      for (const layer of inertLayers) layer.inert = false;
      inertLayers.clear();
      if (focus) before?.button.focus({ preventScroll: true });
    }
    status.hidden = !tool;
    if (before) drawIcons(before.button);
    if (tool) { drawIcons(tool.button); report(); }
    redraw();
  }
  function request(section: RoadShape | null | undefined): void {
    if (!section || pending.has(section.id)) return;
    const desired = !closed.has(section.id);
    pending.set(section.id, desired); errors.delete(section.id); report();
    canvas.dispatchEvent(new CustomEvent("noopolis-road-change", {
      bubbles: true, detail: { id: section.id, closed: desired },
    }));
  }
  function point(event: PointerEvent): void {
    const target = event.target;
    if (!active || (target instanceof Element && target.closest("button"))) return;
    cursor = [event.clientX, event.clientY]; pointerDirty = true; redraw();
  }
  function clearPointer(): void {
    if (!active || !cursor) return;
    cursor = null; pointerDirty = false; select(null);
  }
  space.addEventListener("pointermove", point, { signal });
  space.addEventListener("pointerdown", point, { signal });
  space.addEventListener("pointerleave", clearPointer, { signal });
  space.addEventListener("pointercancel", clearPointer, { signal });
  pane.addEventListener("keydown", event => {
    if (!active || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); activate(null); return; }
    if (event.target !== space) return;
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"], key = keys.indexOf(event.key);
    if (key < 0 && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault(); event.stopPropagation();
    cursor = null; pointerDirty = false;
    const options = selectable;
    if (!options.length) return;
    if (key >= 0) {
      const i = selected ? options.indexOf(selected) : -1, step = key < 2 ? 1 : -1;
      select(options[i < 0 ? (step > 0 ? 0 : options.length - 1) : (i + step + options.length) % options.length]);
    } else if (selected && !event.repeat) request(selected);
  }, { signal, capture: true });
  canvas.addEventListener("noopolis-road-error", event => {
    const { id, message } = roadError(event instanceof CustomEvent ? event.detail : undefined);
    if (id === undefined || !pending.delete(id)) return;
    errors.set(id, message || "The simulation could not apply this change.");
    report();
  }, { signal });
  window.addEventListener("noopolis:world-mode", event => {
    const mode = event instanceof CustomEvent ? (event.detail as { mode?: string } | null)?.mode : undefined;
    if (mode === "live" && active) activate(null, false);
  }, { signal });
  function available(known: readonly string[] | undefined): void {
    const allowed = new Set(known);
    for (const def of definitions) {
      def.allowed = def.sections.filter(s => allowed.has(s.id));
      if (def.allowed.length) palette.append(def.button);
      else def.button.remove();
    }
    sections = definitions.flatMap(def => def.allowed);
    if (active) selectable = active.allowed.map(shape);
    if (active && !active.allowed.length) activate(null, false);
    else if (selected && !allowed.has(selected.id)) select(null, false);
    for (const id of pending.keys()) if (!allowed.has(id)) pending.delete(id);
    if (sections.length && !palette.isConnected) {
      (toolbar.closest(".city-toolbar")?.querySelector('[data-city-panel="act"]') || toolbar).append(palette);
      pane.append(status);
    } else if (!sections.length) { palette.remove(); status.remove(); }
    drawIcons(palette);
  }
  return {
    get editing() { return !!active; },
    observe(frame) {
      const nextIds = strings(frame?.["roadSections"]), nextClosed = strings(frame?.["closedRoads"]);
      const enabled = Array.isArray(frame?.["roadSections"]) && Array.isArray(frame?.["closedRoads"]);
      const nextTick = typeof frame?.["tick"] === "number" ? frame["tick"] : undefined;
      const rewound = pending.size > 0 && nextTick !== undefined && tick !== undefined && nextTick < tick, phase = enabled && frame?.["roadsNextPass"] === true;
      const phaseChanged = phase !== nextPass;
      tick = nextTick; nextPass = phase;
      const newIds = !sameIds(ids, enabled ? nextIds : undefined);
      if (!newIds && sameIds(closures, enabled ? nextClosed : undefined) && !rewound) { if (phaseChanged) report(); return; }
      if (rewound || !enabled) { pending.clear(); errors.clear(); }
      ids = enabled ? nextIds : undefined; closures = enabled ? nextClosed : undefined; closed = new Set(closures);
      if (newIds) available(ids);
      for (const [id, desired] of pending) if (closed.has(id) === desired) pending.delete(id);
      for (const def of definitions) {
        const key = def.kind === "road" ? "closedRoads" : "closedWalkways";
        if (def.allowed.length) pane.dataset[key] = String(def.allowed.filter(s => closed.has(s.id)).length);
        else delete pane.dataset[key];
      }
      barriers = roadFurniture(closed.size ? sections.filter(s => closed.has(s.id)).map(shape) : [], closed);
      preview = sectionPreview(selected, !!selected && closed.has(selected.id)); composite = null;
      report();
    },
    hover(scene, camera, base, movedCamera) {
      if (!active || !cursor || (!pointerDirty && !movedCamera)) return;
      pointerDirty = false;
      // Floating tools cover the render; a road under one of them is not under the pointer.
      const r = space.getBoundingClientRect(), x = cursor[0] - r.left, y = cursor[1] - r.top;
      const under = document.elementFromPoint(cursor[0], cursor[1]);
      select(under && space.contains(under) && x >= 0 && y >= 0 && x <= r.width && y <= r.height
        ? roadAt(selectable, barriers, scene, camera, x, y, base) : null, false);
    },
    tap(scene, camera, x, y, base) {
      if (!active) return false;
      const section = camera && roadAt(selectable, barriers, scene, camera, x, y, base);
      select(section); request(section);
      return true;
    },
    decorate(base) {
      if (!barriers && !preview) return base;
      if (composite && lastBase === base && composite.hidden === base?.hidden) return composite;
      const source = base || { first: 0, end: 0, layers: [] };
      lastBase = base;
      const layers = [...source.layers];
      if (barriers) layers.push({ mesh: barriers, alpha: 1 });
      if (preview) layers.push(preview);
      composite = { ...source, ...(!base && { streetScenery: true, staticBackdrop: barriers }), preview, layers };
      return composite;
    },
    dispose() {
      abort.abort();
      if (description) space.setAttribute("aria-describedby", description); else space.removeAttribute("aria-describedby");
      for (const layer of inertLayers) layer.inert = false;
      for (const key of ["streetTool", "highlightedSection", "closedRoads", "closedWalkways"]) delete pane.dataset[key];
      palette.remove(); status.remove();
    },
  };
}
