// The Projects page canvas in the V33 look: the home (hero, Continue working, quick links), the project library, the
// first step of a new simulation (what are you building) and, from the workbench chunk, the setup steps and choosers.
import * as React from "react";
import { isProjectKind, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Icon } from "@noopolis/ui/react";
import { AppLink, pageUrl, type ViewState } from "../shared/index.ts";
import { Back, HomeCard, KindArt, setupKinds, setupOf, Steps } from "./home-parts.tsx";
import { galleryOrder, pickCards, SavedCard, usePickIds } from "./project-cards.tsx";
import { ProjectGallery } from "./ProjectGallery.tsx";
import type { CreateProject, StartProjectProps } from "./StartProject.tsx";

const ecosystem = {
  GitHub: "https://github.com/noopolis",
  Spawnfile: "https://spawnfile.com/",
  Simfile: "https://simfile.org/",
  Moltnet: "https://moltnet.dev/",
};

// The open project's page with one of its panels open: the outline's world settings or the clock's run setup.
function panelUrl(projectId: string, panel: "outline" | "session"): string {
  const url = new URL(pageUrl("map", location.href, projectId));
  url.searchParams.set("panel", panel);
  return url.href;
}

function HomeStart({ data }: { data: LibraryWorkspace }): React.JSX.Element {
  const saved = galleryOrder(data).slice(0, 3);
  const picks = usePickIds();
  const open = saved[0];
  return (
    <>
      <section className="v33h-hero" aria-labelledby="v33h-hero-title">
        <small>Noopolis builder</small>
        <h1 id="v33h-hero-title">Build a world.{" "}<br />Watch it unfold.</h1>
        <p>Give AI agents roles and routines. Run their day, change one thing and compare what happens.</p>
        <button type="button" className="v33h-cta" data-action="starter" data-id="new"><Icon name="plus" />New simulation</button>
      </section>
      <div className="v33h-heading">
        <h2 id="v33h-continue">{saved.length ? "Continue working" : "Our picks"}</h2>
        <button type="button" className="v33h-quiet" data-action="starter" data-id="projects">View all ›</button>
      </div>
      <div className={"v33h-cards" + (saved.length ? "" : " our-picks our-picks-grid")} role="list" aria-labelledby="v33h-continue">
        {saved.length
          ? saved.map((project) => (
            <div role="listitem" key={project.id}><SavedCard project={project} active={project.id === data.active} picks={picks} /></div>
          ))
          : pickCards(4).map((card) => <div role="listitem" key={card.key}>{card}</div>)}
      </div>
      {open && (
        <div className="v33h-links" role="group" aria-label={"Settings of " + open.name}>
          <AppLink className="v33h-quiet" href={panelUrl(open.id, "outline")}>World settings</AppLink>
          <AppLink className="v33h-quiet" href={panelUrl(open.id, "session")}>Session settings</AppLink>
        </div>
      )}
      <footer className="v33h-footer">
        <AppLink href={pageUrl("about")}>About</AppLink>
        <AppLink href={pageUrl("library")}>Library</AppLink>
        <button type="button" data-action="starter" data-id="saved">Open saved</button>
        <button type="button" data-action="app-settings" data-id="general">Settings</button>
        {Object.entries(ecosystem).map(([name, url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name}</a>)}
      </footer>
    </>
  );
}

// Step 1 of a new simulation: Team, Organization or Society.
function ChooseKind(): React.JSX.Element {
  return (
    <>
      <Back to="welcome" />
      <Steps at={0} />
      <h1 id="starter-title" className="v33h-title" tabIndex={-1}>What are you building?</h1>
      <div className="v33h-cards v33h-kinds">
        {setupKinds.map((kind) => (
          <HomeCard key={kind.id} data-action="starter" data-id={kind.id} art={<KindArt kind={kind.id} />} title={kind.name} line={kind.line} />
        ))}
      </div>
    </>
  );
}

/** Whether the Projects page shows a chooser from the workbench chunk: a setup step, the presets or the folder panel. */
export const choosingStart = (ui: Pick<ViewState, "start">): boolean =>
  isProjectKind(ui.start) || !!setupOf(ui.start) || ui.start === "presets" || ui.start === "folder";

export interface WelcomeProps {
  data: LibraryWorkspace;
  ui: ViewState;
  onCreate: CreateProject;
  // The chooser, from the workbench chunk; the app loads it before it draws a chooser.
  starter?: ((props: StartProjectProps) => React.ReactNode) | undefined;
}

export function Welcome({ data, ui, onCreate, starter }: WelcomeProps): React.JSX.Element {
  const view = choosingStart(ui) ? "setup" : ui.start === "projects" || ui.start === "saved" ? "library" : ui.start === "new" ? "new" : "home";
  return (
    <section className="viewport welcome-canvas v33h-page" aria-label="Welcome canvas">
      <div id="starter-content" className="v33h-article" data-view={view}>
        {view === "setup" ? starter?.({ data, ui, onCreate })
          : view === "library" ? <ProjectGallery data={data} ui={ui} />
            : view === "new" ? <ChooseKind /> : <HomeStart data={data} />}
      </div>
    </section>
  );
}
