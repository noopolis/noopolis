// The building world view (office building, summit hall, robot mind): walks floors and rooms, keeps the
// room and agent buttons over the three.js drawing, frames the camera and hands live frames to the scene.
import { isometric, mindHome, type Society } from "@noopolis/model";
import type { LiveFrame, WorldActions, WorldInspect, WorldUi, WorldView } from "../../../contract/world-engine.ts";
import { buildingLayout, type BuildingRoom } from "../../../shared/layout/building-layout.ts";
import { moveCamera, sceneCamera, type CameraPose, type Point as WorldPoint, type SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { zoomAt } from "../../../shared/canvas2d/city-cutaway.js";
import { cityWallContours } from "../../../shared/canvas2d/city-wall-contours.js";
import { floorNavigation } from "../../../shared/canvas2d/floor-navigation.js";
import { bindOrbitInput } from "../../../shared/canvas2d/orbit-input.js";
import { placeAt } from "../../../shared/canvas2d/city-painter.js";
import { pedestrianFlow, walkingLayerButton } from "../../../shared/canvas2d/street-foot-flow.js";
import { viewLayerButton } from "../../../shared/canvas2d/street-world-navigation.js";
import { bindBuildingInput } from "./building-input.ts";
import { describe, roomFinder, showRoom } from "./building-controls.ts";
import { floorSections, type WallOutline } from "./floor-sections.ts";
import { buildingLabels, type Occupied, type PlaceLabels } from "./labels.ts";
import { buildingLive } from "./live.ts";
import { mindVoice } from "./mind-voice.ts";
import { scenePainter, type TrafficItem } from "./scene-painter.ts";
import type { BuildingScene, SceneMesh, Stairs } from "./scene-types.ts";
import { summitCamera, type SummitFocus } from "./summit-camera.ts";

// The view state fields this engine keeps its camera, floor and room in.
export interface BuildingUi extends WorldUi, CameraPose {
  zoom: number;
  buildingRoom?: string | null;
  buildingFloor?: number | null;
  societyId?: string;
  inspectorOpen?: boolean;
  cityPlan?: boolean;
  showWalkways?: boolean;
  summitCamera?: SummitFocus | null;
}
interface Visit { room?: BuildingRoom | null; person?: string | null; overview?: boolean }
interface FloorNavigation {
  sync(id: string, level: number, total: number, visible: boolean, showAll: boolean): void;
  request(level: number, visit?: Visit): boolean;
  landings(camera: SceneCamera, stairs: (Stairs | null | undefined)[], occupied: Occupied[]): void;
  open(id: string | null): boolean;
  readonly position: number;
  readonly progress: number;
  readonly labelOpacity: number;
}
type Point = { x: number; y: number };

const call = (action: unknown, ...args: unknown[]): unknown => (typeof action === "function" ? action(...args) : undefined);
const find = (root: Element | null | undefined, selector: string): HTMLElement => {
  const el = root?.querySelector(selector);
  if (!(el instanceof HTMLElement)) throw Error("The world pane has no " + selector);
  return el;
};
const navigation: (pane: HTMLElement, options: { signal: AbortSignal; draw(): void; overview: boolean;
  change(index: number, visit?: Visit): void }) => FloorNavigation = floorNavigation;
const contours: (space: HTMLElement) => (camera: SceneCamera, sections: WallOutline[]) => void = cityWallContours;
const pickAt: (mesh: SceneMesh, camera: SceneCamera, x: number, y: number, overlay: unknown) => string | null = placeAt;
const zoomTo: (state: CameraPose, next: number, camera: SceneCamera, at?: Point) => void = zoomAt;
const layerButton: (pane: HTMLElement, symbol: string, label: string, pressed: unknown) => HTMLButtonElement = viewLayerButton;
const walkingButton: (pane: HTMLElement, ui: BuildingUi, redraw: () => void, label: string, short: string) => HTMLButtonElement =
  walkingLayerButton;
const footFlow: (traffic: readonly TrafficItem[]) => TrafficItem[] = pedestrianFlow;
const orbitInput: (space: HTMLElement, u: BuildingUi, tools: HTMLElement, actions: object, signal: AbortSignal) => () => void = bindOrbitInput;

export function buildingView(canvas: HTMLCanvasElement, s: Society, u: BuildingUi, inspect: WorldInspect, actions: WorldActions): WorldView {
  const b = buildingLayout(s), kind = b.summit ? "summit" : b.mind ? "mind" : "building";
  const scoped = u.focus !== s.id && u.focus !== s.rootGroupId;
  let focus = b.rooms.find((r) => r.key === u.buildingRoom && r.groupId === u.focus) || (scoped ? b.rooms.find((r) => r.groupId === u.focus) : null);
  let level = focus ? focus.floor : Math.max(0, Math.min(b.floors.length - 1, u.buildingFloor ?? b.floors.length - 1));
  const space = canvas.parentElement, pane = space?.parentElement, stage = pane?.parentElement;
  if (!space || !pane || !stage) throw Error("The building canvas sits outside a world pane");
  const layer = find(space, ".orbit-nodes"), tools = find(stage, ".orbit-tools"), crumb = find(pane, ".orbit-path");
  const heading = find(stage.parentElement, ".canvas-heading"), summary = heading.closest("header")?.querySelector("p") ?? null;
  const badge = stage.querySelector("[data-zoom]");
  pane.classList.add("city-pane", "building-pane");
  const voice = b.mind ? mindVoice(space, b) : null;
  pane.dataset.scene = kind;
  let overview = b.summit && !focus && u.buildingFloor == null;
  let cameraRoom = focus, cameraFrom: SceneCamera | null = null;
  const tell = (): void => describe({ pane, space, heading, summary }, s, b, { overview, level, focus });
  tell();
  const { toolbar, select } = roomFinder(b, focus);
  (pane.querySelector(".world-hud") || pane).append(toolbar);
  const planButton = layerButton(pane, "grid", "Floor plan", u.cityPlan);
  planButton.dataset.buildingPlan = "";
  const flows = walkingButton(pane, u, draw, "Show pedestrian flow", "Pedestrian flow");
  flows.hidden = true;
  const room = (): void => showRoom(crumb, select, s, focus);
  room();
  const abort = new AbortController(), { signal } = abort;
  let scene: BuildingScene | undefined, position: PlaceLabels | undefined, labelScene: BuildingScene | undefined;
  let labelFocus: BuildingRoom | null | undefined, cam: SceneCamera | undefined, roomCamera: SceneCamera | undefined;
  const floors = floorSections(b), outlines = contours(space), painter = scenePainter(canvas), live = buildingLive(canvas, b, s);
  let away: ReadonlySet<string> | null = null;
  const summitNav = b.summit ? summitCamera(u, b, draw, signal) : null;
  const nav = navigation(pane, {
    signal, draw, overview: b.summit,
    change(index, visit) {
      level = index;
      overview = !!visit?.overview;
      u.buildingFloor = overview ? null : level;
      cameraFrom = !summitNav && (visit || (cameraFrom && nav.progress < 1)) ? cam ?? null : null;
      if (visit || focus) {
        const previousRoom = focus;
        focus = visit?.room || null;
        u.focus = focus?.groupId || s.id;
        u.buildingRoom = focus?.key || null;
        room();
        call(actions.visitScene, u.focus === u.societyId ? null : u.focus, kind);
        if (visit) {
          cameraRoom = focus;
          if (!summitNav) Object.assign(u, { zoom: 1, orbitPan: { x: 0, y: 0 } });
          pane.querySelector(".city-connections")?.remove();
          inspect(visit.person || focus?.groupId || b.root.id, false, !!focus, true);
        } else if (u.selected === previousRoom?.groupId) inspect(b.root.id, false, u.inspectorOpen, true);
      }
      tell();
      if (summitNav) summitNav.frame(overview ? "all" : focus?.key || "@floor/" + index, true, true);
    },
  });
  const roomByKey = new Map(b.rooms.map((r) => [r.key, r]));
  const roomFor = (id: string): BuildingRoom | undefined => b.rooms.find((r) => r.groupId === id || r.people.some((p) => p.id === id));
  function resetCamera(): void {
    Object.assign(u, { zoom: 1, orbitPan: { x: 0, y: 0 }, ...(b.mind ? mindHome : isometric) });
  }
  function navigate(to: BuildingRoom | null, person?: string | null, chosenFloor = to?.floor ?? level): void {
    if (call(actions.sameSkin, to?.groupId || s.id)) {
      const all = b.summit && !to;
      nav.request(all ? b.floors.length - 1 : chosenFloor, { room: to, person: person ?? null, overview: all });
      return;
    }
    u.focus = to?.groupId || s.id;
    u.buildingRoom = to?.key || null;
    u.buildingFloor = summitNav && !to ? null : chosenFloor;
    if (summitNav) u.summitCamera = { ...u.summitCamera, pending: to?.key || "all" };
    else resetCamera();
    call(actions.visitScene, to?.groupId, kind);
    inspect(person || to?.groupId || b.root.id, false, !!to);
  }
  function up(): boolean {
    if (!focus) return false;
    navigate(null);
    return true;
  }
  function open(id: string | null): void {
    if (nav.open(id) || !id) return;
    const deck = summitNav && scene && "decks" in scene ? scene.decks.find((d) => d.key === id) : undefined;
    if (deck) {
      if (!nav.request(deck.index)) summitNav?.frame(id, true);
      return;
    }
    const target = roomByKey.get(id);
    if (target) navigate(target);
    else if (s.people.some((p) => p.id === id)) inspect(id, true);
  }
  function draw(): void {
    const w = space?.clientWidth ?? 0, h = space?.clientHeight ?? 0, ratio = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    nav.sync(s.id, level, b.floors.length, true, overview);
    const section = floors.prepare(u, w < h, nav.position);
    const shown = (scene = section.scene);
    if (shown !== labelScene || focus !== labelFocus) {
      position = buildingLabels(layer, s, u, b, shown, focus);
      labelScene = shown;
      labelFocus = focus;
    }
    if (summitNav && "levels" in shown) cam = summitNav.draw(shown, w, h, focus, nav.progress);
    else {
      const bounds = cameraRoom
        ? [cameraRoom.x - b.rw * 0.73, cameraRoom.x + b.rw * 0.73, cameraRoom.z - b.rd * 0.83, cameraRoom.z + b.rd * 0.83]
        : shown.bounds;
      const pivot: WorldPoint | null = cameraRoom ? [cameraRoom.x, 0.57 + nav.position * b.story + 1, cameraRoom.z] : null;
      roomCamera = sceneCamera(bounds, cameraRoom ? 2.8 : 0.57 + nav.position * b.story + 2.35, u, w, h, !!u.cityPlan, pivot);
      cam = moveCamera(cameraFrom, roomCamera, nav.progress);
      if (nav.progress === 1) cameraFrom = null;
    }
    away = live.prepare(shown);
    const traffic = live.traffic(nav.position);
    const idle = painter.paint({
      camera: cam, ratio, mesh: section.reference.mesh, overlay: { replaceAll: true, layers: section.layers, hidden: away },
      traffic: u.showWalkways ? footFlow(traffic) : traffic, lighting: live.lighting, atmosphere: live.atmosphere(cam),
      selected: u.selected, motion: live.motion,
    });
    outlines(cam, section.walls);
    pane?.toggleAttribute("data-idle-actors", idle);
    voice?.place(cam);
    layer.style.opacity = String(b.summit ? 1 : nav.labelOpacity);
    nav.landings(cam, section.landings, position?.(cam, away) ?? []);
    if (badge) badge.textContent = Math.round(u.zoom * 100) + "%";
  }
  function fit(): void {
    interrupt();
    if (focus) navigate(null);
    else {
      cameraRoom = null;
      resetCamera();
      if (summitNav) {
        overview = true;
        level = b.floors.length - 1;
        u.buildingFloor = null;
        tell();
        summitNav.stop();
        u.summitCamera = null;
      }
      draw();
    }
  }
  function zoom(delta: number, p?: Point): void {
    interrupt();
    if (summitNav) return summitNav.zoom(delta, p);
    if (cam) {
      zoomTo(u, Math.max(0.38, Math.min(12, u.zoom + delta * (p ? 1 : u.zoom))), cam, p);
      draw();
    }
  }
  function interrupt(): void {
    if (summitNav) return summitNav.stop();
    if (!cameraFrom || !roomCamera || !cam) return;
    const at = cam.project(roomCamera.center);
    u.zoom = cam.scale / roomCamera.fit;
    u.orbitPan = { x: at.x - cam.w / 2, y: at.y - cam.h / 2 };
    cameraFrom = null;
  }
  const syncTools = orbitInput(space, u, tools, { draw, open, up, fit, zoom, interrupt, panOnly: () => u.cityPlan }, signal);
  function planMode(on: boolean): void {
    interrupt();
    u.cityPlan = on;
    syncTools();
    tools.hidden = on;
    planButton.setAttribute("aria-pressed", String(on));
  }
  planButton.addEventListener("click", () => {
    planMode(!u.cityPlan);
    draw();
  }, { signal });
  const pick = ({ x, y }: Point): string | null =>
    (cam && scene && pickAt(scene.mesh, cam, x, y, away && { layers: [], hidden: away })) || null;
  if (u.cityPlan) planMode(true);
  bindBuildingInput(pane, space, select, s, b, actions, {
    hit(e) {
      const rect = space.getBoundingClientRect();
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-orbit-id]") : null;
      return button?.dataset.orbitId || pick({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    },
    open, up, fit, focus: () => focus,
  }, signal);
  draw();
  return {
    draw, zoom, fit, resize: draw,
    // The room or member under a point in canvas pixels.
    pick,
    select() {
      labelScene = undefined;
    },
    setLiveFrame(frame: LiveFrame | null) {
      flows.hidden = !frame?.physicalWalk;
      live.set(frame);
      voice?.update(frame);
      draw();
    },
    memory: painter.memory,
    dispose() {
      abort.abort();
      summitNav?.stop();
      live.dispose();
      painter.dispose();
      voice?.dispose();
    },
    follow(id) {
      const r = roomFor(id);
      if (!r) return false;
      navigate(r, id === r.groupId ? null : id);
      return true;
    },
  };
}
