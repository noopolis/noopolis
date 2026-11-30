import * as React from "react";
import { Bulletin } from "./Bulletin.jsx";
import { BrowseWorkspace } from "./BrowseWorkspace.jsx";
import { Agents } from "./Agents.jsx";
import { EditorSurface, WorldPreview } from "./EditorSurface.tsx";
import { TopBar, WorkspaceNav } from "./Navigation.jsx";
import { Inspector } from "../workbench/inspector/index.ts";
import { Palette } from "../workbench/editor/index.ts";
import { WorldBuilderLauncher } from "../workbench/world-pane/index.ts";

export function App({ data, project, ui, libraries, editor, onAction, onCreate }) {
  if (ui.page === "bulletin") return <Bulletin />;
  if (["home", "library", "about"].includes(ui.page))
    return <BrowseWorkspace data={data} project={project} ui={ui} libraries={libraries} onAction={onAction} onCreate={onCreate}
      world={(props) => <WorldPreview {...props} />} />;

  // The Add panel floats over the work area, so opening it never resizes the render.
  const palette = ui.page === "map" && ui.shelf;
  const aside = palette || (project && ui.inspectorOpen);
  return (
    <div
      className={"shell" + (palette ? " palette-open" : aside ? " inspect-open" : "") +
        (ui.mobileInspector || palette ? " show-mobile-inspector" : "")}
      data-page={ui.page}
    >
      <TopBar data={data} project={project} ui={ui} worldBuilder={ui.page === "map" &&
        <WorldBuilderLauncher key={project.id} project={project} persist={editor.tools.persist} />} />
      <aside className="rail">
        <WorkspaceNav page={ui.page} hasProject={!!project} />
      </aside>
      <main className="work-area">
        {ui.page === "agents" ? (
          <Agents project={project} ui={ui} />
        ) : (
          <EditorSurface project={project} ui={ui} {...editor} />
        )}
      </main>
      {palette ? (
        <Palette data={data} project={project} ui={ui} />
      ) : aside ? (
        <Inspector data={data} project={project} ui={ui} />
      ) : null}
    </div>
  );
}
