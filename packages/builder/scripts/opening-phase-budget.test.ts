import { expect, test } from "vitest";
import { assertOpeningPhaseBudget } from "./opening-phase-budget.ts";

const manifest = "assets/manifest-first.js";
const engine = "assets/engine-payload-city-later.js";
const worker = "assets/session-compile-worker-first.js";

test("the first city picture can keep its own worker and defer the live engine", () => {
  const bundle = {
    [manifest]: { type: "chunk", code: "export const scene = {};", imports: [] },
    [worker]: { type: "asset", source: "self.onmessage = layout;" },
    [engine]: { type: "chunk", code: "export const engine = {};" },
  };
  expect(() => assertOpeningPhaseBudget(bundle)).not.toThrow();
  expect(() => assertOpeningPhaseBudget({ ...bundle, [manifest]: { ...bundle[manifest], imports: [engine] } }))
    .toThrow("Session code is in the first city picture");
  expect(() => assertOpeningPhaseBudget({
    ...bundle, [manifest]: { ...bundle[manifest], modules: { "/src/simulation/live/engine-payload-city.ts": {} } },
  })).toThrow("Session code is in the first city picture");
  expect(() => assertOpeningPhaseBudget(bundle, { city: 1, live: 100, ownChoice: 100 })).toThrow("First city picture code");
  expect(() => assertOpeningPhaseBudget(bundle, { city: 100, live: 1, ownChoice: 100 })).toThrow("Code after the first city picture");
  expect(() => assertOpeningPhaseBudget({
    ...bundle, "assets/morning-session-worker-later.js": { type: "asset", source: "initMorning();" },
  }, { city: 100, live: 100, ownChoice: 1 })).toThrow("Own-choice session code");
});

test("closed panels and authored people stay outside the first city picture's static imports", () => {
  const panel = "assets/Inspector-later.js";
  const bundle = {
    [manifest]: { type: "chunk", code: "export const scene = {};", imports: [] },
    [panel]: { type: "chunk", code: "export const inspector = {};" },
  };
  expect(() => assertOpeningPhaseBudget(bundle)).not.toThrow();
  expect(() => assertOpeningPhaseBudget({ ...bundle, [manifest]: { ...bundle[manifest], imports: [panel] } }))
    .toThrow("An optional panel or close-up model is in the first city picture");
});
