// The project library ("View all" on the home page): every project saved in this browser as a V33 picture card that
// opens it, with delete, search, import and reopen folder in reach; then, under their own heading, our picks, which
// start a copy in one click. Picks never stand among the saved projects.
import * as React from "react";
import { folderDismissed } from "../../simulation/export/index.ts";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action } from "@noopolis/ui/react";
import type { ViewState } from "../shared/index.ts";
import { Back } from "./home-parts.tsx";
import { galleryOrder, pickCards, projectLine, SavedCard, usePickIds } from "./project-cards.tsx";

export function ProjectGallery({ data, ui }: { data: LibraryWorkspace; ui: ViewState }): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const picks = usePickIds();
  const projects = galleryOrder(data);
  const search = query.trim().toLowerCase();
  const shown = projects.filter((project) => (project.name + " " + projectLine(project)).toLowerCase().includes(search));
  return (
    <section className="v33h-library" aria-labelledby="v33h-library-title">
      <div className="v33h-top">
        <Back to="welcome" label="My projects" />
        <div className="v33h-tools" role="group" aria-label="Project actions">
          {projects.length > 0 && (
            <input type="search" id="saved-search" className="v33h-search" aria-label="Search saved projects" placeholder="Search"
              value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
          )}
          <Action action="import" label="Import project" className="v33h-quiet" />
          {folderDismissed(ui.folder, data) && <Action action="reopen-folder" label="Reopen folder project" className="v33h-quiet" />}
        </div>
      </div>
      <h1 id="v33h-library-title" className="v33h-h2">All simulations</h1>
      {projects.length > 0 ? (
        <ul className="v33h-cards" aria-labelledby="v33h-library-title">
          {shown.map((project) => (
            <li key={project.id} className="v33h-saved">
              <SavedCard project={project} active={project.id === data.active} picks={picks} />
              <Action action="delete-project" label={"Delete " + project.name} icon="trash" className="v33h-trash" id={project.id} only />
            </li>
          ))}
          {!shown.length && <li className="v33h-empty">No saved project matches.</li>}
        </ul>
      ) : <p className="v33h-empty">No saved projects yet. Start a new simulation, pick one below or import a project.</p>}
      <h2 id="v33h-library-picks" className="v33h-h2">Our picks</h2>
      <ul className="v33h-cards our-picks" aria-labelledby="v33h-library-picks">
        {pickCards().map((card) => <li key={card.key}>{card}</li>)}
      </ul>
    </section>
  );
}
