// A rendered camera view: the world's own street engine, mounted a second time on a small canvas with the camera's
// place open, and fed the same frames the main view draws. It exists only while the viewer may watch an active
// camera: leaving, a denied role or a switched-off camera disposes it and drops its frame subscription.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { subscribeViewFrames, useWorlds } from "../shared/index.ts";
import { lookAtDesk } from "./camera-desk-look.ts";

const CAMERA_TILT = 1.0, CAMERA_ZOOM = 1.8;
/** A tile wider than the board's picture shows the same building across its width, not small in the middle of it. */
const PICTURE_RATIO = 100 / 54, MAX_WIDEN = 1.7;
const widen = (canvas: HTMLCanvasElement): number => {
  const ratio = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  return Number.isFinite(ratio) && ratio > PICTURE_RATIO ? Math.min(MAX_WIDEN, ratio / PICTURE_RATIO) : 1;
};
export type CameraViewState = "loading" | "world" | "unavailable";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: Node[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

/** The pane markup a street engine mounts into: heading, label layer, camera tools, zoom badge and breadcrumb. */
function cameraPaneParts(canvas: HTMLCanvasElement): Node[] {
  const heading = el("h2", "canvas-heading");
  const zoom = el("span", "");
  zoom.dataset["zoom"] = "";
  const stage = el("div", "orbit-stage", el("div", "orbit-pane", el("div", "orbit-space", canvas, el("div", "orbit-nodes")), el("nav", "orbit-path")), el("div", "orbit-tools", zoom));
  // The engine's stage is the pane's parent: the tools sit beside the pane inside it.
  return [el("header", "", heading, el("p", "")), stage];
}

export function CameraView({ project, placeId, label, look = "overhead", onEye }: { project: Society; placeId: string; label: string; look?: "overhead" | "desk" | undefined; onEye?: ((seen: boolean) => void) | undefined }): React.JSX.Element {
  const worlds = useWorlds();
  const host = React.useRef<HTMLDivElement>(null);
  const latest = React.useRef(project);
  latest.current = project;
  const told = React.useRef(onEye);
  told.current = onEye;
  const [state, setState] = React.useState<CameraViewState>("loading");
  const [reason, setReason] = React.useState("");
  const id = project.id;
  React.useEffect(() => {
    const target = host.current;
    if (!worlds || !target) return;
    const current = latest.current;
    if (!worlds.streetDataReady(current)) { setReason("map data not loaded"); setState("unavailable"); return; }
    // The engine reads and writes a pane's own heading, label layer and tools, so the feed brings a pane of its own
    // and never touches the one the main world draws in.
    const panel = document.createElement("section"), canvas = document.createElement("canvas");
    panel.className = "map-panel v33-cam-panel";
    // The wrapper carries the label; the engine's own markup is picture only.
    panel.setAttribute("aria-hidden", "true");
    panel.append(...cameraPaneParts(canvas));
    target.append(panel);
    const began = performance.now();
    let view: ReturnType<typeof worlds.mountScene> | null = null;
    try {
      const scene = { focus: placeId, zoom: 1, mountedSkin: "camera" };
      view = worlds.mountScene(canvas, current, scene, () => {}, {});
      // A camera looks down on its place, close, as the board's feeds do, not from the city's wide oblique angle.
      // Facing the street side when the real footprint and door say which side that is.
      const ask: { id: string; yaw?: number } = { id: placeId };
      canvas.closest(".orbit-pane")?.dispatchEvent(new CustomEvent("noopolis-place-frontage", { detail: ask }));
      Object.assign(scene, { tilt: CAMERA_TILT, zoom: CAMERA_ZOOM * widen(canvas), ...(ask.yaw === undefined ? {} : { yaw: ask.yaw }) });
    } catch (error) {
      panel.remove();
      setReason(error instanceof Error ? `${error.message} ${(error.stack ?? "").split("\n")[1] ?? ""}` : "mount failed");
      setState("unavailable");
      return;
    }
    const mounted = view;
    // A desk view stands at eye level looking at the room's front desk and a plant once its place is open. A place
    // without them, or one that never finishes opening, keeps the overhead picture.
    const pane = canvas.closest<HTMLElement>(".orbit-pane");
    const stopLooking = look === "desk" && pane ? lookAtDesk(pane, placeId, (seen) => { target.dataset["eye"] = seen ? "desk" : "overhead"; told.current?.(seen); }) : () => {};
    const mountMs = performance.now() - began;
    // The counters go straight onto the element: a feed redrawing with every tick never re-renders the panel.
    target.dataset["mountMs"] = String(Math.round(mountMs));
    let frames = 0, drawMs = 0, newest: Parameters<Parameters<typeof subscribeViewFrames>[1]>[0] | undefined, queued = 0, pending = false;
    // Ticks can come faster than the screen shows them: the feed draws the newest frame once per display frame.
    const paint = (): void => {
      queued = 0;
      if (!pending) return;
      pending = false;
      const at = performance.now();
      mounted.setLiveFrame(newest ? Object.assign<Record<string, unknown>, object>({}, newest.frame) : null, false);
      mounted.draw();
      frames += 1;
      drawMs += performance.now() - at;
      target.dataset["renderFrames"] = String(frames);
      target.dataset["drawMs"] = (drawMs / frames).toFixed(1);
    };
    const off = subscribeViewFrames(id, (note) => {
      newest = note;
      pending = true;
      if (!queued) queued = requestAnimationFrame(paint);
    });
    setState("world");
    return () => {
      off();
      cancelAnimationFrame(queued);
      stopLooking();
      delete target.dataset["eye"];
      mounted.dispose();
      panel.remove();
    };
  }, [worlds, id, placeId, look]);
  return (
    <div ref={host} className="v33-cam-render" role="img" aria-label={label} data-render={state} data-render-reason={reason}
      data-mount-ms="0" data-render-frames="0" data-draw-ms="0" />
  );
}
