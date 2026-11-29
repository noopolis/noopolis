import { gunzipSync, strFromU8 } from "fflate";
import payload from "./browser-engine-payload.json" with { type: "json" };

let source;
export function engineSource() {
  source ??= strFromU8(gunzipSync(Uint8Array.from(atob(payload.gzip), (char) => char.charCodeAt(0))));
  return source;
}
export const engineLicense = payload.licenses;
export const engineVersions = { sha256: payload.sha256, workerSha256: payload.workerSha256, packages: payload.provenance };
export const engineModule = () => engineSource() + payload.moduleFooter;

export function openWorldWorker() {
  const url = URL.createObjectURL(new Blob([engineSource()], { type: "text/javascript" }));
  try { return new Worker(url, { name: "Noopolis world" }); }
  finally { URL.revokeObjectURL(url); }
}

export function checkWorldInput(input, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = openWorldWorker();
    const abort = () => finish(signal.reason);
    const timer = setTimeout(() => finish(new Error("The session took too long to open.")), 15000);
    function finish(error) {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      if (error) reject(error);
      else resolve();
    }
    signal?.addEventListener("abort", abort, { once: true });
    worker.onerror = event => finish(new Error(event.message || "Could not start the simulation."));
    worker.onmessage = ({ data }) => {
      if (data.type === "error") finish(new Error(data.message));
      else if (data.frame) finish();
    };
    try { worker.postMessage({ type: "open", input }); }
    catch (error) { finish(error); }
  });
}
