// The open session's recording, as other features may read it: the timeline publishes its recorder's scan and range
// here while it holds one, and a sheet that reports what happened (a place's visitor history) reads the very ticks the
// replay plays. Nothing is copied: a read goes to the recording itself.
import type { ScannedTick } from "../../simulation/live/index.ts";

export interface SessionRecords {
  /** Recorded ticks after `tick`, at most `max`, without their frames. */
  scan(tick: number, max: number): Promise<ScannedTick[]>;
  /** The first and last ticks the live run showed since the session opened, -1 before any. */
  range(): { first: number; last: number };
}

const published = new Map<string, SessionRecords>();
const listeners = new Set<(projectId: string) => void>();

/** Makes `records` the project's recording until the returned function takes it back. */
export function publishSessionRecords(projectId: string, records: SessionRecords): () => void {
  published.set(projectId, records);
  for (const listener of listeners) listener(projectId);
  return () => {
    if (published.get(projectId) !== records) return;
    published.delete(projectId);
    for (const listener of listeners) listener(projectId);
  };
}

/** The project's recording, or null while no session records it. */
export const sessionRecords = (projectId: string): SessionRecords | null => published.get(projectId) ?? null;

/** Calls `listener` with the project id whenever a recording is published or taken back. */
export function onSessionRecords(listener: (projectId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
