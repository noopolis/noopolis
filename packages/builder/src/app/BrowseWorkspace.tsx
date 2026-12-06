// The browsing shell for the Projects, Library and About pages: header, workspace sidebar and work area.
// It composes the home and Library features, so it lives with the app shell.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { Action, Icon } from "../ui/components.ts";
import { About, SavedProjects, Welcome, type CreateProject } from "../workbench/home/index.ts";
import {
  LibraryHeader, LibraryResults, LibrarySidebar, useLibraryBrowser, type LibraryAction, type LibraryStore,
} from "../workbench/library/index.ts";
import type { ViewState, WorldSlot } from "../workbench/shared/index.ts";
import { TopBar, WorkspaceNav } from "./Navigation.tsx";

export interface BrowseWorkspaceProps {
  data: LibraryWorkspace;
  project?: Society | null | undefined;
  ui: ViewState;
  libraries: LibraryStore;
  onAction: LibraryAction;
  onCreate: CreateProject;
  world: WorldSlot;
}

export function BrowseWorkspace({ data, project, ui, libraries, onAction, onCreate, world }: BrowseWorkspaceProps): React.JSX.Element {
  const home = ui.page === "home";
  const library = useLibraryBrowser(data, ui, onAction);
  const pickingProject = home && ui.start === "saved";
  return (
    <div className="shell browse-shell" data-page={ui.page}>
      <TopBar project={project} ui={ui}>
        {library ? <LibraryHeader library={library} /> : (
          <a className="welcome-github" href="https://github.com/orgs/noopolis/repositories" target="_blank" rel="noopener noreferrer">
            <Icon name="code" />GitHub repositories<span aria-hidden="true">↗</span>
          </a>
        )}
      </TopBar>
      <aside
        id={library ? "library-sidebar" : "project-sidebar"}
        className={"workspace-sidebar" + (pickingProject ? " is-browsing" : "")}
        aria-label="Workspace sidebar"
      >
        <WorkspaceNav page={ui.page} hasProject={!home && !!project} labeled projectName={project?.name} />
        {library ? (
          <LibrarySidebar data={data} project={project} ui={ui} libraries={libraries} library={library} onAction={onAction} />
        ) : (
          <SavedProjects key={ui.start} data={data} ui={ui} />
        )}
        <div className="sidebar-footer">
          <Action action="app-settings" label="Settings" icon="cog" className="workspace-link sidebar-settings-btn" />
        </div>
      </aside>
      <main className="work-area" key={library ? library.source + "/" + library.tab : ui.page}>
        {home && <Welcome data={data} ui={ui} onCreate={onCreate} />}
        {library && <LibraryResults library={library} project={project} data={data} libraries={libraries} world={world} onAction={onAction} />}
        {ui.page === "about" && <About />}
      </main>
    </div>
  );
}
