// Each runtime stays in a lazy chunk. Loading or retrying one never replaces another session's engine.
import type { EnginePayload } from "./engine-payload.ts";

const loaded = new Map<boolean, EnginePayload>();
const pending = new Map<boolean, Promise<EnginePayload>>();

export const enginePayload = (steered = false): EnginePayload | undefined => loaded.get(steered);
export function loadEnginePayload(steered = false): Promise<EnginePayload> {
  const current = pending.get(steered);
  if (current) return current;
  // Both files are named after this one, so the page's two engine downloads are easy to tell from the rest.
  const source = steered ? import("./engine-payload-walking.ts") : import("./engine-payload-city.ts");
  const loading = source.then(({ payload }) => {
    loaded.set(steered, payload);
    return payload;
  }, (error: unknown) => {
    pending.delete(steered);
    throw error;
  });
  pending.set(steered, loading);
  return loading;
}
