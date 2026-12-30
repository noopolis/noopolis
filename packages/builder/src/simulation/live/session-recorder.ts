// The page's side of a live session recording. The live world worker sends each settled frame straight to the record
// worker over a channel the page sets up, so recording costs the page nothing per tick; the page only notes which
// ticks it saw and reads ticks back for replay. Without workers (plain Node) the same store answers in place.
import { attachRecordingPort, readRecordingLine, type RecordedTick, type RecordingPort, type RecordingReply, type RecordingRequest, type ScannedTick } from "./session-recording.ts";

export interface SessionRecorder<T extends RecordedTick = RecordedTick> {
  /** Has a live world worker send its settled frames to the recording from now on. */
  connect(world: { postMessage(message: unknown, transfer: Transferable[]): void }, resume?: boolean, recording?: string): void;
  /** Notes a tick the live run showed; one at or before the first starts the range again. */
  saw(tick: number): void;
  /**
   * After a reload: the spans the recording kept up to `tick` (the tick the run resumes at), read from its saved frames,
   * so ticks a jump went past before the reload stay unrecorded. Ticks noted meanwhile are kept.
   */
  restore(tick: number): Promise<void>;
  /** True when `tick` lies inside a recorded span (not inside an unrecorded coarse-seek gap). */
  has(tick: number): boolean;
  /** The tick recorded at `tick` or the nearest before it; with `after`, the first one after it. */
  read(tick: number, after?: boolean): Promise<T | null>;
  /** What happened on up to `max` recorded ticks after `tick`, without their frames. */
  scan(tick: number, max: number): Promise<ScannedTick[]>;
  /** The first and last ticks the live run showed since the session opened, -1 before any. */
  range(): { first: number; last: number };
  /** A new session: the range is empty until its first tick (which also starts the recording again). */
  reset(): void;
  dispose(): void;
}

interface Channel { send(request: RecordingRequest, transfer?: Transferable[]): void; onReply(listener: (reply: RecordingReply) => void): void; close(): void }

function inPlace(): Channel {
  let listener: (reply: RecordingReply) => void = () => {};
  const port: RecordingPort = { onmessage: null, postMessage: (reply) => queueMicrotask(() => listener(reply)) };
  attachRecordingPort(port);
  return { send: (request) => port.onmessage?.({ data: request }), onReply: (next) => { listener = next; }, close: () => {} };
}

function channel(): Channel {
  if (typeof Worker === "undefined") return inPlace();
  try {
    const worker = new Worker(new URL("./session-record-worker.ts", import.meta.url), { type: "module", name: "Noopolis session recording" });
    let active: Channel | null = null;
    let listener: (reply: RecordingReply) => void = () => {};
    let opened: RecordingRequest | null = null;
    const queued: RecordingRequest[] = [];
    const fallBack = (): void => {
      if (active) return;
      worker.terminate();
      const local = inPlace();
      active = local;
      local.onReply(listener);
      if (opened) local.send(opened);
      for (const item of queued) local.send(item);
      queued.length = 0;
    };
    worker.onmessage = ({ data }: MessageEvent<RecordingReply>) => {
      queued.length = 0;
      listener(data);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fallBack();
    };
    return {
      send: (request, transfer = []) => {
        if (active) return active.send(request, transfer);
        if (request.type === "open") opened = request;
        else if (transfer.length === 0 && queued.length < 32) queued.push(request);
        try { worker.postMessage(request, transfer); }
        catch { fallBack(); }
      },
      onReply: (next) => { listener = next; active?.onReply(next); },
      close: () => { if (active) active.close(); else worker.terminate(); },
    };
  } catch {
    return inPlace();
  }
}

export function openSessionRecorder<T extends RecordedTick = RecordedTick>(project?: string): SessionRecorder<T> {
  const port = channel(), waiting = new Map<number, (line: string | null) => void>(), scans = new Map<number, (ticks: ScannedTick[]) => void>();
  const spans = new Map<number, (runs: [number, number][]) => void>();
  if (project) port.send({ type: "open", project });
  // `era` counts resets: a restore asked before one leaves the new range alone.
  let asked = 0, first = -1, last = -1, era = 0;
  let runs: [number, number][] = [];
  port.onReply(({ id, found, ticks, runs: kept }) => {
    if (ticks) scans.get(id)?.(ticks);
    else if (kept) spans.get(id)?.(kept);
    else waiting.get(id)?.(found?.line ?? null);
    waiting.delete(id);
    scans.delete(id);
    spans.delete(id);
  });
  return {
    connect(world, resume = false, recording) {
      const { port1, port2 } = new MessageChannel();
      world.postMessage({ type: "record-to", port: port1, resume }, [port1]);
      port.send({ type: "source", port: port2, project, recording }, [port2]);
    },
    saw(tick) {
      if (runs.length === 0 || tick <= first) {
        runs = [[tick, tick]];
        first = last = tick;
        return;
      }
      if (tick <= last) {
        runs = runs.filter(([a]) => a <= tick).map(([a, b]) => [a, Math.min(b, tick)]);
        const tail = runs.at(-1);
        if (!tail || tick > tail[1] + 1) runs.push([tick, tick]);
        else if (tick === tail[1] + 1) tail[1] = tick;
        last = tick;
        return;
      }
      const tail = runs[runs.length - 1]!;
      // A jump keeps the tick it left: its frame is saved, so it stays selectable.
      if (tick === last + 1) tail[1] = tick;
      else runs.push([tick, tick]);
      last = tick;
    },
    restore(tick) {
      runs = [[tick, tick]];
      first = last = tick;
      const id = ++asked, mine = era;
      return new Promise((resolve) => {
        spans.set(id, (kept) => {
          if (mine !== era) return resolve();
          runs = joinSpans([...kept.filter(([a]) => a <= tick).map(([a, b]): [number, number] => [a, Math.min(b, tick)]), ...runs]);
          first = runs[0]?.[0] ?? -1;
          resolve();
        });
        port.send({ type: "runs", id });
      });
    },
    has(tick) {
      return runs.some(([a, b]) => tick >= a && tick <= b);
    },
    read(tick, after = false) {
      const id = ++asked;
      return new Promise((resolve) => {
        waiting.set(id, (line) => resolve(line === null ? null : readRecordingLine<T>(line)));
        port.send({ type: "read", id, tick, after });
      });
    },
    scan(tick, max) {
      const id = ++asked;
      return new Promise((resolve) => {
        scans.set(id, resolve);
        port.send({ type: "scan", id, after: tick, max });
      });
    },
    range: () => ({ first, last }),
    reset() { era++; first = last = -1; runs = []; },
    dispose() {
      port.close();
      for (const resolve of waiting.values()) resolve(null);
      for (const resolve of scans.values()) resolve([]);
      for (const resolve of spans.values()) resolve([]);
      waiting.clear();
      scans.clear();
      spans.clear();
    },
  };
}

/** Spans in order, overlapping or touching ones joined. */
export function joinSpans(spans: readonly [number, number][]): [number, number][] {
  const joined: [number, number][] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = joined.at(-1);
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else joined.push([a, b]);
  }
  return joined;
}
