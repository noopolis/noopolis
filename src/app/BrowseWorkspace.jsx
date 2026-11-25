import * as React from "react";
import { TopBar, WorkspaceNav } from "./Navigation.jsx";
import { SavedProjects, Welcome } from "./Welcome.jsx";
import { LibraryHeader, LibraryResults, LibrarySidebar, useLibraryBrowser } from "./Library.jsx";

export function BrowseWorkspace({ data, project, ui, libraries, onAction, onCreate }) {
  const home = ui.page === "home";
  const library = useLibraryBrowser(data, ui, onAction);
  const pickingProject = home && ui.start === "saved";
  return (
    <div className="shell browse-shell" data-page={ui.page}>
      <TopBar data={data} project={project} ui={ui}>
        {!home && <LibraryHeader library={library} />}
      </TopBar>
      <aside
        id={home ? "project-sidebar" : "library-sidebar"}
        className={"workspace-sidebar" + (pickingProject ? " is-browsing" : "")}
        aria-label="Workspace sidebar"
      >
        <WorkspaceNav page={ui.page} hasProject={!home && !!project} labeled projectName={project?.name} />
        {home ? (
          <SavedProjects key={ui.start} data={data} ui={ui} />
        ) : (
          <LibrarySidebar data={data} project={project} ui={ui} libraries={libraries} library={library} onAction={onAction} />
        )}
      </aside>
      <main className="work-area" key={home ? "projects" : library.source + "/" + library.tab}>
        {home ? <Welcome data={data} ui={ui} onCreate={onCreate} /> : <LibraryResults library={library} project={project} data={data} libraries={libraries} />}
      </main>
    </div>
  );
}
