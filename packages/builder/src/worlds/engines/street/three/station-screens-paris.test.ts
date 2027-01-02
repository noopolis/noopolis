import { afterEach, beforeAll, expect, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { worldToBirHakeimLocal } from "../layout/paris-bir-hakeim-track.ts";
import type { StationDeparture } from "../layout/station-departures.ts";
import { loadCityStationScreens, cityStationScreenInstances } from "./station-screens-cities.ts";
import { clearStationScreenCaches, type ScreenPlacementRecord } from "./station-screens-kit.ts";
import { parisBirHakeimFrameForTest } from "./station-place-paris.ts";
import { buildParisSielMesh, parisStationPlacements } from "./station-screens-paris.ts";

beforeAll(async () => {
  await loadCityStationScreens("paris");
});

afterEach(() => { pinLook(null); clearStationScreenCaches(); });

// The width and depth of every live board of Paris, in metres.
function boardSizes(): Set<string> {
  const boards = cityStationScreenInstances({ cityId: "paris", map: cityMap("paris"), services: undefined, vehicles: [], scenery: [],
    renderTick: 100, tickSeconds: 15, simSecondsOfDay: 12 * 3600 });
  expect(boards.length).toBeGreaterThan(10);
  return new Set(boards.map(({ mesh }) => {
    const points = mesh.faces.flatMap((f) => f.points), span = (k: number): string => {
      const v = points.map((p) => p[k]!);
      return (Math.max(...v) - Math.min(...v)).toFixed(2);
    };
    return `${span(0)}x${span(2)}`;
  }));
}

it("hangs the smaller, deeper board in the Detailed look only", () => {
  pinLook("current");
  const plain = boardSizes();
  pinLook("pixel");
  expect(boardSizes()).toEqual(plain);
  pinLook("detailed");
  const detailed = boardSizes(), has = (sizes: Set<string>, width: string): boolean => [...sizes].some((size) => size.startsWith(width));
  expect([has(plain, "1.18x"), has(plain, "1.08x")]).toEqual([true, false]);
  expect([has(detailed, "1.18x"), has(detailed, "1.08x")]).toEqual([false, true]);
});

it("names on each side of the track the trains that run there: Étoile on the right of the line, Nation on the left", () => {
  const map = cityMap("paris"), hall = parisBirHakeimFrameForTest(map)!;
  const of = (stop: string): ScreenPlacementRecord[] => parisStationPlacements(map).filter((p) => p.id.includes(`-${stop}-`) && p.departures);
  const calls = (stop: string): string[] => [...new Set(of(stop).map(({ departures: d }) => `${d!.platformLabel}: ${d!.stopIds.join() || "none"}`))].sort();
  for (const look of ["current", "detailed"] as const) {
    pinLook(look);
    expect(calls("bir-hakeim")).toEqual(["Nation: bir-hakeim-r", "Étoile: bir-hakeim"]);
    const sides = of("bir-hakeim").map((p) => [p.departures!.platformLabel, Math.sign(worldToBirHakeimLocal(hall, p.at[0], p.at[2])[1])] as const);
    expect(new Set(sides.map(([label, side]) => `${label} ${side}`)).size, "one name a side").toBe(2);
    // At either end of a line the trains turn: nobody calls at the far platform, and no empty board hangs there.
    expect(calls("dupleix")).toEqual(["Étoile: dupleix"]);
    expect(calls("gare-d-austerlitz")).toEqual(["Bobigny: gare-d-austerlitz"]);
  }
});

it("shows 0 only while the train stands at the platform", () => {
  const train = (remainingSeconds: number, atPlatform: boolean): StationDeparture => ({ vehicleId: "line-m6/1", serviceId: "line-m6", stopId: "bir-hakeim",
    line: "M6", destination: "Étoile", remainingTicks: remainingSeconds / 15, remainingSeconds, minutes: remainingSeconds < 20 ? 0 : Math.ceil(remainingSeconds / 60),
    atPlatform, status: "on_time", delayMinutes: 0 });
  const faces = (departure: StationDeparture): string => JSON.stringify(buildParisSielMesh("line-m6", "Étoile", [departure], 43200).faces);
  clearStationScreenCaches();
  const soon = faces(train(15, false));
  clearStationScreenCaches();
  const minute = faces(train(50, false));
  clearStationScreenCaches();
  expect(soon, "the last seconds still read 1").toBe(minute);
  expect(faces(train(0, true))).not.toBe(minute);
});
