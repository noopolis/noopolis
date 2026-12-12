import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { roofSurvey } from "./city-map-bake-roofs.ts";
import { scan, type Counts } from "./city-drift-scan.ts";
import baseline from "./city-drift-baseline.json" with { type: "json" };

const regressions = (actual: Counts) => (Object.keys(actual) as (keyof Counts)[])
  .filter(key => actual[key] > baseline.counts[key])
  .map(key => `${key} rose from ${baseline.counts[key]} to ${actual[key]}`);

test("a rise in any single failure class fails even when others improve", () => {
  for (const key of Object.keys(baseline.counts) as (keyof Counts)[]) {
    const changed = { ...baseline.counts, "open-step": 0, "wall-through": 0, [key]: baseline.counts[key] + 1 };
    expect(regressions(changed)).toHaveLength(1);
  }
});

test("Amsterdam building drift stays within each recorded limit", { timeout: 600_000 }, async () => {
  const cached = existsSync(new URL("../../../.local/3dbag/amsterdam/", import.meta.url));
  const result = scan(cached ? await roofSurvey("amsterdam") : undefined);
  expect(result.total).toBe(baseline.total);
  expect(result.red).toBeGreaterThanOrEqual(baseline.red);
  expect(result.rows.reduce((n, b) => n + b.missingRed, 0)).toBeLessThanOrEqual(baseline.missingRooms);
  if (cached) expect(result.matched).toBeGreaterThanOrEqual(baseline.matched);
  else expect(result.surfaceHash, "Heights changed. Recheck with the survey cache before accepting a new baseline.").toBe(baseline.surfaceHash);
  expect(regressions(result.counts)).toEqual([]);
});
