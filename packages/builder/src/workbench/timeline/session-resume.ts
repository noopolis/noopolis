// The last settled UI state. The recorder keeps the heavy world frames separately on its worker.
import { sessionDisk, type ContinuationEdit } from "../../simulation/live/index.ts";
import type { LawEntry } from "./LawPanel.tsx";
import type { FrameReply, LogLine } from "./live-log.ts";
import { replyOfRecord, type RecordedTick } from "./live-replay.ts";
import type { TimelineSnapshot } from "./timeline-history.ts";

// Identify the compiled world once per input so a reload can trust its recorded frame.
export async function checkpointSource(key: string | undefined): Promise<string | undefined> {
  if (!key || !globalThis.crypto?.subtle) return;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

export interface SessionCheckpoint {
  source?: string | undefined;
  recording?: string | undefined;
  tick: number;
  edits: ContinuationEdit[];
  loop: number;
  log: LogLine[];
  laws: LawEntry[];
  timeline: TimelineSnapshot;
}
/** Show the saved observation while the world worker rebuilds the simulation behind it. */
export async function checkpointFrame(checkpoint: Pick<SessionCheckpoint, "source" | "recording" | "tick">, source: Promise<string | undefined>, read: (tick: number) => Promise<RecordedTick | null>,
  preview: (frame: FrameReply) => void): Promise<RecordedTick | null> {
  const stamp = await source;
  if (!stamp || stamp !== checkpoint.source) return null;
  const row = await read(checkpoint.tick);
  if (!row || !checkpoint.recording || row.recording !== checkpoint.recording || row.frame.tick !== checkpoint.tick) return null;
  preview(replyOfRecord(row));
  return row;
}

export async function readCheckpoint(project: string): Promise<SessionCheckpoint | undefined> {
  const db = await sessionDisk();
  if (!db) return;
  const tx = db.transaction(["checkpoint", "lines"]);
  const head = tx.objectStore("checkpoint").get(project);
  const logs = tx.objectStore("lines").getAll(IDBKeyRange.bound([project], [project, []]));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(head.result && { ...head.result, log: (logs.result as LogLine[][]).flat().slice(-4000) });
    tx.onabort = () => reject(tx.error);
  });
}

// Commit the timeline and the newly appended Feed rows together. The main thread never clones yesterday's log.
export async function saveCheckpoint(project: string, { log, ...head }: SessionCheckpoint, previous: number, lines: LogLine[], source: Promise<string | undefined>): Promise<void> {
  const [db, stamp] = await Promise.all([sessionDisk(), source]);
  if (!db) return;
  const tx = db.transaction(["checkpoint", "lines"], "readwrite");
  tx.objectStore("checkpoint").put({ ...head, source: stamp }, project);
  const records = tx.objectStore("lines"), tick = head.tick;
  if (tick <= previous || tick === 0) records.delete(IDBKeyRange.bound([project, tick], [project, []]));
  if (lines.length) records.put(lines.slice(-4000), [project, tick]);
  if (log.length >= 4000) records.delete(IDBKeyRange.bound([project], [project, log[0]!.tick], false, true));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

/** Rebuild the worker behind a closed session. Its opening and progress frames must never reach the dock or recorder. */
export function resumeWorld(worker: Pick<Worker, "onmessage" | "postMessage">, checkpoint: Pick<SessionCheckpoint, "tick" | "edits">, ready: (event: MessageEvent<FrameReply>) => void, fail: (message: string) => void): void {
  let index = 0;
  const { tick, edits } = checkpoint;
  worker.onmessage = (event: MessageEvent<FrameReply | { type: "error"; message: string }>) => {
    if (event.data.type === "error") return fail(event.data.message);
    if (event.data.type !== "frame") return;
    const at = event.data.frame.tick;
    while (index < edits.length) {
      const edit = edits[index]!;
      if (at < edit.at) {
        worker.postMessage({ type: "seek", tick: edit.at, fidelity: "full" });
        return;
      }
      index++;
      if ("acts" in edit) worker.postMessage({ type: "act", acts: edit.acts });
      else if (edit.until > at) {
        worker.postMessage({ type: "seek", tick: edit.until, fidelity: "coarse" });
        return;
      }
    }
    if (at === tick || event.data.done) ready(new MessageEvent("message", { data: event.data }));
    else worker.postMessage({ type: "seek", tick, fidelity: "full" });
  };
}
