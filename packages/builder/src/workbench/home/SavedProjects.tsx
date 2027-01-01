// The Projects sidebar: compact saved project rows, quick-search modal, delete, import and folder reopen.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { folderDismissed } from "../../simulation/export/index.ts";
import { projectKindOf, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { count } from "@noopolis/ui";
import { Action, DockCard, Icon } from "@noopolis/ui/react";
import type { ViewState } from "../shared/index.ts";

function ProjectRow({ project, active, cover, onOpen }: {
  project: Society; active: boolean; cover?: string | undefined; onOpen?: () => void;
}): React.JSX.Element {
  const kind = projectKindOf(project);
  const [opening, setOpening] = React.useState(false);
  return (
    <div className={"project-row" + (active ? " is-active" : "")}>
      <DockCard
        className="recent-project"
        art={cover ? <img className="saved-project-cover" src={cover} alt="" width="48" height="30" loading="lazy" /> : <Icon name={kind.icon} />}
        title={project.name}
        detail={opening ? "Opening project…" : kind.name + " · " + count(project.people.length, "agent")}
        mark="right"
        aria-current={active ? "true" : undefined}
        data={{ "data-action": "open-society", "data-id": project.id }}
        onClick={() => { setOpening(true); onOpen?.(); }}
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
}

export function SavedProjects({ data, ui, coverFor }: { data: LibraryWorkspace; ui: ViewState; coverFor?: (project: Society) => string }): React.JSX.Element {
  const browsing = ui.start === "saved";
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const search = query.trim().toLowerCase();
  const projects = [...data.societies]
    .reverse()
    .sort((a, b) => Number(b.id === data.active) - Number(a.id === data.active));
  const matches = (p: Society): boolean =>
    [p.name, projectKindOf(p).name, count(p.people.length, "agent")]
      .join(" ")
      .toLowerCase()
      .includes(search);
  const filtered = projects.filter(matches);

  React.useEffect(() => {
    if (searchOpen) inputRef.current?.focus();
  }, [searchOpen]);

  React.useEffect(() => {
    if (!projects.length) return;
    function onKey(event: KeyboardEvent): void {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((was) => !was);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [projects.length]);

  function closeSearch(): void {
    setSearchOpen(false);
    setQuery("");
  }

  function searchKeys(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (query) setQuery("");
      else closeSearch();
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget
        .closest(".search-modal")
        ?.querySelector<HTMLElement>(".recent-project")
        ?.click();
    }
  }

  return (
    <section className="saved-projects" id="saved-projects" aria-labelledby="projects-title">
      <header className="projects-head">
        <h2 id="projects-title">Your projects</h2>
        <div className="projects-head-actions">
          {(projects.length > 0 || browsing) && (
            <button
              type="button"
              className="icon-btn projects-search-btn"
              aria-label="Search saved projects"
              title="Search saved projects"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen(true)}
            >
              <Icon name="search" />
            </button>
          )}
          {browsing && <Action action="starter" id="welcome" label="Close saved projects" icon="x" only />}
        </div>
      </header>

      <div className="recent-list" id="saved-project-list">
        {projects.map((project) => (
          <ProjectRow key={project.id} project={project} active={project.id === data.active} cover={coverFor?.(project)} />
        ))}
        <p className="no-projects" hidden={projects.length > 0}>
          No saved projects yet.
        </p>
      </div>

      {searchOpen && (
        <div
          className="search-modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeSearch();
          }}
        >
          <div className="search-modal" role="dialog" aria-modal="true" aria-label="Search saved projects">
            <label className="search-modal-bar">
              <Icon name="search" />
              <input
                ref={inputRef}
                id="saved-search"
                type="search"
                aria-label="Search saved projects"
                aria-controls="search-modal-list"
                placeholder="Search projects…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={searchKeys}
                autoComplete="off"
              />
              <button type="button" className="icon-btn" aria-label="Close search" onClick={closeSearch}>
                <Icon name="x" />
              </button>
            </label>
            <div className="search-modal-list" id="search-modal-list">
              {filtered.map((project) => (
                <ProjectRow key={project.id} project={project} active={project.id === data.active} onOpen={closeSearch} />
              ))}
              {!filtered.length && <p className="no-projects">No matching projects.</p>}
            </div>
          </div>
        </div>
      )}

      <footer className="sidebar-actions">
        {folderDismissed(ui.folder, data) && (
          <Action
            action="reopen-folder"
            label="Reopen folder project"
            icon="open"
            className="button quiet"
          />
        )}
        <Action action="starter" id="new" label="New simulation" icon="plus" className="button quiet" />
        <Action action="import" label="Import project" icon="open" className="button quiet" />
      </footer>
    </section>
  );
}
