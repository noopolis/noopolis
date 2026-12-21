// The session's run download (`<project>-run.zip`, written by the timeline's session recorder), offered to other
// parts of the page while the run has recorded ticks. Nothing is offered before the first recorded tick, so a link to
// it never promises a recording that does not exist.

export interface RunDownload {
  projectId: string;
  /** Ticks recorded so far. */
  ticks: number;
  /** A download is being written now. */
  recording: boolean;
  start(): void;
}

let offered: RunDownload | null = null;
const listeners = new Set<() => void>();

export function offerRunDownload(next: RunDownload | null): void {
  offered = next;
  for (const listener of listeners) listener();
}

/** The download on offer for `projectId`, or null. */
export function runDownload(projectId: string): RunDownload | null {
  return offered?.projectId === projectId ? offered : null;
}

export function onRunDownload(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
