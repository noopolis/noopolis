// The browsing shell for the Projects, Library and About pages: header, workspace sidebar and work area.
// On landing and About it restores the original glass-over-video shell with the left saved-projects sidebar; during
// the V33 new simulation flow (data-home-mode="create") it hides the sidebar for the full-width creation steps.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import { Action, Icon } from "@noopolis/ui/react";
import { About, HomeVideo, isCreating, isSceneStart, SavedProjects, Welcome, type CreateProject, type WelcomeProps } from "../workbench/home/index.ts";
import { useLibraryState, type LibraryAction, type LibraryState, type LibraryStore } from "../workbench/library/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import { TopBar, WorkspaceNav } from "./Navigation.tsx";
import { readCardData } from "./picker-boot.ts";
import { savedProjectCover } from "./picker-card.ts";
import { watchPickerCovers } from "./picker-covers.ts";

/** What a browsing page puts in the shell. */
export interface BrowseSlots {
  header: React.ReactNode;
  sidebar?: React.ReactNode;
  sidebarId?: string;
  browsing?: boolean;
  homeMode?: "create" | "scene";
  savedCount?: number;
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
export function BrowseShell({ project, ui, header, sidebar, sidebarId, browsing, homeMode, savedCount = 0, backdrop, workKey, children }: BrowseShellProps): React.JSX.Element {
  const home = ui.page === "home";
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [compactScene, setCompactScene] = React.useState(
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 900px)").matches,
  );
  const projectsBtnRef = React.useRef<HTMLButtonElement>(null);
  const sidebarRef = React.useRef<HTMLElement>(null);
  const sceneMode = home && homeMode === "scene";
  const drawerHidden = sceneMode && compactScene && !drawerOpen;
  const workArea = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (sceneMode && workArea.current) return watchPickerCovers(workArea.current);
  }, [sceneMode, workKey]);

  const closeDrawer = React.useCallback((): void => {
    setDrawerOpen(false);
    projectsBtnRef.current?.focus({ preventScroll: true });
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 900px)");
    const sync = (): void => setCompactScene(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  React.useEffect(() => {
    const el = sidebarRef.current;
    if (el) el.inert = drawerHidden;
  }, [drawerHidden]);

  React.useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeDrawer();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [drawerOpen, closeDrawer]);
  React.useEffect(() => { setDrawerOpen(false); }, [ui.start, ui.page]);
  return (
    <div className={"shell browse-shell" + (backdrop ? " has-backdrop" : "") + (drawerOpen ? " is-drawer-open" : "")} data-page={ui.page} data-home-mode={homeMode}>
      {backdrop}
      <TopBar project={project} ui={ui}>
        {sceneMode && (
          <button
            ref={projectsBtnRef}
            type="button"
            className="v34-projects-trigger"
            aria-expanded={drawerOpen}
            aria-controls={sidebarId}
            onClick={() => setDrawerOpen((was) => !was)}
          >
            <Icon name="open" />
            <span>Projects</span>
            {savedCount > 0 && <span className="v34-projects-count">{savedCount}</span>}
          </button>
        )}
        {header}
      </TopBar>
      {sidebar && (
        <>
          {sceneMode && drawerOpen && <div className="v34-drawer-backdrop" onClick={closeDrawer} />}
          <aside
            ref={sidebarRef}
            id={sidebarId}
            className={"workspace-sidebar" + (browsing ? " is-browsing" : "") + (drawerOpen ? " is-open" : "")}
            aria-label="Workspace sidebar"
            aria-hidden={drawerHidden || undefined}
          >
            {sceneMode && drawerOpen && (
              <div className="v34-drawer-close-row">
                <button type="button" className="v34-close-btn" aria-label="Close projects" onClick={closeDrawer}>
                  <Icon name="x" />
                </button>
              </div>
            )}
            <WorkspaceNav page={ui.page} hasProject={!home && !!project} labeled projectName={project?.name} />
            {sidebar}
            <div className="sidebar-footer">
              <Action action="app-settings" label="Settings" icon="cog" className="workspace-link sidebar-settings-btn" />
            </div>
          </aside>
        </>
      )}
      <main ref={workArea} className="work-area" key={workKey}>{children}</main>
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
  const scene = home && isSceneStart(ui);
  const creating = home && isCreating(ui);
  const returnTo = data.societies.find((each) => each.id === data.active) ?? project;
  const slots: BrowseSlots | null = ui.page === "library"
    ? library?.({ state, data, project, ui, libraries, onAction }) ?? null
    : scene
      ? {
        homeMode: "scene",
        header: (
          <>
            <span className="v34-divider" aria-hidden="true" />
            <span className="v34-crumb">New simulation</span>
            <div className="v34-topbar-end">
              {returnTo && (
                <button type="button" className="v33h-return v34-return-btn" data-action="open-society" data-id={returnTo.id}>
                  Return to {returnTo.name}<Icon name="right" />
                </button>
              )}
              <Action action="starter" id="welcome" label="Cancel" className="v34-cancel-btn" />
            </div>
          </>
        ),
        sidebarId: "project-sidebar",
        savedCount: data.societies.length,
        sidebar: <SavedProjects key={ui.start} data={data} ui={ui} coverFor={(saved) => {
          const root = saved.teams.find((team) => team.id === saved.rootGroupId);
          return savedProjectCover(readCardData(), saved.worldLayout ?? root?.worldLayout, saved.sceneRenderer ?? root?.sceneRenderer);
        }} />,
        workKey: ui.page + "-scene",
        children: <Welcome data={data} ui={ui} onCreate={onCreate} starter={starter} />,
      }
      : creating
        ? {
          homeMode: "create",
          header: returnTo && (
            <button type="button" className="v33h-return" data-action="open-society" data-id={returnTo.id}>
              Return to {returnTo.name}<Icon name="right" />
            </button>
          ),
          workKey: ui.page,
          children: <Welcome data={data} ui={ui} onCreate={onCreate} starter={starter} />,
        }
        : {
          header: (
            <a className="welcome-github" href="https://github.com/orgs/noopolis/repositories" target="_blank" rel="noopener noreferrer">
              <Icon name="code" />GitHub repositories<span aria-hidden="true">↗</span>
            </a>
          ),
          sidebarId: "project-sidebar",
          browsing: home && ui.start === "saved",
          backdrop: home ? <HomeVideo /> : undefined,
          sidebar: <SavedProjects key={ui.start} data={data} ui={ui} />,
          workKey: ui.page,
          children: home ? <Welcome data={data} ui={ui} onCreate={onCreate} starter={starter} /> : <About />,
        };
  return slots && <BrowseShell project={project} ui={ui} {...slots} />;
}
