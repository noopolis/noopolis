import { afterEach, describe, expect, it, vi } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles } from "../layout/city-street-tiles.ts";
import { STREET_ASSET_KINDS } from "../layout/city-map-street.ts";
import type { CitySurveyTile } from "../layout/city-map-survey.ts";
import * as resort from "./doral-parts.ts";
import { layPart, type LampField, type LightMap } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { unmappedLamps } from "./city-street-light.ts";
import { LAMP_HEAD, RED_WINDOW, bakeLight } from "./city-backdrop-light.ts";

const survey = vi.hoisted(() => ({ tiles: [] as [string, unknown][] }));
vi.mock("./city-survey.ts", async (original) => ({ ...await original<object>(), surveyedTiles: () => survey.tiles as [string, CitySurveyTile][] }));

vi.mock("./doral-parts.ts", async (original) => { const parts = await original<typeof resort>(); return { ...parts, doralDrawing: vi.fn(parts.doralDrawing) }; });

const real = cityMap("amsterdam");
// A house whose outline runs counter-clockwise, its front edge (0) facing -z.
const house: MapBuilding = {
  index: 0, rings: [[[0, 0], [4, 0], [4, 4], [0, 4]]], use: "house", roof: "flat", top: 4, base: 0, year: 1700, centre: [2, 2], box: [0, 4, 0, 4],
};
const map: CityMap = {
  ...real, bounds: [-20, 20, -20, 20], buildings: [house], furniture: [{ kind: "lamp", at: [-10, -10] }, { kind: "bench", at: [10, 10] }],
};

// The texel the shader reads at a point, as the texture's frame places it: lamp light, red light, lamp heads, red windows.
function texel({ data, width, height, frame: [left, near, w, d] }: LightMap, x: number, z: number): [number, number, number, number] {
  const i = Math.min(width - 1, Math.floor((x - left) / w * width)), j = Math.min(height - 1, Math.floor((z - near) / d * height));
  const at = (j * width + i) * 4;
  return [data[at]!, data[at + 1]!, data[at + 2]!, data[at + 3]!];
}
// The light thrown on the ground there.
function sample(light: LightMap, x: number, z: number): [number, number] {
  const [lamp, red] = texel(light, x, z);
  return [lamp, red];
}
// The lights standing there, which the water mirrors.
function sources(light: LightMap, x: number, z: number): [number, number] {
  const [, , lamp, red] = texel(light, x, z);
  return [lamp, red];
}

describe("the baked night light", () => {
  it("keeps the texel of the city's core box when a late district deepens the bounds", () => {
    // 1,950 units is more than the texture side allows at the base texel, so the bounds alone would coarsen it.
    const coarse: CityMap = { ...map, bounds: [-20, 20, -20, 1930] };
    const deep: CityMap = { ...coarse, core: [-20, 20, -20, 20] };
    const texelOf = ({ width, frame }: LightMap): number => frame[2] / width;
    expect(texelOf(bakeLight(deep, new Map()))).toBeCloseTo(0.7, 2);
    expect(texelOf(bakeLight(coarse, new Map()))).toBeGreaterThan(0.7);
  });
  it("Buenos Aires keeps LED pools separate from sodium lamps", () => {
    const lamps: CityMap["furniture"] = Array.from({ length: 16 }, (_, index) =>
      ({ kind: "lamp", at: [index % 4 * 9 - 14, Math.floor(index / 4) * 9 - 14] }));
    const pools = bakeLight({ ...map, city: "buenos-aires", furniture: lamps }, new Map());
    const seen = lamps.map(item => sample(pools, ...item.at));
    expect(seen.some(([warm, cold]) => warm > 100 && !cold)).toBe(true);
    expect(seen.some(([warm, cold]) => !warm && cold > 100)).toBe(true);
    expect(pools.accent?.[2]).toBe(1);
  });

  const light = bakeLight(map, new Map([[0, new Set([0])]]));

  it("pools each lamp's light round its foot, brightest under it, and leaves the rest of the map dark", () => {
    const [under] = sample(light, -10, -10), [near] = sample(light, -8, -10), [far] = sample(light, -10, -4);
    expect(under).toBeGreaterThan(120);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(under);
    expect(far).toBe(0);
    // A bench gives no light.
    expect(sample(light, 10, 10)).toEqual([0, 0]);
  });

  it("spills red onto the street before a red-light window and not behind the house", () => {
    expect(sample(light, 2, -0.5)[1]).toBeGreaterThan(40);
    expect(sample(light, 2, 5)[1]).toBe(0);
    expect(sample(light, 2, -0.5)[0]).toBe(0);
  });

  it("marks each lamp head and red window as a point of its own, for the water to mirror", () => {
    // The lamp's head stands over its foot, its light a pool far wider than the head.
    expect(sources(light, -10, -10)[0]).toBeGreaterThan(150);
    expect(sources(light, -8, -10)[0]).toBe(0);
    expect(sample(light, -8, -10)[0]).toBeGreaterThan(0);
    // The red windows stand in the lit front, not out in the street their light spills over.
    expect(sources(light, 2, 0)[1]).toBeGreaterThan(60);
    expect(sources(light, 2, -2)[1]).toBe(0);
    expect(sources(light, 2, 5)).toEqual([0, 0]);
    expect(sources(light, 10, 10)).toEqual([0, 0]);
    expect(light.sources).toEqual([LAMP_HEAD, RED_WINDOW]);
  });
});

