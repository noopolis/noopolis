// The engine payload in the browser: a lazy chunk, fetched the first time a live session, a world check or an
// export asks for it, so the shell and the world never wait on the simulation engines.
import type { EnginePayload } from "./engine-payload.ts";

let loaded: EnginePayload | undefined;
let pending: Promise<EnginePayload> | null = null;

export const enginePayload = (): EnginePayload | undefined => loaded;
export function loadEnginePayload(): Promise<EnginePayload> {
  // Through the Node module, whose static JSON import every bundler and the dev server understand.
  pending ??= import("./engine-payload.ts").then((node) => node.loadEnginePayload()).then((payload) => (loaded = payload), (error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
