import type { Society } from "@noopolis/model";
import type { WorldPoint } from "../../../contract/world-engine.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { levelHeightAt } from "../../../shared/layout/vertical-links.ts";
import { zoomAt } from "../../../shared/three/city-cutaway.ts";
import type { CityMesh } from "../../../shared/three/city-mesh.ts";
import { bindOrbitInput } from "../../../shared/view/orbit-input.ts";
import { placeAt } from "../../../shared/view/scene-picking.ts";
import { bindStreetDrop } from "../../../shared/view/street-world-navigation.ts";
import type { NavigatedDistrict } from "../../../shared/layout/street-site-navigation.ts";
import type { StreetBuilding, StreetDistrict, StreetScene, StreetSite } from "../layout/street-scene.ts";
import type { StreetOverlay } from "./city-floor-view.ts";
import { pivotStreet, pivotStreetCenter } from "./street-pivot.ts";
import type { Landmark, StreetActions, StreetUi } from "./street-view-types.ts";

const still = { x: 0, y: 0 };

export interface StreetWorldInputDeps {
  space: HTMLElement;
  pane: HTMLElement;
  tools: HTMLElement;
  planToggle: HTMLElement;
  signal: AbortSignal;
  project: Society;
  city: StreetScene;
  ui: StreetUi;
  actions: StreetActions;
  classic: boolean;
  mesh: CityMesh;
  buildings: Map<string, StreetBuilding>;
  places: Map<string, StreetSite>;
  visits: { get(id: string): StreetBuilding | undefined; pick(camera: SceneCamera, x: number, y: number): string | null | undefined };
  follow: {
    readonly active: boolean;
    stop(): void;
    pick(actor: unknown, inspect: (id: string) => void, onMissed: () => void): boolean;
  };
  flight: { cancel(): void };
  tip: { showAt(x: number, y: number): void };
  live: {
    moveCamera(): void;
    roadTap(x: number, y: number): boolean;
    districtAt(x: number, y: number): string | null | undefined;
    actorAt(x: number, y: number): unknown;
  };
  floors: { cameraFloor(building: StreetBuilding | null | undefined, index: number): number };
  getCamera(): SceneCamera | undefined;
  getWorldFit(): number;
  getOverlay(): StreetOverlay | null | undefined;
  getTarget(): StreetBuilding | undefined;
  getSite(): StreetSite | undefined;
  getDistrict(): NavigatedDistrict<StreetDistrict> | null | undefined;
  getLandmark(): Landmark | undefined;
  getTour(): { stop(): void } | null | undefined;
  floorIndex(building?: StreetBuilding | null): number;
  setScope(id: string): void;
  go(id: string, personId?: string | null): boolean;
  open(id: string): void;
  up(): boolean;
  fit(): void;
  draw(): void;
  inspectDriver(id: string): void;
}

