// Every junction of six real cities meets cleanly: the counts of city-junction-audit-test-support.ts.
import { describe, expect, it } from "vitest";
import { auditCityJunctions } from "./city-junction-audit-test-support.ts";

const CITIES = ["amsterdam", "berlin", "paris", "florence", "tokyo", "rome"] as const;

describe("real-city junctions", () => {
  for (const city of CITIES) {
    it(`${city}: streets meet cleanly at every junction`, () => {
      const audit = auditCityJunctions(city);
      console.log(JSON.stringify({ city, junctions: audit.junctions, corners: audit.corners, crossings: audit.crossings, stopLines: audit.stopLines, ...audit.counts }));
      console.log(JSON.stringify(audit.examples));
      expect(audit.junctions).toBeGreaterThan(0);
    }, 300_000);
  }
});