describe("the lit windows the canals mirror", () => {
  // A canal from x -10 to 10 between z -10 and -2, the house standing behind its north quay and nothing behind its south.
  const canal: CityMap = {
    ...map, furniture: [], water: [[[[-10, -10], [10, -10], [10, -2], [-10, -2]]]],
    buildingsNear: (x, z, reach = 0) => x + reach >= 0 && x - reach <= 4 && z + reach >= 0 && z - reach <= 4 ? [house] : [],
  };
  const along = (light: LightMap, z: number): number[] => Array.from({ length: 41 }, (_, i) => sources(light, -9.5 + i * 0.475, z)[0]);

  it("stand some of them lit along a quay with a house behind it, as lights the water mirrors", () => {
    const north = along(bakeLight(canal, new Map()), -2);
    expect(north.filter((v) => v > 60).length).toBeGreaterThan(4);
    // Not every window is lit.
    expect(north.filter((v) => v === 0).length).toBeGreaterThan(4);
  });

  it("leave a quay with no house behind it dark, and a city whose water is not below its streets", () => {
    expect(along(bakeLight(canal, new Map()), -10).every((v) => v === 0)).toBe(true);
    const hilly = { ...canal, hasTerrain: true };
    expect(along(bakeLight(hilly, new Map()), -2).every((v) => v === 0)).toBe(true);
  });
});

