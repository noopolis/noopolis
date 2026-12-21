import { describe, expect, it } from "vitest";
import { trainModels, type TrainModel } from "@noopolis/model";
import type { CityMesh } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { RAILWAY_PLATFORM_Y, TRACK_Y } from "../layout/city-map-levels.ts";
import { carKind, carPivots, doorPositions, trainCarMesh } from "./train-car-mesh.ts";
import { carCount, carLength, CONTACT_WIRE, LOADING_GAUGE, setLength, TRAIN_SETS } from "./train-sets.ts";

// A mesh's extent along each axis, in metres: [min, max] of x, y and z.
type Span = [number, number];
function extent(mesh: CityMesh, keep: (p: readonly number[]) => boolean = () => true): [Span, Span, Span] {
  const box: [Span, Span, Span] = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
  for (const face of mesh.faces) for (const p of face.points) if (keep(p))
    box.forEach((span, i) => { span[0] = Math.min(span[0], p[i]!); span[1] = Math.max(span[1], p[i]!); });
  return box;
}

// The real fleets: car lengths over the couplers, cars per set and height over the rails, in metres.
const REAL: Record<TrainModel, { cab: number; middle: number; cars: number; height: number; width: number }> = {
  "ns-virm": { cab: 27.3, middle: 26.5, cars: 6, height: 4.64, width: 3.02 },
  "ns-icng": { cab: 21.0, middle: 20.5, cars: 8, height: 4.1, width: 2.82 },
  "ns-sng": { cab: 21.68, middle: 16.2, cars: 4, height: 4.0, width: 2.88 },
  "db-ice-3neo": { cab: 25.8, middle: 24.8, cars: 8, height: 3.89, width: 2.92 },
  "eurostar-e320": { cab: 25.7, middle: 24.2, cars: 16, height: 3.89, width: 2.95 },
  "fs-frecciarossa-1000": { cab: 26.2, middle: 24.93, cars: 8, height: 3.8, width: 2.92 },
  "italo-evo": { cab: 27.65, middle: 26.4, cars: 7, height: 3.85, width: 2.83 },
  "fs-rock": { cab: 28.1, middle: 26.87, cars: 5, height: 4.3, width: 2.8 },
  "fs-pop": { cab: 22.8, middle: 19.3, cars: 4, height: 4.28, width: 2.82 },
  "sncf-tgv-duplex": { cab: 22.15, middle: 19.49, cars: 10, height: 4.3, width: 2.9 },
  "sncf-regio2n": { cab: 15.8, middle: 13.07, cars: 8, height: 4.32, width: 2.99 },
  "ratp-mi09": { cab: 22.4, middle: 22.4, cars: 5, height: 4.32, width: 2.9 },
  "sbahn-br481": { cab: 18.4, middle: 18.4, cars: 4, height: 3.59, width: 3.0 },
  "odeg-desiro-hc": { cab: 26.23, middle: 26.4, cars: 4, height: 4.64, width: 2.82 },
  "db-twindexx": { cab: 26.8, middle: 26.4, cars: 4, height: 4.63, width: 2.82 },
  "jr-n700s": { cab: 27.35, middle: 25.0, cars: 16, height: 3.6, width: 3.36 },
  "jr-e5": { cab: 26.5, middle: 25.0, cars: 10, height: 3.65, width: 3.35 },
  "jr-e235": { cab: 20.0, middle: 20.0, cars: 11, height: 3.62, width: 2.95 },
  "jr-e233": { cab: 20.0, middle: 20.0, cars: 10, height: 3.62, width: 2.95 },
  "jr-e233-kt": { cab: 20.0, middle: 20.0, cars: 10, height: 3.62, width: 2.95 },
};

