import { describe, expect, it } from "vitest";
import { pinQuality } from "../../../core/index.ts";
import { eyeCamera, MODEL_PER_METRE } from "../../../shared/layout/index.ts";
import { loadVehicleFile, vehicleFrame, type TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { doorsOpen, fleetDoors, transitConsists } from "./street-transit-consists.ts";

// A straight east-west tram line, and the same line bending north after x = 0.
const straight = { rails: [{ kind: "tram", flags: 0, points: [[-60, 0], [60, 0]] }] } as unknown as CityMap;
const bend = { rails: [{ kind: "tram", flags: 0, points: [[-60, 0], [0, 0],
  ...Array.from({ length: 30 }, (_, i): [number, number] => [15 * Math.sin((i + 1) / 30 * Math.PI / 2), 15 - 15 * Math.cos((i + 1) / 30 * Math.PI / 2)])] }] } as unknown as CityMap;
const tram = (at: [number, number, number], fields: Partial<TrafficPose> = {}): TrafficPose =>
  ({ id: "line-tram-14/1", vehicleId: "line-tram-14/1", service: "line-tram-14", mode: "tram", vehicleModel: "tram", at, heading: 0, scale: PEOPLE_SCALE, ...fields });

describe("transit consists", () => {
  it("draws the 30 m authored tram with sliding leaves and a single seat per rider", async () => {
    await loadVehicleFile("gvb-15g-near");
    pinQuality("high");
    try {
      const camera = eyeCamera([0,2,18],0,.09,40,1280,800);
      const draw = (waiting: boolean) => {
        const pose = tram([0,0,0],{ waiting, passengers: ["ada","emma","luis"] });
        return vehicleFrame(transitConsists([pose],"amsterdam",straight).cars,camera)!;
      };
      const shut = draw(false), open = draw(true);
      expect(shut).toHaveLength(5);
      expect(open).toHaveLength(25);
      const leaves = open.filter(item => item.id?.endsWith("/door"));
      expect(leaves).toHaveLength(20);
      expect(new Set(leaves.map(item => item.mesh)).size).toBe(1);
      expect(shut[0]!.mesh.vertices.length-open[0]!.mesh.vertices.length).toBe(4*leaves[0]!.mesh.vertices.length);
      expect(open.flatMap(item => item.riders?.map(rider => rider.id) ?? [])).toEqual(["ada","emma","luis"]);
      let left = Infinity, right = -Infinity;
      for (const item of shut) {
        expect(item.mesh.surfaceData).toBeDefined();
        const vertices = item.mesh.vertices;
        for (let index = 0; index < vertices.length; index += 6) {
          const along = item.at[0]!/item.scale + vertices[index]!*item.turn[0]!;
          left = Math.min(left,along); right = Math.max(right,along);
        }
      }
      expect(right-left).toBeCloseTo(30,1);
    } finally { pinQuality(null); }
  });

  it("draw an Amsterdam tram as its five modules with their door leaves, and leave other vehicles alone", () => {
    const bus = { id: "b", mode: "bus", at: [0, 0, 0] as [number, number, number], scale: PEOPLE_SCALE };
    const stopped = tram([0, .3, 0], { stop: "dam", progress: 0 } as Partial<TrafficPose>);
    const { rest, cars } = transitConsists([stopped, bus], "amsterdam", straight);
    expect(new Set(cars.map(car => car.consist))).toEqual(new Set([stopped]));
    expect(rest).toEqual([bus]);
    const bodies = cars.filter((c) => !c.id.endsWith("/door"));
    expect(bodies).toHaveLength(5);
    // Five doors a side, two leaves each.
    expect(cars.length - bodies.length).toBe(20);
    // Nose to tail the modules draw the tram's full 30 m, at the people's metre, centred on its pose.
    let lo = Infinity, hi = -Infinity;
    for (const car of bodies) for (const face of car.mesh.faces) for (const p of face.points) {
      const x = car.at[0]! + Math.cos(car.heading) * p[0]! * car.scale;
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    const metre = MODEL_PER_METRE * PEOPLE_SCALE;
    expect(Math.abs((hi - lo) / metre - 30)).toBeLessThan(1); // couplers stand out past the noses
    expect(Math.abs((hi + lo) / 2)).toBeLessThan(.3);
  });

  it("bend a tram's modules round a curve on the rails", () => {
    const { cars } = transitConsists([tram([5, .3, .9], { heading: .35 })], "amsterdam", bend);
    const bodies = cars.filter((c) => !c.id.endsWith("/door"));
    const headings = bodies.map((c) => c.heading);
    // The leading module has turned well into the curve while the last still runs along the straight.
    expect(Math.max(...headings) - Math.min(...headings)).toBeGreaterThan(.4);
    for (const car of bodies) {
      const [x = 0, , z = 0] = car.at, off = x <= 0 ? Math.abs(z) : Math.abs(Math.hypot(x, z - 15) - 15);
      expect(off, car.id).toBeLessThan(.4);
    }
  });

  it("open the doors only while the tram stands at its stop", () => {
    expect(doorsOpen(tram([0, 0, 0], { stop: "dam", progress: 0 } as Partial<TrafficPose>), 10)).toBe(1);
    expect(doorsOpen(tram([0, 0, 0], { stop: "dam", progress: .4 } as Partial<TrafficPose>), 10)).toBe(0);
    expect(doorsOpen(tram([0, 0, 0], { stop: "dam", progress: .4, waiting: true } as Partial<TrafficPose>), 10)).toBe(1);
    // Timed from the tick it stopped on: shut on arrival, open a third of a tick later.
    expect(doorsOpen(tram([0, 0, 0], { waiting: true, dwellSince: 10 } as Partial<TrafficPose>), 10)).toBe(0);
    expect(doorsOpen(tram([0, 0, 0], { waiting: true, dwellSince: 10 } as Partial<TrafficPose>), 10.3)).toBe(1);
    const { cars: shut } = transitConsists([tram([0, .3, 0], { stop: "dam", progress: .5 } as Partial<TrafficPose>)], "amsterdam", straight);
    const { cars: arriving } = transitConsists([tram([0, .3, 0], { waiting: true, dwellSince: 10 } as Partial<TrafficPose>)], "amsterdam", straight, 10.1);
    const { cars: open } = transitConsists([tram([0, .3, 0], { stop: "dam", progress: 0 } as Partial<TrafficPose>)], "amsterdam", straight);
    const gap = (cars: typeof shut): number => {
      const leaves = cars.filter((c) => c.id.endsWith("/0/door")).map((c) => c.at[0]!).sort((a, b) => a - b);
      return leaves[leaves.length - 1]! - leaves[0]!;
    };
    expect(gap(open)).toBeGreaterThan(gap(arriving) + .3);
    // A tram on the move draws its doors shut in its modules' own meshes, with no leaves of their own to draw.
    expect(shut).toHaveLength(5);
    expect(shut[0]!.mesh).not.toBe(open[0]!.mesh);
    expect(shut[0]!.mesh.faces.length).toBeGreaterThan(open[0]!.mesh.faces.length);
  });

  it("let riders on and off at the tram's own doors", () => {
    const doors = fleetDoors(tram([0, 0, 0]), "amsterdam")!;
    expect(doors).toHaveLength(5);
    expect(Math.max(...doors) - Math.min(...doors)).toBeGreaterThan(8);
    expect(fleetDoors(tram([0, 0, 0]), "florence")).toBeUndefined();
  });
});