/** Binds camera zoom, orbit, plan toggle, click picking, and drag-drop interactions for the street world view. */
export function bindStreetWorldInput(d: StreetWorldInputDeps): { zoom(delta: number, pivot?: WorldPoint, id?: string): void; syncTools(): void } {
  const { space, pane, tools, planToggle, signal, project, city, ui, actions, classic, mesh, buildings, places, visits, follow, flight, tip, live, floors } = d;
  const localPoint = (event: MouseEvent): WorldPoint => {
    const rect = space.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function zoom(delta: number, pivot?: WorldPoint, id?: string): void {
    d.getTour()?.stop();
    const camera = d.getCamera();
    if (!camera) return;
    flight.cancel();
    const at = (!follow.active && pivot) || { x: camera.w / 2, y: camera.h / 2 };
    const overlay = d.getOverlay(), target = d.getTarget();
    const hit = !follow.active && delta > 0 && (id || live.districtAt(at.x, at.y) || placeAt(mesh, camera, at.x, at.y, overlay)
      || (!target?.visit && visits.pick(camera, at.x, at.y)));
    const building = hit ? buildings.get(hit) || places.get(hit)?.building || visits.get(hit) : undefined;
    if (delta > 0 && building && (ui.cityTarget !== building.id || !ui.cityAnchor)) {
      if (d.getLandmark()) d.setScope(project.id);
      ui.cityTarget = building.id;
      const pivotY = building.frame?.customLevels
        ? levelHeightAt(building.frame.levels, d.floorIndex(building), building.frame.ceilings)
        : building.shell.base + .4;
      pivotStreet(camera, ui, [building.x, pivotY, building.z]);
    }
    const next = ui.zoom + delta * (pivot ? 1 : ui.zoom);
    zoomAt(ui, Math.min(Math.max(3.2, 280 / camera.fit), Math.max(d.getWorldFit() * .5 / camera.fit, next)), camera, at);
    if (pivot) live.moveCamera();
    else d.draw();
  }

  function orbitStart(): void {
    const camera = d.getCamera();
    if (!camera || follow.active) return;
    const overlay = d.getOverlay(), target = d.getTarget();
    const planeY = overlay && overlay.amount > .5
      ? overlay.inside.base
      : target
        ? target.frame?.customLevels
          ? levelHeightAt(target.frame.levels, floors.cameraFloor(target, d.floorIndex(target)), target.frame.ceilings)
          : target.shell.base + target.shell.height / target.plan.floors.length * floors.cameraFloor(target, d.floorIndex(target))
        : 0;
    pivotStreetCenter(camera, ui, planeY);
  }

  const syncTools = bindOrbitInput(space, ui, tools, {
    draw: live.moveCamera, open: d.open, up: d.up, zoom, fit: d.fit, interrupt: flight.cancel, pan: follow.stop, orbitStart, minTilt: .14, panOnly: () => !!ui.cityPlan,
  }, signal);
  tools.hidden = !!ui.cityPlan;

  planToggle.addEventListener("click", () => {
    follow.stop();
    if (d.getLandmark()) d.setScope(project.id);
    flight.cancel();
    ui.cityPlan = !ui.cityPlan;
    tools.hidden = ui.cityPlan;
    planToggle.setAttribute("aria-pressed", String(ui.cityPlan));
    syncTools();
    Object.assign(ui, { cityAnchor: null, zoom: 1, orbitPan: { ...still } });
    d.draw();
  }, { signal });

  pane.addEventListener("click", event => {
    const hit = event.target;
    if (!(hit instanceof Element)) return;
    const nav = hit.closest<HTMLElement>("[data-city-go]");
    if (nav) { d.go(nav.dataset["cityGo"] ?? "", nav.dataset["cityPerson"]); return; }
    const camera = d.getCamera();
    if (event.defaultPrevented || !camera || hit.closest("button") || !space.contains(hit)) return;
    const { x, y } = localPoint(event);
    if (live.roadTap(x, y)) return;
    const neighborhood = live.districtAt(x, y);
    if (neighborhood) return d.open(neighborhood);
    if (follow.pick(live.actorAt(x, y), d.inspectDriver, () => tip.showAt(x, y))) return;
    const overlay = d.getOverlay(), target = d.getTarget();
    const id = placeAt(mesh, camera, x, y, overlay) ?? visits.pick(camera, x, y);
    if (id && id !== target?.id) d.open(id);
  }, { signal });

  bindStreetDrop(space, project, city, actions, classic, event => {
    const { x, y } = localPoint(event);
    const camera = d.getCamera(), overlay = d.getOverlay();
    const hit = (event.target instanceof Element ? event.target.closest<HTMLElement>("[data-orbit-id]")?.dataset["orbitId"] : undefined) ||
      live.districtAt(x, y) || (camera && placeAt(mesh, camera, x, y, overlay));
    return { hit, target: d.getTarget(), site: d.getSite(), district: d.getDistrict() };
  }, signal);

  return { zoom, syncTools };
}
