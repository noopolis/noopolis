// The last settled UI state. The recorder keeps the heavy world frames separately on its worker.
import type { Society } from "@noopolis/model";
import { putRunValue, savedRunValue, sessionDisk, type ContinuationEdit, type CrowdStart, type PreparedInput, type SessionInput } from "../../simulation/live/index.ts";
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

// Identify the authored design without transient civic-day markers so edits recompile while unchanged saved runs resume.
export function designStamp(world: Society): Promise<string | undefined> {
  const live = world.liveSession;
  const stable = live && ("civicDay" in live || "civicEpochs" in live)
    ? { ...world, liveSession: Object.fromEntries(Object.entries(live).filter(([k]) => k !== "civicDay" && k !== "civicEpochs")) }
    : world;
  return checkpointSource(JSON.stringify(stable));
}

export interface SavedSessionInput {
  source: string;
  design?: string | undefined;
  key: string;
  input: SessionInput;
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
  /** The tick the session's crowd came in at, while it already played: a reload opens the same session. */
  crowdFrom?: number | undefined;
  /** Saved while the session still played without its crowd. */
  crowdLater?: boolean | undefined;
}
/** When the crowd of a session saved here comes in as it opens again: where it came in, or at the saved tick if it had
 *  not yet. A session saved before crowds came in late has it from the start. */
export const savedCrowdStart = (saved: Pick<SessionCheckpoint, "tick" | "crowdFrom" | "crowdLater">): CrowdStart =>
  ({ from: saved.crowdFrom ?? (saved.crowdLater ? saved.tick : 0) });

/** Reuse a saved run's recorded input when an unedited saved project reopens on a build whose compiler output changed. */
export function resumedSessionInput(
  checkpoint: Pick<SessionCheckpoint, "source" | "crowdLater"> | undefined,
  savedInput: SavedSessionInput | undefined,
  currentDesign: string | undefined,
): PreparedInput | undefined {
  if (!checkpoint?.source || checkpoint.crowdLater || !savedInput?.key || !savedInput.input) return;
  if (savedInput.source !== checkpoint.source) return;
  if (savedInput.design && currentDesign && savedInput.design !== currentDesign) return;
  return { key: savedInput.key, input: savedInput.input };
}

export const readSavedSessionInput = (project: string): Promise<SavedSessionInput | undefined> =>
  savedRunValue<SavedSessionInput>("checkpoint", [project, "input"]);

export async function saveSessionInput(project: string, world: Society, prepared: PreparedInput, source: Promise<string | undefined>): Promise<void> {
  if (!prepared.key || !prepared.input || prepared.crowdLater) return;
  const [stamp, design] = await Promise.all([source, designStamp(world)]);
  if (!stamp) return;
  await putRunValue<SavedSessionInput>("checkpoint", [project, "input"], { source: stamp, design, key: prepared.key, input: prepared.input });
}

export async function clearSavedSessionInput(project: string): Promise<void> {
  const db = await sessionDisk();
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("checkpoint", "readwrite");
    tx.objectStore("checkpoint").delete([project, "input"]);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

/** Reuse a saved run's recorded input when reopening an unedited project; otherwise compile, falling back to legacy
 *  opening compilation when a pre-migration save has no side record and matches the saved source stamp. */
export async function resolveSessionInput(
  world: Society,
  saved: SessionCheckpoint | undefined,
  readInput: () => Promise<SavedSessionInput | undefined>,
  compile: () => Promise<PreparedInput>,
  compileLegacy?: () => Promise<PreparedInput>,
  onMigrate?: (prepared: PreparedInput, source: string) => void,
): Promise<PreparedInput> {
  if (saved && !saved.crowdLater) {
    const [savedInput, design] = await Promise.all([readInput().catch(() => undefined), designStamp(world).catch(() => undefined)]);
    const reused = resumedSessionInput(saved, savedInput, design);
    if (reused) return reused;
  }
  const fresh = await compile();
  if (!saved?.source || saved.crowdLater || !compileLegacy) return fresh;
  const freshSource = await checkpointSource(fresh.key).catch(() => undefined);
  if (freshSource === saved.source) return fresh;
  const legacy = await compileLegacy().catch(() => undefined);
  if (!legacy?.key || !legacy.input) return fresh;
  const legacySource = await checkpointSource(legacy.key).catch(() => undefined);
  if (legacySource !== saved.source) return fresh;
  onMigrate?.(legacy, legacySource);
  return legacy;
}
/** Show the saved observation while the world worker rebuilds the simulation behind it. */
export async function checkpointFrame(checkpoint: Pick<SessionCheckpoint, "source" | "recording" | "tick">, source: Promise<string | undefined>, read: (tick: number) => Promise<RecordedTick | null>,
  preview: (frame: FrameReply) => void): Promise<RecordedTick | null> {
  const stamp = await source;
  if (!stamp || stamp !== checkpoint.source) return null;
  const row = await read(checkpoint.tick);
  if (!row || !checkpoint.recording || row.recording !== checkpoint.recording || row.frame.tick !== checkpoint.tick) return null;
  preview(replyOfRecord(row));
  // Who walks ahead of whom shows only against the step before.
  const before = (await read(checkpoint.tick - 1))?.frame;
  return before?.tick === checkpoint.tick - 1 ? { ...row, before } : row;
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

/** What a visitor did to a playing world after its frame `at`: a checkpoint's edits, or a road opened or closed (which
 *  the design keeps, so only a session compiled before it needs it). */
export type PlayedEdit = ContinuationEdit | { at: number; road: { id: string; closed: boolean } };

/** The messages that take a world showing `at` on towards `target`, with the `edits` from number `done` on done at
 *  their own ticks: up to the first jump, or none once it is there. An edit before `from` (an earlier day's) comes at once. */
export function editLeg(edits: readonly PlayedEdit[], done: number, at: number, target: number, from = 0): { done: number; send: object[] } {
  const send: object[] = [];
  for (; done < edits.length; done++) {
    const edit = edits[done]!;
    if (at < edit.at && edit.at >= from) {
      if (edit.at >= target) break;
      return { done, send: [...send, { type: "seek", tick: edit.at, fidelity: "full" }] };
    }
    if ("acts" in edit) send.push({ type: "act", acts: edit.acts });
    else if ("road" in edit) send.push({ type: "road", ...edit.road });
    else if (edit.until > at) return { done: done + 1, send: [...send, { type: "seek", tick: edit.until, fidelity: "coarse" }] };
  }
  return { done, send: at === target ? send : [...send, { type: "seek", tick: target, fidelity: "full" }] };
}

/** Rebuild the worker behind a closed session. Its opening and progress frames must never reach the dock or recorder. */
export function resumeWorld(worker: Pick<Worker, "onmessage" | "postMessage">, checkpoint: Pick<SessionCheckpoint, "tick" | "edits">, ready: (event: MessageEvent<FrameReply>) => void, fail: (message: string) => void): void {
  let index = 0;
  const { tick, edits } = checkpoint;
  worker.onmessage = (event: MessageEvent<FrameReply | { type: "error"; message: string }>) => {
    if (event.data.type === "error") return fail(event.data.message);
    if (event.data.type !== "frame") return;
    const leg = event.data.done ? undefined : editLeg(edits, index, event.data.frame.tick, tick);
    index = leg?.done ?? index;
    for (const message of leg?.send ?? []) worker.postMessage(message);
    if (event.data.done || event.data.frame.tick === tick) ready(new MessageEvent("message", { data: event.data }));
  };
}
