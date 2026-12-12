import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { readDesign, readDesignDocument, writeDesign } from "./design-io.ts";

const market = readFileSync(new URL("../../../../skills/noopolis-simulation/references/supermarket.noopolis.json", import.meta.url), "utf8");

test("the compact design preserves team text and defaults only an explicit dynamics block", () => {
  const project = readDesign(market);
  expect(project.teams[0]?.dynamics).toBe("");
  expect(JSON.parse(writeDesign(project))).toEqual(JSON.parse(market));
  const { society, defaults } = readDesignDocument({ format: "noopolis.design.v1", society: { id: "empty", liveSession: { ticks: 2 }, dynamics: {} } });
  expect(society.dynamics).toEqual({ sources: {}, stocks: {}, queues: {}, rules: [], probes: {} });
  expect(defaults.some(d => d.pointer === "/society/dynamics/rules")).toBe(true);
  expect(JSON.parse(writeDesign(society)).society.dynamics).toEqual({});
});

test.each([
  ['"ticks":7', '"ticks":0'], ['"ticks":7', '"other":7'], ['"bread":4', '"bread":-1'],
  ['"take":"bread"', '"take":"bred"'], ['"at":"grocer"', '"at":"ghost"'],
  ['"people":"line"', '"people":"line","items":"bread"'], ['"people":"line"', '"people":"line","every":"1m"'],
  ['"at":["09:02"]', '"every":"45s"'], ['"batch":8', '"batch":1001'], ['"batch":8', '"batches":8'],
  ['"sold":0', '"door":0'], ['"when":{"sold":10}', '"when":{"ghost":10}'], ['"atEnd":true', '"atEnd":true,"atLeast":1'],
  ['"add":"stockouts"', '"add":"bread"'], ['"batch":8', '"batch":{"uniform":[2,1]}'],
])("rejects %s changed to %s", (was, now) => {
  expect(() => readDesign(market.replace(was, now))).toThrow();
});
