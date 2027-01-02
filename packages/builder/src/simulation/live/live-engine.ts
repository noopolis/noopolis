import { gunzipSync, strFromU8 } from "fflate";
import { enginePayload, loadEnginePayload, type EnginePayload } from "#engine-payload";
import { importSource } from "./module-script.ts";
import { RIDE_EVENTS } from "./live-stop-flows.ts";
import type { SessionInput, SessionSettings } from "./live-types.ts";

type Selection = Pick<SessionSettings, "steeredWalking">;
const sources = new WeakMap<EnginePayload, string>();
function payload(settings?: Selection): EnginePayload {
  const loaded = enginePayload(settings?.steeredWalking);
  if (!loaded) throw Error("The simulation engines have not loaded yet.");
  return loaded;
}

function decode(loaded: EnginePayload): string {
  const cached = sources.get(loaded);
  if (cached !== undefined) return cached;
  const code = strFromU8(gunzipSync(Uint8Array.from(atob(loaded.gzip), (char) => char.charCodeAt(0))));
  sources.set(loaded, code);
  return code;
}
export const engineSource = (settings?: Selection): string => decode(payload(settings));
export const engineModule = (settings?: Selection): string => engineSource(settings) + payload(settings).moduleFooter;
/** Export the same module as the worker for this session, including its own build identity and licenses. */
export function engineFiles(settings?: Selection) {
  const { licenses, sha256, workerSha256, provenance } = payload(settings);
  return { module: engineModule(settings), licenses, versions: { sha256, workerSha256, packages: provenance } };
}

/** Node has both packages immediately. Browser sessions load and unpack only the package they need. */
export async function loadEngine(settings?: Selection): Promise<void> {
  const loaded = await loadEnginePayload(settings?.steeredWalking);
  if (sources.has(loaded)) return;
  if (typeof DecompressionStream !== "undefined" && typeof fetch !== "undefined") {
    const packed = await fetch("data:application/gzip;base64," + loaded.gzip);
    if (packed.body) {
      sources.set(loaded, await new Response(packed.body.pipeThrough(new DecompressionStream("gzip"))).text());
      return;
    }
  }
  decode(loaded);
}
/** The loaded engine as a module of its own, on this page or worker (a page opened from a file included). */
export const importEngine = async <T>(settings?: Selection): Promise<T> => await importSource(engineModule(settings)) as T;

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
export const worldWorkerSource = (settings?: Selection): string => engineSource(settings) + SEEK_WORKER_SHIM + RECORD_WORKER_SHIM;
const walking = new WeakSet<Worker>();
/** A prewarmed worker already reads one build. A session of the other build gets a worker of its own. */
export function openWorldWorker(settings?: Selection, warm?: Worker | null): Worker {
  const steered = !!settings?.steeredWalking;
  if (warm && walking.has(warm) === steered) return warm;
  warm?.terminate();
  const url = URL.createObjectURL(new Blob([worldWorkerSource(settings)], { type: "text/javascript" }));
  try {
    const worker = new Worker(url, { name: "Noopolis world" });
    if (steered) walking.add(worker);
    return worker;
  } finally { URL.revokeObjectURL(url); }
}

interface WorkerReply { type?: string; message?: string; frame?: unknown }

export const CHECK_WORLD_TIMEOUT_MS = 60_000;

export async function checkWorldInput(input: SessionInput, signal?: AbortSignal, timeoutMs = CHECK_WORLD_TIMEOUT_MS): Promise<void> {
  await loadEngine(input.settings);
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = openWorldWorker(input.settings);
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
