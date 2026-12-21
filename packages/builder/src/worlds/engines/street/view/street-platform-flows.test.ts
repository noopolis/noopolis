import { beforeAll, expect, it } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { loadVehicleFile } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { platformRides } from "./street-platform-flows.ts";
import { platformRidePose, supportedApproach } from "./street-platform-path.ts";
import { doorsOpen } from "./street-transit-consists.ts";

const map = cityMap("berlin"), platforms = map.cover.filter(c => c.kind === "platform");
const stop = { id: "line-s7/1", mode: "train", vehicleModel: "sbahn-br481", scale: PEOPLE_SCALE,
  at: [-308.8217, 3.3, -85.6348], heading: .3217, stop: "friedrichstrasse-r", waiting: true, dwellSince: 619, dwellUntil: 621 };
const names = (kind: string) => Array.from({ length: 16 }, (_, i) => kind + "." + i);
const boarding = names("on"), alighting = names("off");
beforeAll(() => loadVehicleFile("sbahn-br481-near"));

it("moves every visible S7 passenger from the drawn platform through an open leaf to their actual seat", () => {
  const pose = { ...stop, railSeats: boarding, priorRailSeats: alighting, passengers: boarding, priorPassengers: alighting };
  const routes = platformRides(pose, "berlin", map, platforms, 5);
  expect(routes.map(r => r.id).sort()).toEqual([...alighting,...boarding].sort());
  const clearance = (x: number, z: number) => platforms.some(p => inFootprint([x,z],p.rings));
  for (const r of routes) {
    const d = r.door, pos = (s: number) => platformRidePose(r, s, PEOPLE_SCALE);
    const across = (p: number[]) => d.sign*((p[2]!-d.origin[2]!)*Math.cos(d.heading)-(p[0]!-d.origin[0]!)*Math.sin(d.heading))/d.unit;
    expect(supportedApproach(r, clearance)).toBe(true);
    expect(pos(0)?.moving).toBe(false);
    expect(pos(0)).toEqual(pos(.5));
    let crossed = false, swung = false;
    for (let frame = 1; frame < 240; frame++) {
      const t = frame/24, p = pos(t), a = pos(t-1/24);
      if (!p?.at || !a?.at || p.posture === "seated" || a.posture === "seated") continue;
      const travel = Math.hypot(p.at[0]!-a.at[0]!,p.at[2]!-a.at[2]!)/d.unit;
      expect(travel).toBeLessThan(.25);
      if (p.moving && Math.abs(Number(p.step)) > .4) swung = true;
      if ((across(a.at)-d.wall)*(across(p.at)-d.wall) < 0) {
        const along = ((p.at[0]!-d.origin[0]!)*Math.cos(d.heading)+(p.at[2]!-d.origin[2]!)*Math.sin(d.heading))/d.unit;
        expect(Math.abs(along-d.along)).toBeLessThan(.20);
        expect(doorsOpen(stop,619+t/5)).toBe(1);
        crossed = true;
      }
    }
    expect(crossed).toBe(true); expect(swung).toBe(true);
    expect(pos(4.2)).toEqual(pos(4.2));
    if (r.boarding) expect(pos(10)).toBeUndefined(); else expect(pos(10)?.moving).toBe(false);
  }
  expect(platformRides(pose,"berlin",map,[],5)).toEqual([]);
  expect(platformRides({ ...pose, vehicleModel: "unknown" },"berlin",map,platforms,5)).toEqual([]);
});
