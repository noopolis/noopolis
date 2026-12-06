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
    ["paris", ["1", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "A", "B", "C", "38", "42", "63", "69", "72", "96"]],
    ["tokyo", ["JY", "JK", "JC", "JB", "JO", "G", "M", "H", "T", "C", "Y", "Z", "A", "I", "S"]],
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
        if (id === "tokyo" && line.mode === "subway") {
          for (const stop of line.stops) {
            expect(stop.entrance, `tokyo/${line.id}/${stop.id} has street entrance`).toBeDefined();
          }
        }
      }
    });
  }

  it("Paris Metro, RER and bus lines satisfy per-line stop count, path sanity, viaduct layer and entrance checks", () => {
    const transit = cityTransit("paris");
    assert.ok(transit);
    const byId = new Map(transit.lines.map((line) => [line.id, line]));
    const minStops: Record<string, number> = {
      m1: 14, m3: 4, m4: 9, m5: 6, m6: 7, m7: 8, m8: 5, m9: 5, m10: 8, m11: 4, m12: 5, m13: 5, m14: 4,
      "rer-a": 2, "rer-b": 3, "rer-c": 6,
      "bus-38": 7, "bus-42": 14, "bus-63": 25, "bus-69": 25, "bus-72": 20, "bus-96": 14,
    };
    for (const [lineId, min] of Object.entries(minStops)) {
      const line = byId.get(lineId);
      assert.ok(line, `missing Paris line ${lineId}`);
      expect(line.stops.length, `${lineId} stop count`).toBeGreaterThanOrEqual(min);
      // Consecutive stop spacing stays geographically sane (no cross-city extent teleports).
      const maxGapM = line.mode === "train" ? 4500 : line.id === "m14" ? 3000 : 1200;
      for (let i = 1; i < line.stops.length; i++) {
        const a = line.stops[i - 1]!.at, b = line.stops[i]!.at;
        const distM = Math.hypot(b[0] - a[0], b[1] - a[1]) * CITY_UNIT;
        expect(distM, `${lineId} gap ${line.stops[i - 1]!.name} -> ${line.stops[i]!.name}`).toBeLessThanOrEqual(maxGapM);
      }
      // Traced path stays connected with no wild jump between adjacent vertices.
      for (let i = 1; i < line.points.length; i++) {
        const a = line.points[i - 1]!, b = line.points[i]!;
        expect(Math.hypot(b[0] - a[0], b[1] - a[1]) * CITY_UNIT, `${lineId} vertex jump`).toBeLessThanOrEqual(4500);
      }
    }
    // Metro 6 uses OSM bridge/layer tags: elevated Bir-Hakeim viaduct (+2) and underground Etoile-Passy tunnel (-1).
    const m6 = byId.get("m6");
    assert.ok(m6, "Metro 6 is present");
    assert.ok(m6.layers && m6.layers.length === m6.points.length, "Metro 6 has per-vertex OSM layer tags");
    expect(m6.layers.some((l) => l > 0), "Metro 6 has elevated viaduct section near Bir-Hakeim").toBe(true);
    expect(m6.layers.some((l) => l < 0), "Metro 6 has underground tunnel section north of Passy").toBe(true);
    expect(m6.stops.some((s) => /bir-hakeim/i.test(s.name)), "Metro 6 serves Bir-Hakeim").toBe(true);
    // Real OSM Metro and RER station entrances are baked.
    expect(transit.entrances?.length ?? 0, "Paris has real OSM Metro/RER entrances").toBeGreaterThanOrEqual(50);
    expect(transit.entrances?.some((e) => /châtelet - les halles/i.test(e.name) && e.mode === "train")).toBe(true);
  });

  it("unknown cities have no transit.json", () => {
    expect(cityTransit("unknown")).toBeUndefined();
  });
});
