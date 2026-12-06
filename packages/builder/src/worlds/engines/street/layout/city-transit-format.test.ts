import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { lineIndex } from "./city-map-plane.ts";
import { cityTransit } from "./city-transit-data.ts";
import { CITY_TRANSIT_VERSION, CITY_UNIT } from "./city-transit-format.ts";
import { cityMapFiles } from "#city-maps";

describe("baked city transit networks", () => {
  for (const [id, expectedRefs] of [
    ["berlin", ["S3", "S5", "S7", "S1", "S2", "U2", "U5", "U6", "U8", "M1", "M4", "M5", "M10", "100", "200", "147", "245"]],
    ["amsterdam", ["2", "4", "5", "12", "14", "17", "19", "52", "53", "54", "18", "22", "42"]],
    ["florence", ["T1", "T2", "C1", "C2", "C3", "C4", "6", "11", "14", "23"]],
  ] as const) {
    it(`${id} decodes its baked OSM transit lines cleanly`, () => {
      const raw = cityMapFiles(id)?.transit;
      assert.ok(raw, `${id} has transit.json`);
      expect(raw.version).toBe(CITY_TRANSIT_VERSION);
      expect(raw.unit).toBe(CITY_UNIT);
      expect(raw.attribution).toMatch(/OpenStreetMap/);

      const transit = cityTransit(id);
      assert.ok(transit);
      const refs = new Set(transit.lines.map((line) => line.ref));
      for (const ref of expectedRefs) expect(refs.has(ref), `${id} missing ${ref}`).toBe(true);

      const map = cityMap(id);
      const railIdx = lineIndex(map.rails.filter((r) => r.kind === "rail").map((r) => r.points));
      const tramIdx = lineIndex(map.rails.filter((r) => r.kind === "tram").map((r) => r.points));
      for (const line of transit.lines) {
        expect(line.stops.length, `${id}/${line.id} stops`).toBeGreaterThanOrEqual(2);
        expect(line.points.length, `${id}/${line.id} path`).toBeGreaterThanOrEqual(2);
        expect(line.headway.peak).toBeGreaterThan(0);
        expect(line.headway.offPeak).toBeGreaterThan(0);
        expect(line.capacity).toBeGreaterThan(0);
        expect(line.colour).toMatch(/^#[0-9A-F]{6}$/);
        if (!line.underground && (line.mode === "train" || line.mode === "tram")) {
          const idx = line.mode === "train" ? railIdx : tramIdx;
          const off = line.points.slice(1).filter((p, i) => {
            const a = line.points[i]!;
            return !idx.near([(a[0] + p[0]) / 2, (a[1] + p[1]) / 2], 3);
          }).length;
          expect(off, `${id}/${line.id} off mapped tracks`).toBe(0);
        }
      }
    });
  }

  it("unconverted cities have no transit.json yet", () => {
    expect(cityTransit("paris")).toBeUndefined();
    expect(cityTransit("tokyo")).toBeUndefined();
  });
});
