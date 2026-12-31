import { beforeAll, expect, it, vi } from "vitest";
import { loadVehicleFile } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";

const posed = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./street-platform-path.ts", async (load) => {
  const own = await load<typeof import("./street-platform-path.ts")>();
  return { ...own, platformRidePose: (...asked: Parameters<typeof own.platformRidePose>) => { posed.calls++; return own.platformRidePose(...asked); } };
});
const { platformRides } = await import("./street-platform-flows.ts");
const { platformSide } = await import("./street-platform-side.ts");

const map = cityMap("berlin"), platforms = map.cover.filter((c) => c.kind === "platform");
const names = (kind: string): string[] => Array.from({ length: 16 }, (_, i) => kind + "." + i);
const boarding = names("on"), alighting = names("off");
const stop = { id: "line-s7/1", mode: "train", vehicleModel: "sbahn-br481", scale: PEOPLE_SCALE, at: [-308.8217, 3.3, -85.6348], heading: .3217,
  stop: "friedrichstrasse-r", waiting: true, dwellSince: 619, dwellUntil: 621, railSeats: boarding, priorRailSeats: alighting, passengers: boarding, priorPassengers: alighting };
beforeAll(() => loadVehicleFile("sbahn-br481-near"));

it("asks each platform of the city once for a door, and the outline of the near ones alone", () => {
  let asked = 0;
  const counted = platforms.map((p) => ({ ...p, get box() { asked++; return p.box; } }));
  const [x, , z] = stop.at as [number, number, number], side = platformSide(counted, x, z, stop.heading);
  expect(side?.cover.box).toEqual(platformSide(platforms, x, z, stop.heading)?.cover.box);
  expect(asked).toBeLessThan(platforms.length + 1000);
  asked = 0;
  expect(platformSide(counted, 1e5, 1e5, 0)).toBeUndefined();
  expect(asked).toBe(platforms.length);
});

it("works out the pose of a neighbour only where the walk to the stairs comes near", () => {
  posed.calls = 0;
  const rides = platformRides(stop, "berlin", map, platforms, 5);
  expect(rides.filter((r) => r.access).length).toBeGreaterThan(2);
  expect(posed.calls).toBeLessThan(30_000); // 255,521 when each neighbour was posed at each step
});
