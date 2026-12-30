import { clampTilt, type Society } from "@noopolis/model";
import type { WorldPoint } from "../../../core/index.ts";
import type { SceneCamera, NavigatedDistrict } from "../../../shared/layout/index.ts";
import { levelHeightAt, steppedZoom } from "../../../shared/layout/index.ts";
import { zoomAt } from "../../../shared/three/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";
import { bindOrbitInput, placeAt, bindStreetDrop } from "../../../shared/view/index.ts";
import type { StreetBuilding, StreetDistrict, StreetScene, StreetSite } from "../layout/street-scene.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMapLoaded } from "../layout/city-map-data.ts";
import type { StreetOverlay } from "./city-floor-view.ts";
import { insideCutaway } from "./city-floor-view.ts";
import { realDoral } from "../three/doral-look.ts";
import { pivotForOrbit } from "./street-pivot.ts";
import { buildingFarFromView } from "./street-explore-camera.ts";
import type { StreetCamera } from "./street-camera-modes.ts";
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
    readonly editingStreet: boolean;
    moveCamera(): void;
    roadTap(x: number, y: number): boolean;
    districtAt(x: number, y: number): string | null | undefined;
    actorAt(x: number, y: number): unknown;
    trackingPose(entry: { type: string; id: string }): { at?: readonly number[] | undefined } | undefined;
  };
  floors: { cameraFloor(building: StreetBuilding | null | undefined, index: number): number };
  getCamera(): SceneCamera | undefined;
  getWorldFit(): number;
  // The least zoom the open place allows, so zooming out from a floor high up keeps the place in view.
  zoomFloor?(): number | undefined;
  getOverlay(): StreetOverlay | null | undefined;
  getTarget(): StreetBuilding | undefined;
  getSite(): StreetSite | undefined;
  getDistrict(): NavigatedDistrict<StreetDistrict> | null | undefined;
  getLandmark(): Landmark | undefined;
  getTour(): { stop(): void } | null | undefined;
  // Whether a real map's tour plays: a press on the world then waits to see whether it becomes a drag (city-director.ts).
  touring?(): boolean;
  // Whether a street eye shoots the followed body: a drag turns it round them, never pans.
  shots: Pick<StreetCamera, "mode" | "firstPerson" | "look" | "escape" | "low">;
  floorIndex(building?: StreetBuilding | null): number;
  setScope(id: string): void;
  go(id: string, personId?: string | null): boolean;
  open(id: string, roomKey?: string, inPlace?: boolean): void;
  closeInterior(dropSelection?: boolean): boolean;
  deselect?(): void;
  onManualPan?(): void;
  up(): boolean;
  fit(): void;
  draw(): void;
  inspectDriver(id: string): void;
}

