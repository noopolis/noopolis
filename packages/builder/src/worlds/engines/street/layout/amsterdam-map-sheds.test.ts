import { describe, expect, it } from "vitest";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import { amsterdamMap } from "./amsterdam-map-data.ts";
import { AMSTERDAM_UNIT } from "./amsterdam-map-format.ts";
import { TRACK_Y } from "./amsterdam-map-levels.ts";
import { RIB_BAY, ribStations, shedColumns, shedFrames, shedLamps, vaultPoint } from "./amsterdam-map-sheds.ts";

const map = amsterdamMap(), frames = shedFrames(map);
const metres = (units: number): number => units * AMSTERDAM_UNIT;

describe("Centraal's train sheds", () => {
  it("are four glass vaults springing clear of the trains and wires and rising a third of their span", () => {
    expect(frames.map((frame) => frame.building.name).sort()).toEqual(["Middenkap", "Noordkap", "Overkapping IJsei", "Zuidkap"]);
    for (const frame of frames) {
      // The contact wire hangs 5.5 m over the rails; the eaves stand a metre over it.
      expect(metres(frame.eave - TRACK_Y), frame.building.name).toBeGreaterThan(6.5);
      const rise = metres(frame.crown - frame.eave), span = metres(2 * frame.half);
      expect(rise, frame.building.name).toBeGreaterThan(Math.min(.3 * span, 14));
      expect(rise, frame.building.name).toBeLessThanOrEqual(15.01);
    }
  });

  it("arch from the eaves up to the crown along their middle", () => {
    for (const frame of frames) {
      const a = (frame.from + frame.to) / 2;
      expect(vaultPoint(frame, a, 0)[1]).toBeCloseTo(frame.crown);
      for (const s of [-1, 1]) expect(vaultPoint(frame, a, s)[1]).toBeCloseTo(frame.eave);
      expect(vaultPoint(frame, a, .5)[1]).toBeGreaterThan(vaultPoint(frame, a, .9)[1]);
    }
  });

  it("stand on ribs a steel bay apart, on columns clear of every track, with lamps over their platforms", () => {
    for (const frame of frames) {
      const ribs = ribStations(frame);
      expect(ribs[0]).toBeCloseTo(frame.from);
      expect(ribs.at(-1)).toBeCloseTo(frame.to);
      expect(Math.abs((ribs[1]! - ribs[0]!) - RIB_BAY)).toBeLessThan(RIB_BAY * .2);
      for (const [x, z] of shedColumns(map, frame))
        for (const rail of map.rails.filter((r) => r.kind === "rail"))
          for (const [px, pz] of rail.points) expect(metres(Math.hypot(px - x, pz - z))).toBeGreaterThan(2.5);
    }
    const lamps = frames.flatMap((frame) => shedLamps(map, frame).map((lamp) => ({ lamp, frame })));
    expect(lamps.length).toBeGreaterThan(20);
    for (const { lamp, frame } of lamps) {
      expect(inFootprint(lamp.at, frame.building.rings)).toBe(true);
      expect(lamp.y).toBeLessThan(frame.eave);
    }
  });
});
