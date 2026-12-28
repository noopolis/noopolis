import { expect, it } from "vitest";
import type { TrafficPose } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { stationTracks } from "../layout/city-station-tracks.ts";
import { cityTransit } from "../layout/city-transit-data.ts";
import { placedFleet } from "./street-transit-consists.ts";

/** Metres between two looks at a train, and the most a car may slip to its side meanwhile. */
const STEP = 3, SLIP = .9;

it("lets a train that changes tracks roll across, and never jump to the rail beside", () => {
  const map = cityMap("berlin")!, line = cityTransit("berlin")!.lines.find((other) => other.id === "s7")!, tracks = stationTracks("berlin", line)!;
  const slips: string[] = [];
  let looks = 0;
  for (const way of ["out", "back"] as const) {
    const course = tracks[way].flat();
    let before: { at: readonly number[] }[] | undefined;
    for (let i = 1; i < course.length; i++) {
      const a = course[i - 1]!, b = course[i]!, dx = b[0] - a[0], dz = b[1] - a[1], steps = Math.ceil(Math.hypot(dx, dz) * CITY_UNIT / STEP);
      for (let k = 0; k < steps; k++) {
        const pose = { id: "s7", vehicleId: "s7", service: "line-s7", mode: "train", vehicleModel: "sbahn-br481", scale: 1, heading: Math.atan2(dz, dx),
          at: [a[0] + dx * k / steps, 0, a[1] + dz * k / steps] } as TrafficPose;
        const cars = placedFleet(pose, "berlin", map)!.cars;
        cars.forEach((car, index) => {
          const last = before?.[index]?.at;
          if (!last) return;
          const slip = Math.abs((car.at[2]! - last[2]!) * Math.cos(car.heading) - (car.at[0]! - last[0]!) * Math.sin(car.heading)) * CITY_UNIT;
          if (slip > SLIP) slips.push(`${way} car ${index} ${slip.toFixed(1)} m at ${car.at[0]!.toFixed(0)}, ${car.at[2]!.toFixed(0)}`);
        });
        before = cars; looks++;
      }
    }
  }
  expect(looks).toBeGreaterThan(1000);
  expect(slips).toEqual([]);
}, 120_000);
