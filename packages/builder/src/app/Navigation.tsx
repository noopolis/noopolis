// The shell chrome every page shares: the page header with its project actions, and the workspace links.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { hasLocalLauncher } from "../simulation/export/index.ts";
import { isSummitReplay } from "../simulation/summit/index.ts";
import { type IconName } from "@noopolis/ui";
import { Action, Icon } from "@noopolis/ui/react";
import { AppLink, closeOpenInterior, pageUrl, useOpenInteriorState, type BuilderPage, type ViewState } from "../workbench/shared/index.ts";
import { ExportMenu } from "./ExportMenu.tsx";
import { TopBarProjectMenu } from "./TopBarProjectMenu.tsx";
import { WORKSPACE_VIEWS } from "./view-labels.ts";

type PageLink = [page: BuilderPage, icon: IconName, name: string];
const workspaceLinks: PageLink[] = [["home", "home", "Projects"], ["library", "library", "Library"], ["about", "book", "About"]];
const projectLinks: PageLink[] = [["map", "nodes", "Project canvas"], ["agents", "agent", "Agents"]];

export interface WorkspaceNavProps {
  page: BuilderPage;
  hasProject: boolean;
  labeled?: boolean;
  projectName?: string | undefined;
  // Whether the project outline is open; undefined offers no outline button.
  outline?: boolean | undefined;
}

export function WorkspaceNav({ page, hasProject, labeled = false, projectName, outline }: WorkspaceNavProps): React.JSX.Element {
  function menu(label: string, links: PageLink[], title?: string): React.JSX.Element {
    return (
      <nav className={labeled ? "workspace-links" : "rail-nav"} aria-label={label}>
        {title && <span className="project-nameplate">{title}</span>}
        {links.map(([id, icon, name]) => (
          <AppLink
            key={id}
            href={pageUrl(id)}
            className={(labeled ? "workspace-link" : "rail-btn icon-btn") + (page === id ? " active" : "")}
            aria-current={page === id ? "page" : undefined}
            aria-label={name}
            title={name}
          >
            <Icon name={icon} />
            {labeled && <span>{name}</span>}
          </AppLink>
        ))}
        {links === projectLinks && outline !== undefined && <Action action="outline" label={outline ? "Hide project outline" : "Show project outline"}
          icon="menu" only className="rail-btn outline-toggle" aria-pressed={outline} />}
      </nav>
    );
  }
  return <>{menu("Workspace", workspaceLinks)}{hasProject && menu("Open project", projectLinks, projectName)}</>;
}

interface TopActionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  action: string;
  label: string;
  icon: IconName;
}

function TopAction({ action, label, icon, className = "", ...props }: TopActionProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={"button project-action " + className}
      data-action={action}
      aria-label={label}
      title={label}
      {...props}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

// Centered in the page header, so it never moves or covers the render when the view changes.
function ViewPicker({ ui }: { ui: ViewState }): React.JSX.Element {
  return (
    <div className="view-picker header-picker" role="group" aria-label="Workspace view">
      {WORKSPACE_VIEWS.map(([id, label, icon, short]) => (
        <button key={id} type="button" className={ui.view === id ? "chosen" : ""} data-action="view" data-id={id} aria-pressed={ui.view === id}
          aria-label={short ? label : undefined}>
          <Icon name={icon} />
          {short ? <><span className="view-name">{label}</span><span className="view-short" aria-hidden="true">{short}</span></> : label}
        </button>
      ))}
    </div>
  );
}

// V33 exports upward: the arrow leaves the tray.
function UploadGlyph(): React.JSX.Element {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3M7 8L12 3L17 8M4 13V19A2 2 0 0 0 6 21H18A2 2 0 0 0 20 19V13" /></svg>;
}

// My projects returns to the Projects landing page (sidebar of saved projects plus Our picks).
export const myProjectsUrl = (): string => pageUrl("home");

export interface TopBarProps {
  project: Society | null | undefined;
  ui: ViewState;
  children?: React.ReactNode;
}

export function TopBar({ project, ui, children }: TopBarProps): React.JSX.Element {
  const editing = project && (ui.page === "map" || ui.page === "agents") ? project : null;
  const interior = useOpenInteriorState();
  const openPlace = editing && ui.page === "map" && interior.id ? editing.teams.find((team) => team.id === interior.id) : null;
  // The V33 frame: the project pages lead back to My projects instead of showing the brand.
  return (
    <header className={"topbar" + (editing ? " v33-topbar" : "")}>
      {editing ? (
        <nav className="v33-crumbs" aria-label="Project">
          <AppLink className="v33-back" href={myProjectsUrl()} aria-label="My projects">
            <Icon name="left" /><span>My projects</span>
          </AppLink>
          <span className="topbar-slash" aria-hidden="true" />
          <TopBarProjectMenu project={editing} ui={ui} />
          {ui.page === "map" && interior.id && (openPlace || interior.closable) && (
            <>
              <span className="topbar-slash v33-interior-slash" aria-hidden="true" />
              {openPlace && (
                <button
                  type="button"
                  className="v33-interior-place"
                  data-action="select"
                  data-id={openPlace.id}
                  title={"Inspect " + openPlace.name}
                >
                  <span>{openPlace.name}</span>
                </button>
              )}
              {interior.closable && (
                <button
                  type="button"
                  className="v33-interior-exit"
                  aria-label="Close interior"
                  title="Close interior (Escape)"
                  onClick={closeOpenInterior}
                >
                  <Icon name="x" />
                  <span>Exit</span>
                </button>
              )}
            </>
          )}
        </nav>
      ) : (
        <AppLink className="brand" href={pageUrl("home")} aria-label="Noopolis home">
          <b>Noopolis</b>
        </AppLink>
      )}
      {children}
      {ui.page === "map" && <ViewPicker ui={ui} />}
      {editing && (
        <nav className="header-actions" aria-label="Project actions">
          {isSummitReplay(editing) && (
            <TopAction action="summit-replay" label="Open replay" icon="globe" className="replay-open" />
          )}
          {ui.folder && ui.page === "map" && hasLocalLauncher() && (
            <button
              type="button"
              className={"button project-action live-run-toggle" + (ui.liveRunOpen ? " active" : "")}
              data-action="live-run"
              aria-pressed={!!ui.liveRunOpen}
              aria-label="Live run"
              title="Live run"
            >
              <span className="live-run-btn-dot" aria-hidden="true" />
              <span>Live run</span>
            </button>
          )}
          {ui.folder && (
            <TopAction
              action="save-folder"
              label="Save to folder"
              icon="open"
              className={"save-button" + (ui.dirty ? " pending" : "")}
            />
          )}
          <ExportMenu project={editing} glyph={<UploadGlyph />} />
          <button
            type="button"
            className="button project-action v33-settings-btn"
            data-action="app-settings"
            data-id="general"
            aria-label="App settings"
            title="Settings and Providers"
          >
            <Icon name="settings" />
          </button>
        </nav>
      )}
    </header>
  );
}
