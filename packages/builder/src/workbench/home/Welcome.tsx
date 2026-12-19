// The Projects page canvas: the welcome choices, or the chooser (StartProject.tsx) once one is picked.
import * as React from "react";
import { homePicks, isProjectKind, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon, PresetCard } from "@noopolis/ui/react";
import { coverUrl, type ViewState } from "../shared/index.ts";
import { ProjectGallery } from "./ProjectGallery.tsx";
import type { CreateProject, StartProjectProps } from "./StartProject.tsx";

// One way to start: a simulation, blank unless a city or a ready-made one is picked in the form it opens.
const starts = [
  ["society", "New simulation", "Start with an empty town, or pick a real city or a ready-made simulation."],
] as const;

const ecosystem = {
  Spawnfile: "https://spawnfile.com/",
  Simfile: "https://simfile.org/",
  Moltnet: "https://moltnet.dev/",
  "GitHub organization": "https://github.com/noopolis",
};

function EcosystemFooter(): React.JSX.Element {
  return (
    <footer className="ecosystem-footer">
      <span id="ecosystem-heading">Our open-source ecosystem</span>
      <nav aria-labelledby="ecosystem-heading">
        {Object.entries(ecosystem).map(([name, url]) => (
          <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name}</a>
        ))}
      </nav>
    </footer>
  );
}

// Our picks: the stories we open first, each a big cover card that starts it in one click.
function OurPicks(): React.JSX.Element {
  return (
    <section className="our-picks" aria-labelledby="our-picks-heading">
      <h2 id="our-picks-heading">Our picks</h2>
      <div className="our-picks-grid">
        {homePicks().map((pick) => (
          <PresetCard
            key={pick.id}
            as="button"
            className="pick-card"
            dataAction="start-template"
            dataId={pick.id}
            cover={<span className="world-cover is-capture"><img src={coverUrl(pick.id)} alt="" decoding="async" draggable={false} /></span>}
            title={pick.name}
            headerEnd={<Icon name="right" />}
            description={pick.line}
          />
        ))}
      </div>
    </section>
  );
}

function StartChoices({ saved }: { saved: boolean }): React.JSX.Element {
  return (
    <>
      <header className="canvas-greeting v33-hero">
        <small className="v33-eyebrow">Noopolis builder</small>
        <h1>Welcome to Noopolis</h1>
        <p>
          Design teams and cities of AI agents visually, watch their day, and export ready-to-run{" "}
          <a
            href={ecosystem.Spawnfile}
            target="_blank"
            rel="noopener noreferrer"
            title="Open Spawnfile in a new tab"
          >
            Spawnfile
          </a>{" "}
          (agents &amp; teams) and{" "}
          <a
            href={ecosystem.Simfile}
            target="_blank"
            rel="noopener noreferrer"
            title="Open Simfile in a new tab"
          >
            Simfile
          </a>{" "}
          (shared world) projects.
        </p>
      </header>
      <OurPicks />
      <div className="welcome-tools" role="group" aria-label="Start a project">
        {starts.map(([id, label, detail]) => (
          <button key={id} type="button" className={"start-row " + id} aria-label={label} data-action="starter" data-id={id}
            aria-controls="starter-content">
            <span className="start-row-mark"><Icon name="plus" /></span>
            <strong>{label}</strong>
            <span className="start-row-detail">{detail}</span>
            <Icon name="right" />
          </button>
        ))}
        {saved && (
          <Action action="starter" id="saved" label="Open saved" icon="open" className="welcome-action" aria-controls="saved-projects" />
        )}
        {saved && <Action action="starter" id="projects" label="My projects" icon="grid" className="welcome-action" aria-controls="starter-content" />}
      </div>
      <EcosystemFooter />
    </>
  );
}

/** Whether the Projects page shows the chooser: a blank project form, the presets or the folder panel. */
export const choosingStart = (ui: Pick<ViewState, "start">): boolean =>
  isProjectKind(ui.start) || ui.start === "presets" || ui.start === "folder";

export interface WelcomeProps {
  data: LibraryWorkspace;
  ui: ViewState;
  onCreate: CreateProject;
  // The chooser, from the workbench chunk; the app loads it before it draws a chooser.
  starter?: ((props: StartProjectProps) => React.ReactNode) | undefined;
}

export function Welcome({ data, ui, onCreate, starter }: WelcomeProps): React.JSX.Element {
  const choosing = choosingStart(ui), gallery = ui.start === "projects";
  return (
    <section className="viewport welcome-canvas" aria-label="Welcome canvas">
      <div id="starter-content" className={"welcome-center" + (choosing ? " choosing" : gallery ? " is-gallery" : "")}>
        {choosing ? starter?.({ data, ui, onCreate }) : gallery ? <ProjectGallery data={data} ui={ui} /> : <StartChoices saved={data.societies.length > 0} />}
      </div>
    </section>
  );
}
