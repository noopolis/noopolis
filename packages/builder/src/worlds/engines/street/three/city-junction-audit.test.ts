// Every junction of six real cities meets cleanly: the counts of city-junction-audit-test-support.ts. Each count is
// zero but where a cap below says why not; a cap is the count measured when it was set, so any rise fails.
import { describe, expect, it } from "vitest";
import { auditCityJunctions, type JunctionAudit } from "./city-junction-audit-test-support.ts";

type Count = keyof JunctionAudit["counts"];
type City = "amsterdam" | "berlin" | "paris" | "florence" | "tokyo" | "rome";

// roadGaps: a wide street leaving at a sharp angle beside a narrow one where another street runs straight through (its
//   square end near the middle would pave past the through street's far kerb), a pedestrian street's own ground left
//   bare between the middle and where its ribbon starts, and slivers where a street bends sharply right at a junction.
// kerbReturnBreaks: a third street's ground runs over part of a return's kerb band or sidewalk.
// kerbFacesAcrossCorner, kerbReturnFaceGaps: the returns of split-road islands overlap each other's tangents.
// cycleLanesInJunction: a cycle lane's offset line crosses a neighbouring junction's outline at a skewed mouth.
// crosswalksInJunction, crosswalksOffRoad, crosswalksSkewed, stopLines*: crossings on streets that bend or taper
//   right at a mouth, or sit between two junctions closer than a crossing is long.
// crosswalksMissing: a mapped crossing with no room between two junctions' mouths is left out, not painted inside one.
// kerbKinks: kerbs that turn more than 10 degrees from one face to the next: the outer kerb of a street bending at a
//   junction (only the inner corner gets a return), steep tapers at bridge heads and splits, and short mapped zigzags.
// tramKinks, tramSwitchKinks: track fans where several switches and crossings stand within a few metres, too close
//   for each branch's curve, and tracks meeting a bridge's, which stay as mapped.
// parapetsInDecks, bridgeRimsOpen, linesOnTracks: one to three single spots a city (from thousands), not yet traced.
const CAPS: Record<City, Partial<Record<Count, number>>> = {
  amsterdam: { kerbReturnBreaks: 40, kerbFacesAcrossCorner: 10, cycleLanesInJunction: 9, crosswalksInJunction: 2,
    crosswalksOffRoad: 3, crosswalksSkewed: 5, crosswalksMissing: 67, stopLinesInJunction: 2, kerbKinks: 75,
    tramKinks: 62, tramSwitchKinks: 32, parapetsInDecks: 3, bridgeRimsOpen: 1, linesOnTracks: 1 },
  berlin: { roadGaps: 4, kerbReturnBreaks: 18, cycleLanesInJunction: 14, crosswalksInJunction: 1,
    crosswalksOffRoad: 5, crosswalksSkewed: 9, crosswalksMissing: 43, kerbKinks: 147, tramKinks: 13,
    tramSwitchKinks: 12, linesOnTracks: 1 },
  paris: { roadGaps: 17, kerbReturnBreaks: 45, kerbFacesAcrossCorner: 4, cycleLanesInJunction: 14,
    crosswalksInJunction: 1, crosswalksOffRoad: 11, crosswalksSkewed: 12, crosswalksMissing: 83, stopLinesOffRoad: 2,
    kerbKinks: 165, bridgeRimsOpen: 1 },
  florence: { roadGaps: 5, kerbReturnBreaks: 7, kerbFacesAcrossCorner: 1, cycleLanesInJunction: 1,
    crosswalksOffRoad: 5, crosswalksSkewed: 2, crosswalksMissing: 77, stopLinesOffRoad: 1, kerbKinks: 51,
    tramSwitchKinks: 2 },
  tokyo: { roadGaps: 4, kerbReturnBreaks: 171, kerbFacesAcrossCorner: 40, kerbReturnFaceGaps: 2,
    cycleLanesInJunction: 8, crosswalksInJunction: 3, crosswalksOffRoad: 10, crosswalksSkewed: 5,
    crosswalksMissing: 88, stopLinesInJunction: 1, kerbKinks: 54, parapetsInDecks: 2, bridgeRimsOpen: 1 },
  rome: { kerbKinks: 9 },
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
