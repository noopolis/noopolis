// A rendered camera view: the world's own street engine, mounted a second time on a small canvas with the camera's
// place open, and fed the same frames the main view draws. It exists only while the viewer may watch an active
// camera: leaving, a denied role or a switched-off camera disposes it and drops its frame subscription.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { subscribeViewFrames, useWorlds } from "../shared/index.ts";

export interface CameraViewStats { mountMs: number; frames: number; drawMs: number }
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

export function CameraView({ project, placeId, label }: { project: Society; placeId: string; label: string }): React.JSX.Element {
  const worlds = useWorlds();
  const host = React.useRef<HTMLDivElement>(null);
  const latest = React.useRef(project);
  latest.current = project;
  const [state, setState] = React.useState<CameraViewState>("loading");
  const [reason, setReason] = React.useState("");
  const [stats, setStats] = React.useState<CameraViewStats>({ mountMs: 0, frames: 0, drawMs: 0 });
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
      view = worlds.mountScene(canvas, current, { focus: placeId, zoom: 1, mountedSkin: "camera" }, () => {}, {});
    } catch (error) {
      panel.remove();
      setReason(error instanceof Error ? `${error.message} ${(error.stack ?? "").split("\n")[1] ?? ""}` : "mount failed");
      setState("unavailable");
      return;
    }
    const mounted = view;
    const mountMs = performance.now() - began;
    let frames = 0, drawMs = 0;
    const off = subscribeViewFrames(id, (note) => {
      const at = performance.now();
      mounted.setLiveFrame(note ? Object.assign<Record<string, unknown>, object>({}, note.frame) : null, false);
      mounted.draw();
      frames += 1;
      drawMs += performance.now() - at;
      setStats({ mountMs, frames, drawMs });
    });
    setState("world");
    return () => {
      off();
      mounted.dispose();
      panel.remove();
    };
  }, [worlds, id, placeId]);
  return (
    <div ref={host} className="v33-cam-render" role="img" aria-label={label} data-render={state} data-render-reason={reason}
      data-mount-ms={Math.round(stats.mountMs)} data-render-frames={stats.frames} data-draw-ms={stats.frames ? (stats.drawMs / stats.frames).toFixed(1) : "0"} />
  );
}
