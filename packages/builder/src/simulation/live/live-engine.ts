import { gunzipSync, strFromU8 } from "fflate";
import { enginePayload, loadEnginePayload, type EnginePayload } from "#engine-payload";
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
}
export const engineModule = (): string => engineSource() + payload().moduleFooter;

export function openWorldWorker(): Worker {
  const url = URL.createObjectURL(new Blob([engineSource()], { type: "text/javascript" }));
  try { return new Worker(url, { name: "Noopolis world" }); }
  finally { URL.revokeObjectURL(url); }
}

interface WorkerReply { type?: string; message?: string; frame?: unknown }

export async function checkWorldInput(input: SessionInput, signal?: AbortSignal): Promise<void> {
  await loadEngine();
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = openWorldWorker();
    const abort = () => finish(signal?.reason);
    const timer = setTimeout(() => finish(new Error("The session took too long to open.")), 15000);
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
