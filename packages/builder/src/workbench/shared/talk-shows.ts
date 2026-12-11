// Where talk shows for a project: in speech bubbles over the world, in the organization's chat, or both. Kept in this
// browser per project, and written on the world pane (`data-talk-shows`), which the speech layer reads each frame.
import * as React from "react";

export type TalkShows = "bubbles" | "chat" | "both";
export const TALK_SHOWS: readonly { value: TalkShows; label: string }[] = [
  { value: "bubbles", label: "Bubbles" },
  { value: "chat", label: "Chat" },
  { value: "both", label: "Both" },
];

const KEY = "noopolis.talk-shows.";
const listeners = new Set<() => void>();
// This page's choices, for when the browser keeps no storage.
const chosen = new Map<string, TalkShows>();
const isTalkShows = (value: unknown): value is TalkShows => value === "bubbles" || value === "chat" || value === "both";

/** The project's choice; both until one is made. */
export function talkShows(projectId: string): TalkShows {
  const picked = chosen.get(projectId);
  if (picked) return picked;
  try {
    const saved = localStorage.getItem(KEY + projectId);
    return isTalkShows(saved) ? saved : "both";
  } catch {
    return "both";
  }
}

/** Keeps the project's choice on the world pane inside `stage` while it is open. */
export function useTalkShowsOnPane(stage: React.RefObject<HTMLElement | null>, projectId: string): void {
  React.useEffect(() => {
    const write = (): void => {
      const pane = stage.current?.querySelector<HTMLElement>(".orbit-pane");
      if (pane) pane.dataset["talkShows"] = talkShows(projectId);
    };
    write();
    listeners.add(write);
    return () => { listeners.delete(write); };
  }, [stage, projectId]);
}

export function setTalkShows(projectId: string, mode: TalkShows): void {
  chosen.set(projectId, mode);
  try {
    localStorage.setItem(KEY + projectId, mode);
  } catch { /* storage is optional: the choice then lasts this page */ }
  for (const listener of listeners) listener();
}

/** The project's choice, kept current, and the way to change it. */
export function useTalkShows(projectId: string): [TalkShows, (mode: TalkShows) => void] {
  const [mode, setMode] = React.useState(() => talkShows(projectId));
  React.useEffect(() => {
    setMode(talkShows(projectId));
    const changed = (): void => setMode(talkShows(projectId));
    listeners.add(changed);
    return () => { listeners.delete(changed); };
  }, [projectId]);
  return [mode, (next) => setTalkShows(projectId, next)];
}
