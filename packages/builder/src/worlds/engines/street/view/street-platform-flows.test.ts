import { describe, expect, it } from "vitest";
import type { MapCover } from "../layout/city-map-data.ts";
import { PLATFORM_OVER_TRACK, TRACK_Y } from "../layout/city-map-levels.ts";
import { MAX_PLATFORM_FLOW, platformFlowWalkers, platformSide, type PlatformSide } from "./street-platform-flows.ts";

// A platform along the x axis on the train's -z side, from 1 to 3 units off the track's middle.
const platform: MapCover = { kind: "platform", rings: [[[-20, -3], [20, -3], [20, -1], [-20, -1]]], box: [-20, 20, -3, -1] };
const train = (extra: Record<string, unknown>) => ({ id: "line-a/1", mode: "train", at: [0, TRACK_Y, 0] as [number, number, number], heading: 0, stop: "s", ...extra });

describe("platformFlowWalkers", () => {
  it("finds the platform edge on the near side of the train", () => {
    const side = platformSide([platform], 0, 0, 0)!;
    expect(side.sign).toBe(-1);
    expect(side.edge).toBeCloseTo(1, 1);
    expect(side.depth).toBeCloseTo(2, 1);
  });

  it("draws riders stepping off onto the platform, never on the track, and gone once they leave", () => {
    const sides = new Map<string, PlatformSide | null>();
    const vehicle = train({ alighting: 81, boarding: 84, dwellSince: 122 });
    for (const tick of [122, 122.5, 123]) {
      const walkers = platformFlowWalkers([vehicle], [platform], tick, 0.7, sides);
      const off = walkers.filter((w) => w.id.includes(".off."));
      expect(off.length, `riders stepping off at ${tick}`).toBeGreaterThan(0);
      expect(walkers.length).toBeLessThanOrEqual(2 * MAX_PLATFORM_FLOW);
      for (const { at } of walkers) {
        expect(at![1]).toBeCloseTo(TRACK_Y + PLATFORM_OVER_TRACK);
        expect(at![2]).toBeLessThanOrEqual(-1);
        expect(at![2]).toBeGreaterThanOrEqual(-3);
      }
    }
    expect(platformFlowWalkers([vehicle], [platform], 126, 0.7, sides)).toEqual([]);
  });

  it("draws nobody without a platform beside the train or without riders", () => {
    const sides = new Map<string, PlatformSide | null>();
    expect(platformFlowWalkers([train({ alighting: 5, dwellSince: 1 })], [], 1, 0.7, sides)).toEqual([]);
    expect(platformFlowWalkers([train({ dwellSince: 1 })], [platform], 1, 0.7, sides)).toEqual([]);
    const far = { ...platform, rings: [[[-20, -30], [20, -30], [20, -28], [-20, -28]]], box: [-20, 20, -30, -28] } as MapCover;
    expect(platformFlowWalkers([train({ alighting: 5, dwellSince: 1 })], [far], 1, 0.7, new Map())).toEqual([]);
  });
});
