// The Simfile and Spawnfile engine payload, in Node (the CLI, the folder server and tests): read at once, so
// every engine function works synchronously. Browsers resolve #engine-payload to engine-payload-browser.ts,
// which downloads it in a chunk of its own when a live session first needs it.
import payload from "./browser-engine-payload.json" with { type: "json" };

export type EnginePayload = typeof payload;

export const enginePayload = (): EnginePayload | undefined => payload;
export const loadEnginePayload = (): Promise<EnginePayload> => Promise.resolve(payload);
