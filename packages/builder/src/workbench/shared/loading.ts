// What is still loading behind the shell, layer by layer. Each piece of work that runs after the first paint
// (the world layout, the engines and meshes, the session input, the simulation engines) reports itself here,
// and the live dock shows the first unfinished layer and how many of the started ones are done: real steps,
// not a timer. A wave ends when nothing is left; the next one counts from zero.
import * as React from "react";

export type LoadLayer = "layout" | "world" | "session" | "simulation";
const order: readonly LoadLayer[] = ["layout", "world", "session", "simulation"];
const labels: Record<LoadLayer, string> = {
  layout: "Laying out the world",
  world: "Drawing the world",
  session: "Preparing the session",
  simulation: "Starting the simulation",
};

export interface LoadState { layer: LoadLayer; label: string; done: number; total: number }

const running = new Map<LoadLayer, number>();
const started = new Set<LoadLayer>();
const listeners = new Set<() => void>();
let state: LoadState | null = null;

function publish(): void {
  const open = order.find((layer) => (running.get(layer) ?? 0) > 0);
  if (!open) started.clear();
  state = open ? { layer: open, label: labels[open], done: [...started].filter((l) => !running.get(l)).length, total: started.size } : null;
  for (const listener of listeners) listener();
}

/** Marks one piece of work on `layer` as started; the returned function finishes it (once). */
export function trackLayer(layer: LoadLayer): () => void {
  running.set(layer, (running.get(layer) ?? 0) + 1);
  started.add(layer);
  publish();
  let finished = false;
  return () => {
    if (finished) return;
    finished = true;
    running.set(layer, Math.max(0, (running.get(layer) ?? 1) - 1));
    publish();
  };
}

/** Resolves once none of `layers` is loading, so a later layer starts only when the earlier ones are in. */
export function afterLayers(layers: readonly LoadLayer[]): Promise<void> {
  const clear = (): boolean => layers.every((layer) => !running.get(layer));
  if (clear()) return Promise.resolve();
  return new Promise((done) => {
    const check = (): void => {
      if (!clear()) return;
      listeners.delete(check);
      done();
    };
    listeners.add(check);
  });
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The first unfinished layer and the progress of the current wave, or null when everything is in. */
export const useLoading = (): LoadState | null => React.useSyncExternalStore(subscribe, () => state);
