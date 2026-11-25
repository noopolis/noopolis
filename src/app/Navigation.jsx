import { AppLink } from "./AppLink.jsx";
import * as React from "react";
import { pageUrl } from "../routes.js";
import { Icon, Action } from "./Controls.jsx";
import { kindOfProject, projectKinds } from "../projects.js";
import { isSummitReplay } from "../summit-replay.js";

const links = [
  ["home", "home", "Home"],
  ["map", "nodes", "Canvas"],
  ["agents", "agent", "Agents"],
  ["marketplace", "marketplace", "Marketplace"],
];

export function WorkspaceNav({ page, hasProject }) {
  const labeled = page === "home";
  return (
    <nav className={labeled ? "welcome-nav" : "rail-nav"} aria-label="Workspace">
      {links.map(([id, icon, label]) => {
        const name = id === "map" && !labeled ? "Project canvas" : label;
        const cls = labeled ? "welcome-nav-item" : "rail-btn icon-btn";
        const content = (
          <>
            <Icon name={icon} />
            {labeled && <span>{label}</span>}
          </>
        );
        if (!hasProject && (id === "map" || id === "agents"))
          return (
            <button
              key={id}
              type="button"
              className={cls}
              disabled
              aria-label={name}
              title={"Open a project to use " + name}
            >
              {content}
            </button>
          );
        return (
          <AppLink
            key={id}
            href={pageUrl(id)}
            className={cls + (page === id ? " active" : "")}
            aria-current={page === id ? "page" : undefined}
            aria-label={name}
            title={name}
          >
            {content}
          </AppLink>
        );
      })}
    </nav>
  );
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
      <Action action="favourite" label="Save as preset" icon="star" id={project.rootGroupId || project.id} />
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

export function TopBar({ data, project, ui }) {
  const editing = project && ui.page !== "home";
  return (
    <header className="topbar">
      <AppLink className="brand" href={pageUrl("home")} aria-label="Noopolis home">
        <span className="brand-mark" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <b>Noopolis</b>
      </AppLink>
      {editing && (
        <span className="project-nameplate" title={project.name}>
          {project.name}
        </span>
      )}
      {ui.page === "map" && (
        <div className="view-picker" role="group" aria-label="Workspace view">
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
      )}
      {editing && (
        <div className="header-actions">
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
