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
