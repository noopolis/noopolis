// Build mode across features (Design-Board v33 addsystem, buildservices, buildinstruments, buildbridge): from Build's
// Systems until Done or a sheet's Close, the world tools bar shows the Building bar with Systems chosen and playback
// holds the run "Paused while building". Each sheet a Systems card opens is a surface of the mode: moving from one
// sheet to the next keeps it, Done or Close ends it and closes every surface, and the mode also ends once no surface
// is left open (a sheet closed by Escape or by another tool).
import * as React from "react";

export type BuildingMode = "build" | "systems";

let mode: BuildingMode | null = null;
const listeners = new Set<() => void>();
const surfaces = new Set<{ end(): void }>();
let holds = 0;

const emit = (): void => { for (const listener of listeners) listener(); };

/** Starts build mode (Build's Systems). Starting it again while it runs changes nothing. */
export function startBuilding(next: BuildingMode): void {
  if (mode === next) return;
  mode = next;
  emit();
}

/** Ends build mode and closes every surface still open (Done, a sheet's Close). */
export function endBuilding(): void {
  if (!mode) return;
  mode = null;
  for (const surface of [...surfaces]) surface.end();
  emit();
}

/** Ends the mode when nothing keeps it: checked after the current commit, so a sheet handing over to the next keeps it. */
function settle(): void {
  queueMicrotask(() => { if (mode && surfaces.size === 0 && holds === 0) endBuilding(); });
}

/** Keeps build mode while a card's sheet is still opening (one that opens after a frame or more), until `release`. */
export function holdBuilding(): () => void {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    settle();
  };
}

/** Closes every surface but keeps the mode, for a category that opens its own sheet next (the Building bar's Systems). */
export function closeSurfaces(): void {
  const release = holdBuilding();
  for (const surface of [...surfaces]) surface.end();
  requestAnimationFrame(() => release());
}

export const buildingMode = (): BuildingMode | null => mode;

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The build mode now, re-rendering when it starts or ends. */
export const useBuilding = (): BuildingMode | null => React.useSyncExternalStore(subscribe, buildingMode, buildingMode);

/** Marks a sheet as a surface of build mode while `open`; `end` closes it when the mode ends. */
export function useBuildSurface(open: boolean, end: () => void): void {
  const latest = React.useRef(end);
  latest.current = end;
  React.useEffect(() => {
    if (!open) return;
    const surface = { end: () => latest.current() };
    surfaces.add(surface);
    return () => {
      surfaces.delete(surface);
      settle();
    };
  }, [open]);
}
