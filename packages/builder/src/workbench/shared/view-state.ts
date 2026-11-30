// The page's view state: one mutable object the shell renders from and every pane reads and updates.
// A project page (map, agents, library) fills the editor fields; home, about and bulletin only the first group.
import type { Position, SkinCamera } from "@noopolis/model";
import type { WorldUi } from "../../worlds/contract/index.ts";
import type { BuilderPage } from "./routes.ts";

export type CanvasView = "map" | "3d" | "split";
export type InspectorTab = "about" | "relations" | "tools" | "simulation" | "routine" | "memory";

// A port the user armed to draw a tie from.
export interface PendingPort { id: string; side: "in" | "out"; flank?: string }

// A Mneme recall packet the user opened for one agent in this browser session.
export interface MemoryPacket { scope: string; source: string; sections: { heading: string; text: string }[] }

// The folder this browser tab edits, when the page was opened by `noopolis start <folder>`.
export interface FolderState {
  key: string;
  name?: string;
  revision?: string;
  source?: string;
  society?: { id: string; [field: string]: unknown } | null;
  outlets?: { teamId: string; network: string; room: string; members: string[]; [field: string]: unknown }[];
  [field: string]: unknown;
}

export interface ViewState extends ProjectView {
  page: BuilderPage;
  start?: string;
  starterType?: string;
  navOpen?: boolean;
  dirty?: boolean;
  folder?: FolderState | null;
  memories: Map<string, MemoryPacket>;
}

// The editor fields of a project page, which a world preview also mounts the editor with.
export interface ProjectView extends WorldUi, Partial<SkinCamera> {
  societyId?: string | null | undefined;
  focus: string;
  selected?: string | null;
  tab?: InspectorTab;
  query?: string;
  view?: CanvasView;
  tool?: "select" | "pan";
  canvasZoom?: number;
  canvasSize?: unknown;
  canvasLayout?: number;
  camera?: { x: number; y: number };
  autoFit?: boolean;
  reveal?: string | null;
  orbitPan?: { x: number; y: number };
  orbitPage?: number;
  orbitMembers?: boolean;
  inspectorOpen?: boolean;
  mobileInspector?: boolean;
  shelf?: boolean;
  pendingPort?: PendingPort | null;
  presetTab?: string;
  // The Add panel's open tab, and the kind each tab narrows to.
  paletteTab?: string;
  paletteSection?: Record<string, string | null>;
  presetParent?: string | null;
  assetTarget?: string | undefined;
  connectTarget?: string | undefined;
  dropPosition?: ((node: { id: string }) => Position) | undefined;
}
