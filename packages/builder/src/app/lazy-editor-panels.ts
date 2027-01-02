import * as React from "react";
import { loadedWorlds } from "../workbench/shared/index.ts";

import { loadAgents } from "../workbench/agents/index.ts";
import { loadPalette } from "../workbench/editor/index.ts";
import { loadInspector } from "../workbench/inspector/index.ts";
import { loadBuildDock, loadLinkSheet, loadMeasureDock, loadSystemsPanel, loadWorldBuilder } from "../workbench/world-pane/index.ts";

import { loadLibrary } from "./lazy-library.ts";
import { loadSessionActivityPanel, loadTimelineDrawer } from "../workbench/timeline/index.ts";

export const Agents = React.lazy(() => loadAgents().then(m => ({ default: m.Agents })));
export const Palette = React.lazy(() => loadPalette().then(m => ({ default: m.Palette })));
export const Inspector = React.lazy(() => loadInspector().then(m => ({ default: m.Inspector })));
export const WorldBuilderDrawer = React.lazy(() => loadWorldBuilder().then(m => ({ default: m.WorldBuilderDrawer })));

export function useIdleEditorPanels(root: React.RefObject<HTMLElement | null>, city: string | undefined): void {
  React.useEffect(() => {
    const shell = root.current;
    if (!shell || !city) return;
    let idle: number | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const queue: (() => Promise<unknown>)[] = [
      loadPalette, loadInspector, loadWorldBuilder, loadAgents, loadLibrary, () => import("./SendToGitHubForm.tsx"),
      loadSystemsPanel, loadLinkSheet, loadBuildDock, loadMeasureDock, loadSessionActivityPanel, loadTimelineDrawer,
      async () => loadedWorlds()?.preloadScenePeople(),
    ];
    let active = true;
    function next(): void {
      const load = queue.shift();
      if (!active || !load) return;
      const run = () => { void load().then(next, next); };
      if (typeof requestIdleCallback === "function") idle = requestIdleCallback(run);
      else timer = setTimeout(run, 16);
    }
    function check(): void {
      if (!shell?.querySelector('.orbit-pane[data-map-visible-complete][data-map-tiles-pending="0"]')) return;
      observer.disconnect();
      next();
    }
    const observer = new MutationObserver(check);
    observer.observe(shell, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-map-visible-complete", "data-map-tiles-pending"] });
    check();
    return () => {
      active = false;
      observer.disconnect();
      if (idle !== undefined) cancelIdleCallback(idle);
      clearTimeout(timer);
    };
  }, [root, city]);
}
