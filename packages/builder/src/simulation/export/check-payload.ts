// The exported project checks (test suite, runners, the weather server), in Node: read at once. Browsers
// resolve #check-payload to check-payload-browser.ts, which downloads them when an export first needs them.
import payload from "./project-check-payload.json" with { type: "json" };

export type CheckPayload = typeof payload;

export const checkPayload = (): CheckPayload | undefined => payload;
export const loadCheckPayload = (): Promise<CheckPayload> => Promise.resolve(payload);
