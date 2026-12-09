// The hierarchy engine as the world contract sees it: the orbiting graph of groups and members, drawn with three.js.
import type { WorldEngine, WorldView } from "../../core/index.ts";
import { orbitView, type OrbitUi } from "./view/orbit-view.ts";
import { hierarchyThumbnail } from "./view/thumbnail.ts";

export const hierarchyEngine = {
  id: "hierarchy",
  // The editor's view state carries the orbit camera this engine reads (see OrbitUi).
  mount: ({ canvas, project, ui, inspect, actions }): WorldView => orbitView(canvas, project, ui as OrbitUi, inspect, actions),
  thumbnail: hierarchyThumbnail,
} as const satisfies WorldEngine;
export * from "./three/landmark-mesh.ts";
