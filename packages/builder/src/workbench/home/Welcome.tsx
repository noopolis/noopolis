// The Projects page canvas: the original welcome landing over the scene loop (banner, always-visible Our picks with
// original captions, New simulation, mobile Open saved, ecosystem footer) and, once New simulation starts, the V33
// creation steps (what are you building, configure, review) and choosers from the workbench chunk.
import * as React from "react";
import { homePicks, isProjectKind, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon, PresetCard } from "@noopolis/ui/react";
import { coverUrl, type ViewState } from "../shared/index.ts";
import { Back, HomeCard, KindArt, setupKinds, setupOf, Steps } from "./home-parts.tsx";
import type { CreateProject, StartProjectProps } from "./StartProject.tsx";

// One way to start: opens step 1 of the V33 new simulation flow (choose a world, configure, review).
const starts = [
  ["new", "New simulation", "Start with an empty town, or pick a real city or a ready-made simulation."],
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

// Our picks: the stories we open first, always visible on landing with their original captions.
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
      <header className="canvas-greeting">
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
          <button key={id} type="button" className="start-row society" aria-label={label} data-action="starter" data-id={id}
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
      </div>
      <EcosystemFooter />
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

/** Whether the Projects page is in the V33 creation flow (step 1 kind picker, configure, review, presets or folder). */
export const isCreating = (ui: Pick<ViewState, "start">): boolean => ui.start === "new" || choosingStart(ui);

export interface WelcomeProps {
  data: LibraryWorkspace;
  ui: ViewState;
  onCreate: CreateProject;
  // The chooser, from the workbench chunk; the app loads it before it draws a chooser.
  starter?: ((props: StartProjectProps) => React.ReactNode) | undefined;
}

export function Welcome({ data, ui, onCreate, starter }: WelcomeProps): React.JSX.Element {
  if (isCreating(ui)) {
    const view = choosingStart(ui) ? "setup" : "new";
    return (
      <section className="viewport welcome-canvas v33h-page" aria-label="Welcome canvas">
        <div id="starter-content" className="v33h-article" data-view={view}>
          {view === "setup" ? starter?.({ data, ui, onCreate }) : <ChooseKind />}
        </div>
      </section>
    );
  }
  return (
    <section className="viewport welcome-canvas" aria-label="Welcome canvas">
      <div id="starter-content" className="welcome-center">
        <StartChoices saved={data.societies.length > 0} />
      </div>
    </section>
  );
}
