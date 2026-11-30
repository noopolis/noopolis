// @ts-nocheck
import { roadAt, roadFurniture, roadShape, sectionPreview } from "../three/street-road-furniture.ts";
import { drawIcons, iconMarkup as icon } from "../../../../ui/index.ts";

const tools = [
  { kind: "road", collection: "roads", icon: "road", hint: "Traffic reroutes around it" },
  { kind: "walkway", collection: "walkways", icon: "footsteps", hint: "People walk around it" },
];
let nextHint = 0;
const sameIds = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((id, i) => id === b[i]));

export function streetRoadControls(canvas, toolbar, network, redraw) {
  const space = canvas.parentElement, pane = space.parentElement, description = space.getAttribute("aria-describedby");
  const verb = matchMedia("(pointer: coarse)").matches ? "Tap" : "Click";
  const palette = document.createElement("div"), status = document.createElement("output");
  palette.className = "street-tool-palette";
  palette.setAttribute("role", "group"); palette.setAttribute("aria-label", "Close a section");
  const heading = document.createElement("h3"); heading.textContent = "Streets"; heading.setAttribute("aria-hidden", "true"); palette.append(heading);
  status.className = "street-edit-status"; status.id = "street-edit-status-" + ++nextHint;
  status.setAttribute("aria-live", "polite"); status.setAttribute("aria-label", "Street edit status");
  status.setAttribute("aria-atomic", "true"); status.hidden = true;
  const definitions = tools.map(def => {
    const button = document.createElement("button");
    button.type = "button"; button.dataset.streetTool = def.kind;
    const label = "Close " + def.kind;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", "false"); button.setAttribute("aria-describedby", status.id);
    button.title = "Close or reopen a " + def.kind;
    button.innerHTML = icon(def.icon) + "<span><b>Close a " + def.kind + "</b><small>" + def.hint + "</small></span>";
    const sections = (network?.[def.collection] || []).filter(s => s.points?.length > 1 && s.halfWidth > 0)
      .map(s => roadShape({ ...s, kind: def.kind })).filter(s => s.length > 0);
    const tool = { ...def, button, sections, allowed: [] };
    button.onclick = () => activate(tool === active ? null : tool);
    return tool;
  });
  const pending = new Map(), errors = new Map(), inertLayers = new Set();
  const abort = new AbortController(), { signal } = abort;
  let active, selected, cursor, pointerDirty = false, sections = [], ids, closures, tick, nextPass = false;
  let closed = new Set(), barriers, preview, lastBase, composite;

  function report() {
    if (!active) return;
    const id = selected?.id, blocked = closed.has(id), state = blocked ? "closed" : "open";
    let text = verb + " a " + active.kind + " to close or reopen it. Arrow keys select, Enter applies.";
    if (id) {
      text = errors.get(id) || (pending.has(id) ? (pending.get(id) ? "Closing " : "Reopening ") + selected.label + "…"
        : selected.label + (nextPass ? " will be " + state + " on the next pass." : " is " + state + ".") +
          " " + verb + (blocked ? " or press Enter to reopen." : " or press Enter to close."));
    }
    status.dataset.state = !id ? "idle" : pending.has(id) ? "pending" : errors.has(id) ? "error" : state;
    if (status.textContent !== text) status.textContent = text;
  }
  function select(section, paint = true) {
    const next = section || null;
    if (selected === next) return;
    selected = next;
    if (next) pane.dataset.highlightedSection = next.id;
    else delete pane.dataset.highlightedSection;
    preview = sectionPreview(next, next && closed.has(next.id)); composite = null;
    report();
    if (paint) redraw();
  }
  function activate(tool, focus = true) {
    const before = active;
    if (before === tool) return;
    cursor = null; pointerDirty = false;
    before?.button.setAttribute("aria-pressed", "false");
    active = tool; select(null, false);
    if (tool) {
      pane.dataset.streetTool = tool.kind;
      space.setAttribute("aria-describedby", [description, status.id].filter(Boolean).join(" "));
      tool.button.setAttribute("aria-pressed", "true");
      for (const layer of space.querySelectorAll(".orbit-nodes, .floor-landings"))
        if (!layer.inert) { inertLayers.add(layer); layer.inert = true; }
      if (focus) space.focus({ preventScroll: true });
    } else {
      delete pane.dataset.streetTool;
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
  function request(section) {
    if (!section || pending.has(section.id)) return;
    const desired = !closed.has(section.id);
    pending.set(section.id, desired); errors.delete(section.id); report();
    canvas.dispatchEvent(new CustomEvent("noopolis-road-change", {
      bubbles: true, detail: { id: section.id, closed: desired },
    }));
  }
  function point(event) {
    if (!active || event.target.closest("button")) return;
    cursor = [event.clientX, event.clientY]; pointerDirty = true; redraw();
  }
  function clearPointer() {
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
    const options = active.allowed;
    if (!options.length) return;
    if (key >= 0) {
      const i = options.indexOf(selected), step = key < 2 ? 1 : -1;
      select(options[i < 0 ? (step > 0 ? 0 : options.length - 1) : (i + step + options.length) % options.length]);
    } else if (selected && !event.repeat) request(selected);
  }, { signal, capture: true });
  canvas.addEventListener("noopolis-road-error", event => {
    const { id, message } = event.detail || {};
    if (!pending.delete(id)) return;
    errors.set(id, message || "The simulation could not apply this change.");
    report();
  }, { signal });
  function available(known) {
    const allowed = new Set(known);
    for (const def of definitions) {
      def.allowed = def.sections.filter(s => allowed.has(s.id));
      if (def.allowed.length) palette.append(def.button);
      else def.button.remove();
    }
    sections = definitions.flatMap(def => def.allowed);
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
      const enabled = Array.isArray(frame?.roadSections) && Array.isArray(frame.closedRoads);
      const nextIds = enabled ? frame.roadSections : undefined, nextClosed = enabled ? frame.closedRoads : undefined;
      const rewound = pending.size && frame?.tick < tick, phase = enabled && frame.roadsNextPass === true;
      const phaseChanged = phase !== nextPass;
      tick = frame?.tick; nextPass = phase;
      const newIds = !sameIds(ids, nextIds);
      if (!newIds && sameIds(closures, nextClosed) && !rewound) { if (phaseChanged) report(); return; }
      if (rewound || !enabled) { pending.clear(); errors.clear(); }
      ids = nextIds; closures = nextClosed; closed = new Set(closures);
      if (newIds) available(ids);
      for (const [id, desired] of pending) if (closed.has(id) === desired) pending.delete(id);
      for (const def of definitions) {
        const key = def.kind === "road" ? "closedRoads" : "closedWalkways";
        if (def.allowed.length) pane.dataset[key] = String(def.allowed.filter(s => closed.has(s.id)).length);
        else delete pane.dataset[key];
      }
      barriers = roadFurniture(sections, closed);
      preview = sectionPreview(selected, selected && closed.has(selected.id)); composite = null;
      report();
    },
    hover(scene, camera, base, movedCamera) {
      if (!active || !cursor || (!pointerDirty && !movedCamera)) return;
      pointerDirty = false;
      // Floating tools cover the render; a road under one of them is not under the pointer.
      const r = space.getBoundingClientRect(), x = cursor[0] - r.left, y = cursor[1] - r.top;
      const under = document.elementFromPoint(cursor[0], cursor[1]);
      select(under && space.contains(under) && x >= 0 && y >= 0 && x <= r.width && y <= r.height
        ? roadAt(active.allowed, barriers, scene, camera, x, y, base) : null, false);
    },
    tap(scene, camera, x, y, base) {
      if (!active) return false;
      const section = camera && roadAt(active.allowed, barriers, scene, camera, x, y, base);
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
