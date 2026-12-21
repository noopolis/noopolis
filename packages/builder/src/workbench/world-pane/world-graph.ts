// The mounted world as the pane drives it: the engine view's members, each optional one narrowed once.
import type { PlaceChoice, WorldDebug, WorldLinkMarks } from "../../worlds/contract/index.ts";
import type { MountedScene } from "../../worlds/manifest.ts";

export interface WorldGraph {
  // The branch of the project the mounted skin draws.
  owner: string;
  draw(): void;
  resize(): void;
  zoom(step: number): void;
  fit(): void;
  // Whether the world can move to another focus without mounting again, and the move itself.
  readonly canFocus: boolean;
  focus(id: string): void;
  select(): void;
  setLiveFrame(frame: object | null, animate?: boolean): void;
  // Follows an agent or vehicle; false when the world cannot.
  follow(id: string): boolean;
  // Follows an agent or crowd member on camera.
  followAgent(id: string, name?: string): boolean;
  // Flies the camera to a place or group and opens it.
  visitPlace(id: string): boolean;
  // Frames places together on the whole world (the Team graph overview's, beside it in Split); false when it cannot.
  frame(ids: readonly string[], cover?: { top: number; bottom: number }): boolean;
  // Starts or stops choosing a new group's building on a real city's map.
  choosePlace(choice: PlaceChoice | null): void;
  // Draws a link to another world over the map, or removes it.
  linkMarks(marks: WorldLinkMarks | null): void;
  // The debug pointer's view of the world (`?debug`), or null when the engine offers none.
  debug(): WorldDebug | null;
  dispose(): void;
}

function member(scene: MountedScene, name: Exclude<keyof MountedScene, "owner">): ((...args: unknown[]) => unknown) | undefined {
  const value = scene[name];
  return typeof value === "function" ? (...args: unknown[]): unknown => Reflect.apply(value, scene, args) : undefined;
}

export function worldGraph(scene: MountedScene): WorldGraph {
  const call = (name: Exclude<keyof MountedScene, "owner">, ...args: unknown[]): unknown => member(scene, name)?.(...args);
  return {
    get owner() { return scene.owner; },
    get canFocus() { return !!member(scene, "focus"); },
    draw: () => scene.draw(),
    resize: () => scene.resize(),
    zoom: (step) => void call("zoom", step),
    fit: () => void call("fit"),
    focus: (id) => void call("focus", id),
    select: () => void call("select"),
    setLiveFrame: (frame, animate) => void call("setLiveFrame", frame, animate),
    follow: (id) => !!call("follow", id),
    followAgent: (id, name) => !!call("followAgent", id, name),
    visitPlace: (id) => !!call("visitPlace", id),
    frame: (ids, cover) => !!call("frame", ids, cover),
    choosePlace: (choice) => void call("choosePlace", choice),
    linkMarks: (marks) => void call("linkMarks", marks),
    debug: () => scene.debug?.() ?? null,
    dispose: () => void call("dispose"),
  };
}

// The pane's stand-in while the engines load: it draws nothing, cannot follow or move focus, and the editor
// hands the latest live frame to the real world once it mounts.
export function pendingGraph(owner: string): WorldGraph {
  const idle = (): void => {};
  return { owner, canFocus: false, draw: idle, resize: idle, zoom: idle, fit: idle, focus: idle, select: idle, setLiveFrame: idle,
    follow: () => false, followAgent: () => false, visitPlace: () => false, frame: () => false, choosePlace: idle, linkMarks: idle, debug: () => null, dispose: idle };
}
