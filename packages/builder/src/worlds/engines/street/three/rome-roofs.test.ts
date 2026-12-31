import { afterEach, describe, expect, it } from "vitest";
import { citySolids, inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { asMesh, CLAY_RED, CLOTH_SLACK, FINISH_OFFSET, readRoofInk, ROME_CLOTH_HUES, ROME_KERB_HUES, ROME_TIMBER_HUES, RoofCover } from "../../../shared/three/index.ts";
import { setRenderLook } from "../../../core/index.ts";
import { cityPalette } from "./city-palettes.ts";
import { cityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { drawAwningCloth, SPREAD } from "../layout/colosseum-awning.ts";
import { colosseumSite } from "../layout/colosseum-plan.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "../layout/skin-rome-landmarks.ts";
import { SHUTTER, TIMBER } from "./ancient-props.ts";
import { heightAt, shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, rgb, type Point3 } from "./city-backdrop-sink.ts";
import { detailedRome, drawRomanRoof, keepsTerrace, laySlopes, MOST_RISE, romanRoof } from "./rome-roofs.ts";
import { LINEN } from "./rome-street-dressing.ts";

const area = (r: readonly Point2[]): number => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * p[1], 0)) / 2;
const middle = (t: readonly Point3[]): Point3 => [0, 1, 2].map((k) => t.reduce((s, p) => s + p[k]!, 0) / t.length) as unknown as Point3;

