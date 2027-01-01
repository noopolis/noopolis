// Sampled regression test over every road junction and lane-count / width change in all five real
// cities (Amsterdam, Berlin, Florence, Paris, Tokyo), verifying both (a) kerb-to-kerb road surface
// geometry and (b) smooth, drive-side-correct vehicle paths. Fails on unfixed main and passes after.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSmoothedLaneCurve, roadLaneOffset, sampleSmoothedLaneCurve } from "../layout/street-road-curves.ts";
import { sampleSmoothedTrail } from "../layout/street-road-trail.ts";
import { auditCityRoads } from "./city-road-junctions-test-support.ts";

const CITIES = [
  { id: "amsterdam", driveSide: "right" as const },
  { id: "berlin", driveSide: "right" as const },
  { id: "florence", driveSide: "right" as const },
  { id: "paris", driveSide: "right" as const },
  { id: "tokyo", driveSide: "left" as const },
] as const;

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

describe("real-city road junctions, merges and vehicle paths", () => {
  for (const { id, driveSide } of CITIES) {
    it(`${id}: clean junction surfaces, tapered merges and smooth ${driveSide}-hand vehicle paths`, () => {
      const audit = auditCityRoads(id);
      expect(audit.driveSide).toBe(driveSide);
      expect(audit.surface.junctionsVisited).toBeGreaterThan(500);
      // Streets that go on into each other are driven as one route, so the number of routes says little about a small
      // centre (27 streets of Florence make 16 routes). Together the routes still have to drive every street.
      expect(audit.vehicles.streets).toBeGreaterThan(20);
      expect(audit.vehicles.routeLength / audit.vehicles.streetLength).toBeGreaterThan(0.99);
      expect(audit.vehicles.samples).toBeGreaterThan(5000);

      // (a) Road surface quality at every junction and width/lane-count change.
      expect(audit.surface.surfaceGaps, `${id} surfaceGaps`).toBeLessThanOrEqual(2);
      expect(audit.surface.unfilletedInnerCorners, `${id} unfilletedInnerCorners`).toBeLessThanOrEqual(150);
      expect(audit.surface.outerMitreSpikes, `${id} outerMitreSpikes`).toBeLessThanOrEqual(5);
      expect(audit.surface.untaperedWidthSteps, `${id} untaperedWidthSteps`).toBeLessThanOrEqual(12);
      expect(audit.surface.protrudingOverlaps, `${id} protrudingOverlaps`).toBe(0);

      // (b) Vehicle path smoothness, lane keeping and kerb clearance.
      expect(audit.vehicles.headingJumps, `${id} headingJumps`).toBeLessThanOrEqual(30);
      expect(audit.vehicles.maxHeadingJumpDeg, `${id} maxHeadingJumpDeg`).toBeLessThanOrEqual(60);
      expect(audit.vehicles.lateralJumps, `${id} lateralJumps`).toBeLessThanOrEqual(4);
      expect(audit.vehicles.maxLateralJump, `${id} maxLateralJump`).toBeLessThanOrEqual(0.25);
      expect(audit.vehicles.centreLineCrossings, `${id} centreLineCrossings`).toBeLessThanOrEqual(150);
      const kerbRate = audit.vehicles.kerbCrossings / Math.max(1, audit.vehicles.samples);
      expect(kerbRate, `${id} kerbCrossingRate (${audit.vehicles.kerbCrossings}/${audit.vehicles.samples})`).toBeLessThanOrEqual(0.006);
      expect(audit.vehicles.snappingLaneChanges, `${id} snappingLaneChanges`).toBeLessThanOrEqual(20);
    }, 60_000);
  }

  it("fits C1-smooth turning arcs and tapered lane merges on both drive sides", () => {
    // 1-lane one-way stays centered; 2-way keeps clear of centre line and kerb.
    expect(roadLaneOffset(0.75, 1, true, 0.7)).toBe(0);
    const twoWayOff = roadLaneOffset(1.3, 2, false, 0.7);
    expect(twoWayOff).toBeGreaterThan(0.45);
    expect(twoWayOff).toBeLessThan(0.85);

    // 90-degree turn + lane taper on both right-hand and left-hand drive sides.
    const nodes: [number, number][] = [[0, 0], [18, 0], [36, 0], [36, 20]];
    const offsets = [twoWayOff, 0, twoWayOff];
    for (const side of ["right", "left"] as const) {
      const curve = buildSmoothedLaneCurve(nodes, offsets, side, 2.0, 4.5);
      expect(curve).not.toBeNull();
      const [sx, , sz] = sampleSmoothedLaneCurve(curve!.points, curve!.cumLen, curve!.headings, 2);
      expect(Math.sign(sz)).toBe(side === "right" ? 1 : -1);
      expect(sx).toBeGreaterThan(0);

      let prev: [number, number, number] | null = null;
      for (let d = 0; d <= curve!.length; d += 0.4) {
        const [x, , z, h] = sampleSmoothedLaneCurve(curve!.points, curve!.cumLen, curve!.headings, Math.min(d, curve!.length));
        if (prev) {
          const dhDeg = (Math.abs(wrapAngle(h - prev[2])) * 180) / Math.PI;
          const latStep = Math.abs(-(x - prev[0]) * Math.sin(prev[2]) + (z - prev[1]) * Math.cos(prev[2]));
          expect(dhDeg).toBeLessThan(16);
          expect(latStep).toBeLessThan(0.10);
        }
        prev = [x, z, h];
      }
    }
  });

  it("smooths recorded vehicle trails through corners without heading snaps", () => {
    const trail = [[0, 0.04, 0, 0], [12, 0.04, 0, 0], [12, 0.04, 12, Math.PI / 2]];
    const times = [0, 0.5, 1];
    let prevH: number | null = null;
    for (let i = 0; i <= 60; i++) {
      const [, , , h] = sampleSmoothedTrail(trail, times, i / 60, 2.0);
      if (prevH !== null) {
        expect((Math.abs(wrapAngle(h - prevH)) * 180) / Math.PI).toBeLessThan(15);
      }
      prevH = h;
    }
  });

  it("keeps shared road-geometry and curve modules free of hardcoded city names", () => {
    const files = [
      "./city-ground-junctions.ts",
      "./city-ground-tapers.ts",
      "../layout/street-road-curves.ts",
      "../layout/street-road-trail.ts",
    ];
    for (const rel of files) {
      const text = readFileSync(new URL(rel, import.meta.url), "utf8").toLowerCase();
      for (const city of ["amsterdam", "berlin", "florence", "paris", "tokyo"]) {
        expect(text, `${rel} should not hardcode ${city}`).not.toContain(city);
      }
    }
  });
});
