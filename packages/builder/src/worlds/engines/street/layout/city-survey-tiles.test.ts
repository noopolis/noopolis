import { afterEach, expect, test, vi } from "vitest";
import { decodeSurveyTile, type CitySurveyIndexFile } from "./city-map-survey.ts";
import { packShift, SHIFT_ROOM, SHIFT_SIDE, shiftIn, unpackShift } from "./city-survey-shift.ts";
import { provideSurvey, resetSurvey, surveyShift, surveyTile, sweepSurveyTiles } from "./city-survey-tiles.ts";

const INDEX: CitySurveyIndexFile = { version: 1, unit: 2.4, tileSize: 48, origin: [-96, -96], tiles: ["0_0", "1_0"], sources: [] };
const ground = [[0, 0, 0], [0, 0, 4800, 0, 0, 4800]];
const all = (dx: number, dz: number): number[][] => packShift(new Int16Array(SHIFT_SIDE * SHIFT_SIDE * 2).map((_, i) => i % 2 ? dz : dx));
afterEach(() => { resetSurvey(); vi.restoreAllMocks(); });

test("a tile's areas, kerbs and objects come back in the map's units", () => {
  const tile = decodeSurveyTile({ a: [[[1, 0, 500], [0, 0, 240, 0, 0, 480]]], e: [[1, 0, 0, 480, 0]], o: [[0, 240, 480, 1571, 3]] }, { ...INDEX, tiles: new Set(INDEX.tiles), stops: new Set(), trees: new Map(), names: [], yardTrees: [] }, 1, 0);
  expect(tile.areas[0]!.rings[0]).toEqual([[-48, -96], [-47, -96], [-47, -94]]);
  expect(tile.kerbs[0]).toEqual({ rise: 1, line: [[-48, -96], [-46, -96]] });
  expect(tile.objects[0]).toMatchObject({ at: [-47, -94], yaw: 1.571, detail: 3 });
});

test("a shift grid keeps its steps and reads between its nodes", () => {
  const grid = new Int16Array(SHIFT_SIDE * SHIFT_SIDE * 2), node = SHIFT_ROOM * SHIFT_SIDE + SHIFT_ROOM, out: [number, number] = [0, 0];
  grid.set([120, -80], node * 2);
  expect(unpackShift(packShift(grid))).toEqual(grid);
  shiftIn(grid, 0, 0, out);
  expect(out[0]).toBeCloseTo(1.2);
  shiftIn(grid, .5 / 96, 0, out);
  expect(out).toEqual([expect.closeTo(.6), expect.closeTo(-.4)]);
});

test("a walker's shift eases in and never jumps, on a tile, over its edge or toward one still to come", () => {
  const t0 = 1000; // The tiles arrive at a set time, however busy the machine is.
  vi.spyOn(performance, "now").mockReturnValue(t0);
  provideSurvey("berlin", INDEX, { "0_0": { a: [ground], w: all(240, 0) }, "1_0": { a: [ground], w: all(240, 0) } });
  const out: [number, number] = [0, 0], at = (x: number, z: number, ms: number): number => { surveyShift("berlin", "walkShift", x, z, out, t0 + ms); return out[0]; };
  expect(at(-72, -72, 0)).toBeLessThan(.05);
  expect(at(-72, -72, 5000)).toBeCloseTo(1);
  for (let x = -90, last = at(x, -72, 5000); x < -6; x += .1) {
    const now = at(x, -72, 5000);
    expect(Math.abs(now - last)).toBeLessThan(.02);
    last = now;
  }
  resetSurvey();
  provideSurvey("berlin", INDEX, { "0_0": { a: [ground], w: all(240, 0) } });
  // The tile to the east has a survey that is not in yet: the shift has gone by the shared edge.
  expect(at(-48.001, -72, 5000)).toBeLessThan(.001);
  expect(at(-95, -72, 5000)).toBeGreaterThan(.95);
  expect(at(-20, -72, 5000)).toBe(0);
});

test("sweepSurveyTiles drops idle tiles after 12 seconds while keeping recently used tiles", () => {
  vi.spyOn(performance, "now").mockReturnValue(1000);
  provideSurvey("berlin", INDEX, { "0_0": { a: [ground] }, "1_0": { a: [ground] } });
  vi.spyOn(performance, "now").mockReturnValue(10_000);
  expect(surveyTile("berlin", 0, 0)).toBeDefined();
  expect(sweepSurveyTiles(12_000, 14_000)).toBe(1);
  expect(surveyTile("berlin", 0, 0)).toBeDefined();
  expect(surveyTile("berlin", 1, 0)).toBeUndefined();
});
