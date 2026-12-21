import { describe, expect, it } from "vitest";
import type { Point2 } from "../../../shared/layout/index.ts";
import { PartyWalls } from "./city-backdrop-party.ts";

const cellsOf = (walls: PartyWalls<string>): Map<number, unknown[]> => (walls as unknown as { cells: Map<number, unknown[]> }).cells;

describe("PartyWalls", () => {
  it("finds a neighbour along a long askew edge, in part and facing the other way", () => {
    const walls = new PartyWalls<string>();
    const a: Point2 = [0, 0], b: Point2 = [120, 90];
    // The neighbour runs back along the middle half of a→b.
    walls.add("next", [[[90, 67.5], [30, 22.5], [30, 40]]]);
    const stretches = walls.stretches("self", a, b, () => 1);
    expect(stretches.map((s) => [+s.from.toFixed(3), +s.to.toFixed(3), s.neighbour])).toEqual([
      [0, .25, undefined], [.25, .75, "next"], [.75, 1, undefined]]);
  });

  it("never clips a wall to a roof across a narrow gap", () => {
    const walls = new PartyWalls<string>();
    walls.add("next", [[[4, -0.02], [2, -0.04], [2, -3]]]);
    expect(walls.stretches("self", [0, 0], [5, 0], () => 1)).toEqual([{ from: 0, to: 1 }]);
  });

  it("keeps seams along subdivisions of a larger outline closed", () => {
    const walls = new PartyWalls<string>();
    walls.add("part", [[[4, -0.02], [2, -0.04], [2, -3]]], 1);
    expect(walls.stretches("self", [0, 0], [5, 0], () => 1)[1]!.neighbour).toBe("part");
  });

  it("indexes a long askew edge in the cells along it, not every cell of its box", () => {
    const walls = new PartyWalls<string>();
    walls.add("long", [[[0, 0], [600, 450]]]);
    // 750 units long in 6-unit cells: about two hundred cells along it, where its box holds some 7,500.
    expect(cellsOf(walls).size).toBeLessThan(400);
  });
});
