// Optional, dismissible opening card for made-up worlds without a city director:
// - Empty town: no tour/walkthrough; only optional setup help or exploring freely.
// - Robot mind: optional tour/walkthrough, setup help, explore freely, plus a Providers prompt when no LLM model is configured.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { openProvidersAt, useConfiguredModels, type ProjectView } from "../shared/index.ts";
import { startOfferKind } from "./start-offer.ts";

export function StartOfferCard({ project, ui }: { project: Society; ui: ProjectView }): React.JSX.Element | null {
  const kind = startOfferKind(project);
  const models = useConfiguredModels();
  const [dismissed, setDismissed] = React.useState(false);
  const eligible = kind === "empty-town" || kind === "robot-mind";
  const visible = eligible && !dismissed && !!ui.cityTourOffer && !ui.worldBuilderOpen && !ui.shelf;

  React.useEffect(() => {
    if (visible && kind === "robot-mind") ui.cityTourSeen = true;
  }, [visible, kind, ui]);

  const dismiss = React.useCallback((): void => {
    ui.cityTourOffer = false;
    setDismissed(true);
  }, [ui]);

  React.useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !document.querySelector("#dialog[open]")) dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, dismiss]);

  if (!visible) return null;

  if (kind === "empty-town") {
    return (
      <div className="city-story-card" role="dialog" aria-label={"Explore " + project.name} data-start-offer="empty-town">
        <strong className="city-story-title">{project.name + " is ready"}</strong>
        <p className="city-story-text">Start with optional setup help, or look around on your own.</p>
        <div className="city-story-choices">
          <button type="button" className="city-story-play" data-action="shelf" onClick={dismiss}>Help me set it up</button>
          <button type="button" className="city-story-explore" onClick={dismiss}>Explore by yourself</button>
        </div>
      </div>
    );
  }

  const robot = project.people[0];
  const needsProvider = models.length === 0;
  function startTour(): void {
    dismiss();
    ui.cityTourAsked = true;
    window.dispatchEvent(new CustomEvent("noopolis:start-tour"));
  }
  return (
    <div className="city-story-card" role="dialog" aria-label={"Explore " + project.name} data-start-offer="robot-mind">
      <strong className="city-story-title">{project.name + " is live"}</strong>
      <p className="city-story-text">Take a quick tour of the office, open setup help, or explore on your own.</p>
      {needsProvider && (
        <div className="city-story-providers" data-providers-prompt="true">
          <p>
            No LLM model is configured yet. Robot mind agents run 100% on an LLM. Configure a model in the Providers tab (you can at least install a local browser model).
          </p>
          <button
            type="button"
            className="city-story-play"
            data-action="app-settings"
            data-id="providers"
            onClick={() => openProvidersAt("browser")}
          >
            Open Providers
          </button>
        </div>
      )}
      <div className="city-story-choices">
        <button type="button" className="city-story-play" onClick={startTour}>Take a tour</button>
        <button type="button" className="city-story-explore" onClick={dismiss}>Explore by yourself</button>
        <button
          type="button"
          className="city-story-help"
          data-action={robot ? "select" : "shelf"}
          data-id={robot?.id}
          data-tab={robot ? "memory" : undefined}
          onClick={dismiss}
        >
          Setup help
        </button>
      </div>
    </div>
  );
}
