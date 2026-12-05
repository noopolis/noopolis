import { describe, expect, it } from "vitest";
import { railServices } from "@noopolis/model";
import { amsterdamMap, SHED_EAVE } from "./amsterdam-map-data.ts";
import { AMSTERDAM_UNIT } from "./amsterdam-map-format.ts";
import { GROUND_Y, TRACK_Y } from "./amsterdam-map-levels.ts";
import { grandStation } from "./amsterdam-map-station.ts";
import { departureAt, passingTrains, runFront } from "./amsterdam-map-trains.ts";

const map = amsterdamMap(), trains = passingTrains(map);
const station = map.buildings.find(grandStation)!;
// The longest set (sixteen Eurostar cars) and the shortest (a four-car sprinter), in units.
const LONGEST = 395 / AMSTERDAM_UNIT, SHORTEST = 75.8 / AMSTERDAM_UNIT;

describe("passingTrains", () => {
  it("runs each service class through Centraal, both ways", () => {
    expect(trains.length).toBeGreaterThanOrEqual(2);
    expect(new Set(trains.flatMap((train) => train.services))).toEqual(new Set(railServices));
    expect(new Set(trains.map((train) => train.reverse))).toEqual(new Set([false, true]));
    for (const train of trains) expect(train.unit).toBe(AMSTERDAM_UNIT);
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
    const sheds = (station.parts ?? []).map((part) => map.buildings[part]!).filter((b) => b.roof === "round");
    expect(sheds.length).toBeGreaterThanOrEqual(3);
    for (const shed of sheds) expect(shed.base).toBe(SHED_EAVE);
    expect((SHED_EAVE + GROUND_Y - TRACK_Y) * AMSTERDAM_UNIT).toBeGreaterThan(5.5 + 1);
  });
});
