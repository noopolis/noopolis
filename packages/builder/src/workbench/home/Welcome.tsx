// The Projects page canvas: the welcome choices, or the chooser (StartProject.tsx) once one is picked.
import * as React from "react";
import { isProjectKind, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon } from "../../ui/components.ts";
import type { ViewState } from "../shared/index.ts";
import type { CreateProject, StartProjectProps } from "./StartProject.tsx";

const starts = [
  ["society", "New society", "Build a city of households and organizations."],
  ["organization", "New organization", "Design teams, agents and how they work together."],
  ["presets", "Use a preset", "Start with a newsroom, a summit or a whole neighborhood."],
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

function StartChoices(): React.JSX.Element {
  return (
    <>
      <header className="canvas-greeting">
        <h1>Welcome to Noopolis</h1>
        <p>
          Design teams and cities of AI agents visually, preview how they interact, and export ready-to-run{" "}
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
      <div className="welcome-tools" role="group" aria-label="Start a project">
        {starts.map(([id, label, detail]) => (
          <button
            type="button"
            key={id}
            className={"welcome-action start-card " + id}
            aria-label={label}
            data-action="starter"
            data-id={id}
            aria-controls="starter-content"
          >
            <span className="start-art" aria-hidden="true" />
            <span className="start-copy">
              <strong>
                {label}
                <Icon name="right" />
              </strong>
              <small>{detail}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="welcome-secondary">
        <Action action="start-template" id="society-press-shift" label="Play the newsroom" icon="globe" className="welcome-action" />
        <Action action="start-template" id="society-amsterdam" label="Explore Amsterdam" icon="map" className="welcome-action" />
        <Action
          action="starter"
          id="saved"
          label="Open saved"
          icon="open"
          className="welcome-action"
          aria-controls="saved-projects"
        />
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
  const choosing = choosingStart(ui);
  return (
    <section className="viewport welcome-canvas" aria-label="Welcome canvas">
      <div id="starter-content" className={"welcome-center" + (choosing ? " choosing" : "")}>
        {choosing ? starter?.({ data, ui, onCreate }) : <StartChoices />}
      </div>
    </section>
  );
}
