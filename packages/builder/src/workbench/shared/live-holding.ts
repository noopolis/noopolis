// What an agent holds while a run plays, as the Live tab shows and edits it (docs/clothing.md, docs/banking.md): read
// from the mind worker now, or at the tick a timeline replay shows, read back from the world record. Edits go to the
// running world, which records each one as an operator edit.
import type { Holding, LiveEdit } from "@noopolis/model";
import { askMind, mindRunning } from "./society-minds.ts";

const replays = new Map<string, number>();
const replayListeners = new Set<() => void>();

/** The tick a timeline replay shows for a project, or undefined while it shows the live run. */
export const replayTick = (projectId: string): number | undefined => replays.get(projectId);

export function setReplayTick(projectId: string, tick: number | undefined): void {
  if (replays.get(projectId) === tick) return;
  if (tick === undefined) replays.delete(projectId);
  else replays.set(projectId, tick);
  for (const listener of replayListeners) listener();
}

export function onReplayTick(listener: () => void): () => void {
  replayListeners.add(listener);
  return () => replayListeners.delete(listener);
}

export interface LiveHolding { holding: Holding; tick: number }

const isLiveHolding = (value: unknown): value is LiveHolding =>
  !!value && typeof value === "object" && "holding" in value && "tick" in value && typeof value.tick === "number";

/** What an agent holds now, or at `tick`; null when no run is live or the agent is not in it. */
export async function readLiveHolding(projectId: string, agentId: string, tick?: number): Promise<LiveHolding | null> {
  if (!mindRunning(projectId)) return null;
  const value = await askMind(projectId, { op: "holding", agent: agentId, ...(tick !== undefined && { tick }) });
  return isLiveHolding(value) ? value : null;
}

/** What a place's till holds in the running world; null when no run is live or the till has not opened. */
export async function readLiveTill(projectId: string, placeId: string): Promise<number | null> {
  if (!mindRunning(projectId)) return null;
  const value = await askMind(projectId, { op: "till", place: placeId });
  return typeof value === "number" ? value : null;
}

/** Changes what a running agent holds; the world records it as an operator edit. */
export async function editLiveHolding(projectId: string, agentId: string, edit: LiveEdit): Promise<void> {
  if (!mindRunning(projectId)) throw Error("Press Play to edit the running world.");
  await askMind(projectId, { op: "edit", agent: agentId, edit });
}
