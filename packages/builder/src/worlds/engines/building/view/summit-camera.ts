// The summit hall's camera: frames the whole hall, one deck or one delegation room, flies between those
// framings (or follows the stairs animation) and zooms about the pointer.
import type { BuildingLayout } from "../../../shared/layout/building-layout.ts";
import { sceneCamera, type CameraPose, type Point, type SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { cameraFlight, framingPose } from "../../../shared/view/camera-flight.ts";
import { zoomAt } from "../../../shared/three/city-cutaway.ts";
import { frameOf, roomCorners, type SceneFrame } from "../layout/summit-frames.ts";
import type { SummitScene } from "./scene-types.ts";

// Where the hall camera points: a room key, "@floor/<n>" or "all", and the framing it settled on.
export interface SummitFocus { key?: string; point?: Point; layout?: string; pending?: string }
export interface SummitState extends CameraPose {
  cityPlan?: unknown;
  buildingFloor?: number | null;
  summitCamera?: SummitFocus | null;
}
export interface SummitCamera {
  draw(scene: SummitScene, w: number, h: number, room: { key: string } | null | undefined, floorProgress: number): SceneCamera;
  frame(key: string, animate: boolean, followStairs?: boolean): void;
  zoom(delta: number, pivot?: { x: number; y: number }): void;
  stop(): void;
}
interface Flight { start(pose: (t: number) => void, done?: () => void): void; cancel(): void }
type Pose = (t: number) => void;

const flightOf: (signal: AbortSignal, host?: HTMLElement) => Flight = cameraFlight;
const framing: (state: SummitState, from: SceneCamera, to: SceneCamera, baseFit: number) => Pose = framingPose;
const zoomTo: (state: CameraPose, next: number, camera: SceneCamera, at?: { x: number; y: number }) => void = zoomAt;

export function summitCamera(state: SummitState, b: BuildingLayout, refresh: () => void, signal: AbortSignal, host?: HTMLElement): SummitCamera {
  const flight = flightOf(signal, host);
  let current: SceneCamera | undefined, home: SceneCamera | undefined, scene: SummitScene | undefined, floorMove: Pose | null = null;
  const stop = (): void => {
    flight.cancel();
    floorMove = null;
  };
  function target(key: string, hall: SummitScene): SceneFrame {
    const deck = hall.decks.find((d) => d.key === key), r = b.rooms.find((room) => room.key === key);
    const selected = hall.labels.filter((l) =>
      deck ? l.room.floor === deck.index : r && (l.room === r || (!r.office && l.room.path.includes(r.groupId))));
    const centred = selected.flatMap(({ center: [x, y, z] = [] }) => (x !== undefined && y !== undefined && z !== undefined ? [{ center: [x, y, z] as const }] : []));
    return centred.length ? frameOf(centred.flatMap((l) => roomCorners(l, b))) : hall.frame;
  }
  function camera(frame: SceneFrame, zoom: number, pan: { x: number; y: number }, w: number, h: number, pivot?: Point): SceneCamera {
    return sceneCamera(frame.bounds, frame.height, { ...state, zoom, orbitPan: pan }, w, h, !!state.cityPlan, pivot || frame.center, frame.points);
  }
  function frame(key: string, animate: boolean, followStairs = false): void {
    if (!home || !scene) return;
    stop();
    const { w, h } = home, f = target(key, scene), end = camera(f, 1, { x: 0, y: 0 }, w, h);
    const old = current || camera(scene.frame, state.zoom, state.orbitPan, w, h, state.summitCamera?.point);
    const finish = framing(state, old, end, home.fit);
    state.summitCamera = { key, point: f.center, layout: scene.layout };
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish(1);
      return;
    }
    if (followStairs) {
      floorMove = finish;
      return;
    }
    flight.start((t) => {
      finish(t);
      refresh();
    });
  }
  function draw(next: SummitScene, w: number, h: number, room: { key: string } | null | undefined, floorProgress: number): SceneCamera {
    scene = next;
    const f = scene.frame;
    home = sceneCamera(f.bounds, f.height, { ...state, zoom: 1, orbitPan: { x: 0, y: 0 } }, w, h, !!state.cityPlan, f.center, f.points);
    const key = room?.key || (state.buildingFloor == null ? "all" : "@floor/" + state.buildingFloor);
    if (!state.summitCamera || state.summitCamera.pending || state.summitCamera.layout !== scene.layout)
      frame(state.summitCamera?.pending || key, !!state.summitCamera?.pending);
    if (floorMove) {
      floorMove(floorProgress);
      if (floorProgress === 1) floorMove = null;
    }
    current = camera(f, state.zoom, state.orbitPan, w, h, state.summitCamera?.point);
    return current;
  }
  function zoom(delta: number, pivot?: { x: number; y: number }): void {
    if (!current || !home || !scene) return;
    stop();
    const next = Math.max(0.48, Math.min(Math.max(18, 130 / home.fit), state.zoom + delta * (pivot ? 1 : state.zoom)));
    if (delta < 0 && next < 1.6 && state.summitCamera?.point) {
      const at = current.project(scene.frame.center);
      state.orbitPan = { x: at.x - home.w / 2, y: at.y - home.h / 2 };
      state.summitCamera = { key: "all", point: scene.frame.center, layout: scene.layout };
    }
    zoomTo(state, next, current, pivot);
    if (delta < 0 && next < 1.6) {
      const gain = Math.max(0, (next - 1) / Math.max(0.001, current.scale / home.fit - 1));
      state.orbitPan.x *= gain;
      state.orbitPan.y *= gain;
    }
    refresh();
  }
  return { draw, frame, zoom, stop };
}
