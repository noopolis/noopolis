// Node runs and exports are synchronous. Browser code loads only the build selected for this session.
import city from "./browser-engine-payload.json" with { type: "json" };
import walking from "./browser-walking-payload.json" with { type: "json" };

export type EnginePayload = typeof city;
export const enginePayload = (steered = false): EnginePayload | undefined => steered ? walking : city;
export const loadEnginePayload = (steered = false): Promise<EnginePayload> => Promise.resolve(steered ? walking : city);
