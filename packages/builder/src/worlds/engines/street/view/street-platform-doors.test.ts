import { afterEach, beforeAll, expect, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { loadVehicleFile, type TrafficPose } from "../../../shared/three/index.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { birHakeimLocalToWorld, resolveBirHakeimTrackFrame } from "../layout/paris-bir-hakeim-track.ts";
import { platformRides } from "./street-platform-flows.ts";
import { stationHallTrains, transitConsists } from "./street-transit-consists.ts";

beforeAll(async () => { await loadVehicleFile("ratp-metro-near"); await loadVehicleFile("sbahn-br481-near"); });
afterEach(() => pinLook(null));

// The leaves of each side of a standing train, and how far the two of a door stand apart: about 0.6 m shut, over 1 m open.
function gaps(pose: TrafficPose, city: string, map: CityMap): Map<1 | -1, number[]> {
  const { cars } = transitConsists([pose], city, map, 1e6), out = new Map<1 | -1, number[]>([[1, []], [-1, []]]);
  const bodies = new Map(cars.filter((c) => !c.id.endsWith("/door")).map((c) => [c.id, c]));
  const leaves = cars.filter((c) => c.id.endsWith("/door")), ahead = pose.heading ?? 0;
  for (let i = 0; i < leaves.length; i += 2) {
    const a = leaves[i]!, b = leaves[i + 1]!, car = bodies.get(a.id.replace("/door", ""))!;
    const side = (a.at[2]! - car.at[2]!) * Math.cos(ahead) - (a.at[0]! - car.at[0]!) * Math.sin(ahead) > 0 ? 1 : -1;
    out.get(side)!.push(Math.hypot(a.at[0]! - b.at[0]!, a.at[2]! - b.at[2]!) / a.scale);
  }
  return out;
}
function opensOnly(side: 1 | -1, pose: TrafficPose, city: string, map: CityMap): void {
  const found = gaps(pose, city, map), open = found.get(side)!, shut = found.get(side === 1 ? -1 : 1)!;
  expect(open.length).toBeGreaterThan(4);
  expect(shut).toHaveLength(open.length);
  expect(Math.min(...open), "a door at the platform stays shut").toBeGreaterThan(Math.max(...shut) * 1.7);
}

it("opens a Line 6 train on the side of its platform in both directions, and its riders use those doors", () => {
  pinLook("detailed");
  const map = cityMap("paris"), hall = resolveBirHakeimTrackFrame(map)!, platforms = map.cover.filter((c) => c.kind === "platform");
  for (const along of [1, -1] as const) {
    const [x, z] = birHakeimLocalToWorld(hall, hall.stopM, along * 1.6), names = Array.from({ length: 12 }, (_, i) => `on.${i}`);
    const [pose] = stationHallTrains([{ id: `m6/${along}`, vehicleId: `m6/${along}`, service: "line-m6", mode: "subway", vehicleModel: "ratp-metro", scale: PEOPLE_SCALE,
      at: [x, hall.trackY, z], heading: Math.atan2(hall.uz * along, hall.ux * along), waiting: true, railSeats: names, priorRailSeats: [] }], map);
    opensOnly(1, pose!, "paris", map); // The platforms lie to the right of both tracks.
    const rides = platformRides({ ...pose!, dwellSince: 10, dwellUntil: 16 } as TrafficPose, "paris", map, platforms, 5);
    expect(rides.length).toBeGreaterThan(2);
  }
});

it("opens an S-Bahn at Friedrichstrasse towards its platform, on both sides in the other looks", () => {
  const map = cityMap("berlin"), pose = { id: "line-s7/1", mode: "train", vehicleModel: "sbahn-br481", scale: PEOPLE_SCALE,
    at: [-308.8217, 3.3, -85.6348], heading: .3217, stop: "friedrichstrasse-r", waiting: true };
  const names = Array.from({ length: 12 }, (_, i) => `on.${i}`), platforms = map.cover.filter((c) => c.kind === "platform");
  const ride = platformRides({ ...pose, railSeats: names, priorRailSeats: [], dwellSince: 10, dwellUntil: 14 } as TrafficPose, "berlin", map, platforms, 5)[0]!;
  const side = (ride.door.sign * (Math.cos(ride.door.heading - pose.heading) < 0 ? -1 : 1)) as 1 | -1;
  pinLook("detailed");
  opensOnly(side, pose, "berlin", map);
  for (const look of ["current", "pixel"] as const) {
    pinLook(look);
    const all = [...gaps(pose, "berlin", map).values()].flat();
    expect(Math.min(...all)).toBeCloseTo(Math.max(...all), 5);
  }
});

it("opens a tram that stops in the street towards the kerb: the right, or the left where a city drives there", () => {
  const map = { rails: [{ kind: "tram", flags: 0, points: [[-60, 0], [60, 0]] }], cover: [] } as unknown as CityMap;
  const tram: TrafficPose = { id: "t/1", vehicleId: "t/1", mode: "tram", vehicleModel: "tram", at: [0, .3, 0], heading: 0, scale: PEOPLE_SCALE, waiting: true };
  pinLook("detailed");
  opensOnly(1, tram, "amsterdam", map);
  opensOnly(1, { ...tram, id: "t/2", vehicleId: "t/2", heading: Math.PI }, "amsterdam", map);
  const train = { ...tram, id: "t/3", vehicleId: "t/3", mode: "train", vehicleModel: "jr-e235" };
  opensOnly(-1, train, "tokyo", { ...map, rails: [{ kind: "rail", flags: 0, points: [[-200, 0], [200, 0]] }] } as unknown as CityMap);
});
