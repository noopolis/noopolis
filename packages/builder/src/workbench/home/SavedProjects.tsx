// The Projects sidebar: saved projects with search, delete, import and the folder project to reopen.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { folderDismissed } from "../../simulation/export/index.ts";
import { projectKindOf, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { count } from "../../ui/index.ts";
import { Action, Icon } from "../../ui/components.ts";
import type { ViewState } from "../shared/index.ts";
import { StarterOption } from "./StarterOption.tsx";

export function SavedProjects({ data, ui }: { data: LibraryWorkspace; ui: ViewState }): React.JSX.Element {
  const browsing = ui.start === "saved";
  const [query, setQuery] = React.useState("");
  const search = query.trim().toLowerCase();
  const projects = [...data.societies]
    .reverse()
    .sort((a, b) => Number(b.id === data.active) - Number(a.id === data.active));
  const matches = (p: Society): boolean =>
    [p.name, projectKindOf(p).name, count(p.people.length, "agent")]
      .join(" ")
      .toLowerCase()
      .includes(search);
  function searchKeys(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Escape" && query) {
      event.preventDefault();
      event.stopPropagation();
      setQuery("");
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget
        .closest(".saved-projects")
        ?.querySelector<HTMLElement>(".project-row:not([hidden]) .recent-project")
        ?.click();
    }
  }
  return (
    <section className="saved-projects" id="saved-projects" aria-labelledby="projects-title">
      <header className="projects-head">
        <h2 id="projects-title">Your projects</h2>
        {browsing && <Action action="starter" id="welcome" label="Close saved projects" icon="x" only />}
      </header>
      {(projects.length > 0 || browsing) && (
        <label className="project-search">
          <Icon name="search" />
          <input
            id="saved-search"
            type="search"
            aria-label="Search saved projects"
            aria-controls="saved-project-list"
            placeholder="Search projects"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={searchKeys}
            autoComplete="off"
          />
        </label>
      )}
      <div className="recent-list" id="saved-project-list">
        {projects.map((project) => {
          const kind = projectKindOf(project);
          return (
            <div className="project-row" key={project.id} hidden={!matches(project)}>
              <StarterOption
                action="open-society"
                id={project.id}
                icon={kind.icon}
                title={project.name}
                detail={kind.name + " · " + count(project.people.length, "agent")}
                className="recent-project"
              />
              <Action
                action="delete-project"
                label={"Delete " + project.name}
                icon="trash"
                className="project-trash"
                id={project.id}
                only
              />
            </div>
          );
        })}
        <p className="no-projects" hidden={projects.some(matches)}>
          {projects.length ? "No matching projects." : "No saved projects yet."}
        </p>
      </div>
      <footer className="sidebar-actions">
        {folderDismissed(ui.folder, data) && (
          <Action
            action="reopen-folder"
            label="Reopen folder project"
            icon="open"
            className="sidebar-action"
          />
        )}
        <Action action="starter" id="team" label="New team" icon="people" className="sidebar-action" />
        <Action action="import" label="Import project" icon="open" className="sidebar-action" />
      </footer>
    </section>
  );
}
