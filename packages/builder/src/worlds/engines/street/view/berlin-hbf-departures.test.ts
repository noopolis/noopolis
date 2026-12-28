import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pinLook, skins } from "../../../core/index.ts";
import { hbfDepartures, hbfTrackOf, hbfTrainOn, HBF_SBAHN_TRACK } from "../layout/berlin-hbf-departures.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { departureAt, passingTrains, platformWindow, runFront } from "../layout/city-map-trains.ts";
import { TRAIN_SETS } from "../three/train-sets.ts";
import { departureModel, sceneryStation, type TrainDressing } from "./street-scenery-trains.ts";

const map = cityMap("berlin"), trains = passingTrains(map).filter((train) => hbfTrackOf(map, train));
const dressing: TrainDressing = skins.get("berlin")!.transport.train!.trains!;

describe("trains and boards of Berlin Hauptbahnhof", () => {
  beforeAll(() => pinLook("detailed"));
  afterAll(() => pinLook(null));

  it("lists each run once, on the track where it stands", () => {
    expect(trains.map((train) => hbfTrackOf(map, train)).sort()).toEqual(["11", "14", "15"]);
    for (const tick of [0, 137, 4021]) {
      const rows = hbfDepartures(map, undefined, [], trains, tick, 5);
      expect(new Set(rows.map((row) => row.vehicleId)).size).toBe(rows.length);
      for (const row of rows) {
        const train = trains.find((t) => row.vehicleId.startsWith(t.id + "/"))!;
        expect(row.track).toBe(hbfTrackOf(map, train));
        expect(row.destination).toBe(train.reverse ? "Spandau" : "Ostbahnhof");
        expect(row.line).toBe(row.track === "15" ? "S" : row.serviceId === "high-speed" ? "ICE" : "RE");
      }
      expect(rows.map((row) => row.remainingSeconds)).toEqual(rows.map((row) => row.remainingSeconds).toSorted((a, b) => a - b));
    }
  });

  it("calls a train at the platform exactly while it stands there", () => {
    for (const train of trains) {
      const [arrive, leave] = platformWindow(train);
      expect(runFront(train, 75, arrive)).toBeCloseTo(runFront(train, 75, leave - 0.01)!, 2);
      expect(runFront(train, 75, arrive - 1)!).toBeLessThan(runFront(train, 75, arrive)! - 0.5);
      expect(runFront(train, 75, leave + 1)!).toBeGreaterThan(runFront(train, 75, arrive)! + 0.5);
    }
  });

  it("draws S-Bahn sets on tracks 15 and 16 only, and never one on a main track", () => {
    expect(hbfTrainOn(HBF_SBAHN_TRACK, "intercity")).toBe("suburban");
    const station = sceneryStation({ mapCity: "berlin" })!;
    for (const [index, train] of trains.entries()) for (let number = 0; number < 9; number++) {
      const { service } = departureAt(train, number * train.headway), listed = departureModel(dressing, train, index, number, service)!;
      const drawn = station.model(train, service, listed, dressing);
      expect(TRAIN_SETS[drawn].model.startsWith("sbahn")).toBe(hbfTrackOf(map, train) === "15");
    }
  });
});
