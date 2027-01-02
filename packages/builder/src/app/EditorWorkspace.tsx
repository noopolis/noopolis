// The project pages: the world editor (map) and the agents page, with the outline, palette, inspector and drawers.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { hasLocalLauncher } from "../simulation/export/index.ts";
import { LazyChatWindow } from "../workbench/chat/index.ts";
import { LazyCivicsSection, LazyGovernmentPanel } from "../workbench/civics/index.ts";
import { LazyLiveRunPanel } from "../workbench/live-run/index.ts";
import { ProjectOutline, type OutlineAction } from "../workbench/outline/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { Action } from "@noopolis/ui/react";
import { EditorSurface, type EditorSurfaceProps } from "./EditorSurface.tsx";
import { TopBar, WorkspaceNav } from "./Navigation.tsx";
import { Agents, Inspector, Palette, useIdleEditorPanels, WorldBuilderDrawer } from "./lazy-editor-panels.ts";

export interface EditorWorkspaceProps {
  data: LibraryWorkspace;
  project: Society | undefined;
  ui: ViewState;
  editor: Omit<EditorSurfaceProps, "project" | "ui">;
  onAction: OutlineAction;
}

export function EditorWorkspace({ data, project, ui, editor, onAction }: EditorWorkspaceProps): React.JSX.Element | null {
  const root = React.useRef<HTMLDivElement>(null);
  useIdleEditorPanels(root, ui.page === "map" ? project?.id : undefined);
  // The map and agents pages open only with a project; the app sends them home without one.
  if (!project) return null;

  // The Add panel floats over the work area, so opening it never resizes the render.
  const palette = ui.page === "map" && ui.shelf;
  const activity = ui.page === "map" && !palette && !!ui.sessionActivityOpen;
  const worldBuilder = ui.page === "map" && !palette && !activity && !!ui.worldBuilderOpen;
  const liveRun = ui.page === "map" && !!ui.folder && hasLocalLauncher() && !palette && !activity && !worldBuilder && !!ui.liveRunOpen;
  const inspector = !palette && !worldBuilder && !liveRun && !!ui.inspectorOpen;
  // A place's chat window docks over the world's right side, where the Live Run drawer would.
  const chat = ui.page === "map" && !liveRun && ui.chatOpen ? ui.chatOpen : null;
  const government = ui.page === "map" && !palette && !worldBuilder && !liveRun && !inspector && !!ui.governmentOpen;
  // Session activity grows up from the clock inside the world pane, so it is not an aside.
  const aside = palette || inspector || worldBuilder || government;
  // The outline docks beside the work area on the project canvas, so the render keeps clear of it.
  const outline = ui.page === "map" && (ui.outline ?? !!project.dynamics);
  return (
    <div
      ref={root}
      className={
        "shell" +
        (palette ? " palette-open" : aside ? " inspect-open" : "") +
        (worldBuilder ? " world-builder-open" : "") +
        (liveRun ? " live-run-open" : "") +
        (chat ? " chat-open" : "") +
        (outline ? " outline-open" : "") +
        (ui.mobileInspector || palette || worldBuilder || government ? " show-mobile-inspector" : "")
      }
      data-page={ui.page}
    >
      <TopBar project={project} ui={ui} />
      {/* V33 has no rail on the project canvas: the top bar and its project menu carry every link. */}
      {ui.page !== "map" && <aside className="rail">
        <div className="rail-top">
          <WorkspaceNav page={ui.page} hasProject />
        </div>
        <div className="rail-bottom">
          <Action action="app-settings" label="Settings" icon="cog" only className="rail-btn" />
        </div>
      </aside>}
      {outline && <ProjectOutline key={project.id} project={project} ui={ui} onAction={onAction} persist={() => editor.tools.persist()}
        sections={<LazyCivicsSection project={project} persist={() => editor.tools.persist()} />} />}
      <main className="work-area">
        {ui.page === "agents" ? (
          <React.Suspense fallback={<div aria-busy="true" />}><Agents project={project} ui={ui} /></React.Suspense>
        ) : (
          <EditorSurface project={project} ui={ui} {...editor} overlay={liveRun ? (
            <LazyLiveRunPanel
              key={project.id}
              project={project}
              onAgentSaved={editor.tools.syncLiveRunAgent}
              close={() => editor.tools.setLiveRun(false)}
            />
          ) : chat ? <LazyChatWindow key={project.id + "/" + chat} society={project} teamId={chat} /> : null} />
        )}
      </main>
      <React.Suspense fallback={<aside className="inspector" aria-busy="true" />}>
        {palette ? (
          <Palette data={data} project={project} ui={ui} />
        ) : worldBuilder ? (
          <WorldBuilderDrawer
            key={project.id}
            project={project}
            persist={editor.tools.persist}
            tab={ui.worldBuilderTab}
            close={() => editor.tools.setWorldBuilder(false)}
          />
        ) : inspector ? (
          <Inspector data={data} project={project} ui={ui} />
        ) : government ? (
          <LazyGovernmentPanel key={project.id + (ui.governmentStart ?? "")} project={project} start={ui.governmentStart} persist={() => editor.tools.persistLive(false)} />
        ) : null}
      </React.Suspense>
    </div>
  );
}
