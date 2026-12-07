// Every junction of six real cities meets cleanly: the counts of city-junction-audit-test-support.ts. Each count is
// zero but where a cap below says why not; a cap is the count measured when it was set, so any rise fails.
import { describe, expect, it } from "vitest";
import { auditCityJunctions, type JunctionAudit } from "./city-junction-audit-test-support.ts";

type Count = keyof JunctionAudit["counts"];
type City = "amsterdam" | "berlin" | "paris" | "florence" | "tokyo" | "rome";

// roadGaps: slivers where a street bends sharply right at a junction, the ground's ribbon and the kerbs clamping
//   their mitres differently.
// kerbReturnBreaks: a third street's ground runs over part of a return's kerb band or sidewalk.
// kerbFacesAcrossCorner, kerbReturnFaceGaps: the returns of split-road islands overlap each other's tangents.
// cycleLanesInJunction: a cycle lane's offset line crosses a neighbouring junction's outline at a skewed mouth.
// crosswalksInJunction, crosswalksOffRoad, crosswalksSkewed, stopLines*: crossings on streets that bend or taper
//   right at a mouth, or sit between two junctions closer than a crossing is long.
// crosswalksMissing: a mapped crossing with no room between two junctions' mouths is left out, not painted inside one.
const CAPS: Record<City, Partial<Record<Count, number>>> = {
  amsterdam: { roadGaps: 1, kerbReturnBreaks: 41, kerbFacesAcrossCorner: 10, cycleLanesInJunction: 11,
    crosswalksOffRoad: 4, crosswalksSkewed: 4, crosswalksMissing: 65, stopLinesInJunction: 1 },
  berlin: { roadGaps: 4, kerbReturnBreaks: 16, cycleLanesInJunction: 20, crosswalksInJunction: 1,
    crosswalksOffRoad: 6, crosswalksSkewed: 8, crosswalksMissing: 41 },
  paris: { roadGaps: 15, kerbReturnBreaks: 48, kerbFacesAcrossCorner: 4, cycleLanesInJunction: 25,
    crosswalksInJunction: 2, crosswalksOffRoad: 11, crosswalksSkewed: 11, crosswalksMissing: 80, stopLinesOffRoad: 1 },
  florence: { roadGaps: 1, kerbReturnBreaks: 8, kerbFacesAcrossCorner: 1, cycleLanesInJunction: 1,
    crosswalksInJunction: 1, crosswalksOffRoad: 5, crosswalksSkewed: 1, crosswalksMissing: 81, stopLinesOffRoad: 1 },
  tokyo: { roadGaps: 7, kerbReturnBreaks: 163, kerbFacesAcrossCorner: 40, kerbReturnFaceGaps: 2,
    cycleLanesInJunction: 12, crosswalksInJunction: 3, crosswalksOffRoad: 16, crosswalksSkewed: 3,
    crosswalksMissing: 99, stopLinesInJunction: 1 },
  rome: {},
};

describe("real-city junctions", () => {
  for (const city of Object.keys(CAPS) as City[]) {
    it(`${city}: streets meet cleanly at every junction`, () => {
      const audit = auditCityJunctions(city);
      expect(audit.junctions).toBeGreaterThan(20);
      expect(audit.corners).toBeGreaterThan(50);
      for (const [count, value] of Object.entries(audit.counts) as [Count, number][])
        expect(value, `${city} ${count}, e.g. at ${JSON.stringify(audit.examples[count] ?? [])}`).toBeLessThanOrEqual(CAPS[city][count] ?? 0);
    }, 300_000);
  }
});
