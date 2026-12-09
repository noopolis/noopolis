// The React shell: picks the page layout and composes the workbench features into it.
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import type { CreateProject } from "../workbench/home/index.ts";
import type { LibraryStore } from "../workbench/library/index.ts";
import type { OutlineAction } from "../workbench/outline/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { BrowseWorkspace } from "./BrowseWorkspace.tsx";
import type { EditorSurfaceProps } from "./EditorSurface.tsx";
import { browsingPage, loadedWorkbench } from "./lazy-workbench.ts";

export interface AppProps {
  data: LibraryWorkspace;
  project: Society | undefined;
  ui: ViewState;
  libraries: LibraryStore;
  editor: Omit<EditorSurfaceProps, "project" | "ui">;
  onAction: OutlineAction;
  onCreate: CreateProject;
}

export function App({ data, project, ui, libraries, editor, onAction, onCreate }: AppProps): React.JSX.Element | null {
  // Every other page, and the Projects page's chooser, come from the workbench chunk, which the app loads before
  // it paints one of them.
  const workbench = loadedWorkbench();
  if (browsingPage(ui.page))
    return <BrowseWorkspace data={data} project={project} ui={ui} onCreate={onCreate} starter={workbench?.StartProject} />;
  if (!workbench) return null;
  if (ui.page === "bulletin") return <workbench.Bulletin />;
  if (ui.page === "library") return <workbench.LibraryPage data={data} project={project} ui={ui} libraries={libraries} onAction={onAction} />;
  return <workbench.EditorWorkspace data={data} project={project} ui={ui} editor={editor} onAction={onAction} />;
}

// Mounts the shell in a container and returns a synchronous paint for the app's render loop.
export function mountBuilder(container: HTMLElement): (props: AppProps) => void {
  const root = createRoot(container);
  return (props) => flushSync(() => root.render(<App {...props} />));
}
