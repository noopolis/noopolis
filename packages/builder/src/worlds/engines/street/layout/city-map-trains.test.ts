import { describe, expect, it } from "vitest";
import { railServices } from "@noopolis/model";
import { cityMap, SHED_EAVE } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y, TRACK_Y } from "./city-map-levels.ts";
import { grandStation } from "./city-map-station.ts";
import { departureAt, passingTrains, runFront } from "./city-map-trains.ts";

const map = cityMap("amsterdam"), trains = passingTrains(map);
const station = map.buildings.find(grandStation)!;
// The longest set (sixteen Eurostar cars) and the shortest (a four-car sprinter), in units.
const LONGEST = 395 / CITY_UNIT, SHORTEST = 75.8 / CITY_UNIT;

describe("passingTrains", () => {
  it("runs each service class through Centraal, both ways", () => {
    expect(trains.length).toBeGreaterThanOrEqual(2);
    expect(new Set(trains.flatMap((train) => train.services))).toEqual(new Set(railServices));
    expect(new Set(trains.map((train) => train.reverse))).toEqual(new Set([false, true]));
    for (const train of trains) expect(train.unit).toBe(CITY_UNIT);
  });

  it("stops every train centred on Centraal's platforms", () => {
    for (const train of trains) for (const length of [SHORTEST, LONGEST]) {
      let front = 0;
      for (let time = 0; time < train.headway; time += .5) {
        const next = runFront(train, length, time);
        if (next === null) break;
        expect(next, train.id).toBeGreaterThanOrEqual(front);
        front = next;
      }
      // It stands still a while with its middle by the station.
      const halts = [...Array(train.headway * 2).keys()].map((k) => runFront(train, length, k / 2));
      const standing = halts.filter((front, k) => front !== null && front === halts[k + 1]);
      expect(standing.length, train.id).toBeGreaterThan(10);
      const middle = standing[0]! - length / 2, distance = train.reverse ? train.path.length - middle : middle;
      const [x, , z] = train.path.atDistance(distance).at;
      const [l, r, n, f] = station.box;
      expect(x > l && x < r && z > n && z < f, train.id).toBe(true);
    }
  });

  it("clears the map before the next departure on the same track", () => {
    for (const train of trains) expect(runFront(train, LONGEST, train.headway - 1), train.id).toBeNull();
  });

  it("rotates its services departure by departure", () => {
    const train = trains[0]!, seen = new Set<string>();
    for (let n = 0; n < train.services.length; n++) seen.add(departureAt(train, n * train.headway + 1).service);
    expect(seen).toEqual(new Set(train.services));
    expect(departureAt(train, train.headway * 3 + 5)).toMatchObject({ number: 3, time: 5 });
  });

  it("lifts Centraal's train sheds over the trains, their pantographs and the wire", () => {
    const sheds = (station.parts ?? []).map((part) => map.buildings[part]!).filter((b) => b.shed);
    expect(sheds.length).toBeGreaterThanOrEqual(3);
    for (const shed of sheds) expect(shed.base).toBe(SHED_EAVE);
    expect((SHED_EAVE + GROUND_Y - TRACK_Y) * CITY_UNIT).toBeGreaterThan(5.5 + 1);
  });

  it("arrives, dwells at the buffer stop and reverses back out at a dead-end terminus (Firenze SMN)", () => {
    const flMap = cityMap("florence"), flTrains = passingTrains(flMap);
    expect(flTrains.length).toBe(4);
    for (const train of flTrains) {
      expect(train.terminus, train.id).toBe(true);
      const samples = [...Array(train.headway * 2).keys()].map((k) => runFront(train, 202 / CITY_UNIT, k / 2));
      const peak = Math.max(...samples.filter((v): v is number => v !== null));
      const peakIdx = samples.indexOf(peak), lastPeakIdx = samples.lastIndexOf(peak);
      expect(lastPeakIdx - peakIdx, train.id).toBeGreaterThan(15);
      // Reverses back down after dwelling and clears before the next departure.
      const after = samples.slice(lastPeakIdx + 1).filter((v): v is number => v !== null);
      expect(after.length, train.id).toBeGreaterThan(5);
      expect(after.at(-1)!, train.id).toBeLessThan(peak * 0.2);
      expect(runFront(train, 202 / CITY_UNIT, train.headway - 1), train.id).toBeNull();
    }
  });
});
