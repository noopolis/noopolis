// The page's side of a live session recording: hands each tick to the record worker when the page is idle, as the
// object itself (the worker writes and deflates its line, so the page builds no big string), and reads ticks back
// for replay. Without workers (plain Node) the same store answers in place.
import { attachRecordingPort, readRecordingLine, type RecordedTick, type RecordingPort, type RecordingReply, type RecordingRequest } from "./session-recording.ts";

export interface SessionRecorder<T extends RecordedTick = RecordedTick> {
  add(tick: T): void;
  /** The tick recorded at `tick` or the nearest before it; with `after`, the first one after it. */
  read(tick: number, after?: boolean): Promise<T | null>;
  clear(): void;
  /** The first and last recorded ticks, -1 when nothing is recorded. */
  range(): { first: number; last: number };
  dispose(): void;
}

interface Channel { send(request: RecordingRequest): void; onReply(listener: (reply: RecordingReply) => void): void; close(): void }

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
    return {
      send: (request) => worker.postMessage(request),
      onReply: (listener) => { worker.onmessage = ({ data }: MessageEvent<RecordingReply>) => listener(data); },
      close: () => worker.terminate(),
    };
  } catch {
    return inPlace();
  }
}

// Idle callbacks run first come, first served, so a clear never overtakes the ticks before it.
const idle = (work: () => void): void => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(work, { timeout: 1000 });
  else work();
};

export function openSessionRecorder<T extends RecordedTick = RecordedTick>(): SessionRecorder<T> {
  const port = channel(), waiting = new Map<number, (line: string | null) => void>();
  let asked = 0, first = -1, last = -1;
  port.onReply(({ id, found }) => { waiting.get(id)?.(found?.line ?? null); waiting.delete(id); });
  return {
    add(tick) {
      const at = tick.frame.tick;
      if (first < 0 || at <= first) first = at;
      last = at;
      idle(() => port.send({ type: "add", tick }));
    },
    read(tick, after = false) {
      const id = ++asked;
      return new Promise((resolve) => {
        waiting.set(id, (line) => resolve(line === null ? null : readRecordingLine<T>(line)));
        port.send({ type: "read", id, tick, after });
      });
    },
    clear() { first = last = -1; idle(() => port.send({ type: "clear" })); },
    range: () => ({ first, last }),
    dispose() {
      port.close();
      for (const resolve of waiting.values()) resolve(null);
      waiting.clear();
    },
  };
}
