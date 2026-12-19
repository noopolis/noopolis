// The shell chrome every page shares: the page header with its project actions, and the workspace links.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { hasLocalLauncher } from "../simulation/export/index.ts";
import { isSummitReplay } from "../simulation/summit/index.ts";
import { type IconName } from "@noopolis/ui";
import { Action, Icon } from "@noopolis/ui/react";
import { AppLink, pageUrl, type BuilderPage, type ViewState } from "../workbench/shared/index.ts";
import { TopBarProjectMenu } from "./TopBarProjectMenu.tsx";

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

const views: [id: string, label: string, icon: IconName][] = [
  ["3d", "World", "cube"],
  ["map", "Canvas", "nodes"],
  ["split", "Split", "split"],
];

// Centered in the page header, so it never moves or covers the render when the view changes.
function ViewPicker({ ui }: { ui: ViewState }): React.JSX.Element {
  return (
    <div className="view-picker header-picker" role="group" aria-label="Workspace view">
      {views.map(([id, label, icon]) => (
        <Action
          key={id}
          action="view"
          id={id}
          label={label}
          icon={icon}
          aria-pressed={ui.view === id}
          className={ui.view === id ? "chosen" : ""}
        />
      ))}
    </div>
  );
}

export interface TopBarProps {
  project: Society | null | undefined;
  ui: ViewState;
  children?: React.ReactNode;
}

export function TopBar({ project, ui, children }: TopBarProps): React.JSX.Element {
  const editing = project && (ui.page === "map" || ui.page === "agents") ? project : null;
  return (
    <header className="topbar">
      <AppLink className="brand" href={pageUrl("home")} aria-label="Noopolis home">
        <b>Noopolis</b>
      </AppLink>
      {children}
      {editing && <span className="topbar-slash" aria-hidden="true" />}
      {editing && <TopBarProjectMenu project={editing} ui={ui} />}
      {ui.page === "map" && <ViewPicker ui={ui} />}
      {editing && (
        <div className="header-actions">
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
          <TopAction action="export" label="Export" icon="export" className="outline" />
          <TopAction action="send-github" label="GitHub" title="Send project to GitHub" icon="code" className="outline" />
          <button
            type="button"
            className="button project-action outline v33-settings-btn"
            data-action="app-settings"
            data-id="general"
            aria-label="App settings"
            title="Settings and Providers"
          >
            <Icon name="cog" />
          </button>
          {/* Theme toggle hidden while Dark mode is the default; Light theme tokens remain intact in colors.css. */}
        </div>
      )}
    </header>
  );
}
