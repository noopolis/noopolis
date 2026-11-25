import * as React from "react";
import { Bulletin } from "./Bulletin.jsx";
import { Agents } from "./Agents.jsx";
import { EditorSurface } from "./EditorSurface.jsx";
import { Marketplace } from "./Marketplace.jsx";
import { TopBar, WorkspaceNav } from "./Navigation.jsx";
import { Welcome } from "./Welcome.jsx";
import { Inspector } from "./Inspector.jsx";
import { Palette } from "./Palette.jsx";

export function App({ data, project, ui, editor, onAction, onCreate }) {
  if (ui.page === "bulletin") return <Bulletin />;
  const home = ui.page === "home";
  const palette = ui.page === "map" && ui.shelf;
  const aside = palette || (project && !home && ui.inspectorOpen);
  return (
    <div
      className={
        "shell" +
        (aside ? " inspect-open" : "") +
        (!home && (ui.mobileInspector || palette) ? " show-mobile-inspector" : "")
      }
      data-page={ui.page}
    >
      <TopBar data={data} project={project} ui={ui} />
      {!home && (
        <aside className="rail">
          <WorkspaceNav page={ui.page} hasProject={!!project} />
        </aside>
      )}
      <main className={"work-area" + (home ? " welcome-workbench" : "")}>
        {home ? (
          <Welcome data={data} ui={ui} onCreate={onCreate} />
        ) : ui.page === "marketplace" ? (
          <Marketplace
            data={data}
            project={project}
            ui={ui}
            onCategory={(id) => onAction("preset-tab", id)}
          />
        ) : ui.page === "agents" ? (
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
