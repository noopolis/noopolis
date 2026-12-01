// The exported project checks in the browser: a lazy chunk, fetched the first time an export asks for them.
import type { CheckPayload } from "./check-payload.ts";

let loaded: CheckPayload | undefined;
let pending: Promise<CheckPayload> | null = null;

export const checkPayload = (): CheckPayload | undefined => loaded;
export function loadCheckPayload(): Promise<CheckPayload> {
  // Through the Node module, whose static JSON import every bundler and the dev server understand.
  pending ??= import("./check-payload.ts").then((node) => node.loadCheckPayload()).then((payload) => (loaded = payload), (error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
