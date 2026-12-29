import { afterEach, describe, expect, it } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing, projectOnSegment } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { stationFrame } from "./berlin-friedrichstrasse.ts";
import { REGIONAL_ISLANDS, regionalIsland } from "./berlin-station-regional.ts";
import { FRAMES, shedFrame, shedHeight, stationShed } from "./berlin-station-shed.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { streetDetailCeiling } from "./city-backdrop.ts";

const map = cityMap("berlin");
const platforms = map.cover.filter(({ kind, name }) => kind === "platform" && (name === "Berlin Friedrichstraße" || name === "Friedrichstraße"));
// The long-distance tunnel crosses far below the station: only the raised tracks count.
const elevation = cityRailElevation(map);
const tracks = map.rails.filter(({ kind, points }, i) => kind === "rail" && elevation.isElevatedRail(i) && points.some((p) => { const [u, v] = stationFrame(p); return Math.abs(u) < 90 && v > -8 && v < 58; }));

// Vertices as metres above the rail head, with their place on the map.
function drawn(draw: (sink: BackdropSink) => void): { at: Point2; h: number }[] {
  const sink = new BackdropSink(1 << 18, "berlin");
  draw(sink);
  const raw = sink.result();
  return Array.from({ length: raw.length / 6 }, (_, i) => ({ at: [raw[i * 6]!, raw[i * 6 + 2]!], h: (raw[i * 6 + 1]! - VIADUCT_TRACK_Y) * CITY_UNIT }));
}
const islands = (sink: BackdropSink): void => { for (const island of REGIONAL_ISLANDS) regionalIsland(sink, island); };
const fromTracks = (at: Point2): number => Math.min(...tracks.flatMap(({ points }) => points.slice(1).map((b, i) => projectOnSegment(at, points[i]!, b).distance))) * CITY_UNIT;

describe("Friedrichstraße's shed in the detailed look", () => {
  afterEach(() => { setRenderLook("current"); });

  it("stands on sixteen even bays of columns and fans out to the south", () => {
    expect(tracks.length).toBeGreaterThan(5);
    for (let i = 1; i < FRAMES; i++) expect(shedFrame(i)[1][0] - shedFrame(i - 1)[1][0]).toBeCloseTo(8.412, 3);
    expect(shedFrame(12)[2][0] - shedFrame(3)[2][0]).toBeCloseTo(9 * 9.765, 3);
    expect(shedHeight(1, true) - shedHeight(1, false)).toBeCloseTo(2.56, 1);
  });

  it("leaves every train its way, under the roof and between the platforms' furniture", () => {
    const near = drawn((sink) => { stationShed(sink, false); stationShed(sink, true); islands(sink); })
      .filter(({ at, h }) => h > 0.1 && h < 5 && fromTracks(at) < 1.65).map(({ at, h }) => [...stationFrame(at), h].map((n) => n.toFixed(1)).join(" "));
    expect([...new Set(near)]).toEqual([]);
  });

  it("puts the platforms' furniture on the floor, off the stairs", () => {
    const floor = PLATFORM_OVER_TRACK * CITY_UNIT, feet = drawn(islands).filter(({ h }) => h < floor + 0.01);
    expect(feet.length).toBeGreaterThan(50);
    const wrong = feet.filter(({ at }) => !platforms.some(({ rings: [outer, ...holes] }) => pointInRing(at, outer!) && !holes.some((hole) => pointInRing(at, hole))))
      .map(({ at }) => stationFrame(at).map((n) => n.toFixed(1)).join(" "));
    expect([...new Set(wrong)]).toEqual([]);
  });

  it("stays under the ceiling that the city keeps for its near details", () => {
    setRenderLook("detailed");
    const top = Math.max(...drawn((sink) => stationShed(sink, true)).map(({ h }) => h)), ceiling = (streetDetailCeiling(map) - VIADUCT_TRACK_Y) * CITY_UNIT;
    expect(top).toBeGreaterThan(15);
    expect(ceiling).toBeGreaterThan(top + 0.6);
  });
});
