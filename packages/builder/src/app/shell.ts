// What the shell's modules share: the page's mutable session, the shell services and the action dispatcher's
// signature.
import type { Point, Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import type { WorkspaceFolder } from "../simulation/export/index.ts";
import type { DropPosition } from "../workbench/editor/index.ts";
import type { LibraryStore } from "../workbench/library/index.ts";
import type { BuilderPage, ViewState } from "../workbench/shared/index.ts";
import type { EditorHandle } from "./EditorSurface.tsx";
import type { WorkspaceStorage } from "./workspace-storage.ts";

// The page's state outside the view: the saved workspace, the open folder and the mounted editor.
export interface Session {
  data: LibraryWorkspace;
  // Why the saved workspace could not be read; saving is refused while it is set.
  readError: string;
  page: BuilderPage;
  store: WorkspaceStorage;
  // The project this tab edits for the open folder, and the folder as the folder API reports it.
  folderId: string;
  folderState: WorkspaceFolder | null;
  graph: EditorHandle | null;
  // The design revision redraws the panes; the live revision restarts the live session.
  revision: number;
  liveRevision: number;
}

// The services the shell hands its action modules.
export interface Shell {
  session: Session;
  ui: ViewState;
  app: HTMLElement;
  dialog: HTMLDialogElement;
  libraries: LibraryStore;
  society(): Society | undefined;
  render(keepWorld?: boolean): void;
  navigate(page: BuilderPage, view?: string | null, projectId?: string): void;
  // With `undo`, the message offers to take the change back.
  toast(message: string, undo?: () => void): void;
  select(id: string, reveal?: boolean, showInspector?: boolean, keepScene?: boolean): void;
}

// What a click, drop or key adds to an action.
export interface ActionOptions {
  // The node an asset, skin or relation goes to.
  target?: string | undefined;
  // Where a node added from the canvas lands.
  position?: DropPosition | undefined;
  drop?: boolean;
  parent?: string | null;
  point?: Point | null;
  // The pane a camera button belongs to.
  pane?: "world" | "canvas" | undefined;
  // The inspector tab a select opens on (data-tab).
  tab?: string | undefined;
  assetTarget?: string;
  // The name a project started from a preset takes.
  name?: string | undefined;
  // A tool access checkbox: the tool and whether it is on.
  key?: string;
  enabled?: boolean;
  // Display label for a mention target that is not in project.people (e.g. a crowd member).
  label?: string | undefined;
}

export type Dispatch = (name: string, id?: string, options?: ActionOptions) => Promise<void>;
