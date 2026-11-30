// @ts-nocheck
import { createDistrictView } from "../three/city-district-view.ts";
import { placeLabel } from "../../../shared/view/scene-labels.ts";
import { townAt } from "../../../shared/view/street-world-navigation.ts";

// The World buttons provide keyboard access at the actual projected lettering.
// Pointer picking goes through the mesh so a nearer building can cover a name.
export function streetDistrictControls(canvas, city, project, ui, redraw) {
  const footprints = new Map([...(city.districtFootprints || [])].filter(([id]) => id !== project.id && !city.regions?.has(id)));
  if (!footprints.size) return { reserved: [], hit: () => null, prepare() {}, dispose() {} };
  const space = canvas.parentElement, pane = space.closest(".city-pane");
  const view = createDistrictView(footprints), buttons = new Map(), neighborhoods = new Map();
  const empty = new Set(), layer = document.createElement("div"), abort = new AbortController();
  const { signal } = abort;
  layer.className = "orbit-nodes district-names";
  for (const [id, place] of footprints) {
    const button = document.createElement("button");
    button.type = "button"; button.hidden = true;
    button.className = "city-district";
    button.dataset.orbitId = id;
    button.setAttribute("aria-label", "Explore " + place.name);
    button.textContent = place.name;
    layer.append(button);
    buttons.set(id, button);
    if (city.regions) {
      const parent = city.districts.get(id)?.parent;
      if (!neighborhoods.has(parent)) neighborhoods.set(parent, new Set());
      neighborhoods.get(parent).add(id);
    }
  }
  space.append(layer);
  let camera, cut, frame, options, active, pointer, keyboard, animation, previousHit;
  let reserved = [];

  function hit(x, y) {
    if (!frame?.titles.length || options.plan || options.interior) return null;
    if (previousHit?.x === x && previousHit.y === y) return previousHit.id;
    const id = view.pickTitle(frame, x, y, city.mesh, cut);
    previousHit = { x, y, id };
    return id;
  }
  function highlight() {
    let under;
    if (pointer && !options.interior) {
      if (options.plan) {
        under = document.elementFromPoint(pointer.x, pointer.y)?.closest(".district-names .city-district")?.dataset.orbitId;
      } else {
        const rect = space.getBoundingClientRect();
        under = hit(pointer.x - rect.left, pointer.y - rect.top);
      }
    }
    space.classList.toggle("over-district", !!under);
    const id = under || keyboard;
    const next = !options.interior && id && buttons.has(id) && !buttons.get(id).hidden ? id : null;
    if (next === active) return false;
    active = next;
    if (active) pane.dataset.highlightedDistrict = active;
    else delete pane.dataset.highlightedDistrict;
    return true;
  }
  function check() {
    animation = 0;
    if (frame && highlight()) redraw();
  }
  function queue() { if (!animation) animation = requestAnimationFrame(check); }
  function leave() {
    if (!pointer) return;
    pointer = null;
    queue();
  }
  space.addEventListener("pointermove", event => {
    const target = event.target.closest("button");
    if (event.buttons || event.pointerType === "touch" || (target && !layer.contains(target))) return leave();
    pointer = { x: event.clientX, y: event.clientY };
    queue();
  }, { signal });
  for (const event of ["pointerleave", "pointerdown", "pointercancel"]) space.addEventListener(event, leave, { signal });
  layer.addEventListener("focusin", e => { keyboard = e.target.dataset.orbitId; pointer = null; check(); }, { signal });
  layer.addEventListener("focusout", () => { keyboard = null; check(); }, { signal });
  window.addEventListener("blur", () => { keyboard = null; pointer = null; check(); }, { signal });

  function placeButtons() {
    reserved = [];
    layer.classList.toggle("districts-in-world", !options.plan);
    const visible = new Set();
    if (options.plan && !options.interior) {
      for (const [id, place] of footprints) {
        if (id === options.focusId || (options.visibleIds && !options.visibleIds.has(id))) continue;
        const p = camera.project([place.anchor[0], place.groundY, place.anchor[1]]);
        if (p.x < 0 || p.y < 0 || p.x > camera.w || p.y > camera.h) continue;
        const button = buttons.get(id);
        button.style.width = ""; button.style.height = "";
        placeLabel(button, p, camera, reserved, { anchor: .5 });
        visible.add(id);
      }
    } else for (const title of frame.titles) {
      const button = buttons.get(title.id), x = title.x - title.width / 2, y = title.y - title.height / 2;
      if (!button) continue;
      button.hidden = false;
      button.style.transform = `translate(${x}px,${y}px)`;
      button.style.width = title.width + "px"; button.style.height = title.height + "px";
      reserved.push({ x, y, w: title.width, h: title.height });
      visible.add(title.id);
    }
    for (const [id, button] of buttons) if (!visible.has(id) && !button.hidden) button.hidden = true;
  }

  return {
    hit,
    get reserved() { return reserved; },
    prepare(nextCamera, nextCut, inside, editing) {
      const interior = inside || editing;
      if (camera !== nextCamera || options?.interior !== interior || options?.plan !== !!ui.cityPlan || options?.focusId !== ui.cityScope) {
        camera = nextCamera; cut = nextCut; previousHit = null;
        const town = city.regions && townAt(city.regions, camera);
        const visibleIds = city.regions ? neighborhoods.get(town?.id) || empty : null;
        options = { plan: !!ui.cityPlan, focusId: ui.cityScope, interior, visibleIds };
        frame = view.prepare(camera, { ...options, hoverId: active });
        placeButtons();
        highlight();
      } else if (cut !== nextCut) { cut = nextCut; previousHit = null; highlight(); }
      frame = view.prepare(camera, { ...options, hoverId: active });
      return frame;
    },
    dispose() {
      cancelAnimationFrame(animation); abort.abort(); layer.remove();
      space.classList.remove("over-district");
      delete pane.dataset.highlightedDistrict;
    },
  };
}