describe("train sets", () => {
  it("measure up to the real fleets", () => {
    for (const model of trainModels) {
      const set = TRAIN_SETS[model], real = REAL[model];
      expect(set.cars, model).toBe(real.cars);
      expect(set.cab, model).toBeCloseTo(real.cab, 0);
      expect(set.middle, model).toBeCloseTo(real.middle, 0);
      expect(Math.abs(set.height - real.height), model).toBeLessThan(.1);
      expect(Math.abs(set.width - real.width), model).toBeLessThan(.05);
    }
    // VIRM-VI 162 m, ICE 3neo 200.7 m, SNG-IV 75.8 m, e320 about 400 m over sixteen cars.
    // The VIRM's cars between the cabs run 26.5 to 27.5 m; the set takes the common 26.46 m.
    expect(Math.abs(setLength(TRAIN_SETS["ns-virm"]) - 161.9)).toBeLessThan(2);
    expect(setLength(TRAIN_SETS["db-ice-3neo"])).toBeCloseTo(200.7, 0);
    expect(setLength(TRAIN_SETS["ns-sng"])).toBeCloseTo(75.76, 1);
    expect(Math.abs(setLength(TRAIN_SETS["eurostar-e320"]) - 395)).toBeLessThan(10);
    expect(Math.abs(setLength(TRAIN_SETS["sncf-tgv-duplex"]) - 200.2)).toBeLessThan(1);
    expect(Math.abs(setLength(TRAIN_SETS["sncf-regio2n"]) - 110)).toBeLessThan(1);
    expect(setLength(TRAIN_SETS["ratp-mi09"])).toBeCloseTo(112, 1);
  });

  it("run the Berlin S-Bahn as a full Vollzug: two Halbzuege of four cars, cab to cab in the middle", () => {
    const set = TRAIN_SETS["sbahn-br481"];
    expect(carCount(set)).toBe(8);
    expect(setLength(set)).toBeCloseTo(147.2, 1);
    const roles = Array.from({ length: carCount(set) }, (_, i) => carKind(set, i).role);
    expect(roles).toEqual(["lead", "middle", "middle", "tail", "lead", "middle", "middle", "tail"]);
  });

  it("are drawn on the map's scale, where a unit is 2.4 m and the platforms stand 76 cm over the rails", () => {
    expect(CITY_UNIT).toBe(2.4);
    expect((RAILWAY_PLATFORM_Y - TRACK_Y) * CITY_UNIT).toBeCloseTo(.76, 1);
    // The sprinter's floor is level with the platform; double-deck fleets have two window rows.
    const doubleDeck = new Set<TrainModel>(["ns-virm", "fs-rock", "sncf-tgv-duplex", "sncf-regio2n", "ratp-mi09", "odeg-desiro-hc", "db-twindexx"]);
    expect(Math.abs(TRAIN_SETS["ns-sng"].floor - (RAILWAY_PLATFORM_Y - TRACK_Y) * CITY_UNIT)).toBeLessThan(.05);
    for (const model of trainModels) expect(TRAIN_SETS[model].rows, model).toHaveLength(doubleDeck.has(model) ? 2 : 1);
    expect(TRAIN_SETS["ns-sng"].articulated).toBe(true);
  });

  it("build every car to its length and within the loading gauge, wheels on the rails", () => {
    for (const model of trainModels) {
      const set = TRAIN_SETS[model];
      for (let index = 0; index < carCount(set); index++) {
        const { role, raised } = carKind(set, index), length = carLength(set, index);
        // The pantograph folded: a raised one reaches over the gauge to the wire.
        const mesh = trainCarMesh(model, role, raised ? "down" : undefined), [, y, z] = extent(mesh);
        // The body over the floor: an articulated car's shared bogie reaches under its neighbour.
        const [x] = extent(mesh, (p) => p[1]! > set.floor + .1);
        expect(x[1] - x[0], model + " car " + index).toBeGreaterThan(length - .5);
        expect(x[1] - x[0], model + " car " + index).toBeLessThan(length + .5);
        expect(y[0], model).toBeGreaterThan(-.02);
        expect(y[1], model).toBeLessThanOrEqual(LOADING_GAUGE.height);
        expect(Math.max(-z[0], z[1]) * 2, model).toBeLessThanOrEqual(LOADING_GAUGE.width);
        expect(Math.abs(set.height - (y[1] - .2)), model).toBeLessThan(.35);
        // The wheel treads stand on the rail heads, 1.435 m apart.
        const treads = extent(trainCarMesh(model, role), (p) => p[1]! < .02);
        expect(treads[2][1] * 2, model).toBeGreaterThan(1.3);
        expect(treads[2][1] * 2, model).toBeLessThan(1.6);
      }
    }
  });

  it("raise one pantograph to the contact wire", () => {
    for (const model of trainModels) {
      const set = TRAIN_SETS[model], index = set.pantographs[0];
      if (index === undefined) continue;
      const [, y] = extent(trainCarMesh(model, carKind(set, index).role, "up"));
      expect(Math.abs(y[1] - CONTACT_WIRE), model).toBeLessThan(.05);
    }
  });

  it("puts the doors inside the car body and the bogies under it", () => {
    for (const model of trainModels) {
      const set = TRAIN_SETS[model];
      for (const x of doorPositions(set, set.middle)) expect(Math.abs(x), model).toBeLessThan(set.middle / 2 - set.doorWidth / 2);
      const [front, rear] = carPivots(set, "middle", set.middle);
      expect(front - rear, model).toBeGreaterThan(set.middle / 2);
    }
  });

  it("shares one mesh per kind of car", () => {
    expect(trainCarMesh("ns-virm", "middle")).toBe(trainCarMesh("ns-virm", "middle"));
    expect(trainCarMesh("ns-virm", "lead")).not.toBe(trainCarMesh("ns-virm", "tail"));
  });
});
