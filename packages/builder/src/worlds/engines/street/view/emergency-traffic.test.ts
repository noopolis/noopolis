import { expect, it } from "vitest";
import { normalizeLiveFrame } from "../../../core/index.ts";
import { metres } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { emergencyRoutes } from "../layout/emergency-routes.ts";
import { emergencyTraffic, patrolPose, yieldToPatrols } from "./emergency-traffic.ts";

const almagro = "buenos-aires-almagro";
const map = (city: string) => ({ city, buildings: [], groundOffset: () => 0 }) as unknown as CityMap;

it("covers every baked modern city, day or night, without placing engines in ancient settings", () => {
  for (const city of ["amsterdam","amsterdam-ndsm","berlin","berlin-zehlendorf",almagro,
    "doral","evian","florence","new-york","paris","tokyo"]) {
    const district = map(city), routes = emergencyRoutes(district,undefined,.7,"day");
    expect(routes,city).toHaveLength(5);
    for (const seconds of [0,27,73,4567.5,86405]) {
      const poses = routes.map((route,i) => patrolPose(route,i,seconds,1,.7,district));
      expect(poses.filter(p => p.response?.siren),city).toHaveLength(1);
      expect(poses.every(p => p.at!.every(Number.isFinite))).toBe(true);
      expect(poses.filter(p => p.mode==="van")).toHaveLength(3);
      expect(poses.filter(p => p.mode==="drive")).toHaveLength(2);
    }
  }
  for (const id of ["athens","pompeii","rome"]) expect(emergencyRoutes(map(id),undefined,.7,"day")).toEqual([]);
});

it("adds only ambulances in lockdown and replays the same dispatch, turn and wheel travel after seeking", () => {
  const district = map(almagro);
  const routes = emergencyRoutes(district,undefined,.7,"scene-covid-couple");
  expect(routes.filter(r => r.model==="buenos-aires-ambulance")).toHaveLength(6);
  expect(routes.filter(r => r.model==="buenos-aires-police")).toHaveLength(2);
  const sources: number[] = [];
  const render = emergencyTraffic("scene-covid-couple",.7,(_,units) => sources.push(units.length));
  const read = (tick: number) => render([],district,normalizeLiveFrame({ tick, renderTick: tick, tickSeconds: 5, agents: [] }))
    .map(p => [p.at,p.heading,p.motion?.(),p.response]);
  const first = read(3);
  expect(first).toHaveLength(8);
  expect(read(32.4)).not.toEqual(first);
  expect(read(3)).toEqual(first);
  render([],district,null);
  expect(sources[0]).toBeGreaterThan(0);
  expect(sources.at(-1)).toBe(0);
});

it("routes a paged city from the mapped hospital to the station over directed session streets", () => {
  const district = map("buenos-aires");
  district.buildings.push({ name:"Hospital Italiano de Buenos Aires", centre:[10,10] } as CityMap["buildings"][number],
    { name:"Comisaría Vecinal", centre:[90,90] } as CityMap["buildings"][number]);
  const road = { nodes:"10,10,90,10,90,90,10,90", links:"0,1,1,2,2,3,3,0", offsets:"0,0,0,0" };
  const routes = emergencyRoutes(district,{ road },.7,"city");
  expect(routes).toHaveLength(5);
  for (const route of routes) {
    expect(route.curve.points).toContain(90);
    expect(route.curve.points).toContain(10);
    expect(route.length).toBeGreaterThan(300);
  }
});

it("keeps the session roads on ticks without network metadata and uses replacements after a seek", () => {
  const district = map("buenos-aires");
  const render = emergencyTraffic("city", .7);
  const road = { nodes: "10,10,90,10,90,90,10,90", links: "0,1,1,2,2,3,3,0" };
  const frame = { tick: 3, renderTick: 3, tickSeconds: 5, agents: [] };
  const positions = (network?: typeof road) => render([], district, normalizeLiveFrame(
    { ...frame, ...(network && { traffic: { road: network } }) })).map(pose => pose.at);
  render.prepare(district, { road });
  const first = positions();
  expect(first).toHaveLength(5);
  expect(positions()).toEqual(first);
  const changed = positions({ ...road, nodes: "110,10,190,10,190,90,110,90" });
  expect(changed).not.toEqual(first);
  expect(positions()).toEqual(changed);
});

it("slows and displaces traffic only during a call, on the correct side, then releases it", () => {
  const unit = metres(.7);
  const car: TrafficPose = { id:"car", mode:"drive", heading:0, at:[0,0,0] };
  const parked = { ...car, parked:true };
  for (const side of ["left","right"] as const) {
    const frame = (x: number,siren=true) => yieldToPatrols([car,parked],[{
      id:"unit", mode:"van", at:[x*unit,0,0], heading:0, response:{ model:"berlin-ambulance",siren,flash:null },
    }],side,.7);
    expect(frame(-10,false)[0]).toBe(car);
    expect(frame(-35)[0]).toBe(car);
    expect(frame(-10)[0]!.at![0]).toBeLessThan(0);
    expect(frame(-10)[0]!.waiting).toBe(true);
    const [yielding,still,unitCar] = frame(0);
    const sign = side==="left" ? -1 : 1;
    expect(sign*(yielding!.at![2]!-unitCar!.at![2]!)).toBeGreaterThan(2*unit);
    expect(still).toBe(parked);
    expect(frame(17)[0]).toBe(car);
    expect(car.at).toEqual([0,0,0]);
  }
});

it("oncoming drivers clear the centre before the unit passes and return to their lane afterwards", () => {
  const scale = 1/metres(1);
  const car: TrafficPose = { id:"oncoming", mode:"taxi", at:[10,0,-2], heading:Math.PI };
  const pass = (x: number) => yieldToPatrols([car],[{
    id:"unit", mode:"drive", at:[x,0,0], heading:0, response:{ model:"tokyo-police",siren:true,flash:"port" },
  }],"right",scale);
  expect(pass(-5)[0]!.at![2]).toBeLessThan(-2);
  expect(pass(10)[0]!.at![2]).toBeLessThan(-3);
  expect(pass(24)[0]).toBe(car);
});
