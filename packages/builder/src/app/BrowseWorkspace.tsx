// The browsing shell for the Projects, Library and About pages: header, an optional sidebar and the work area.
// It composes the home feature, whose V33 pages have no sidebar; the Library fills the same shell's slots, its
// filters in the sidebar, from its own chunk (LibraryPage.tsx).
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { Action, Icon } from "@noopolis/ui/react";
import { About, Welcome, type CreateProject, type WelcomeProps } from "../workbench/home/index.ts";
import { useLibraryState, type LibraryAction, type LibraryState, type LibraryStore } from "../workbench/library/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { TopBar, WorkspaceNav } from "./Navigation.tsx";

/** What a browsing page puts in the shell. */
export interface BrowseSlots {
  header: React.ReactNode;
  /** The Library's filters; the home pages have none. */
  sidebar?: React.ReactNode;
  sidebarId?: string;
  workKey: string;
  children: React.ReactNode;
}

export interface BrowseShellProps extends BrowseSlots {
  project?: Society | null | undefined;
  ui: ViewState;
}

// The frame every browsing page shares; each page brings its header, sidebar and work area.
export function BrowseShell({ project, ui, header, sidebar, sidebarId, workKey, children }: BrowseShellProps): React.JSX.Element {
  const home = ui.page === "home";
  return (
    <div className="shell browse-shell" data-page={ui.page}>
      <TopBar project={project} ui={ui}>{header}</TopBar>
      {sidebar && (
        <aside id={sidebarId} className="workspace-sidebar" aria-label="Workspace sidebar">
          <WorkspaceNav page={ui.page} hasProject={!home && !!project} labeled projectName={project?.name} />
          {sidebar}
          <div className="sidebar-footer">
            <Action action="app-settings" label="Settings" icon="cog" className="workspace-link sidebar-settings-btn" />
          </div>
        </aside>
      )}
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
  const returnTo = data.societies.find((each) => each.id === data.active) ?? project;
  const home = ui.page === "home";
  const slots: BrowseSlots | null = ui.page === "library"
    ? library?.({ state, data, project, ui, libraries, onAction }) ?? null
    : {
      header: returnTo && (
        <button type="button" className="v33h-return" data-action="open-society" data-id={returnTo.id}>
          Return to {returnTo.name}<Icon name="right" />
        </button>
      ),
      workKey: ui.page,
      children: home ? <Welcome data={data} ui={ui} onCreate={onCreate} starter={starter} /> : <About />,
    };
  return slots && <BrowseShell project={project} ui={ui} {...slots} />;
}
