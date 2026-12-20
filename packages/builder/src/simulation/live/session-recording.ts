// A live session's recording: one line per tick, kept deflated in memory within a byte budget. Each line is a
// `noopolis.world-live-frame.v1` line (version, tick, frame first), the same line a local Simfile run writes to
// `raw/noopolis-world-live-frames.jsonl`, with the tick's events, messages and act results beside the frame.
import { counterActions } from "./live-population-day.ts";
import type { SimSample } from "./live-types.ts";
import { sessionDisk } from "./session-disk.ts";
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";

export const WORLD_FRAME_VERSION = "noopolis.world-live-frame.v1";

/** What one tick of the live session was: the frame the world drew and what the activity log read. */
export interface RecordedTick {
  recording?: string | undefined;
  frame: { tick: number };
  simTime: number;
  localMinute: number | undefined;
  events: readonly unknown[];
  messages: readonly unknown[];
  actResults: readonly unknown[];
}

/** The tick as a world frame line, version and tick first so a run folder's index finds it. */
export function recordingLine(tick: RecordedTick): string {
  return JSON.stringify({ version: WORLD_FRAME_VERSION, tick: tick.frame.tick, ...tick });
}

/** A recorded tick back from its line (which also keeps the line's version and tick). */
export function readRecordingLine<T extends RecordedTick = RecordedTick>(line: string): T {
  const row = JSON.parse(line) as T & { version?: unknown; tick?: unknown };
  if (row.version !== WORLD_FRAME_VERSION || typeof row.tick !== "number" || row.tick !== row.frame.tick) throw Error("Not a recorded world frame.");
  return row;
}

export const RECORDING_BUDGET_BYTES = 128 * 1024 * 1024;
/** The widest gap between kept ticks that thinning leaves inside a span: about three halvings, less than a minute of a 5 s clock. */
export const THINNED_GAP = 8;

export interface RecordingStats { count: number; bytes: number; firstTick: number; lastTick: number }

/**
 * Ticks in order, each line deflated on its own so any tick decodes alone. A tick at or before the last one starts a
 * new history from there (a restart). Over budget, the older half loses every other tick, so a long session keeps
 * its whole span, finer the nearer it is to now.
 */
export class RecordingStore {
  private ticks: number[] = [];
  private lines: Uint8Array[] = [];
  private size = 0;
  private readonly budget: number;

  constructor(budget = RECORDING_BUDGET_BYTES) { this.budget = budget; }

  add(tick: number, line: string) {
    const packed = deflateSync(strToU8(line), { level: 1 });
    const removed = this.insert(tick, packed);
    return { packed, removed };
  }

  insert(tick: number, packed: Uint8Array): number[] {
    const removed: number[] = [];
    const cut = this.firstAtOrAfter(tick);
    if (cut < this.ticks.length) {
      for (const dropped of this.lines.splice(cut)) this.size -= dropped.length;
      for (const old of this.ticks.splice(cut)) removed.push(old);
    }
    this.ticks.push(tick);
    this.lines.push(packed);
    this.size += packed.length;
    while (this.size > this.budget && this.ticks.length > 2) this.thin(removed);
    return removed;
  }

  /**
   * The line recorded at `tick`, or at the nearest tick before it (the first one when `tick` is earlier). With
   * `after`, the first line recorded after `tick` instead, or nothing past the last.
   */
  read(tick: number, after = false): { tick: number; line: string } | null {
    let at = this.firstAtOrAfter(after ? tick + 1 : tick);
    if (!after && (at >= this.ticks.length || this.ticks[at]! > tick)) at = Math.max(0, at - 1);
    const packed = this.lines[at];
    return packed ? { tick: this.ticks[at]!, line: strFromU8(inflateSync(packed)) } : null;
  }

  /** Up to `max` lines recorded after `tick`, oldest first. */
  scan(tick: number, max: number): { tick: number; line: string }[] {
    const from = this.firstAtOrAfter(tick + 1);
    return this.ticks.slice(from, from + max).map((at, index) => ({ tick: at, line: strFromU8(inflateSync(this.lines[from + index]!)) }));
  }

  /**
   * The spans of ticks recorded, as `[first, last]` pairs. Ticks up to `THINNED_GAP` apart count as one span, since
   * thinning drops every other old tick; a wider gap is time a jump went past.
   */
  runs(): [number, number][] {
    const runs: [number, number][] = [];
    for (const tick of this.ticks) {
      const last = runs.at(-1);
      if (last && tick - last[1] <= THINNED_GAP) last[1] = tick;
      else runs.push([tick, tick]);
    }
    return runs;
  }