/** Binds camera zoom, orbit, plan toggle, click picking, and drag-drop interactions for the street world view. */
export function bindStreetWorldInput(d: StreetWorldInputDeps): {
  zoom(delta: number, pivot?: WorldPoint, id?: string): void; settleZoom(): boolean; syncTools(): void;
} {
  const { space, pane, tools, planToggle, signal, project, city, ui, actions, classic, mesh, buildings, places, visits, follow, flight, tip, live, floors } = d;
  const localPoint = (event: MouseEvent): WorldPoint => {
    const rect = space.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function zoom(delta: number, pivot?: WorldPoint): void {
    if (d.shots.firstPerson) return;
    d.getTour()?.stop();
    const camera = d.getCamera();
    if (!camera) return;
    flight.cancel();
    const at = (!follow.active && pivot) || { x: camera.w / 2, y: camera.h / 2 };
    // The wheel and a pinch zoom by their own amount; a button or key press by one even step.
    const next = pivot ? ui.zoom + delta : steppedZoom(ui.zoom, delta);
    zoomAt(ui, inRange(next, camera), camera, at);
    if (pivot) live.moveCamera();
    else d.draw();
  }
  // The zoom the wheel and buttons keep to: from half the whole world to the closest look.
  function inRange(next: number, camera: SceneCamera): number {
    const least = Math.max(d.getWorldFit() * .5 / camera.fit, d.zoomFloor?.() ?? 0);
    return Math.min(Math.max(3.2, 280 / camera.fit), Math.max(least, Number.isFinite(next) ? next : 1));
  }
  /** Frames the view afresh when a zoom kept from an earlier visit lies past the range (a follow or a flight can leave
   *  one), so a reopened world never opens on a blank screen; true when it changed. */
  function settleZoom(): boolean {
    const camera = d.getCamera();
    if (!camera || follow.active || inRange(ui.zoom, camera) === ui.zoom) return false;
    Object.assign(ui, { zoom: inRange(1, camera), orbitPan: { x: 0, y: 0 } });
    return true;
  }

  function orbitStart(): void {
    const camera = d.getCamera();
    if (!camera || follow.active) return;
    const overlay = d.getOverlay(), target = d.getTarget();
    const selected = ui.selected ? buildings.get(ui.selected) ?? places.get(ui.selected)?.building ?? visits.get(ui.selected) : undefined;
    const active = selected && (selected === target || selected.id === overlay?.id) && !buildingFarFromView(camera, selected) ? selected : undefined;
    const level = target ? floors.cameraFloor(target, d.floorIndex(target)) : 0;
    const planeY = overlay && overlay.amount > .5 && (!active || active.id === overlay.id)
      ? overlay.inside.base
      : target?.frame?.customLevels ? levelHeightAt(target.frame.levels, level, target.frame.ceilings)
      : target ? target.shell.base + target.shell.height / target.plan.floors.length * level : 0;
    const floor = target && [target.anchor[0], planeY, target.anchor[2]];
    const landmark = d.getLandmark();
    pivotForOrbit(camera, ui, planeY, {
      selectedFloor: active,
      focus: floor ?? landmark?.walk ?? landmark?.at,
      agentAt: id => {
        if (!project.people.some(p => p.id === id)) return undefined;
        const pose = live.trackingPose({ type: "agent", id });
        return pose && !("offstage" in pose && pose.offstage) ? pose.at : undefined;
      },
      // A place open on a floor turns on that floor; any other on its name.
      placeAt: id => {
        const building = buildings.get(id) ?? places.get(id)?.building;
        return building === target ? floor : building?.anchor;
      },
    });
  }

  const syncTools = bindOrbitInput(space, ui, tools, {
    draw: live.moveCamera, open: (id, roomKey, fromKeyboard) => d.open(id, roomKey, !fromKeyboard && !city.districts.has(id) && !id.startsWith("@region/")), up: d.up, zoom, fit: d.fit, interrupt: () => { if (!d.touring?.()) flight.cancel(); }, pan: () => { follow.stop(); d.onManualPan?.(); }, orbitStart, minTilt: .14, panOnly: () => !!ui.cityPlan,
    orbitOnly: () => d.shots.low, look: d.shots.look,
  }, signal);
  tools.hidden = !!ui.cityPlan;

  planToggle.addEventListener("click", () => {
    d.shots.escape();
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
    if (d.shots.firstPerson) {
      if (d.shots.mode === "eyes") d.shots.escape();
      return;
    }
    const { x, y } = localPoint(event);
    if (live.roadTap(x, y)) return;
    const neighborhood = live.districtAt(x, y);
    if (neighborhood) return d.open(neighborhood);
    if (follow.pick(live.actorAt(x, y), d.inspectDriver, () => tip.showAt(x, y))) return;
    const overlay = d.getOverlay(), target = d.getTarget();
    const picked = placeAt(mesh, camera, x, y, overlay);
    if (picked) {
      if (picked !== overlay?.id && (picked !== target?.id || !overlay)) d.open(picked, undefined, true);
    } else if (overlay && insideCutaway(buildings.get(overlay.id) ?? visits.get(overlay.id), overlay.inside.base, camera, x, y)) {
      return;
    } else if (overlay) {
      d.closeInterior(true);
    } else {
      const visitId = visits.pick(camera, x, y);
      if (visitId) d.open(visitId, undefined, true);
      else if (ui.selected && ui.selected !== project.id) d.deselect?.();
    }
  }, { signal });

  function handleEscape(event: KeyboardEvent, fromWindow: boolean): void {
    if (event.key !== "Escape" || event.defaultPrevented || live.editingStreet || ui.shelf) return;
    if (fromWindow && event.target instanceof Node && pane.contains(event.target)) return;
    if (fromWindow && !pane.isConnected) return;
    const targetEl = event.target instanceof Element ? event.target : null;
    if (targetEl?.closest("input,textarea")) return;
    const dialog = targetEl?.closest("dialog");
    if (dialog && !dialog.contains(pane)) return;
    if (fromWindow) {
      const openDialog = document.querySelector("dialog[open]");
      if (openDialog && !openDialog.contains(pane)) return;
    }
    if (!d.closeInterior()) return;
    event.preventDefault();
    event.stopPropagation();
    space.focus({ preventScroll: true });
  }
  pane.addEventListener("keydown", (event) => handleEscape(event, false), { signal });
  window.addEventListener("keydown", (event) => handleEscape(event, true), { signal });

  space.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.target !== space) return;
    const selectedId = ui.selected;
    if (!selectedId || d.getOverlay()?.id === selectedId) return;
    const building = buildings.get(selectedId) ?? places.get(selectedId)?.building;
    if (!building || building.kind === "park") return;
    event.preventDefault();
    d.open(selectedId);
  }, { signal });

  bindStreetDrop(space, project, city, actions, classic, event => {
    const { x, y } = localPoint(event);
    const camera = d.getCamera(), overlay = d.getOverlay();
    const hit = (event.target instanceof Element ? event.target.closest<HTMLElement>("[data-orbit-id]")?.dataset["orbitId"] : undefined) ||
      live.districtAt(x, y) || (camera && (placeAt(mesh, camera, x, y, overlay) || visits.pick(camera, x, y)));
    return { hit, target: d.getTarget(), site: d.getSite(), district: d.getDistrict() };
  }, signal, (event) => {
    const { x, y } = localPoint(event);
    tip.showAt(x, y);
  });

  window.addEventListener("noopolis:camera-pose", (event) => {
    if (!(event instanceof CustomEvent) || !event.detail || typeof event.detail !== "object") return;
    const pose = event.detail as {
      cityAnchor?: readonly number[] | null;
      ground?: boolean;
      yaw?: number;
      tilt?: number;
      zoom?: number;
      captureFov?: number;
      orbitPan?: { x?: number; y?: number };
    };
    d.getTour()?.stop();
    follow.stop();
    flight.cancel();
    if (pose.cityAnchor === null) ui.cityAnchor = null;
    else if (Array.isArray(pose.cityAnchor) && pose.cityAnchor.length >= 3 && pose.cityAnchor.every((n) => typeof n === "number" && Number.isFinite(n))) {
      const map = pose.ground && city.mapCity && cityMapLoaded(city.mapCity) ? cityMapFor(city.mapCity, city.mapArea) : undefined;
      const lift = map?.hasTerrain ? map.groundOffset(pose.cityAnchor[0]!, pose.cityAnchor[2]!) : 0;
      ui.cityAnchor = [pose.cityAnchor[0]!, pose.cityAnchor[1]! + lift, pose.cityAnchor[2]!];
    }
    if (typeof pose.yaw === "number" && Number.isFinite(pose.yaw)) ui.yaw = pose.yaw;
    if (typeof pose.tilt === "number" && Number.isFinite(pose.tilt)) ui.tilt = Math.max(0.14, clampTilt(pose.tilt));
    if (typeof pose.zoom === "number" && Number.isFinite(pose.zoom) && pose.zoom > 0) ui.zoom = pose.zoom;
    if (pose.orbitPan && typeof pose.orbitPan.x === "number" && typeof pose.orbitPan.y === "number") {
      ui.orbitPan = { x: pose.orbitPan.x, y: pose.orbitPan.y };
    } else if (pose.cityAnchor !== undefined) {
      ui.orbitPan = { ...still };
    }
    if (typeof pose.captureFov === "number" && pose.captureFov >= (realDoral(city.mapCity) ? 8 : 25) && pose.captureFov <= 85 &&
      new URLSearchParams(location.search).get("capture") === "landing") {
      ui.captureFov = pose.captureFov;
      if (typeof pose.tilt === "number" && Number.isFinite(pose.tilt)) {
        const maxTilt = pose.captureFov <= 16 ? 1.57 : 0.92; // a long lens looks straight down
        ui.tilt = Math.max(-0.3, Math.min(maxTilt, pose.tilt));
      }
    } else {
      delete ui.captureFov;
    }
    d.draw();
  }, { signal });

  return { zoom, settleZoom, syncTools };
}
