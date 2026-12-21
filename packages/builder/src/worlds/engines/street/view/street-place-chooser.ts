// Choosing a building of a real city's map for a new group, on the map itself. While a choice is open, the free
// building that suits it under the pointer is outlined (roof, walls and footprint) and named by its address with
// "Click to move in"; a click hands its map index to the choice. A building that does not suit says so, and a click on
// it opens nothing. Places, people and the camera keep working as usual.
import type { Society } from "@noopolis/model";
import type { PlaceChoice } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { buildingDetail, buildingLabel, freeMapBuildings, mapBuildingChoice } from "../layout/city-map-choices.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { projectMap } from "../layout/city-map-layout.ts";

const SVG = "http://www.w3.org/2000/svg";
const mapIndex = (id: string | null | undefined): number | undefined => /^map\/\d+$/.test(id ?? "") ? Number(id!.slice(4)) : undefined;

export interface StreetPlaceChooser { set(choice: PlaceChoice | null): void }

export function streetPlaceChooser(space: HTMLElement, project: Society, signal: AbortSignal, camera: () => SceneCamera | undefined,
  pickMap: (camera: SceneCamera, x: number, y: number) => string | null): StreetPlaceChooser {
  let choice: PlaceChoice | null = null, free: ReadonlySet<number> = new Set(), want: string | undefined;
  let pointer: { x: number; y: number } | null = null, pressed: { x: number; y: number } | null = null, frame = 0;
  const outline = document.createElementNS(SVG, "svg"), tip = document.createElement("output");
  outline.classList.add("place-choice");
  outline.setAttribute("aria-hidden", "true");
  tip.className = "city-tip place-choice-tip";
  tip.hidden = true;
  outline.style.display = "none";
  space.append(outline, tip);
  signal.addEventListener("abort", () => { outline.remove(); tip.remove(); space.classList.remove("choosing-place", "over-choice"); }, { once: true });

  // The map building under a canvas point, if any, and whether it suits the choice.
  function under(x: number, y: number): { index: number; fits: boolean } | undefined {
    const view = camera(), index = view && mapIndex(pickMap(view, x, y));
    return index === undefined ? undefined : { index, fits: free.has(index) };
  }
  function hide(): void {
    outline.style.display = "none";
    tip.hidden = true;
    space.classList.remove("over-choice");
  }
  function draw(b: MapBuilding, view: SceneCamera): void {
    const { map } = projectMap(project);
    const pieces = b.parts?.length ? b.parts.map((index) => map.buildings[index]).filter((part): part is MapBuilding => !!part) : [b];
    outline.setAttribute("viewBox", "0 0 " + view.w + " " + view.h);
    const shapes: SVGElement[] = [];
    for (const piece of pieces) {
      const ring = piece.rings[0] ?? [];
      const roof = ring.map(([x, z]) => view.project([x, piece.top, z])), ground = ring.map(([x, z]) => view.project([x, piece.base, z]));
      const points = (list: { x: number; y: number }[]): string => list.map((p) => p.x.toFixed(1) + "," + p.y.toFixed(1)).join(" ");
      const walls = document.createElementNS(SVG, "path");
      walls.setAttribute("d", roof.map((p, i) => "M" + p.x.toFixed(1) + " " + p.y.toFixed(1) + "L" + ground[i]!.x.toFixed(1) + " " + ground[i]!.y.toFixed(1)).join(""));
      walls.setAttribute("class", "place-choice-walls");
      const foot = document.createElementNS(SVG, "polygon");
      foot.setAttribute("points", points(ground));
      foot.setAttribute("class", "place-choice-foot");
      const top = document.createElementNS(SVG, "polygon");
      top.setAttribute("points", points(roof));
      top.setAttribute("class", "place-choice-roof");
      shapes.push(foot, walls, top);
    }
    outline.replaceChildren(...shapes);
    outline.style.display = "";
  }
  function show(): void {
    frame = 0;
    const view = camera();
    if (!choice || !pointer || !view) return hide();
    const hit = under(pointer.x, pointer.y);
    if (!hit) return hide();
    const { map } = projectMap(project), b = map.buildings[hit.index];
    const known = mapBuildingChoice(project, hit.index);
    if (!b || !known) return hide();
    space.classList.toggle("over-choice", hit.fits);
    if (hit.fits) draw(b, view);
    else outline.style.display = "none";
    const name = document.createElement("b");
    name.textContent = buildingLabel(known);
    tip.replaceChildren(name, " · " + (hit.fits ? buildingDetail(known) + " · Click to move in" : choice.want === "home" ? "Not a free home" : "Not a free workplace"));
    tip.dataset["fits"] = String(hit.fits);
    tip.hidden = false;
    tip.style.left = Math.max(4, Math.min(space.clientWidth - tip.offsetWidth - 4, pointer.x + 14)) + "px";
    tip.style.top = Math.max(0, pointer.y - tip.offsetHeight - 8) + "px";
  }
  const local = (event: MouseEvent): { x: number; y: number } => {
    const rect = space.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  space.addEventListener("pointermove", (event) => {
    if (!choice) return;
    if (event.buttons) { pointer = null; return hide(); }
    pointer = local(event);
    frame ||= requestAnimationFrame(show);
  }, { signal });
  for (const name of ["pointerleave", "wheel"]) space.addEventListener(name, () => { pointer = null; hide(); }, { signal, passive: true });
  space.addEventListener("pointerdown", (event) => { pressed = local(event); hide(); }, { signal });
  // Before the world's own click: a building that suits is chosen, and no map building opens while choosing.
  space.addEventListener("click", (event) => {
    if (!choice || (event.target instanceof Element && event.target.closest("button"))) return;
    const at = local(event);
    if (pressed && Math.hypot(at.x - pressed.x, at.y - pressed.y) > 6) return;
    const hit = under(at.x, at.y);
    if (!hit) return;
    event.preventDefault();
    event.stopPropagation();
    if (hit.fits) {
      hide();
      choice.pick(hit.index);
    }
  }, { signal, capture: true });

  return {
    set(next) {
      choice = next;
      space.classList.toggle("choosing-place", !!next);
      if (!next) return hide();
      if (next.want !== want) {
        want = next.want;
        free = freeMapBuildings(project, next.want);
      }
    },
  };
}
