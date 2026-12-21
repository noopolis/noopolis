import { describe, expect, it } from "vitest";
import type { CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { encodeRun } from "../src/worlds/engines/street/layout/city-transit-format.ts";
import { bakeCityTransit, baseStopKey, cleanStopName, rawStopName } from "./city-transit-bake-core.ts";
import { buildTransitFetchBatches } from "./city-transit-fetch.ts";
import { CITY_TIMETABLES, CITY_TRANSIT_OPTIONS, type CityLineTimetable } from "./city-transit-timetables.ts";
import type { RawElement } from "./city-transit-trace.ts";

function minimalMapFile(): Pick<CityMapFile, "outline" | "rails" | "ways"> {
  const outline: number[] = [];
  encodeRun([[-200, -200], [200, -200], [200, 200], [-200, 200]], outline);
  return {
    outline,
    ways: { kind: [], flags: [], layer: [], name: [], width: [], lanes: [], points: [] },
    rails: { kind: [], flags: [], points: [] },
  };
}

const metroSpec: CityLineTimetable = {
  osmRoutes: ["subway"],
  ref: "52",
  id: "m52",
  name: "Metro 52",
  mode: "subway",
  colour: "#00ADEF",
  operator: "GVB",
  underground: true,
  headway: { peak: 6, offPeak: 6 },
  dwellSeconds: 20,
  hours: { from: "06:00", to: "00:30" },
  speedKmh: 34,
  capacity: 320,
  vehicleModel: "train",
};

const sampleSubwayElements: RawElement[] = [
  { type: "node", id: 1, lat: 52.3700, lon: 4.9000, tags: { name: "Centraal Station" } },
  { type: "node", id: 2, lat: 52.3710, lon: 4.9000, tags: { name: "Rokin" } },
  { type: "node", id: 3, lat: 52.3701, lon: 4.9001, tags: { railway: "subway_entrance", name: "Centraal Station" } },
  { type: "node", id: 4, lat: 52.3711, lon: 4.9001, tags: { railway: "subway_entrance", name: "Rokin" } },
  {
    type: "relation",
    id: 100,
    tags: { type: "route", route: "subway", ref: "52" },
    members: [
      { type: "node", ref: 1, role: "stop" },
      { type: "node", ref: 2, role: "stop" },
    ],
  },
];

describe("city-transit-bake-core", () => {
  it("keeps 'Station' in stop names by default (Amsterdam Centraal Station) and strips it only when opted in", () => {
    expect(cleanStopName("Centraal Station")).toBe("Centraal Station");
    expect(cleanStopName("Centraal Station", CITY_TRANSIT_OPTIONS["amsterdam"])).toBe("Centraal Station");
    expect(cleanStopName("Tokyo Station", CITY_TRANSIT_OPTIONS["tokyo"])).toBe("Tokyo");
  });

  it("applies city-specific stop-name cleanup only from per-city options", () => {
    expect(cleanStopName("Amsterdam, Dam")).toBe("Amsterdam, Dam");
    expect(cleanStopName("Amsterdam, Dam", CITY_TRANSIT_OPTIONS["amsterdam"])).toBe("Dam");

    expect(cleanStopName("Berlin Oranienburger Str. (tief)")).toBe("Berlin Oranienburger Str. (tief)");
    expect(cleanStopName("Berlin Oranienburger Str. (tief)", CITY_TRANSIT_OPTIONS["berlin"])).toBe("Oranienburger straße");
    expect(cleanStopName("S+U Alexanderplatz/Memhardstraße", CITY_TRANSIT_OPTIONS["berlin"])).toBe("S+U Alexanderplatz");
    expect(cleanStopName("Hauptbahnhof (Invalidenstraße)", CITY_TRANSIT_OPTIONS["berlin"])).toBe("Hauptbahnhof");

    expect(cleanStopName("Châtelet (RER)")).toBe("Châtelet (RER)");
    expect(cleanStopName("Châtelet (RER)", CITY_TRANSIT_OPTIONS["paris"])).toBe("Châtelet");
    expect(cleanStopName("Paris Austerlitz")).toBe("Paris Austerlitz");
    expect(cleanStopName("Paris Austerlitz", CITY_TRANSIT_OPTIONS["paris"])).toBe("Gare d'Austerlitz");

    expect(cleanStopName("Tokyo 〈JR〉")).toBe("Tokyo 〈JR〉");
    expect(cleanStopName("Tokyo 〈JR〉 Station", CITY_TRANSIT_OPTIONS["tokyo"])).toBe("Tokyo");
  });

  it("strips transit prefixes in baseStopKey only when configured by per-city options", () => {
    expect(baseStopKey("S+U Alexanderplatz")).toBe("s-u-alexanderplatz");
    expect(baseStopKey("S+U Alexanderplatz", CITY_TRANSIT_OPTIONS["berlin"])).toBe("alexanderplatz");
    expect(baseStopKey("U Stadtmitte", CITY_TRANSIT_OPTIONS["berlin"])).toBe("stadtmitte");
    expect(baseStopKey("S Friedrichstraße", CITY_TRANSIT_OPTIONS["berlin"])).toBe("friedrichstrasse");
    expect(baseStopKey("U Stadtmitte", CITY_TRANSIT_OPTIONS["amsterdam"])).toBe("u-stadtmitte");
  });

  it("reads the romanized-name tag from per-city options instead of hardcoding name:ja-Latn", () => {
    const emptyMap = new Map<string, string>();
    const jaTags = { name: "東京", "name:ja-Latn": "Tokyo" };
    expect(rawStopName(jaTags, emptyMap, {})).toBe("東京");
    expect(rawStopName(jaTags, emptyMap, { romanizedNameTag: "name:ja-Latn" })).toBe("Tokyo");
    expect(rawStopName({ name: "서울", "name:ko-Latn": "Seoul" }, emptyMap, { romanizedNameTag: "name:ko-Latn" })).toBe("Seoul");
  });

  it("bakes subway entrances using the configured mode (hub default, stop opt-in, or none)", () => {
    const mapFile = minimalMapFile();
    const hubBake = bakeCityTransit({
      id: "paris",
      origin: [52.37, 4.9],
      mapFile,
      elements: sampleSubwayElements,
      timetables: [metroSpec],
      options: CITY_TRANSIT_OPTIONS["paris"],
    });
    expect(hubBake.lines).toHaveLength(1);
    expect(hubBake.lines[0]!.stops.map((s) => s.id)).toEqual(["centraal-station", "rokin"]);
    expect(hubBake.lines[0]!.stops.every((s) => s.entrance === undefined)).toBe(true);
    expect(hubBake.entrances?.length).toBe(2);

    const stopBake = bakeCityTransit({
      id: "tokyo",
      origin: [52.37, 4.9],
      mapFile,
      elements: sampleSubwayElements,
      timetables: [metroSpec],
      options: CITY_TRANSIT_OPTIONS["tokyo"],
    });
    expect(stopBake.lines).toHaveLength(1);
    expect(stopBake.lines[0]!.stops.every((s) => s.entrance !== undefined)).toBe(true);
    expect(stopBake.entrances).toBeUndefined();

    const noneBake = bakeCityTransit({
      id: "amsterdam",
      origin: [52.37, 4.9],
      mapFile,
      elements: sampleSubwayElements,
      timetables: [metroSpec],
      options: { subwayEntrances: "none" },
    });
    expect(noneBake.lines[0]!.stops.every((s) => s.entrance === undefined)).toBe(true);
    expect(noneBake.entrances).toBeUndefined();
  });

  it("fetches railway=subway_entrance in a single batch unless disabled or no underground rapid transit exists", () => {
    const parisBatches = buildTransitFetchBatches("48.8,2.2,48.9,2.4", CITY_TIMETABLES["paris"], CITY_TRANSIT_OPTIONS["paris"]);
    expect(parisBatches.filter((b) => b.label === "subway_entrances")).toHaveLength(1);
    expect(parisBatches.filter((b) => b.label !== "subway_entrances").every((b) => !b.query.includes("subway_entrance"))).toBe(true);

    const tokyoBatches = buildTransitFetchBatches("35.6,139.7,35.7,139.8", CITY_TIMETABLES["tokyo"], CITY_TRANSIT_OPTIONS["tokyo"]);
    expect(tokyoBatches.filter((b) => b.label === "subway_entrances")).toHaveLength(1);

    const florenceBatches = buildTransitFetchBatches("43.7,11.2,43.8,11.3", CITY_TIMETABLES["florence"], CITY_TRANSIT_OPTIONS["florence"]);
    expect(florenceBatches.some((b) => b.label === "subway_entrances")).toBe(false);

    const disabledBatches = buildTransitFetchBatches("52.3,4.8,52.4,5.0", CITY_TIMETABLES["amsterdam"], { subwayEntrances: "none" });
    expect(disabledBatches.some((b) => b.label === "subway_entrances")).toBe(false);
  });
});

it("extends a surface terminus on its mapped rail while retaining the original route point", () => {
  const mapFile = minimalMapFile();
  encodeRun([[0,5],[0,-55]], mapFile.rails.points);
  mapFile.rails.kind.push(0); mapFile.rails.flags.push(0);
  const input = { id: "amsterdam", origin: [52.37,4.90] as [number, number], mapFile,
    elements: sampleSubwayElements, timetables: [{ ...metroSpec, mode: "train" as const, underground: false }] };
  const actual = bakeCityTransit({ ...input, options: { surfaceRailTerminals: {
    "centraal-station": { from: [0,0], to: [0,5] },
  } } }).lines[0]!;
  expect(actual.stops[0]!.at).toEqual([0,5]);
  expect(actual.path.slice(1,5)).toEqual([0,50,0,-50]);
  const absent = bakeCityTransit({ ...input, options: { surfaceRailTerminals: {
    "centraal-station": { from: [0,0], to: [7,5] },
  } } }).lines[0]!;
  expect(Math.hypot(...absent.stops[0]!.at)).toBe(0);
});
