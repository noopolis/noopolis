import { gunzipSync, strFromU8 } from "fflate";
import { enginePayload, loadEnginePayload, type EnginePayload } from "#engine-payload";
import { importSource } from "./module-script.ts";
import { RIDE_EVENTS } from "./live-stop-flows.ts";
import type { SessionInput } from "./live-types.ts";

// In Node the payload is here at once. In the browser it is a lazy chunk: loadEngine() fetches it, and the
// license and versions below fill in then (live bindings), before anything that needs them runs.
const payload = (): EnginePayload => {
  const loaded = enginePayload();
  if (!loaded) throw Error("The simulation engines have not loaded yet.");
  return loaded;
};
let source: string | undefined;
export function engineSource(): string {
  source ??= strFromU8(gunzipSync(Uint8Array.from(atob(payload().gzip), (char) => char.charCodeAt(0))));
  return source;
}
export let engineLicense: string = "";
export let engineVersions: { sha256: string; workerSha256: string; packages: EnginePayload["provenance"] } = { sha256: "", workerSha256: "", packages: [] };
function accept(loaded: EnginePayload): void {
  engineLicense = loaded.licenses;
  engineVersions = { sha256: loaded.sha256, workerSha256: loaded.workerSha256, packages: loaded.provenance };
}
const now = enginePayload();
if (now) accept(now);
// Resolves once the engines are here; every function in this file then works synchronously.
export async function loadEngine(): Promise<void> {
  accept(await loadEnginePayload());
  source ??= await unpacked(payload().gzip);
}
// The engine source from its gzip in base64, decoded and unpacked by the platform's own streams where it has them,
// so a page opening a session never spends a long task on it (about 50 ms in script), else in script.
async function unpacked(base64: string): Promise<string> {
  if (typeof DecompressionStream === "undefined" || typeof fetch === "undefined") return engineSource();
  const packed = await fetch("data:application/gzip;base64," + base64);
  if (!packed.body) return engineSource();
  return new Response(packed.body.pipeThrough(new DecompressionStream("gzip"))).text();
}
export const engineModule = (): string => engineSource() + payload().moduleFooter;
/** The loaded engine as a module of its own, on this page or worker (a page opened from a file included). */
export const importEngine = async <T>(): Promise<T> => await importSource(engineModule()) as T;

const SEEK_WORKER_SHIM = `\n;(() => {
  if (self.__noopolisSeek === "v2") return;
  self.__noopolisSeek = "v2";
  const orig = self.onmessage;
  if (typeof orig !== "function") return;
  const post = self.postMessage.bind(self);
  let seekId = 0, lastSeek = null;
  self.onmessage = (event) => {
    const data = event && event.data;
    if (data && data.type === "cancel-seek") {
      seekId++;
      if (lastSeek) {
        const settled = lastSeek;
        lastSeek = null;
        post({ ...settled, frame: { ...settled.frame, fidelity: "full" }, sought: true });
      }
      return;
    }
    if (!data || data.type !== "seek") {
      if (data && (data.type === "open" || data.type === "restart" || data.type === "loop")) { seekId++; lastSeek = null; }
      return orig(event);
    }
    const mySeek = ++seekId;
    const target = Math.max(0, Math.floor(data.tick));
    let needRestart = !!data.restart;
    let startTick = null, fromMinute = undefined;
    const runChunk = () => {
      if (mySeek !== seekId) return;
      let last = null, err = null;
      self.postMessage = (msg) => {
        if (msg && msg.type === "error") err = msg;
        else if (msg && msg.type === "frame") last = msg;
        else post(msg);
      };
      try {
        const sliceEnd = Date.now() + 60;
        if (needRestart) {
          needRestart = false;
          orig({ data: { type: "restart" } });
        }
        while (!err && (!last || (last.frame.tick < target && !last.done && Date.now() < sliceEnd))) {
          orig({ data: { type: "step" } });
        }
      } finally {
        self.postMessage = post;
      }
      if (mySeek !== seekId) return;
      if (err) { lastSeek = null; post(err); return; }
      if (!last) return;
      lastSeek = last;
      if (startTick === null) startTick = last.frame.tick;
      if (fromMinute === undefined) fromMinute = last.localMinute;
      if (last.frame.tick >= target || last.done) {
        lastSeek = null;
        post({ ...last, sought: true });
      } else {
        const span = Math.max(1, target - startTick);
        const progress = Math.max(0, Math.min(1, (last.frame.tick - startTick) / span));
        const seeking = { fromTick: startTick, toTick: target, currentTick: last.frame.tick, progress,
          ...(fromMinute !== undefined ? { fromMinute } : {}),
          ...(data.targetMinute !== undefined ? { toMinute: data.targetMinute } : {}) };
        post({ type: "seek-progress", tick: last.frame.tick, targetTick: target, localMinute: last.localMinute,
          frame: { ...last.frame, fidelity: data.fidelity || "coarse", seeking }, events: last.events || [] });
        setTimeout(runChunk, 0);
      }
    };
    runChunk();
  };
})();\n`;