describe("the lamps of the street tiles", () => {
  afterEach(() => { resetStreetTiles(); pinLook(null); survey.tiles = []; });
  const run = (steps: Generator<void, LampField>): LampField => {
    for (;;) { const step = steps.next(); if (step.done) return step.value; }
  };
  const lightAt = ({ frame: [l, n, w, d], data, width, height }: LampField, x: number, z: number): number =>
    data[(Math.floor((z - n) / d * height) * width + Math.floor((x - l) / w * width)) * 4 + 2]!;

  it("are assumed along the streets of a city whose map knows few, and nowhere near one it knows", () => {
    const tokyo = cityMap("tokyo"), streets = tokyo.ways.filter(({ kind }) => kind === "main").slice(0, 40), few: CityMap = Object.assign(Object.create(tokyo), { ways: streets, rails: [] });
    const all = (known: Point2[]): Point2[] => { const steps = unmappedLamps(few, known); for (;;) { const step = steps.next(); if (step.done) return step.value; } };
    const free = all([]), known = free[0]!;
    expect(free.length).toBeGreaterThan(10);
    const left = all([known]);
    expect(left.length).toBeLessThan(free.length);
    for (const [x, z] of left) expect(Math.hypot(x - known[0], z - known[1])).toBeGreaterThan(12);
    const steps = unmappedLamps(map, []);
    expect(steps.next()).toEqual({ done: true, value: [] });
  });

  it("include the resort's own in Doral once its drawing is in", () => {
    const doral: CityMap = Object.assign(Object.create(cityMap("doral")), { bounds: [-20, 20, -20, 20], buildings: [], buildingsNear: () => [], furniture: [], ways: [] });
    const near = (): number => lightAt(run(bakeLight(doral, new Map()).lamps!.all()), 5, 5);
    const drawing = vi.mocked(resort.doralDrawing);
    drawing.mockReturnValue(undefined);
    expect(near()).toBe(0);
    drawing.mockReturnValue({ nightGlows: (glow: (x: number, z: number, reach: number, peak: number) => void) => glow(5, 6, 3, 90) } as never);
    expect(near()).toBeGreaterThan(60);
    drawing.mockRestore();
  });

  it("stay out of a station hall up to the feet of its vault, wherever its outline crosses the grid", () => {
    // A hall that stands askew, so that its edges cross the grid at every place.
    const turn = ([x, z]: Point2): Point2 => [x * .86 - z * .51, x * .51 + z * .86], ring = ([[-12, -5], [12, -5], [12, 5], [-12, 5]] as Point2[]).map(turn);
    const hall: MapBuilding = { ...house, shed: true, rings: [ring], centre: [0, 0], box: [-13, 13, -11, 11] };
    const steps = bakeLight({ ...map, buildings: [hall], furniture: [] }, new Map()).lamps!.all();
    let step = steps.next();
    while (!step.done) step = steps.next();
    const { data, width, height, frame: [l, n, w, d] } = step.value;
    // What the shader reads: the four spots round a point, blended.
    const sky = (at: Point2): number => {
      const [x, z] = turn(at), u = (x - l) / w * width - .5, v = (z - n) / d * height - .5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
      const spot = (a: number, b: number): number => data[((j + b) * width + i + a) * 4 + 3]!;
      return (spot(0, 0) * (1 - s) + spot(1, 0) * s) * (1 - t) + (spot(0, 1) * (1 - s) + spot(1, 1) * s) * t;
    };
    for (let x = -11; x <= 11; x += .3) for (const z of [-5, 0, 5]) expect(sky([x, z])).toBe(0);
    expect(sky([0, 9])).toBe(64);
  });

  it("shine out of a gate on its own side only", () => {
    const deep: CityMap = { ...map, buildings: [{ ...house, rings: [[[0, 0], [3, 0], [3, 3], [0, 3]]], centre: [1.5, 1.5], box: [0, 3, 0, 3] }], furniture: [{ kind: "lamp", at: [1.5, 0.3] }] };
    deep.buildingsNear = () => deep.buildings;
    const field = run(bakeLight(deep, new Map()).lamps!.all());
    expect(lightAt(field, 1.5, -1.5)).toBeGreaterThan(60);
    expect(lightAt(field, 1.5, 5.6)).toBe(0);
  });

  it("get a pool each once their tile has loaded, and only in the Detailed look", () => {
    const load = (): void => {
      provideStreetIndex("amsterdam", { version: 2, unit: 2.4, tileSize: 20, origin: [-20, -20], tiles: ["0_0", "1_1"], sources: [] });
      const lamp = STREET_ASSET_KINDS.indexOf("street-lamp"), bench = STREET_ASSET_KINDS.indexOf("street-bench");
      provideStreetTile("amsterdam", 0, 0, { f: [[bench, 240, 240, 0]] });
      provideStreetTile("amsterdam", 1, 1, { f: [[lamp, 2400, 2400, 0]] });
    };
    pinLook("detailed");
    const { lamps: source, data } = bakeLight(map, new Map()), lamps = source!;
    expect(lightAt(run(lamps.all()), 10, 10)).toBe(0);
    expect(lamps.more()).toBeUndefined();
    load();
    expect(lightAt(run(lamps.more()!), 10, 10)).toBeGreaterThan(90);
    // The baked light every model in the street reads takes the same lamp, in a copy: the other looks keep their own.
    const copy = data.slice(), rows = lamps.lay(copy, lamps.later());
    expect(lamps.later()).toEqual([[10, 10]]);
    const changed = [...copy.keys()].filter((at) => copy[at] !== data[at]);
    expect(changed.length).toBeGreaterThan(50);
    expect(changed.every((at) => rows.some(([start, count]) => at >= start && at < start + count))).toBe(true);
    expect(lamps.more()).toBeUndefined();
    // Laid out anew, for another view or after the graphics card lost it, the field asks for them again.
    lamps.all();
    expect(lamps.more()).toBeDefined();
    pinLook("current");
    lamps.all();
    expect(lamps.more()).toBeUndefined();
  });
  it("move to where a survey draws them, off the places the map alone had", () => {
    const lamps = bakeLight(map, new Map()).lamps!, whole = run(lamps.all());
    expect(lightAt(whole, -10, -10)).toBeGreaterThan(90);
    survey.tiles = [["amsterdam:0_0", { corner: [-20, -20], size: 20, objects: [
      { kind: "lamp-arm", at: [-16, -3], yaw: 0, detail: 0 }, { kind: "lamp-wall", at: [-3, -16], yaw: 0, detail: 0 },
    ] }]];
    layPart(whole, run(lamps.more()!));
    expect(lightAt(whole, -10, -10)).toBe(0);
    expect(lightAt(whole, -3, -16)).toBe(0);
    expect(lightAt(whole, -16, -3)).toBeGreaterThan(90);
    expect(lamps.more()).toBeUndefined();
  });
});
