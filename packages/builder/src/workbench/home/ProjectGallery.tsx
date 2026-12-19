// My projects: every saved project as a V33 gallery card, opened from "My projects" on the Projects page. A card opens
// its project or deletes it with the same actions as the sidebar rows; the header keeps New simulation, Import project
// and Reopen folder in reach. Only projects saved in this browser show; nothing here is sample data.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { folderDismissed } from "../../simulation/export/index.ts";
import { homePicks, projectKindOf, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { count } from "@noopolis/ui";
import { Action, Icon } from "@noopolis/ui/react";
import { coverUrl, type ViewState } from "../shared/index.ts";

/** Saved projects, the open one first, then the newest. */
export function galleryOrder(data: Pick<LibraryWorkspace, "societies" | "active">): Society[] {
  return [...data.societies].reverse().sort((a, b) => Number(b.id === data.active) - Number(a.id === data.active));
}

// Only a project that is one of our picks has a cover picture (its pick id, with or without the registry prefix);
// every other card shows its kind instead, so no picture is ever missing.
function coverOf(project: Society, picks: ReadonlySet<string>): string | undefined {
  return [project.id, "society-" + project.id].find((id) => picks.has(id));
}

function ProjectArt({ project, cover }: { project: Society; cover: string | undefined }): React.JSX.Element {
  const kind = projectKindOf(project);
  return cover
    ? <span className="v33-project-art has-cover"><img src={coverUrl(cover)} alt="" decoding="async" draggable={false} /></span>
    : <span className="v33-project-art" data-kind={kind.name.toLowerCase()}><Icon name={kind.icon} /></span>;
}

function ProjectCard({ project, active, cover }: { project: Society; active: boolean; cover: string | undefined }): React.JSX.Element {
  const kind = projectKindOf(project);
  return (
    <li className={"v33-project-card" + (active ? " is-active" : "")}>
      <button type="button" className="v33-project-open" data-action="open-society" data-id={project.id}
        aria-current={active ? "true" : undefined} aria-label={"Open " + project.name}>
        <ProjectArt project={project} cover={cover} />
        <span className="v33-project-text">
          <b>{project.name}</b>
          <small>{kind.name + " · " + count(project.people.length, "agent")}</small>
        </span>
        {active && <span className="v33-project-badge">Open now</span>}
        <Icon name="right" />
      </button>
      <Action action="delete-project" label={"Delete " + project.name} icon="trash" className="v33-project-trash" id={project.id} only />
    </li>
  );
}

export function ProjectGallery({ data, ui }: { data: LibraryWorkspace; ui: ViewState }): React.JSX.Element {
  const projects = galleryOrder(data);
  const picks = React.useMemo(() => new Set(homePicks().map((pick) => pick.id)), []);
  return (
    <section className="v33-gallery" aria-labelledby="v33-gallery-title">
      <header className="v33-gallery-head">
        <Action action="starter" id="welcome" label="Back to welcome" icon="left" className="v33-gallery-back" only />
        <div>
          <small>My projects</small>
          <h1 id="v33-gallery-title">All simulations</h1>
        </div>
        <span className="v33-gallery-count">{count(projects.length, "project")}</span>
      </header>
      <div className="v33-gallery-actions" role="group" aria-label="Project actions">
        <Action action="starter" id="society" label="New simulation" icon="plus" className="v33-gallery-cta" />
        <Action action="import" label="Import project" icon="open" className="v33-gallery-action" />
        {folderDismissed(ui.folder, data) && <Action action="reopen-folder" label="Reopen folder project" icon="open" className="v33-gallery-action" />}
      </div>
      {projects.length ? (
        <ul className="v33-gallery-grid" aria-label="Saved projects">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} active={project.id === data.active} cover={coverOf(project, picks)} />
          ))}
        </ul>
      ) : <p className="v33-gallery-empty">No saved projects yet. Start a new simulation or import a project.</p>}
    </section>
  );
}
