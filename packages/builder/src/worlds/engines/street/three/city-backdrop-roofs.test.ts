import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { cityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { cityById } from "../layout/city-registry.ts";
import { typologyOf } from "../layout/city-map-homes.ts";
import { drawBuildings, shellOf } from "./city-backdrop-buildings.ts";
import { resolveDataDrivenRoof } from "./city-backdrop-roofs.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";

const rect = (x0: number, z0: number, x1: number, z1: number): [number, number][] =>
  [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

function sampleBuilding(overrides: Partial<MapBuilding>): MapBuilding {
  const rings = overrides.rings ?? [rect(0, 0, 8, 5)];
  return {
    index: 1,
    rings,
    use: "house",
    roof: "unknown",
    top: 8,
    base: 0,
    year: 0,
    centre: [4, 2.5],
    box: [0, 8, 0, 5],
    ...overrides,
  };
}

describe("data-driven city roofs", () => {
  it("bypasses cities without roofs config so Amsterdam, Florence, Paris and Tokyo stay untouched", () => {
    const b = sampleBuilding({ year: 1895 });
    for (const city of ["amsterdam", "florence", "paris", "tokyo"]) {
      expect(resolveDataDrivenRoof(city, b, b, 0.3, 8.3, 40, 17)).toBeUndefined();
    }
  });

  it("classifies Berlin buildings by OSM roof tag first, then era, typology and use", () => {
    const altbau = sampleBuilding({ year: 1895, roof: "unknown", use: "house" });
    const altbauRoof = resolveDataDrivenRoof("berlin", altbau, altbau, 0.3, 8.3, 40, 17);
    assert.ok(altbauRoof);
    expect(altbauRoof.kind).toBe("platform");
    expect(altbauRoof.platform?.dormers).toBe(true);

    const flatTaggedAltbau = sampleBuilding({ year: 1895, roof: "flat", use: "house" });
    expect(resolveDataDrivenRoof("berlin", flatTaggedAltbau, flatTaggedAltbau, 0.3, 8.3, 40, 17)?.kind).toBe("flat");

    const plattenbau = sampleBuilding({ year: 1974, roof: "unknown", use: "house" });
    expect(resolveDataDrivenRoof("berlin", plattenbau, plattenbau, 0.3, 9.3, 80, 17)?.kind).toBe("flat");

    const postwar = sampleBuilding({ year: 1998, roof: "unknown", use: "house" });
    expect(resolveDataDrivenRoof("berlin", postwar, postwar, 0.3, 8.3, 60, 17)?.kind).toBe("flat");

    const church = sampleBuilding({ year: 0, roof: "unknown", use: "church" });
    expect(resolveDataDrivenRoof("berlin", church, church, 0.3, 10.3, 90, 17)?.kind).toBe("gable");

    const osmGabled = sampleBuilding({ year: 1980, roof: "gabled", use: "civic" });
    expect(resolveDataDrivenRoof("berlin", osmGabled, osmGabled, 0.3, 8.3, 60, 17)?.kind).toBe("gable");

    const osmDome = sampleBuilding({ year: 0, roof: "dome", use: "civic" });
    expect(resolveDataDrivenRoof("berlin", osmDome, osmDome, 0.3, 12.3, 60, 17)?.kind).toBe("spire");
  });

  it("gives Berlin Spandauer Vorstadt Gruenderzeit Altbau blocks Berliner Dach shells with finite geometry", () => {
    const map = cityMap("berlin");
    const berlin = cityById("berlin");
    const altbauBlocks = map.buildings.filter(
      (b) => !b.outline && !b.hidden && b.use === "house"
        && typologyOf(berlin, b)?.id === "gruenderzeit-altbau" && b.top > 2,
    );
    expect(altbauBlocks.length).toBeGreaterThan(1000);
    // The survey knows most roofs; the Berliner Dach stands on the ones it calls mansard and on those it has not seen.
    const sample = altbauBlocks.filter((b) => b.roof === "mansard" || b.roof === "unknown").slice(0, 60);
    const platforms = sample.filter((b) => !!shellOf(b, b, "berlin").platform);
    expect(platforms.length).toBe(sample.length);

    const sink = new BackdropSink(1 << 14), facades = new FacadeSink(1 << 14);
    drawBuildings(sink, { facades, red: new Map() }, sample, sample, (b) => b, {}, map);
    const flats = sink.result();
    expect(flats.length).toBeGreaterThan(sample.length * 60);
    for (let i = 0; i < flats.length; i++) assert.ok(Number.isFinite(flats[i]), "finite roof vertex");
  });

  it("handles adjacent Altbau rowhouses and courtyard blocks cleanly", () => {
    const left = sampleBuilding({ index: 10, year: 1890, rings: [rect(0, 0, 8, 6)], centre: [4, 3], box: [0, 8, 0, 6] });
    const right = sampleBuilding({ index: 11, year: 1890, rings: [rect(8, 0, 16, 6)], centre: [12, 3], box: [8, 16, 0, 6] });
    const courtyard = sampleBuilding({
      index: 12, year: 1890,
      rings: [rect(20, 0, 36, 14), rect(24, 4, 32, 10).reverse()],
      centre: [28, 7], box: [20, 36, 0, 14],
    });
    const sink = new BackdropSink(1 << 12), facades = new FacadeSink(1 << 12);
    const map = cityMap("berlin");
    drawBuildings(sink, { facades, red: new Map() }, [left, right, courtyard], [left, right, courtyard], (b) => b, {}, map);
    const flats = sink.result();
    expect(flats.length).toBeGreaterThan(300);
    for (let i = 0; i < flats.length; i++) assert.ok(Number.isFinite(flats[i]), "finite vertex");
  });
});
