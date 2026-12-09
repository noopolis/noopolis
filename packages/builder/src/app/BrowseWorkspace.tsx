// The browsing shell for the Projects, Library and About pages: header, workspace sidebar and work area.
// It composes the home feature; the Library fills the same shell from its own chunk (LibraryPage.tsx).
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { Action, Icon } from "../ui/components.ts";
import { About, SavedProjects, Welcome, type CreateProject, type WelcomeProps } from "../workbench/home/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { TopBar, WorkspaceNav } from "./Navigation.tsx";

export interface BrowseShellProps {
  project?: Society | null | undefined;
  ui: ViewState;
  header: React.ReactNode;
  sidebar: React.ReactNode;
  sidebarId: string;
  browsing?: boolean;
  workKey: string;
  children: React.ReactNode;
}

// The frame every browsing page shares; each page brings its header, sidebar and work area.
export function BrowseShell({ project, ui, header, sidebar, sidebarId, browsing, workKey, children }: BrowseShellProps): React.JSX.Element {
  const home = ui.page === "home";
  return (
    <div className="shell browse-shell" data-page={ui.page}>
      <TopBar project={project} ui={ui}>{header}</TopBar>
      <aside id={sidebarId} className={"workspace-sidebar" + (browsing ? " is-browsing" : "")} aria-label="Workspace sidebar">
        <WorkspaceNav page={ui.page} hasProject={!home && !!project} labeled projectName={project?.name} />
        {sidebar}
        <div className="sidebar-footer">
          <Action action="app-settings" label="Settings" icon="cog" className="workspace-link sidebar-settings-btn" />
        </div>
      </aside>
      <main className="work-area" key={workKey}>{children}</main>
    </div>
  );
}

export interface BrowseWorkspaceProps {
  data: LibraryWorkspace;
  project?: Society | null | undefined;
  ui: ViewState;
  onCreate: CreateProject;
  starter?: WelcomeProps["starter"];
}

// The Projects and About pages.
export function BrowseWorkspace({ data, project, ui, onCreate, starter }: BrowseWorkspaceProps): React.JSX.Element {
  const home = ui.page === "home";
  const header = (
    <a className="welcome-github" href="https://github.com/orgs/noopolis/repositories" target="_blank" rel="noopener noreferrer">
      <Icon name="code" />GitHub repositories<span aria-hidden="true">↗</span>
    </a>
  );
  return (
    <BrowseShell project={project} ui={ui} header={header} sidebarId="project-sidebar" browsing={home && ui.start === "saved"}
      sidebar={<SavedProjects key={ui.start} data={data} ui={ui} />} workKey={ui.page}>
      {home && <Welcome data={data} ui={ui} onCreate={onCreate} starter={starter} />}
      {ui.page === "about" && <About />}
    </BrowseShell>
  );
}
