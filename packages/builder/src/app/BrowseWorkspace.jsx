import * as React from "react";
import { TopBar, WorkspaceNav } from "./Navigation.jsx";
import { SavedProjects, Welcome } from "./Welcome.jsx";
import { LibraryHeader, LibraryResults, LibrarySidebar, useLibraryBrowser } from "../workbench/library/index.ts";
import { Icon } from "../ui/components.ts";
import { About } from "./About.jsx";

export function BrowseWorkspace({ data, project, ui, libraries, onAction, onCreate, world }) {
  const home = ui.page === "home";
  const library = useLibraryBrowser(data, ui, onAction);
  const pickingProject = home && ui.start === "saved";
  return (
    <div className="shell browse-shell" data-page={ui.page}>
      <TopBar data={data} project={project} ui={ui}>
        {library ? <LibraryHeader library={library} /> : (
          <a className="welcome-github" href="https://github.com/orgs/noopolis/repositories" target="_blank" rel="noopener noreferrer">
            <Icon name="code" />GitHub repositories<span aria-hidden="true">↗</span>
          </a>
        )}
      </TopBar>
      <aside
        id={library ? "library-sidebar" : "project-sidebar"}
        className={"workspace-sidebar" + (pickingProject ? " is-browsing" : "")}
        aria-label="Workspace sidebar"
      >
        <WorkspaceNav page={ui.page} hasProject={!home && !!project} labeled projectName={project?.name} />
        {home ? (
          <SavedProjects key={ui.start} data={data} ui={ui} />
        ) : library && (
          <LibrarySidebar data={data} project={project} ui={ui} libraries={libraries} library={library} onAction={onAction} />
        )}
      </aside>
      <main className="work-area" key={library ? library.source + "/" + library.tab : ui.page}>
        {home && <Welcome data={data} ui={ui} onCreate={onCreate} />}
        {library && <LibraryResults library={library} project={project} data={data} libraries={libraries} world={world} />}
        {ui.page === "about" && <About />}
      </main>
    </div>
  );
}
