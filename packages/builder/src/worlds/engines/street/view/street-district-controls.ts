import { createDistrictView } from "../three/city-district-view.ts";
import type { DistrictFrame, DistrictOptions } from "../three/city-district-view.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { placeLabel } from "../../../shared/view/scene-labels.ts";
import type { Occupied } from "../../../shared/view/scene-labels.ts";
import type { Society } from "@noopolis/model";
import type { StreetCut } from "./street-playback-types.ts";
import { townAt } from "../../../shared/view/street-world-navigation.ts";

// The view state the district names follow: the plan toggle and the district the view is scoped to.
export interface DistrictUi {
  cityPlan?: boolean | undefined;
  cityScope?: string | null | undefined;
  hideDistrictTitles?: boolean | undefined;
}

export interface DistrictControls {
  // The screen boxes the names take, for labels to avoid.
  readonly reserved: Occupied[];
  // The id of the district name under a canvas point, if any.
  hit(x: number, y: number): string | null;
  prepare(camera: SceneCamera, cut: StreetCut | undefined, inside: boolean, editing: boolean): DistrictFrame | undefined;
  dispose(): void;
}

// The options a district frame was prepared with.
interface Prepared { plan: boolean; focusId: string | null | undefined; interior: boolean; visibleIds: ReadonlySet<string> | null }

// The World buttons provide keyboard access at the actual projected lettering.
// Pointer picking goes through the mesh so a nearer building can cover a name.
export function streetDistrictControls(canvas: HTMLCanvasElement, city: DrawnStreetScene, project: Society, ui: DistrictUi,
  redraw: () => void): DistrictControls {
  const footprints = new Map([...(city.districtFootprints || [])].filter(([id]) => id !== project.id && !city.regions?.has(id)));
  if (!footprints.size) return { reserved: [], hit: () => null, prepare: () => undefined, dispose() {} };
  const wrongPlace = (): never => { throw Error("The district names need a canvas inside the city pane"); };
  const space: HTMLElement = canvas.parentElement ?? wrongPlace(), pane: HTMLElement = space.closest<HTMLElement>(".city-pane") ?? wrongPlace();
  const view = createDistrictView(footprints), buttons = new Map<string, HTMLButtonElement>(), neighborhoods = new Map<string | undefined, Set<string>>();
  const empty = new Set<string>(), layer = document.createElement("div"), abort = new AbortController();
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
      let members = neighborhoods.get(parent);
      if (!members) neighborhoods.set(parent, members = new Set());
      members.add(id);
    }
  }
  space.append(layer);
  let camera: SceneCamera | undefined, cut: StreetCut | undefined, frame: DistrictFrame | undefined, options: Prepared | undefined;
  let active: string | null | undefined, pointer: { x: number; y: number } | null | undefined, keyboard: string | null | undefined;
  let animation = 0, previousHit: { x: number; y: number; id: string | null } | null | undefined;
  let reserved: Occupied[] = [];

  function hit(x: number, y: number): string | null {
    if (!frame?.titles.length || !options || options.plan || options.interior) return null;
    if (previousHit?.x === x && previousHit.y === y) return previousHit.id;
    const id = view.pickTitle(frame, x, y, city.mesh, cut);
    previousHit = { x, y, id };
    return id;
  }
  function highlight(): boolean {
    if (!options) return false;
    let under: string | null | undefined;
    if (pointer && !options.interior) {
      if (options.plan) {
        under = document.elementFromPoint(pointer.x, pointer.y)?.closest<HTMLElement>(".district-names .city-district")?.dataset["orbitId"];
      } else {
        const rect = space.getBoundingClientRect();
        under = hit(pointer.x - rect.left, pointer.y - rect.top);
      }
    }
    space.classList.toggle("over-district", !!under);
    const id = under || keyboard;
    const next = !options.interior && id && buttons.has(id) && !buttons.get(id)?.hidden ? id : null;
    if (next === active) return false;
    active = next;
    if (active) pane.dataset["highlightedDistrict"] = active;
    else delete pane.dataset["highlightedDistrict"];
    return true;
  }
  function check(): void {
    animation = 0;
    if (frame && highlight()) redraw();
  }
  function queue(): void { if (!animation) animation = requestAnimationFrame(check); }
  function leave(): void {
    if (!pointer) return;
    pointer = null;
    queue();
  }
  space.addEventListener("pointermove", event => {
    const target = event.target instanceof Element ? event.target.closest("button") : null;
    if (event.buttons || event.pointerType === "touch" || (target && !layer.contains(target))) return leave();
    pointer = { x: event.clientX, y: event.clientY };
    queue();
  }, { signal });
  for (const event of ["pointerleave", "pointerdown", "pointercancel"]) space.addEventListener(event, leave, { signal });
  layer.addEventListener("focusin", e => { keyboard = e.target instanceof HTMLElement ? e.target.dataset["orbitId"] : undefined; pointer = null; check(); }, { signal });
  layer.addEventListener("focusout", () => { keyboard = null; check(); }, { signal });
  window.addEventListener("blur", () => { keyboard = null; pointer = null; check(); }, { signal });

  function placeButtons(): void {
    reserved = [];
    if (!camera || !frame || !options) return;
    layer.classList.toggle("districts-in-world", !options.plan);
    const visible = new Set();
    if (options.plan && !options.interior) {
      for (const [id, place] of footprints) {
        if (id === options.focusId || (options.visibleIds && !options.visibleIds.has(id))) continue;
        const p = camera.project([place.anchor[0], place.groundY, place.anchor[1]]);
        if (p.x < 0 || p.y < 0 || p.x > camera.w || p.y > camera.h) continue;
        const button = buttons.get(id);
        if (!button) continue;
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
      const frameOptions = (opts: Prepared): DistrictOptions => ({ ...opts, focusId: opts.focusId ?? null, hoverId: active ?? null });
      const interior = inside || editing;
      if (camera !== nextCamera || options?.interior !== interior || options?.plan !== !!ui.cityPlan || options?.focusId !== ui.cityScope) {
        camera = nextCamera; cut = nextCut; previousHit = null;
        const town = city.regions && townAt(city.regions, camera);
        const visibleIds = ui.hideDistrictTitles ? empty : city.regions ? neighborhoods.get(town?.id) || empty : null;
        options = { plan: !!ui.cityPlan, focusId: ui.cityScope, interior, visibleIds };
        frame = view.prepare(camera, frameOptions(options));
        placeButtons();
        highlight();
      } else if (cut !== nextCut) { cut = nextCut; previousHit = null; highlight(); }
      frame = view.prepare(camera, frameOptions(options));
      return frame;
    },
    dispose() {
      cancelAnimationFrame(animation); abort.abort(); layer.remove();
      space.classList.remove("over-district");
      delete pane.dataset["highlightedDistrict"];
    },
  };
}
