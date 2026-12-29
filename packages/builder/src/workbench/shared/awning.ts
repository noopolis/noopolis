// The awning over the seats of a place, as the world pane shows it (its `data-awning`: "out" or "in", then the place's id).
// The awning goes by itself; the inspector's switch orders it the other way.
import * as React from "react";

const paneOf = (): HTMLElement | null => typeof document === "undefined" ? null : document.querySelector<HTMLElement>(".orbit-pane");
const read = (): string => paneOf()?.dataset["awning"] ?? "";

function watch(changed: () => void): () => void {
  const watcher = new MutationObserver(changed);
  watcher.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-awning"], childList: true });
  return () => watcher.disconnect();
}

/** Whether the awning of this place is out, or undefined where the world draws none over it. */
export function useAwning(id: string): boolean | undefined {
  const word = React.useSyncExternalStore(watch, read, () => ""), cut = word.indexOf(" ");
  return cut > 0 && word.slice(cut + 1) === id ? word.slice(0, cut) === "out" : undefined;
}

/** Orders the awning out when it is in, and in when it is out. */
export function toggleAwning(): void {
  paneOf()?.dispatchEvent(new CustomEvent("noopolis:awning"));
}
