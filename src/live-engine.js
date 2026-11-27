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
