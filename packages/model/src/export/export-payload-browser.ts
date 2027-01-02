// The ready files an export copies, in the browser: a lazy chunk. A live session reads none of them, so a page that
// only plays a project never downloads them.
import type { ExportPayload } from "./export-payload.ts";

let loaded: ExportPayload | undefined;
let pending: Promise<ExportPayload> | null = null;

export const exportPayload = (): ExportPayload | undefined => loaded;
export function loadPayload(): Promise<ExportPayload> {
  pending ??= import("./export-payload.ts").then((node) => node.loadPayload()).then((payload) => (loaded = payload), (error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
