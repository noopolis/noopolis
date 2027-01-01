import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { decodeSurveyIndex, type CitySurveyTile, type SurveyObject } from "../layout/city-map-survey.ts";
import { BackdropSink, GroundSink } from "./city-backdrop-sink.ts";
import { STONE_MODELS, stoneFloor, stoneGlbDraws, stoneReplacedKeys, underStone } from "./berlin-stone-models.ts";
import { drawSurveyObjects } from "./city-survey-objects.ts";
import { clearYardTrees } from "./city-survey-trees.ts";

const berlin = cityMap("berlin")!;
const from = (x: number, z: number): { center: [number, number, number] } => ({ center: [x, 0, z] });
/** A place in a model's own metres, east and north, on the map. */
const place = (owner: string, u: number, v: number): [number, number] => {
  const { at, yaw } = STONE_MODELS.find((model) => model.owner === owner)!, k = .998 / CITY_UNIT, c = Math.cos(yaw), s = Math.sin(yaw);
  return [at[0] + (u * c + v * s) * k, at[1] + (u * s - v * c) * k];
};

beforeEach(() => { pinLook("detailed"); });
afterEach(() => { pinLook(null); });

describe("the stone landmarks of Berlin", () => {
  it("skips reading the saved look on open streets", () => {
    pinLook(null);
    const getItem = vi.fn(() => "detailed");
    vi.stubGlobal("localStorage", { getItem });
    try {
      expect(underStone("berlin", [500, 300])).toBe(false);
      expect(getItem).not.toHaveBeenCalled();
      expect(underStone("berlin", place("franzoesischer-dom", 0, 0))).toBe(true);
      expect(getItem).toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it("stand near the eye, in the Detailed look only", () => {
    expect(stoneGlbDraws(berlin, from(-160, 230)).map(({ id }) => id)).toEqual(["franzoesischer-dom-near", "deutscher-dom-near", "konzerthaus-near"]);
    expect(stoneGlbDraws(berlin, from(300, 230))).toEqual([]);
    expect(stoneGlbDraws(cityMap("amsterdam"), from(-160, 230))).toEqual([]);
    for (const look of ["current", "pixel"] as const) {
      pinLook(look);
      expect(stoneGlbDraws(berlin, from(-160, 230))).toEqual([]);
      expect(stoneReplacedKeys(berlin, () => true)).toEqual([]);
      expect(underStone("berlin", place("franzoesischer-dom", 0, 0))).toBe(false);
    }
  });

  it("stand on the pavement, their lowest step in full view", () => {
    for (const { at, id } of stoneGlbDraws(berlin, from(-160, 230))) {
      expect(at[1], id).toBeLessThanOrEqual(WALK_Y);
      expect(at[1], id).toBeGreaterThan(WALK_Y - .02);
    }
  });

  it("leave the house to its own floors while it is open", () => {
    const [x, z] = place("konzerthaus-berlin", 0, 10);
    expect(stoneGlbDraws(berlin, from(-160, 230), { x, z }).map(({ owner }) => owner)).toEqual(["franzoesischer-dom", "deutscher-dom"]);
  });

  it("take the mapped house away with every part of it, and only once they stand", () => {
    expect(stoneReplacedKeys(berlin, () => false)).toEqual([]);
    for (const { owner, buildings } of STONE_MODELS) {
      const keys = stoneReplacedKeys(berlin, (name) => name === owner), house = berlin.buildings.find(({ name }) => name === buildings[0])!;
      expect(keys).toContain(house.index);
      for (const { index } of berlin.buildings.filter(({ partOf, hidden }) => partOf === house.index && !hidden)) expect(keys, `${owner} part ${index}`).toContain(index);
    }
  });

  it("cover the whole house they stand in for, and no other", () => {
    const own = new Set(stoneReplacedKeys(berlin, () => true));
    for (const { index, rings, hidden, outline } of berlin.buildings) {
      if (hidden || outline) continue;
      const corners = rings.flat();
      if (own.has(index)) expect(corners.filter((p) => !underStone("berlin", p, 1)), `house ${index}`).toEqual([]);
      else if (!berlin.buildings[index]!.name?.match(/kirche|Kirche/)) expect(corners.filter((p) => underStone("berlin", p, -.5)), `house ${index}`).toEqual([]);
    }
  });

  it("keep the survey's bicycle racks and yard trees out of their walls", () => {
    const rack = (u: number, v: number): SurveyObject => ({ kind: "rack", at: place("konzerthaus-berlin", u, v), yaw: 0, detail: 0 });
    const draw = (object: SurveyObject): number => {
      const sink = new BackdropSink(64, "berlin");
      drawSurveyObjects(sink, new GroundSink(1), 0, { objects: [object] } as unknown as CitySurveyTile);
      return sink.props.length;
    };
    expect(draw(rack(-27, -16.2))).toBe(0);
    expect(draw(rack(-32, -16.2))).toBeGreaterThan(0);
    const { yardTrees } = decodeSurveyIndex(JSON.parse(readFileSync(new URL("../../../../../../registry/cities/berlin/street.json", import.meta.url), "utf8")));
    const trees = clearYardTrees(berlin, yardTrees);
    expect(yardTrees.filter(({ at }) => underStone("berlin", at)).length).toBeGreaterThan(5);
    expect(trees.filter(({ at }) => underStone("berlin", at))).toEqual([]);
    expect(trees.length).toBeGreaterThan(yardTrees.length - 100);
  });

  it("carry people on the porches and step by step on the stairs", () => {
    const high = (owner: string, u: number, v: number): number => stoneFloor("berlin", place(owner, u, v)) * CITY_UNIT / .998;
    expect(high("konzerthaus-berlin", 26, 0)).toBeCloseTo(4.7);
    expect(high("konzerthaus-berlin", 34, 0)).toBeGreaterThan(2);
    expect(high("konzerthaus-berlin", 34, 0)).toBeLessThan(2.8);
    expect(high("konzerthaus-berlin", 39, 0)).toBe(0);
    expect(high("konzerthaus-berlin", 34, 12.5)).toBe(0);
    for (const dome of ["franzoesischer-dom", "deutscher-dom"]) {
      for (const [u, v] of [[19, 5], [3, 19], [3, -19]] as const) expect(high(dome, u, v)).toBeCloseTo(1.6);
      for (const [u, v] of [[21.4, 0], [0, 21.4], [0, -21.4]] as const) expect(high(dome, u, v)).toBeCloseTo(1.6 * 5 / 9);
    }
    pinLook("current");
    expect(high("konzerthaus-berlin", 26, 0)).toBe(0);
  });
});
