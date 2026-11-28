import { AppLink } from "./AppLink.jsx";
import * as React from "react";
import { pageUrl } from "../routes.js";
import { Icon, Action } from "./Controls.jsx";
import { kindOfProject, projectKinds } from "../projects.js";
import { isSummitReplay } from "../summit-replay.js";

const workspaceLinks = [["home", "home", "Projects"], ["library", "library", "Library"], ["about", "book", "About"]];
const projectLinks = [["map", "nodes", "Project canvas"], ["agents", "agent", "Agents"]];

export function WorkspaceNav({ page, hasProject, labeled = false, projectName }) {
  function menu(label, links, title) {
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
      </nav>
    );
  }
  return <>{menu("Workspace", workspaceLinks)}{hasProject && menu("Open project", projectLinks, projectName)}</>;
}

function ProjectMenu({ data, project }) {
  return (
    <div className="project-menu popover">
      <h3>Projects</h3>
      {data.societies.map((p) => (
        <Action
          key={p.id}
          action="open-society"
          id={p.id}
          label={p.name}
          icon={p.id === project.id ? "check" : projectKinds[kindOfProject(p)].icon}
        />
      ))}
      <hr />
      <Action action="start-project" label="New project" icon="plus" />
      <Action action="favourite" label="Save to my library" icon="star" id={project.rootGroupId || project.id} />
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

function TopAction({ action, label, icon, className = "", ...props }) {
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

// Floats over the top center of the render, so the world fills the work area. Phones show
// the header copy instead, since a floating picker would cover too much of a small render.
export function ViewPicker({ ui, placement = "float" }) {
  return (
    <div className={"view-picker " + placement + "-picker"} role="group" aria-label="Workspace view">
      {[
        ["3d", "World", "cube"],
        ["map", "Canvas", "nodes"],
        ["split", "Split", "split"],
      ].map(([id, label, icon]) => (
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

export function TopBar({ data, project, ui, children, worldBuilder }) {
  const editing = project && (ui.page === "map" || ui.page === "agents");
  return (
    <header className="topbar">
      <AppLink className="brand" href={pageUrl("home")} aria-label="Noopolis home">
        <b>Noopolis</b>
      </AppLink>
      {children}
      {editing && (
        <span className="project-nameplate" title={project.name}>
          {project.name}
        </span>
      )}
      {ui.page === "map" && <ViewPicker ui={ui} placement="header" />}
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
            {ui.navOpen && <ProjectMenu data={data} project={project} />}
          </div>
          <TopAction action="project-settings" label="Settings" icon="settings" />
          {isSummitReplay(project) && (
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
        </div>
      )}
    </header>
  );
}
