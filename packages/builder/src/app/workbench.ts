// The workbench chunk: the pages and handlers lazy-workbench.ts loads once a page or an action needs them.
export { blankProject } from "../simulation/catalog/index.ts";
export { Bulletin } from "../workbench/bulletin/index.ts";
export { StartProject } from "../workbench/home/index.ts";
export { createDispatcher } from "./actions.ts";
export { EditorWorkspace } from "./EditorWorkspace.tsx";
export { LibraryPage } from "./LibraryPage.tsx";
