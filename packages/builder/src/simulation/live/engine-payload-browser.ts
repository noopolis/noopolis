// The engine payload in the browser: a lazy chunk, fetched the first time a live session, a world check or an
// export asks for it, so the shell and the world never wait on the simulation engines.
import type { EnginePayload } from "./engine-payload.ts";

let loaded: EnginePayload | undefined;
let pending: Promise<EnginePayload> | null = null;

export const enginePayload = (): EnginePayload | undefined => loaded;
export function loadEnginePayload(): Promise<EnginePayload> {
  pending ??= import("./browser-engine-payload.json", { with: { type: "json" } }).then(({ default: payload }) => (loaded = payload), (error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