// Sends each settled frame on to a session recording too, once the page hands the worker a port ({ type:
// "record-to", port }): the copy is made on the worker's thread, so recording costs the page nothing. The recording
// keeps every event; the page's frames and jump progress leave out the riders' (RIDE_EVENTS), which only the worker
// reads: a jump's progress held tens of megabytes of them, decoded on the page's main thread.
export const RECORD_WORKER_SHIM = `\n;(() => {
  const orig = self.onmessage;
  if (typeof orig !== "function") return;
  const post = self.postMessage.bind(self);
  let record = null, at = -1, coarse = null, edits = [];
  let lastFrame = null;
  const rides = new Set(${JSON.stringify(RIDE_EVENTS)});
  const forPage = (message) => message?.events?.some((e) => rides.has(e.kind))
    ? { ...message, events: message.events.filter((e) => !rides.has(e.kind)) } : message;
  self.onmessage = (event) => {
    const data = event && event.data;
    if (data && data.type === "record-to") {
      record?.close();
      record = data.port;
      if (lastFrame && !data.resume) record.postMessage({ type: "add", tick: lastFrame });
      return;
    }
    if (data?.type === "act") edits.push({ at, acts: data.acts });
    if (data?.type === "seek" && data.fidelity === "coarse") coarse = data.restart ? 0 : at;
    if (data?.type === "open" || data?.type === "restart" || data?.type === "loop") {
      lastFrame = null; edits = []; at = -1; coarse = null;
    }
    return orig.call(self, event);
  };
  self.postMessage = (message, transfer) => {
    if (message?.type !== "frame") {
      if (message?.type === "seek-progress") at = message.tick;
      return post(forPage(message), transfer);
    }
    at = message.frame.tick;
    if (coarse !== null) { edits.push({ at: coarse, until: at }); coarse = null; }
    const page = forPage(message);
    post(edits.length ? { ...page, continuation: edits } : page, transfer);
    edits = [];
    const { frame, simTime, localMinute, events, messages, actResults } = message;
    lastFrame = { frame, simTime, localMinute, events, messages, actResults };
    if (record) record.postMessage({ type: "add", tick: lastFrame });
  };
})();\n`;

/** The world worker's whole script: the engine, then its seek and recording shims. */
export const worldWorkerSource = (): string => engineSource() + SEEK_WORKER_SHIM + RECORD_WORKER_SHIM;
export function openWorldWorker(): Worker {
  const url = URL.createObjectURL(new Blob([worldWorkerSource()], { type: "text/javascript" }));
  try { return new Worker(url, { name: "Noopolis world" }); }
  finally { URL.revokeObjectURL(url); }
}

interface WorkerReply { type?: string; message?: string; frame?: unknown }

export const CHECK_WORLD_TIMEOUT_MS = 60_000;

export async function checkWorldInput(input: SessionInput, signal?: AbortSignal, timeoutMs = CHECK_WORLD_TIMEOUT_MS): Promise<void> {
  await loadEngine();
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = openWorldWorker();
    const abort = () => finish(signal?.reason);
    const timer = setTimeout(() => finish(new Error("The session took too long to open.")), timeoutMs);
    function finish(error?: unknown) {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      if (error) reject(error);
      else resolve();
    }
    signal?.addEventListener("abort", abort, { once: true });
    worker.onerror = event => finish(new Error(event.message || "Could not start the simulation."));
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === "error") finish(new Error(data.message));
      else if (data.frame) finish();
    };
    try { worker.postMessage({ type: "open", input }); }
    catch (error) { finish(error); }
  });
}
