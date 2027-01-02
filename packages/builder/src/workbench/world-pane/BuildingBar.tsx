// The V33 Building bar (Design Board hall, addsystem, buildbridge): while Build's Government sheet or a Systems sheet
// (build mode) is open, the bar takes the World tools bar's place with the run state, the six Build categories (the
// open one chosen) and Done. Each category dispatches the action its Build tile does, Done closes the sheet and ends
// build mode, and the sheet attaches under the chosen category.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { closeSurfaces, endBuilding } from "../shared/index.ts";
import { OPEN_ADD_SYSTEM_EVENT } from "./add-system-model.ts";
import { buildCategories, type BuildCategoryId } from "./build-configurators.ts";
import { useRunPlaying, worldSupport } from "./build-support.ts";

export interface BuildingBarProps {
  project: Society;
  /** The category whose sheet is open. */
  open: BuildCategoryId;
}

/** Publishes the chosen category's left edge, so the open sheet can attach under it, and the bar's bottom, below the
 * world's top and on the screen, so the world overview and the open sheet sit under a bar that wraps into two rows
 * (v33-world.css, v33-split.css). */
function useAttach(bar: React.RefObject<HTMLElement | null>): void {
  React.useLayoutEffect(() => {
    const node = bar.current, shell = node?.closest<HTMLElement>(".shell");
    if (!node || !shell) return;
    const place = (): void => {
      const tab = node.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (tab) shell.style.setProperty("--w33-attach-x", tab.getBoundingClientRect().left + "px");
      const pane = node.closest(".map-panel")?.querySelector(".orbit-pane");
      if (pane) shell.style.setProperty("--w33-bar-bottom", node.getBoundingClientRect().bottom - pane.getBoundingClientRect().top + "px");
      shell.style.setProperty("--w33-bar-screen-bottom", node.getBoundingClientRect().bottom + "px");
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(node);
    window.addEventListener("resize", place);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", place);
      shell.style.removeProperty("--w33-attach-x");
      shell.style.removeProperty("--w33-bar-bottom");
      shell.style.removeProperty("--w33-bar-screen-bottom");
    };
  }, [bar]);
}

export function BuildingBar({ project, open }: BuildingBarProps): React.JSX.Element {
  const bar = React.useRef<HTMLElement>(null);
  const categories = React.useMemo(() => buildCategories(project, worldSupport(project)), [project]);
  const playing = useRunPlaying(bar);
  useAttach(bar);
  return (
    <nav ref={bar} className="v33-tools-bar v33-building-bar" aria-label="Building" data-building-open={open}>
      <span className="v33-build-state">
        <Icon name="cube" />
        <span>Building<small>{playing ? "Run live" : "Run paused"}</small></span>
      </span>
      <span className="v33-building-tabs">
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            className="v33-building-tab"
            data-build-category={category.id}
            // Systems leaves the Building bar for the Add a system sheet.
            data-action={category.opens ? "close-government" : category.action}
            data-id={category.actionId}
            data-tab={category.tab}
            data-target={category.target}
            aria-pressed={category.id === open}
            onClick={category.opens ? () => { closeSurfaces(); window.dispatchEvent(new Event(OPEN_ADD_SYSTEM_EVENT)); } : endBuilding}
          >
            <Icon name={category.icon} />
            <span>{category.label}</span>
          </button>
        ))}
      </span>
      <button type="button" className="v33-build-done" data-action="close-government" aria-label="Done" onClick={endBuilding}>
        <Icon name="check" /><span>Done</span>
      </button>
    </nav>
  );
}
