import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { pointInRing } from "./city-map-plane.ts";
import { openGroundSpots } from "./city-map-square-spots.ts";
import type { Point2 } from "./street-path-types.ts";

const square: Point2[] = [[0, 0], [30, 0], [30, 20], [0, 20]];

describe("standing spots on an open square", () => {
  it("ring the middle inside the square, away from the way in, the same every time", () => {
    const stay: Point2 = [15, 10], door: Point2 = [15, 0];
    const spots = openGroundSpots(square, stay, door, 0.7);
    assert.ok(spots.length >= 10, `a large square has room for many visitors (${spots.length})`);
    assert.deepEqual(openGroundSpots(square, stay, door, 0.7), spots);
    for (const spot of spots) {
      assert.ok(pointInRing(spot, square));
      // The way in runs straight down from the stay to the door at x = 15.
      assert.ok(spot[1] > 10 || Math.abs(spot[0] - 15) > 0.98, `${spot.join()} keeps off the way in`);
    }
    assert.ok(spots[0]![1] > 10, "the far side fills first");
  });

  it("leaves a square too small for a ring to its stay", () => {
    assert.deepEqual(openGroundSpots([[0, 0], [3, 0], [3, 3], [0, 3]], [1.5, 1.5], [1.5, 0], 0.7), []);
  });

  // Visitors who rest on Dam Square keep their spots until they leave. Packed beside its one doorway, they once
  // blocked the whole morning crowd going in and out for over an hour.
  it("keeps Dam Square's resting visitors clear of its doorway in the compiled Amsterdam world", () => {
    const input = prepareSession(validateSociety(registryDocument("society/amsterdam"))).input;
    assert.ok(input?.worldFiles, "Amsterdam compiles with its world data");
    const read = (name: string): unknown => JSON.parse(String(Object.entries(input.worldFiles!).find(([path]) => path.endsWith(name))?.[1]));
    const navigation = read("navigation.json") as { nodes: number[][]; links: [number, number, string][];
      foot_places?: Record<string, Record<string, number>> };
    const places = read("places.json") as Record<string, { at?: number }>;
    const middle = places["dam-square"]?.at;
    assert.ok(middle !== undefined, "Dam Square stands at a node");
    const doorway = navigation.links.find(([a, b, section]) => b === middle && section === "walk/park-path/dam-square" &&
      navigation.links.some(([c, , way]) => c === a && way === "walk/doorway/dam-square"))?.[0];
    assert.ok(doorway !== undefined, "a path leads from Dam Square's doorway to its middle");
    const resting = Object.values(navigation.foot_places ?? {}).flatMap(byPlace => byPlace["dam-square"] ?? []);
    assert.ok(resting.length >= 2, `people rest on Dam Square (${resting.length})`);
    const [dx = 0, , dz = 0] = navigation.nodes[doorway]!;
    for (const node of resting) {
      const [x = 0, , z = 0] = navigation.nodes[node]!;
      assert.ok(Math.hypot(x - dx, z - dz) > 5, `a visitor rests ${Math.hypot(x - dx, z - dz).toFixed(1)} from the doorway`);
    }
  }, 300_000);
});
