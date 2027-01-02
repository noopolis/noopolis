// Which place the world pane shows inside (its `data-cutaway`, and on a floor
// of a house of flats the home there, `data-open-place`) and whether it can be closed (a fixed single-floor
// story hides its close control), so top-bar navigation and the inspector stay in sync with the world pane.
import * as React from "react";

const paneOf = (): HTMLElement | null => typeof document === "undefined" ? null : document.querySelector<HTMLElement>(".orbit-pane");

export interface OpenInteriorState {
  id: string;
  closable: boolean;
}

function readInterior(): OpenInteriorState {
  const pane = paneOf();
  const id = pane?.dataset["cutaway"] && (pane.dataset["openPlace"] || pane.dataset["cutaway"]) || "";
  const closable = !!id && !!pane?.querySelector<HTMLButtonElement>("[data-close-interior]:not([hidden])");
  return { id, closable };
}

/** The open interior id and whether the world allows closing it. */
export function useOpenInteriorState(): OpenInteriorState {
  const [state, setState] = React.useState<OpenInteriorState>(readInterior);
  React.useEffect(() => {
    const read = (): void => {
      const next = readInterior();
      setState((prev) => (prev.id === next.id && prev.closable === next.closable ? prev : next));
    };
    const watcher = new MutationObserver(read);
    watcher.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-cutaway", "data-open-place", "hidden"], childList: true });
    read();
    return () => watcher.disconnect();
  }, []);
  return state;
}

/** The id of the place whose interior the world pane shows, or "" when none is open. */
export function useOpenInterior(): string {
  return useOpenInteriorState().id;
}

/** Closes the open interior through the pane's own control, which flies the camera back. */
export function closeOpenInterior(): void {
  paneOf()?.querySelector<HTMLButtonElement>("[data-close-interior]")?.click();
}
