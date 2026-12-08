// The React shell: picks the page layout and composes the workbench features into it.
import * as React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { hasLocalLauncher } from "../simulation/export/index.ts";
import { Agents } from "../workbench/agents/index.ts";
import { Bulletin } from "../workbench/bulletin/index.ts";
import { LazyCivicsSection } from "../workbench/civics/index.ts";
import { Palette } from "../workbench/editor/index.ts";
import type { CreateProject } from "../workbench/home/index.ts";
import { Inspector } from "../workbench/inspector/index.ts";
import type { LibraryStore } from "../workbench/library/index.ts";
import { LazyLiveRunPanel } from "../workbench/live-run/index.ts";
import { ProjectOutline, type OutlineAction } from "../workbench/outline/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { WorldBuilderDrawer } from "../workbench/world-pane/index.ts";
import { Action } from "../ui/components.ts";
import { BrowseWorkspace } from "./BrowseWorkspace.tsx";
import { EditorSurface, WorldPreview, type EditorSurfaceProps } from "./EditorSurface.tsx";
import { TopBar, WorkspaceNav } from "./Navigation.tsx";

export interface AppProps {
  data: LibraryWorkspace;
  project: Society | undefined;
  ui: ViewState;
  libraries: LibraryStore;
  editor: Omit<EditorSurfaceProps, "project" | "ui">;
  onAction: OutlineAction;
  onCreate: CreateProject;
}

const worldPreview: React.ComponentProps<typeof BrowseWorkspace>["world"] = (props) => <WorldPreview {...props} />;

export function App({ data, project, ui, libraries, editor, onAction, onCreate }: AppProps): React.JSX.Element | null {
  if (ui.page === "bulletin") return <Bulletin />;
  if (["home", "library", "about"].includes(ui.page))
    return <BrowseWorkspace data={data} project={project} ui={ui} libraries={libraries} onAction={onAction} onCreate={onCreate}
      world={worldPreview} />;
  // The map and agents pages open only with a project; the app sends them home without one.
  if (!project) return null;

  // The Add panel floats over the work area, so opening it never resizes the render.
  const palette = ui.page === "map" && ui.shelf;
  const activity = ui.page === "map" && !palette && !!ui.sessionActivityOpen;
  const worldBuilder = ui.page === "map" && !palette && !activity && !!ui.worldBuilderOpen;
  const liveRun = ui.page === "map" && !!ui.folder && hasLocalLauncher() && !palette && !activity && !worldBuilder && !!ui.liveRunOpen;
  const inspector = !palette && !activity && !worldBuilder && !liveRun && !!ui.inspectorOpen;
  const aside = palette || inspector || activity || worldBuilder;
  // The outline docks beside the work area on the project canvas, so the render keeps clear of it.
  const outline = ui.page === "map" && !!ui.outline;
  return (
    <div
      className={
        "shell" +
        (palette ? " palette-open" : aside ? " inspect-open" : "") +
        (worldBuilder ? " world-builder-open" : "") +
        (liveRun ? " live-run-open" : "") +
        (outline ? " outline-open" : "") +
        (ui.mobileInspector || palette || activity || worldBuilder ? " show-mobile-inspector" : "")
      }
      data-page={ui.page}
    >
      <TopBar project={project} ui={ui} />
      <aside className="rail">
        <div className="rail-top">
          <WorkspaceNav page={ui.page} hasProject outline={ui.page === "map" ? outline : undefined} />
        </div>
        <div className="rail-bottom">
          <Action action="app-settings" label="Settings" icon="cog" only className="rail-btn" />
        </div>
      </aside>
      {outline && <ProjectOutline key={project.id} project={project} ui={ui} onAction={onAction} persist={() => editor.tools.persist()}
        sections={<LazyCivicsSection project={project} persist={() => editor.tools.persist()} />} />}
      <main className="work-area">
        {ui.page === "agents" ? (
          <Agents project={project} ui={ui} />
        ) : (
          <EditorSurface project={project} ui={ui} {...editor} overlay={liveRun ? (
            <LazyLiveRunPanel
              key={project.id}
              project={project}
              onAgentSaved={editor.tools.syncLiveRunAgent}
              close={() => editor.tools.setLiveRun(false)}
            />
          ) : null} />
        )}
      </main>
      {palette ? (
        <Palette data={data} project={project} ui={ui} />
      ) : worldBuilder ? (
        <WorldBuilderDrawer
          key={project.id}
          project={project}
          persist={editor.tools.persist}
          close={() => editor.tools.setWorldBuilder(false)}
        />
      ) : inspector ? (
        <Inspector data={data} project={project} ui={ui} />
      ) : null}
    </div>
  );
}

// Mounts the shell in a container and returns a synchronous paint for the app's render loop.
export function mountBuilder(container: HTMLElement): (props: AppProps) => void {
  const root = createRoot(container);
  return (props) => flushSync(() => root.render(<App {...props} />));
}