describe("the roofs of Rome in the Detailed look", () => {
  afterEach(() => setRenderLook("current"));
  const map = cityMap("rome"), city = (b: MapBuilding) => shellOf(b, b, "rome");
  const flat = map.buildings.filter((b) => !b.outline && !b.hidden && !b.roofModel && ["house", "shop", "works"].includes(b.use ?? "") && (b.rings[0]?.length ?? 0) >= 3)
    .map(city).filter((s) => !s.gable && !s.platform && !s.spire && !s.dome);

  it("covers nearly every flat house with tiles that stand in no neighbour and hide no view into a court", () => {
    expect(flat.length).toBeGreaterThan(5000);
    const wrong: string[] = [];
    let terraces = 0;
    for (const shell of flat) {
      const made = romanRoof(shell), { index, rings } = shell.building;
      if (keepsTerrace(shell.seed)) terraces++;
      if (!made) continue;
      let covered = 0;
      for (const slope of made.slopes) {
        covered += area(slope.map(([x, , z]) => [x, z]));
        for (const [x, y, z] of [...slope, middle(slope)]) {
          if (y < shell.top - 1e-6 || y > shell.top + MOST_RISE + 1e-6) wrong.push(`${index} at height ${y - shell.top}`);
          // A point on the wall belongs to both houses, so look a little inside.
          const c = shell.building.centre, p: Point2 = [x + (c[0] - x) * .02, z + (c[1] - z) * .02];
          for (const b of map.buildingsNear(...p)) {
            if (b.index === index || b.outline || b.hidden || !inFootprint(p, b.rings)) continue;
            if (heightAt(city(b), ...p) > shell.top) wrong.push(`${index} in ${b.index}`);
          }
        }
      }
      // Exactly the walls and wings are roofed: the court stays open to the sky.
      const own = area(rings[0]!) - (rings[1] ? area(rings[1]) : 0);
      if (Math.abs(covered - own) > own * .02) wrong.push(`${index} covers ${covered} of ${own}`);
    }
    expect(wrong).toEqual([]);
    expect(terraces / flat.length).toBeGreaterThan(.08);
    expect(terraces / flat.length).toBeLessThan(.12);
    expect(flat.filter((s) => romanRoof(s)).length / flat.length).toBeGreaterThan(.85);
  }, 60_000);

  it("lays the rows of tiles down each slope and leaves walls, flats, awnings and other tags alone", () => {
    const court = flat.find((s) => s.building.rings.length === 2 && romanRoof(s))!, sink = new BackdropSink(1 << 10, "rome");
    expect(drawRomanRoof(sink, court)).toBe(true);
    const plain = sink.result(), laid = laySlopes(plain.slice());
    let rows = 0;
    for (let i = 0; i < laid.length; i += 18) {
      const [, lay] = readRoofInk([laid[i + 3]!, laid[i + 4]!, laid[i + 5]!]);
      if (lay?.cover !== RoofCover.tegula) continue;
      rows++;
      // Along the lay the plane climbs as fast as it says.
      const [ax, ay, az, bx, by, bz] = [6, 7, 8, 12, 13, 14].map((k) => laid[i + k]! - laid[i + k % 6]!) as [number, number, number, number, number, number];
      expect(Math.abs(ax * lay.gx + az * lay.gz - ay) / Math.hypot(ax, az)).toBeLessThan(.03);
      expect(Math.abs(bx * lay.gx + bz * lay.gz - by) / Math.hypot(bx, bz)).toBeLessThan(.03);
    }
    expect(rows).toBeGreaterThanOrEqual(16);
    const clay = [.75, .42, .3], tri = (y: number, ink: number[]): number[] => [0, 0, 0, ...ink, 1, 0, 0, ...ink, 0, y, 1, ...ink];
    for (const kept of [tri(0, clay), tri(5, clay), tri(.4, [.6, .58, .5]), tri(.4, [2 * FINISH_OFFSET + 2.7, .4, .3]), tri(.4, [-.7, .4, .3])])
      expect([...laySlopes(new Float32Array(kept))]).toEqual([...new Float32Array(kept)]);
    expect([...laySlopes(new Float32Array(tri(.4, clay)))]).not.toEqual([...new Float32Array(tri(.4, clay))]);
  });

  it("knows the kerbs by the hues their palette gives them", () => {
    const { kerb, kerbFace } = cityPalette("rome").detail;
    for (const [i, [r, g, b]] of [kerb, kerbFace].entries()) {
      expect(r / g).toBeCloseTo(ROME_KERB_HUES[i]![0], 4);
      expect(b / g).toBeCloseTo(ROME_KERB_HUES[i]![1], 4);
    }
  });

  it("knows the wood of balconies and hoods by its hue", () => {
    for (const [i, [r, g, b]] of [TIMBER, SHUTTER].entries()) {
      expect(r / g).toBeCloseTo(ROME_TIMBER_HUES[i]![0], 4);
      expect(b / g).toBeCloseTo(ROME_TIMBER_HUES[i]![1], 4);
    }
  });

  it("takes no dyed linen for clay", () => {
    const sail = citySolids(), cloth: number[][] = LINEN.map((c) => [...c]);
    drawAwningCloth(sail, colosseumSite(map, map.buildings.find((b) => b.name === "Amphitheatrum Flavium")!), SPREAD);
    const { vertices } = asMesh(sail);
    for (let i = 0; i < vertices.length; i += 6) cloth.push([...vertices.slice(i + 3, i + 6)]);
    const red = cloth.filter(([r, g]) => r! > g! * CLAY_RED);
    const known = ([r, g, b]: number[]): boolean => ROME_CLOTH_HUES.some(([x, z]) => Math.abs(r! / g! - x) < CLOTH_SLACK && Math.abs(b! / g! - z) < CLOTH_SLACK);
    expect(red.length).toBeGreaterThan(100);
    expect(red.filter((c) => !known(c))).toEqual([]);
    for (const look of [ROME_TRAVERTINE_LOOK, ROME_MARBLE_LOOK, ROME_BRICK_LOOK, ROME_TUFF_LOOK]) expect(known([...rgb(look.roof)])).toBe(false);
  });

  it("lays tiles on clay alone, not on gilded roofs, sand or timber", () => {
    const clay = ([r, g]: readonly number[]): boolean => r! > g! * CLAY_RED;
    for (const look of [ROME_TRAVERTINE_LOOK, ROME_MARBLE_LOOK, ROME_BRICK_LOOK, ROME_TUFF_LOOK])
      expect([look.roof, look.roofRib, look.gold, look.sand, look.timber].map((hex) => clay(rgb(hex)))).toEqual([true, true, false, false, false]);
    expect([ROME_STONES.giltBronze, ROME_STONES.gialloAntico, ROME_STONES.pinkGranite].map((hex) => clay(rgb(hex)))).toEqual([false, false, false]);
    for (const b of map.buildings.slice(0, 400)) for (const pitched of [true, false]) expect(clay(cityPalette("rome").roofColor(b, 7, pitched))).toBe(true);
  });

  it("belongs to Rome in the Detailed look alone", () => {
    for (const look of ["current", "pixel", "detailed"] as const) {
      setRenderLook(look);
      expect([detailedRome("rome"), detailedRome("pompeii"), detailedRome(undefined)]).toEqual([look === "detailed", false, false]);
    }
  });
});
