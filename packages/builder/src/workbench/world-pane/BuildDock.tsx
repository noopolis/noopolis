// The V33 Build dock: six visual configurator tiles (office, home, shop, person, government, systems) with live
// summaries of what the world holds, then the world tools every earlier Build panel offered.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { populationInfo, readWorldTransport } from "../../simulation/world/index.ts";
import type { ProjectView } from "../shared/index.ts";
import { buildCategories, countBuild, type BuildWorldSupport } from "./build-configurators.ts";

export interface BuildDockProps {
  project: Society;
  ui: ProjectView;
  /** The street world offers road and walkway interventions. */
  hasIntervene: boolean;
  close(): void;
  /** Opens the street's Intervene tools. */
  intervene(): void;
}

function worldSupport(project: Society): BuildWorldSupport {
  try {
    const houses = populationInfo(project).supportsHouses;
    let transit = false;
    try { transit = !!readWorldTransport(project, { capacity: true }); } catch { transit = false; }
    return { houses, transit };
  } catch {
    return { houses: false, transit: false };
  }
}

export function BuildDock({ project, ui, hasIntervene, close, intervene }: BuildDockProps): React.JSX.Element {
  const support = React.useMemo(() => worldSupport(project), [project]);
  const categories = React.useMemo(() => buildCategories(project, support), [project, support]);
  const counts = React.useMemo(() => countBuild(project), [project]);
  const editing = !!ui.worldBuilderOpen;
  return (
    <>
      <header className="v33-dock-head">
        <div className="v33-dock-titles">
          <strong>Add to {project.name}</strong>
          <small>Choose a category · {counts.people} people · {counts.homes + counts.offices + counts.shops + counts.civic} places</small>
        </div>
        <button type="button" className="v33-dock-close" aria-label="Close Build" onClick={close}>
          <Icon name="x" />
        </button>
      </header>
      <div className="v33-dock-body">
        <div className="v33-build-tiles" role="group" aria-label="Build categories">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className="v33-build-tile"
              data-build-category={category.id}
              data-tone={category.tone}
              data-action={category.action}
              data-id={category.actionId}
              data-tab={category.tab}
              onClick={close}
            >
              <span className="v33-build-art" aria-hidden="true"><Icon name={category.icon} /></span>
              <span className="v33-build-copy">
                <b>{category.label}</b>
                <small>{category.hint}</small>
                <em>{category.summary}</em>
              </span>
            </button>
          ))}
        </div>
        <div className="v33-dock-group" role="group" aria-label="World tools">
          <button
            type="button"
            className="v33-dock-row"
            data-action="world-mode"
            data-id={editing ? "live" : "edit"}
            aria-pressed={editing}
            onClick={close}
          >
            <i><Icon name="edit" /></i>
            <span>
              <b>{editing ? "Exit Edit world" : "Edit world"}</b>
              <small>{editing ? "Resume live simulation" : "Population, transit, places and routines"}</small>
            </span>
            <Icon name="right" />
          </button>
          {hasIntervene && (
            <button type="button" className="v33-dock-row" onClick={() => { close(); intervene(); }}>
              <i><Icon name="road" /></i>
              <span><b>Close road or walkway</b><small>Street interventions while paused or live</small></span>
              <Icon name="right" />
            </button>
          )}
          <button type="button" className="v33-dock-row" data-action="shelf" onClick={close}>
            <i><Icon name="plus" /></i>
            <span><b>Add to society</b><small>People, groups, places, and tools</small></span>
            <Icon name="right" />
          </button>
          <button type="button" className="v33-dock-row" data-action="government" onClick={close}>
            <i><Icon name="document" /></i>
            <span><b>Government &amp; rules</b><small>Civic seats, roles, and laws</small></span>
            <Icon name="right" />
          </button>
          <button type="button" className="v33-dock-row" data-action="outline" onClick={close}>
            <i><Icon name="layers" /></i>
            <span><b>Project outline</b><small>Skin, behavior, and hierarchy</small></span>
            <Icon name="right" />
          </button>
        </div>
      </div>
    </>
  );
}
