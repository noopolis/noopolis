import { roadAt, roadFurniture, roadShape } from "./street-road-furniture.js";
import { drawIcons, icon } from "./visuals.js";

let nextPanel = 0;
const sameIds = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((id, i) => id === b[i]));

export function streetRoadControls(canvas, toolbar, sections, redraw) {
  const pane = toolbar.parentElement, space = canvas.parentElement;
  const physical = new Map((sections || []).filter(r => r.points?.length > 1 && r.halfWidth > 0)
    .map(r => [r.id, roadShape(r)]));
  const toggle = document.createElement("button"), panel = document.createElement("section");
  toggle.type = "button";
  toggle.dataset.cityRoads = "";
  toggle.title = "Open road controls";
  toggle.setAttribute("aria-label", "Roads");
  toggle.setAttribute("aria-expanded", "false");
  toggle.innerHTML = icon("road") + "<span>Roads</span>";
  panel.id = "road-controls-" + ++nextPanel;
  toggle.setAttribute("aria-controls", panel.id);
  panel.className = "city-road-panel";
  panel.setAttribute("aria-label", "Road controls");
  panel.hidden = true;
  panel.innerHTML = '<header><strong>Road closures</strong><button type="button" aria-label="Close road controls">' +
    icon("x") + '</button></header><p>Click a street or choose one below to close or reopen it to cars, buses and carts.</p>' +
    '<select aria-label="Road section"></select><output aria-live="polite" aria-atomic="true"></output>' +
    '<button type="button" data-road-action></button>';
  const select = panel.querySelector("select"), status = panel.querySelector("output");
  const action = panel.querySelector("[data-road-action]"), done = panel.querySelector("header button");
  const abort = new AbortController(), { signal } = abort;
  let roads = [], ids, closures, selected, closed = new Set(), furniture;
  let lastBase, composite, editing = false, nextPass = false, tick;
  const pending = new Map(), errors = new Map(), inertLayers = new Set();

  function updateStatus() {
    if (!selected) return;
    const id = selected.id, blocked = closed.has(id), waiting = pending.has(id);
    const state = blocked ? "closed" : "open";
    const text = errors.get(id) || (waiting
      ? (pending.get(id) ? "Closing " : "Reopening ") + selected.label + "…"
      : selected.label + (nextPass ? " will be " + state + " on the next pass." : " is " + state + "."));
    if (status.textContent !== text) status.textContent = text;
    status.dataset.state = waiting ? "pending" : blocked ? "closed" : "open";
    // A pending native request keeps keyboard focus here so Escape still reaches the panel.
    action.setAttribute("aria-disabled", String(waiting));
    action.textContent = blocked ? "Reopen road" : "Close road";
  }

  function geometry() {
    furniture = roadFurniture(roads, editing ? selected : null, closed);
    composite = null;
  }
  function choose(road) {
    if (!road || road === selected) return;
    selected = road;
    select.value = road.id;
    updateStatus();
    geometry();
    redraw();
  }
  function request(road) {
    if (!road) return;
    choose(road);
    if (pending.has(road.id)) return;
    const desired = !closed.has(road.id);
    errors.delete(road.id);
    pending.set(road.id, desired);
    updateStatus();
    canvas.dispatchEvent(new CustomEvent("noopolis-road-change", {
      bubbles: true, detail: { id: road.id, closed: desired },
    }));
  }
  function position() {
    if (!editing) return;
    const anchor = toggle.getBoundingClientRect(), box = pane.getBoundingClientRect();
    panel.style.left = Math.max(6, Math.min(anchor.left - box.left, box.width - panel.offsetWidth - 6)) + "px";
    panel.style.top = anchor.bottom - box.top + 6 + "px";
  }
  const resize = new ResizeObserver(position);
  function expand(next, focus = true) {
    if (editing === next) return;
    editing = next;
    panel.hidden = !next;
    pane.toggleAttribute("data-road-editing", next);
    toggle.setAttribute("aria-expanded", String(next));
    toggle.title = next ? "Close road controls" : "Open road controls";
    drawIcons(toggle);
    if (next) {
      for (const layer of space.querySelectorAll(".orbit-nodes, .floor-landings"))
        if (!layer.inert) { inertLayers.add(layer); layer.inert = true; }
      position();
      resize.observe(pane);
      if (focus) select.focus({ preventScroll: true });
    } else {
      resize.disconnect();
      for (const layer of inertLayers) layer.inert = false;
      inertLayers.clear();
      if (focus) toggle.focus({ preventScroll: true });
    }
    geometry();
    redraw();
  }
  toggle.onclick = () => expand(!editing);
  done.onclick = () => expand(false);
  action.onclick = () => request(selected);
  select.onchange = () => choose(physical.get(select.value));
  pane.addEventListener("keydown", event => {
    if (editing && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      expand(false);
    }
  }, { signal });
  canvas.addEventListener("noopolis-road-error", event => {
    const { id, message } = event.detail || {};
    if (!pending.delete(id)) return;
    errors.set(id, message || "The simulation could not change this road.");
    updateStatus();
  }, { signal });

  return {
    get editing() { return editing; },
    observe(frame) {
      const available = Array.isArray(frame?.closedRoads) && Array.isArray(frame.roadSections);
      const nextIds = available ? frame.roadSections : undefined;
      const nextClosed = available ? frame.closedRoads : undefined;
      const rewound = pending.size && frame?.tick < tick;
      tick = frame?.tick;
      const upcoming = available && frame.roadsNextPass === true, phaseChanged = nextPass !== upcoming;
      nextPass = upcoming;
      if (sameIds(ids, nextIds) && sameIds(closures, nextClosed) && !rewound) {
        if (phaseChanged) updateStatus();
        return;
      }
      const changed = !sameIds(ids, nextIds);
      ids = nextIds; closures = nextClosed;
      closed = new Set(closures);
      if (rewound || !available) { pending.clear(); errors.clear(); }
      if (changed) {
        const allowed = new Set(ids);
        roads = [...physical.values()].filter(road => allowed.has(road.id));
        selected = roads.find(road => road === selected) || roads[0];
        select.replaceChildren(...roads.map(road => new Option(road.label, road.id)));
        if (selected) select.value = selected.id;
        for (const id of pending.keys()) if (!allowed.has(id)) pending.delete(id);
        if (roads.length && !toggle.isConnected) {
          const plan = toolbar.querySelector("[data-city-plan]");
          if (plan) plan.after(toggle); else toolbar.append(toggle);
          pane.append(panel);
          drawIcons(toggle); drawIcons(panel);
        }
        if (!roads.length) {
          const wasFocused = toggle === document.activeElement || panel.contains(document.activeElement);
          expand(false, false);
          toggle.remove(); panel.remove();
          delete pane.dataset.closedRoads;
          if (wasFocused) space.focus({ preventScroll: true });
        }
      }
      if (!roads.length) { geometry(); return; }
      for (const [id, desired] of pending) if (closed.has(id) === desired) pending.delete(id);
      let count = 0;
      for (const opt of select.options) {
        const blocked = closed.has(opt.value);
        const label = physical.get(opt.value).label + (blocked ? " · Closed" : " · Open");
        if (opt.textContent !== label) opt.textContent = label;
        if (blocked) count++;
      }
      pane.dataset.closedRoads = String(count);
      updateStatus();
      geometry();
    },
    decorate(base) {
      if (!furniture) return base;
      if (composite && lastBase === base && composite.hidden === base?.hidden) return composite;
      const source = base || { id: "@road-furniture", first: 0, end: 0, layers: [] };
      lastBase = base;
      composite = { ...source, ...(!base && { staticBackdrop: furniture }),
        layers: [...source.layers, { mesh: furniture, alpha: 1 }] };
      return composite;
    },
    hit: (scene, camera, x, y, base) => editing && camera ? roadAt(roads, furniture, scene, camera, x, y, base) : null,
    describe: road => road ? road.label + (closed.has(road.id) ? " · Closed" : " · Open") + (nextPass ? " on the next pass" : "") : "",
    request,
    dispose() {
      abort.abort(); resize.disconnect();
      for (const layer of inertLayers) layer.inert = false;
      pane.removeAttribute("data-road-editing");
      delete pane.dataset.closedRoads;
      toggle.remove(); panel.remove();
    },
  };
}
