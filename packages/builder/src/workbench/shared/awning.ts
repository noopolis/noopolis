// The awning over the seats of a place, as the world pane shows it (its `data-awning`: "out" or "in", then the place's id).
// The awning goes by itself; the inspector's switch orders it the other way.
import * as React from "react";

const paneOf = (): HTMLElement | null => typeof document === "undefined" ? null : document.querySelector<HTMLElement>(".orbit-pane");
const read = (): string => paneOf()?.dataset["awning"] ?? "";

function watch(changed: () => void): () => void {
  const watcher = new MutationObserver(changed);
  watcher.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-awning", "data-ships"], childList: true });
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

/** The show with ships at this place: it can start, it is on, or it has to wait for a full house. Undefined where there is none, or while the building lies open. */
export function useShipShow(id: string): "ready" | "on" | "wait" | undefined {
  const word = React.useSyncExternalStore(watch, () => paneOf()?.dataset["ships"] ?? "", () => ""), cut = word.indexOf(" "), state = word.slice(0, cut);
  return word.slice(cut + 1) === id && (state === "ready" || state === "on" || state === "wait") ? state : undefined;
}
/** What the button of the show says, with its year, for in the city's own year the rooms under the arena leave no place for water; and what is known of it. */
export const SHIP_SHOW = {
  label: { ready: "Ship battle, year 80", on: "Ship battle, year 80: on now", wait: "Ship battle, from 8:45 to 15:15" },
  known: "Cassius Dio tells of ships that fought on water in this arena in the year 80, before the rooms under it were built. Suetonius puts the fight elsewhere. The depth, the ships and the course of the fight are our reading.",
} as const;
/** Starts the show; it ends by itself. */
export function startShipShow(): void {
  paneOf()?.dispatchEvent(new CustomEvent("noopolis:ships"));
}
