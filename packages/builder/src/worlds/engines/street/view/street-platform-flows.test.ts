import { beforeAll, expect, it } from "vitest";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { loadVehicleFile } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { createPlatformFlows, platformRides } from "./street-platform-flows.ts";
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
    if (!r.access || !r.boarding) {
      expect(pos(0)?.moving).toBe(false);
      expect(pos(0)).toEqual(pos(.5));
    }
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
    const samples = [1.32, 3.73, 4.2].map(pos);
    expect([4.2, 3.73, 1.32].map(pos)).toEqual(samples.reverse());
    if (r.boarding) expect(pos(10)).toBeUndefined(); else if (!r.access) expect(pos(10)?.moving).toBe(false);
  }
  expect(platformRides(pose,"berlin",map,[],5)).toEqual([]);
  expect(platformRides({ ...pose, vehicleModel: "unknown" },"berlin",map,platforms,5)).toEqual([]);
});


it("uses the mapped stair flight in both directions with clearance from its central handrail", () => {
  const pose = { ...stop, railSeats: boarding, priorRailSeats: alighting, passengers: boarding, priorPassengers: alighting };
  const routes = platformRides(pose, "berlin", map, platforms, 5);
  for (const entering of [true,false]) {
    const viaStairs = routes.filter(r => r.boarding === entering && r.access);
    expect(viaStairs.length).toBeGreaterThan(1);
    for (const ride of viaStairs) {
      const path = ride.access!, feet = (clock: number) => platformRidePose(ride,clock,PEOPLE_SCALE);
      const positions = path.points, low = entering ? positions[0]! : positions.at(-1)!;
      const deck = entering ? positions.at(-1)! : positions[0]!;
      expect(deck[1]-low[1]).toBeGreaterThan(.7);
      expect(path.speed*2.4).toBeLessThan(2);
      if (entering) { expect(feet(-5)).toBeUndefined(); expect(feet(path.start)?.at).toEqual(low); }
      else {
        expect(feet(path.start+.5)?.moving).toBe(true);
        expect(feet(path.start+path.length/path.speed+.1)).toBeUndefined();
      }
    }
  }
});

it("keeps Hauptbahnhof alighters on its drawn landmark deck above the replaced map openings", () => {
  const pose = { ...stop, stop: "hauptbahnhof", at: [-819.1433,4.4667,-309.1192], heading: -.1479,
    dwellSince: 601, dwellUntil: 610, railSeats: [], priorRailSeats: alighting, passengers: [], priorPassengers: alighting };
  const routes = platformRides(pose, "berlin", map, platforms, 5);
  expect(routes).toHaveLength(alighting.length);
  expect(routes.every(ride => !ride.access)).toBe(true);
  for (const ride of routes) {
    const feet = platformRidePose(ride, 46, PEOPLE_SCALE);
    expect(feet?.at?.[1]).toBeCloseTo(4.786667, 4);
  }
  const render = createPlatformFlows({ mapCity: "berlin", bodyScale: PEOPLE_SCALE });
  const departed = { id: stop.id, mode: "train", vehicleModel: stop.vehicleModel, scale: PEOPLE_SCALE, at: [-800,4.4667,-310],
    recentExchanges: [{ ...pose, at: [...pose.at,pose.heading] }] };
  const last = render([], [departed], 611, 5).walkers;
  expect(last.map(w => w.id).sort()).toEqual([...alighting].sort());
  const observed = { ...last[0]!, stage: "walking", platformFlow: false };
  const resumed = render([observed], [departed], 612, 5).walkers;
  expect(resumed.filter(w => w.id === observed.id)).toEqual([observed]);
});

it("gives all occupied Jannowitzbruecke carriages real exits on every surface service", () => {
  const files = prepareSession(berlinSociety()).input!.worldFiles!;
  type Stop = { id: string; path: number[][]; travel_ticks: number; dwell_ticks: number };
  const services = JSON.parse(files["./world-data/services.json"]!) as Record<string, { stops: Stop[] }>;
  for (const service of ["line-s3","line-s5","line-s7","line-s9"]) {
    const stops = services[service]!.stops, first = stops[0]!, last = stops.at(-1)!;
    expect(first.id).toBe("jannowitzbrucke");
    expect([first.travel_ticks, first.dwell_ticks, last.travel_ticks]).toEqual([6,9,6]);
    const [,x,y,z,heading] = first.path[0]!;
    expect(last.path.at(-1)!.slice(1)).toEqual([x,y,z,heading]);
    const pose = { ...stop, id: service+"/1", stop: first.id, at: [x!,y!,z!], heading: heading!,
      dwellSince: 602, dwellUntil: 611, railSeats: [], priorRailSeats: alighting, passengers: [], priorPassengers: alighting };
    const routes = platformRides(pose, "berlin", map, platforms, 5);
    expect(routes.map(r => r.id).sort()).toEqual([...alighting].sort());
    expect(new Set(routes.map(r => r.door.origin.join(","))).size).toBe(8);
    expect(Math.max(...routes.map(r => r.pace*(r.secondsScale ?? 1)))).toBeLessThan(1.6);
  }
});
