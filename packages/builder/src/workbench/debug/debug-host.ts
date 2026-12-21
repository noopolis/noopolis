// What the debug pointer needs from the app, and what it reads off the page: the live dock's tick and clock, the
// world pane and its canvas.
import type { Society } from "@noopolis/model";
import type { ProjectLibrary } from "../../simulation/catalog/index.ts";
import type { WorldDebug } from "../../worlds/contract/index.ts";
import type { ProjectView } from "../shared/index.ts";

export interface DebugHost {
  ui: ProjectView;
  // The open project, the mounted world's debug view, and the saved projects with the Library they come from.
  project(): Society | undefined;
  world(): WorldDebug | null;
  library(): ProjectLibrary & { societies: readonly Society[] };
  // Adds a project made here and opens it; opens a saved project by id.
  openNew(project: Society): void;
  openSaved(id: string): void;
}

export interface DockReading {
  tick?: number | undefined;
  // While paused: how far the picture has blended from the tick before (1 when it shows the tick itself).
  blend?: number | undefined;
  clock?: string | undefined;
  running: boolean;
  busy: boolean;
}

export const worldPanel = (): HTMLElement | null => document.querySelector<HTMLElement>('.map-panel[data-pane="world"]');
export const worldPane = (): HTMLElement | null => worldPanel()?.querySelector<HTMLElement>(".orbit-pane") ?? null;
export const worldSpace = (): HTMLElement | null => worldPanel()?.querySelector<HTMLElement>(".orbit-space") ?? null;

export function readDock(): DockReading {
  const dock = document.querySelector<HTMLElement>(".live-dock");
  const tick = dock?.dataset["liveTick"], clock = dock?.querySelector(".live-time")?.textContent?.trim();
  const blend = dock?.closest<HTMLElement>(".live-mount")?.dataset["liveBlend"];
  return {
    tick: tick ? Number(tick) : undefined,
    blend: blend ? Number(blend) : undefined,
    clock: clock || undefined,
    running: !!dock?.querySelector('[aria-label="Pause live simulation"]'),
    busy: dock?.getAttribute("aria-busy") === "true",
  };
}

// Asks the live dock to pause on an exact tick, blended that far from the tick before (timeline/debug-seek.ts).
export function seekTick(tick: number, blend?: number): void {
  window.dispatchEvent(new CustomEvent("noopolis:live-playback", { detail: { action: "seek-tick", tick, blend } }));
}

// Resolves once `ready` holds, checking every animation frame, or with false after `ms` or when `signal` aborts.
export function until(ready: () => boolean, ms: number, signal: AbortSignal): Promise<boolean> {
  const end = performance.now() + ms;
  return new Promise((done) => {
    const check = (): void => {
      if (signal.aborted) return done(false);
      if (ready()) return done(true);
      if (performance.now() > end) return done(false);
      requestAnimationFrame(check);
    };
    check();
  });
}
