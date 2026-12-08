import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { bendClippingWalkLinks } from "./city-traffic-rail-bend.ts";

describe("rail bends", () => {
  it("keeps a walk link's walkable width when it rebuilds the link", () => {
    const nav = { nodes: [[0, 0, 0, 0], [10, 0, 0, 0]], links: [[0, 1, "walk/sidewalk/a", { classes: ["w"], width: 2.4, lanes: 2 }]] };
    const noRails = { alongRail: () => undefined, nearestRail: () => undefined } as unknown as SidewalkObstacles;
    assert.deepEqual(bendClippingWalkLinks(nav, new Set(["0>1"]), noRails, new Map()), [[0, 1, "walk/sidewalk/a", { classes: ["w"], width: 2.4, lanes: 2 }]]);
  });
});
