// Inline edits from the sidebar. The app registers the one editor that applies a change to the open project,
// saves it and redraws; features call editProject with the change. A change that throws saves nothing.
import type { Society } from "@noopolis/model";

// A change to the open project; it may return a short confirmation to show.
export type ProjectChange = (society: Society) => string | void;
// redraw: the map and canvas draw what changed (a name, a face, a place, a tie), so they draw again. Without it the
// world stays mounted and the live run carries on; the run takes the change on its next tick.
// undo: the confirmation offers to put the project back as it was before the change.
export interface EditOptions { redraw?: boolean; undo?: boolean }
type Editor = (change: ProjectChange, options: EditOptions) => void;

let editor: Editor | null = null;

export function setProjectEditor(next: Editor | null): void {
  editor = next;
}

export function editProject(change: ProjectChange, options: EditOptions = {}): void {
  if (!editor) throw Error("Open a project first.");
  editor(change, options);
}
