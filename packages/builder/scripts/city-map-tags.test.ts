import { describe, expect, it } from "vitest";
import { coverKind, isWater, skipBuilding } from "./city-map-tags.ts";

it("keeps a bridge keeper's cabin but never bakes a pier as a service building", () => {
  expect(skipBuilding({ building: "service", "bridge:support": "pier" })).toBe(true);
  expect(skipBuilding({ building: "service", "bridge:support": "pivot_pier" })).toBe(true);
  expect(skipBuilding({ building: "service" })).toBe(false);
});

describe("isWater", () => {
  it("takes open water and leaves water under a vault to the ground over it", () => {
    expect(isWater({ natural: "water", water: "canal" })).toBe(true);
    expect(isWater({ waterway: "riverbank" })).toBe(true);
    expect(isWater({ natural: "water", water: "canal", tunnel: "yes", layer: "-2", location: "underground" })).toBe(false);
    expect(isWater({ natural: "water", tunnel: "culvert" })).toBe(false);
    expect(isWater({ natural: "water", covered: "yes" })).toBe(false);
    expect(isWater({ natural: "water", layer: "-1" })).toBe(false);
    expect(isWater({ natural: "water", tunnel: "no" })).toBe(true);
  });
});

describe("coverKind", () => {
  it("lays a paved park as a square and keeps a plain park green", () => {
    expect(coverKind({ leisure: "park", surface: "concrete" })).toBe("square");
    expect(coverKind({ leisure: "park", surface: "paving_stones" })).toBe("square");
    expect(coverKind({ leisure: "park" })).toBe("grass");
    expect(coverKind({ leisure: "park", surface: "grass" })).toBe("grass");
  });
});
