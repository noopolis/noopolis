// The React shell: picks the page layout and composes the workbench features into it.
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { isSceneStart, type CreateProject, type StartProjectProps } from "../workbench/home/index.ts";
import type { LibraryStore } from "../workbench/library/index.ts";
import type { OutlineAction } from "../workbench/outline/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { BrowseWorkspace } from "./BrowseWorkspace.tsx";
import { LazyLibrary } from "./lazy-library.ts";
import type { EditorSurfaceProps } from "./EditorSurface.tsx";
import { browsingPage, loadedWorkbench } from "./lazy-workbench.ts";
import { PickerPreview } from "./PickerPreview.tsx";

export interface AppProps {
  data: LibraryWorkspace;
  project: Society | undefined;
  ui: ViewState;
  libraries: LibraryStore;
  editor: Omit<EditorSurfaceProps, "project" | "ui">;
  onAction: OutlineAction;
  onCreate: CreateProject;
  sceneStarter: React.ComponentType<StartProjectProps> | undefined;
}

export function App({ data, project, ui, libraries, editor, onAction, onCreate, sceneStarter }: AppProps): React.JSX.Element | null {
  // The scene picker loads on its own. The workbench supplies the editor, Library, presets and folder picker.
  const workbench = loadedWorkbench();
  if (browsingPage(ui.page) || ui.page === "library") {
    const browsing = { data, project, ui, onCreate, starter: isSceneStart(ui) ? sceneStarter ?? PickerPreview : workbench?.StartProject, libraries, onAction };
    if (ui.page === "library") return (
      <React.Suspense fallback={<BrowseWorkspace {...browsing} library={() => ({
        header: <span className="v34-crumb">Library</span>, workKey: "library", children: <div aria-busy="true" />,
      })} />}>
        <LazyLibrary {...browsing} />
      </React.Suspense>
    );
    return <BrowseWorkspace {...browsing} />;
  }
  if (!workbench) return null;
  return <workbench.EditorWorkspace data={data} project={project} ui={ui} editor={editor} onAction={onAction} />;
}

// Mounts the shell in a container and returns a synchronous paint for the app's render loop.
export function mountBuilder(container: HTMLElement): (props: AppProps) => void {
  const root = createRoot(container);
  return (props) => flushSync(() => root.render(<App {...props} />));
}
