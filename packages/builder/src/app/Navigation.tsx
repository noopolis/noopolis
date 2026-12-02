// The shell chrome every page shares: the page header with its project actions, and the workspace links.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { projectKindOf, kindOfProject, type LibraryWorkspace } from "../simulation/catalog/index.ts";
import { isSummitReplay } from "../simulation/summit/index.ts";
import { readTheme, type IconName } from "../ui/index.ts";
import { Action, Icon } from "../ui/components.ts";
import { AppLink, pageUrl, type BuilderPage, type ViewState } from "../workbench/shared/index.ts";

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

function ProjectMenu({ data, project }: { data: LibraryWorkspace; project: Society }): React.JSX.Element {
  return (
    <div className="project-menu popover">
      <h3>Projects</h3>
      {data.societies.map((p) => (
        <Action
          key={p.id}
          action="open-society"
          id={p.id}
          label={p.name}
          icon={p.id === project.id ? "check" : projectKindOf(p).icon}
        />
      ))}
      <hr />
      <Action action="start-project" label="New project" icon="plus" />
      <Action action="favourite" label="Save to My library" icon="star" id={project.rootGroupId || project.id} />
      <Action action="import" label="Import design" icon="open" />
      <Action action="project-settings" label="Project settings" icon="settings" id={project.id} />
      <hr />
      <Action
        action="delete-project"
        label={"Delete " + kindOfProject(project)}
        icon="trash"
        className="project-delete"
        id={project.id}
      />
    </div>
  );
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

function ThemeToggle(): React.JSX.Element {
  const dark = readTheme() === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      data-action="theme"
      aria-label={label}
      title={label}
      aria-pressed={!dark}
    >
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}

export interface TopBarProps {
  data: LibraryWorkspace;
  project: Society | null | undefined;
  ui: ViewState;
  children?: React.ReactNode;
  worldBuilder?: React.ReactNode;
}

export function TopBar({ data, project, ui, children, worldBuilder }: TopBarProps): React.JSX.Element {
  const editing = project && (ui.page === "map" || ui.page === "agents") ? project : null;
  return (
    <header className="topbar">
      <AppLink className="brand" href={pageUrl("home")} aria-label="Noopolis home">
        <b>Noopolis</b>
      </AppLink>
      {children}
      {editing && (
        <span className="project-nameplate" title={editing.name}>
          {editing.name}
        </span>
      )}
      {ui.page === "map" && <ViewPicker ui={ui} />}
      {editing && (
        <div className="header-actions">
          {worldBuilder}
          <div className="society-chooser">
            <TopAction
              action="nav"
              label="Open"
              title="Open project"
              icon="open"
              className="project-button"
              aria-expanded={!!ui.navOpen}
            />
            {ui.navOpen && <ProjectMenu data={data} project={editing} />}
          </div>
          <TopAction action="project-settings" label="Settings" icon="settings" />
          {isSummitReplay(editing) && (
            <TopAction action="summit-replay" label="Open replay" icon="globe" className="replay-open" />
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
          <ThemeToggle />
        </div>
      )}
      {!editing && <ThemeToggle />}
    </header>
  );
}
