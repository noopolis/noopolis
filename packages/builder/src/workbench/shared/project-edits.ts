// Inline edits from the sidebar. The app registers the one editor that applies a change to the open project,
// saves it and redraws; features call editProject with the change. A change that throws saves nothing.
import type { Society } from "@noopolis/model";

// A change to the open project; it may return a short confirmation to show.
export type ProjectChange = (society: Society) => string | void;
type Editor = (change: ProjectChange) => void;

let editor: Editor | null = null;

export function setProjectEditor(next: Editor | null): void {
  editor = next;
}

export function editProject(change: ProjectChange): void {
  if (!editor) throw Error("Open a project first.");
  editor(change);
}
