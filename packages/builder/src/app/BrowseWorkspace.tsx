// The browsing shell for the Projects, Library and About pages: header, workspace sidebar and work area.
// It composes the home feature; the Library fills the same shell's slots from its own chunk (LibraryPage.tsx), so
// the sidebar stays one element from page to page.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { Action, Icon } from "@noopolis/ui/react";
import { About, choosingStart, HomeVideo, SavedProjects, Welcome, type CreateProject, type WelcomeProps } from "../workbench/home/index.ts";
import { useLibraryState, type LibraryAction, type LibraryState, type LibraryStore } from "../workbench/library/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { TopBar, WorkspaceNav } from "./Navigation.tsx";

/** What a browsing page puts in the shell. */
export interface BrowseSlots {
  header: React.ReactNode;
  sidebar: React.ReactNode;
  sidebarId: string;
  browsing?: boolean;
  /** Drawn behind the whole shell, which then turns its chrome to glass (the home page's scene loop). */
  backdrop?: React.ReactNode;
  workKey: string;
  children: React.ReactNode;
}

export interface BrowseShellProps extends BrowseSlots {
  project?: Society | null | undefined;
  ui: ViewState;
}

// The frame every browsing page shares; each page brings its header, sidebar and work area.
export function BrowseShell({ project, ui, header, sidebar, sidebarId, browsing, backdrop, workKey, children }: BrowseShellProps): React.JSX.Element {
  const home = ui.page === "home";
  return (
    <div className={"shell browse-shell" + (backdrop ? " has-backdrop" : "")} data-page={ui.page}>
      {backdrop}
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

/** What the Library fills its slots from (LibraryPage.tsx). */
export interface LibraryPageProps {
  state: LibraryState;
  data: LibraryWorkspace;
  project?: Society | null | undefined;
  ui: ViewState;
  libraries: LibraryStore;
  onAction: LibraryAction;
}

export interface BrowseWorkspaceProps {
  data: LibraryWorkspace;
  project?: Society | null | undefined;
  ui: ViewState;
  onCreate: CreateProject;
  starter?: WelcomeProps["starter"];
  /** The Library's slots, from the workbench chunk once it has loaded. */
  library?: ((props: LibraryPageProps) => BrowseSlots | null) | undefined;
  libraries: LibraryStore;
  onAction: LibraryAction;
}

// The Projects, About and Library pages.
export function BrowseWorkspace({ data, project, ui, onCreate, starter, library, libraries, onAction }: BrowseWorkspaceProps): React.JSX.Element | null {
  const state = useLibraryState();
  const home = ui.page === "home";
  const slots: BrowseSlots | null = ui.page === "library"
    ? library?.({ state, data, project, ui, libraries, onAction }) ?? null
    : {
      header: (
        <a className="welcome-github" href="https://github.com/orgs/noopolis/repositories" target="_blank" rel="noopener noreferrer">
          <Icon name="code" />GitHub repositories<span aria-hidden="true">↗</span>
        </a>
      ),
      sidebarId: "project-sidebar",
      browsing: home && ui.start === "saved",
      backdrop: home && !choosingStart(ui) ? <HomeVideo /> : undefined,
      sidebar: <SavedProjects key={ui.start} data={data} ui={ui} />,
      workKey: ui.page,
      children: <>
        {home && <Welcome data={data} ui={ui} onCreate={onCreate} starter={starter} />}
        {ui.page === "about" && <About />}
      </>,
    };
  return slots && <BrowseShell project={project} ui={ui} {...slots} />;
}
