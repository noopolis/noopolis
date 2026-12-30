// Shared cooldown for failed world asset layers so they can ask again later without looping every frame.
export const LAYER_RETRY_MS = 5_000;
export const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