  stats(): RecordingStats {
    return { count: this.ticks.length, bytes: this.size, firstTick: this.ticks[0] ?? -1, lastTick: this.ticks.at(-1) ?? -1 };
  }

  clear(): void {
    this.ticks = [];
    this.lines = [];
    this.size = 0;
  }

  private thin(removed: number[]): void {
    const half = Math.max(2, Math.floor(this.ticks.length / 2));
    const ticks: number[] = [], lines: Uint8Array[] = [];
    this.ticks.forEach((tick, index) => {
      const line = this.lines[index]!;
      if (index < half && index % 2 === 1) { this.size -= line.length; removed.push(tick); return; }
      ticks.push(tick);
      lines.push(line);
    });
    this.ticks = ticks;
    this.lines = lines;
  }

  private firstAtOrAfter(tick: number): number {
    let low = 0, high = this.ticks.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.ticks[mid]! < tick) low = mid + 1;
      else high = mid;
    }
    return low;
  }
}

/** A tick the live world worker sends straight to the recording, on the port the page gave it. */
export interface RecordingAdd { type: "add"; tick: RecordedTick }
export type RecordingRequest =
  | { type: "open"; project: string }
  | { type: "source"; port: MessagePort; project?: string | undefined; recording?: string | undefined }
  | { type: "read"; id: number; tick: number; after?: boolean }
  | { type: "scan"; id: number; after: number; max: number }
  | { type: "runs"; id: number };
/** What happened on one recorded tick, without its frame: the events console reads these. */
export type ScannedTick = Omit<RecordedTick, "frame"> & { tick: number };
export interface RecordingReply { id: number; found: { tick: number; line: string } | null; ticks?: ScannedTick[]; runs?: [number, number][] }

/** A recorded tick's events, messages and act results, read from its line. */
export function scannedTick(line: string): ScannedTick {
  const { frame, simTime, localMinute, events, messages, actResults } = readRecordingLine(line);
  const actions = counterActions(frame as Pick<SimSample, "tick" | "crowd">, events);
  return { tick: frame.tick, simTime, localMinute, events: actions.length ? [...events, ...actions] : events, messages, actResults };
}
export interface RecordingPort { onmessage: ((event: { data: RecordingRequest }) => void) | null; postMessage(reply: RecordingReply): void }

/**
 * Answers the recorder on a port (the record worker's, or the page's own where there is no worker): records what
 * each source port sends and reads ticks back. A new session's tick 0 starts the recording again.
 */
export function attachRecordingPort(port: RecordingPort, store = new RecordingStore()): void {
  let source: MessagePort | undefined, ready = Promise.resolve();
  let active: string | undefined, db: IDBDatabase | null = null;
  port.onmessage = ({ data }) => {
    if (data.type === "scan") {
      void ready.then(() => port.postMessage({ id: data.id, found: null, ticks: store.scan(data.after, data.max).map((row) => scannedTick(row.line)) }));
      return;
    }
    if (data.type === "runs") {
      void ready.then(() => port.postMessage({ id: data.id, found: null, runs: store.runs() }));
      return;
    }
    if (data.type === "read") {
      void ready.then(() => port.postMessage({ id: data.id, found: store.read(data.tick, data.after) }));
      return;
    }
    const project = data.project;
    if (project && project !== active) {
      active = project;
      ready = sessionDisk().then(async (disk) => {
        db = disk;
        if (!disk) return;
        await new Promise<void>((resolve, reject) => {
          const cursor = disk.transaction("frames").objectStore("frames").openCursor(IDBKeyRange.bound([project], [project, []]));
          cursor.onerror = () => reject(cursor.error);
          cursor.onsuccess = () => {
            const row = cursor.result;
            if (!row) return resolve();
            store.insert((row.key as [string, number])[1], row.value as Uint8Array);
            row.continue();
          };
        });
      }).catch(() => {});
    }
    if (data.type === "open") return;
    source?.close();
    source = data.port;
    source.onmessage = ({ data: add }: MessageEvent<RecordingAdd>) => {
      void ready.then(() => {
        const tick = add.tick.frame.tick;
        const { packed, removed } = store.add(tick, recordingLine({ ...add.tick, recording: data.recording }));
        if (!project || !db) return;
        const rows = db.transaction("frames", "readwrite").objectStore("frames");
        for (const old of removed) rows.delete([project, old]);
        rows.put(packed, [project, tick]);
      });
    };
  };
}
