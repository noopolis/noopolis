// The page's view state: one mutable object the shell renders from and every pane reads and updates.
// A project page (map, agents, library) fills the editor fields; home and about only the first group.
import type { Position, SkinCamera } from "@noopolis/model";
import type { MemoryNotes, WorkspaceFolder } from "../../simulation/export/index.ts";
import type { WorldUi } from "../../worlds/contract/index.ts";
import type { Draft, InspectorTab, Placing } from "./drafts.ts";
import type { InsideView } from "./inside-view.ts";
import type { BuilderPage } from "./routes.ts";

export type CanvasView = "map" | "3d" | "split";
export type { InspectorTab } from "./drafts.ts";

// A port the user armed to draw a tie from.
export interface PendingPort { id: string; side: "in" | "out"; flank?: string }

// A Mneme recall packet the user opened for one agent in this browser session.
export type MemoryPacket = MemoryNotes;

// The folder this browser tab edits, when the page was opened by `noopolis start <folder>`.
export type FolderState = WorkspaceFolder;

export interface ViewState extends ProjectView {
  page: BuilderPage;
  start?: string;
  starterType?: string;
  earlyPicker?: { choice?: string | undefined; filter?: string | undefined; intent?: string | undefined } | undefined;
  navOpen?: boolean;
  dirty?: boolean;
  folder?: FolderState | null;
  memories: Map<string, MemoryPacket>;
}

// The editor fields of a project page, which a world preview also mounts the editor with.
export interface ProjectView extends WorldUi, Partial<SkinCamera> {
  prioritizeGround?: boolean;
  societyId?: string | null | undefined;
  // A project just made from a template or a pick: a real city offers its tour once it has loaded. Never saved.
  cityTourOffer?: boolean;
  // The start card's "Take a tour", kept until the town's view plays it. Never saved.
  cityTourAsked?: boolean;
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
  showVitals?: boolean;
  showSentiments?: boolean;
  inspectorOpen?: boolean;
  // Inside people's heads: whose are open and which inner part is drilled into. Never saved.
  inside?: InsideView | null;
  // The chat window over the world: the group (an organization, a team, a household, a room) whose talk it lists while
  // open; the world then shows who speaks instead of speech bubbles. Never saved.
  chatOpen?: string | null;
  // The clock's Session activity panel, grown up from the clock in the world pane.
  sessionActivityOpen?: boolean;
  // The clock's Run setup panel open as the page loads, from the home's Session settings link. Never saved.
  sessionSettingsOpen?: boolean;
  // The right-hand World Builder drawer, and the section a Build category asked it to show. Never saved.
  worldBuilderOpen?: boolean;
  worldBuilderTab?: string;
  // The right-hand floating Live Run drawer (local launcher only).
  liveRunOpen?: boolean;
  // The project outline beside the work area.
  outline?: boolean;
  // The right-hand Government and rules panel, and where it opens: a rule template or the seating ("seat").
  governmentOpen?: boolean;
  governmentStart?: string;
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
  // A new group or agent being set up in the sidebar, and a group choosing its building on the map.
  draft?: Draft | null;
  placing?: Placing | null;
  // Where a node added from the canvas lands; undefined leaves it to the layout.
  dropPosition?: ((node: { id: string; teamIds?: string[]; parentId?: string | null }) => Position | undefined) | undefined;
}
