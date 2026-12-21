// The V33 Build panel (Design-Board v33-desktop-build.jpg): the Building bar with its Done button takes the World
// tools bar's place, and the Add shelf below it offers six illustrated categories. Each tile opens the existing
// editor for its category; the world's live count stays in the tile's accessible name.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { endBuilding, holdBuilding, startBuilding, type ProjectView } from "../shared/index.ts";
import { populationInfo, readWorldTransport } from "../../simulation/world/index.ts";
import { OPEN_ADD_SYSTEM_EVENT } from "./add-system-model.ts";
import { buildCategories, type BuildWorldSupport } from "./build-configurators.ts";

export interface BuildDockProps {
  project: Society;
  close(): void;
  /** Still passed by the tools bar. The tiles reach Edit world (Shop, Systems), the Add panel (Office, Home,
   * Person) and Government, so the panel no longer lists these as rows. */
  ui?: ProjectView;
  hasIntervene?: boolean;
  intervene?(): void;
}

export function worldSupport(project: Society): BuildWorldSupport {
  try {
    const houses = populationInfo(project).supportsHouses;
    let transit = false;
    try { transit = !!readWorldTransport(project, { capacity: true }); } catch { transit = false; }
    return { houses, transit };
  } catch {
    return { houses: false, transit: false };
  }
}

const PLAYING = '[aria-label="Pause live simulation"]';

/** Whether the live run beside this panel is playing, read from the playback bar's own Play/Pause button. */
export function useRunPlaying(node: React.RefObject<HTMLElement | null>): boolean {
  const [playing, setPlaying] = React.useState(false);
  React.useEffect(() => {
    const pane = node.current?.closest<HTMLElement>(".map-panel");
    if (!pane) return;
    const read = (): void => setPlaying(!!pane.querySelector(PLAYING));
    read();
    const watch = new MutationObserver(read);
    watch.observe(pane, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-label"] });
    return () => watch.disconnect();
  }, [node]);
  return playing;
}

/** Lifts the panel over the World tools bar it replaces, by that bar's own height. */
function useLift(node: React.RefObject<HTMLElement | null>): void {
  React.useLayoutEffect(() => {
    const dock = node.current?.closest<HTMLElement>(".v33-tool-dock-build");
    const bar = dock?.closest(".v33-tools-host")?.querySelector<HTMLElement>(".v33-tools-bar");
    if (!dock || !bar) return;
    const lift = (): void => dock.style.setProperty("--v33-build-lift", bar.offsetHeight + "px");
    lift();
    const watch = new ResizeObserver(lift);
    watch.observe(bar);
    return () => watch.disconnect();
  }, [node]);
}

function SystemsArt(): React.JSX.Element {
  const nodes = [[22, 43], [57, 16], [94, 37], [66, 48]] as const;
  return (
    <svg viewBox="0 0 120 64" aria-hidden="true">
      <path d="M22 43 57 16 94 37 66 48Z" />
      {nodes.map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" />)}
    </svg>
  );
}

export function BuildDock({ project, close }: BuildDockProps): React.JSX.Element {
  const root = React.useRef<HTMLDivElement>(null);
  const done = React.useRef<HTMLButtonElement>(null);
  const support = React.useMemo(() => worldSupport(project), [project]);
  const categories = React.useMemo(() => buildCategories(project, support), [project, support]);
  const playing = useRunPlaying(root);
  useLift(root);
  React.useEffect(() => { done.current?.focus({ preventScroll: true }); }, []);
  const finish = (): void => {
    const tool = root.current?.closest(".v33-tools-host")?.querySelector<HTMLElement>('[data-v33-tool="build"]');
    endBuilding();
    close();
    requestAnimationFrame(() => tool?.focus({ preventScroll: true }));
  };
  return (
    <div ref={root} className="v33-build">
      <div className="v33-build-mode" role="group" aria-label="Build mode">
        <span className="v33-build-state">
          <Icon name="cube" />
          <span>Building<small>{playing ? "Run live" : "Run paused"}</small></span>
        </span>
        <button ref={done} type="button" className="v33-build-done" onClick={finish}>
          <Icon name="check" />Done
        </button>
      </div>
      <div className="v33-build-shelf">
        <header className="v33-build-head">
          <strong>Add to {project.name}</strong>
          <small>Choose a category</small>
        </header>
        <nav className="v33-build-tiles" aria-label="Build categories">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className="v33-build-tile"
              data-build-category={category.id}
              data-action={category.action}
              data-id={category.actionId}
              data-tab={category.tab}
              data-target={category.target}
              onClick={() => {
                if (category.opens) {
                  const release = holdBuilding();
                  startBuilding("systems");
                  close();
                  window.dispatchEvent(new Event(OPEN_ADD_SYSTEM_EVENT));
                  requestAnimationFrame(() => release());
                } else {
                  close();
                }
              }}
            >
              <span className="v33-build-photo" aria-hidden="true">{category.id === "systems" && <SystemsArt />}</span>
              <span className="v33-build-copy">
                <b>{category.label}</b>
                <small>{category.hint}</small>
                <span className="ui-sr-only">{category.summary}</span>
              </span>
              <Icon name={category.icon} />
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
