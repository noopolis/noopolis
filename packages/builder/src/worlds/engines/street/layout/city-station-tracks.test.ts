import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { stationTracks } from "./city-station-tracks.ts";
import { cityTransit } from "./city-transit-data.ts";
import type { Point2 } from "./street-path-types.ts";

const lineOf = (city: string, id: string) => cityTransit(city)!.lines.find((line) => line.id === id)!;
const tracksOf = (city: string, id: string) => stationTracks(city, lineOf(city, id))!;

function awayFrom(at: Point2, courses: readonly (readonly Point2[])[]): number {
  return Math.min(...courses.flatMap((points) => points.slice(1).map((b, i) => projectOnSegment(at, points[i]!, b).distance)));
}

describe("station tracks", () => {
  it("stops each direction of the Stadtbahn at its own track of Friedrichstraße", () => {
    for (const id of ["s3", "s5", "s7", "s9"]) {
      const line = lineOf("berlin", id), { out, stops } = tracksOf("berlin", id), i = line.stops.findIndex((stop) => stop.id === "friedrichstrasse");
      expect(Math.hypot(stops[i]![0] + 310.7, stops[i]![1] + 80.77), id).toBeLessThan(4);
      expect(awayFrom([-308.68, -85.99], out), id).toBeLessThan(0.1);
      expect(awayFrom(stops[i]!, out), id).toBeGreaterThan(5);
    }
  });

  it("keeps both directions on mapped rails, apart, through every station between the ends of the line", () => {
    for (const [city, id, away] of [["berlin", "s3", 5], ["tokyo", "jr-jy", 1.5], ["tokyo", "jr-jk", 10]] as const) {
      const rails = cityMap(city).rails.filter((rail) => rail.kind === "rail").map((rail) => rail.points), { out, back, stops } = tracksOf(city, id);
      for (const stop of stops.slice(1, -1)) {
        expect(awayFrom(stop, rails), `${city} ${id}`).toBeLessThan(0.1);
        expect(awayFrom(stop, out), `${city} ${id}`).toBeGreaterThan(away);
      }
      for (const point of back.slice(1, -1).flat()) expect(awayFrom(point, out), `${city} ${id}`).toBeGreaterThan(0.9);
    }
  });

  it("tells the tracks of a single station apart and joins the common course again before the next", () => {
    const { out, back, stops } = tracksOf("paris", "m6"), metro = cityMap("paris").rails.filter((rail) => rail.kind === "metro").map((rail) => rail.points);
    const at = (id: string) => stops[lineOf("paris", "m6").stops.findIndex((stop) => stop.id === id)]!;
    expect(awayFrom(at("passy"), metro)).toBeLessThan(0.1);
    expect(awayFrom(at("passy"), out)).toBeGreaterThan(1);
    expect(at("bir-hakeim")).toEqual(lineOf("paris", "m6").stops.find((stop) => stop.id === "bir-hakeim")!.at);
    expect(awayFrom(tracksOf("paris", "m5").stops.at(-1)!, metro)).toBeLessThan(0.1);
    expect(back).toHaveLength(out.length);
  });

  it("leaves every other line on its mapped course", () => {
    for (const city of ["amsterdam", "florence", "paris"]) for (const line of cityTransit(city)!.lines) {
      if (city !== "paris" || !["m5", "m6"].includes(line.id)) expect(stationTracks(city, line), `${city} ${line.id}`).toBeUndefined();
    }
  });
});
