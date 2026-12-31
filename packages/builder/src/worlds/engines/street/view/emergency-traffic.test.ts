import { expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { normalizeLiveFrame } from "../../../core/index.ts";
import { metres } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import { cityMapFor, croppedMapInfo } from "../layout/city-map-crop.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { emergencyRoutes, type PatrolRoute } from "../layout/emergency-routes.ts";
import { sampleSmoothedLaneCurve } from "../layout/street-road-curves.ts";
import { emergencyTraffic, patrolPose, yieldToPatrols } from "./emergency-traffic.ts";
import { patrolGuide } from "./emergency-guide.ts";

const almagro = "buenos-aires-almagro";
const map = (city: string) => ({ city, buildings: [], groundOffset: () => 0 }) as unknown as CityMap;

it("covers every baked modern city, day or night, without placing engines in ancient settings", () => {
  for (const city of ["amsterdam","amsterdam-ndsm","berlin","berlin-zehlendorf",almagro,
    "doral","evian","florence","new-york","paris","tokyo"]) {
    const district = map(city), routes = emergencyRoutes(district,undefined,.7);
    expect(routes,city).toHaveLength(5);
    for (const seconds of [0,27,73,4567.5,86405]) {
      const poses = routes.map((route,i) => patrolPose(route,i,seconds,1,.7,district));
      expect(poses.filter(p => p.response?.siren),city).toHaveLength(1);
      expect(poses.every(p => p.at!.every(Number.isFinite))).toBe(true);
      expect(poses.filter(p => p.mode==="van")).toHaveLength(3);
      expect(poses.filter(p => p.mode==="drive")).toHaveLength(2);
    }
  }
  for (const id of ["athens","pompeii","rome"]) expect(emergencyRoutes(map(id),undefined,.7)).toEqual([]);
});

it("runs sparse outside-to-outside passes on cropped Almagro for original and renamed projects, with quiet stretches and deterministic seek", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const renamed = validateSociety({ ...structuredClone(project), id: "my-almagro-saved", name: "My Almagro" });
  const cropped = cityMapFor(almagro, project.mapArea);
  const meta = croppedMapInfo(cropped)!;
  expect(meta?.cropped).toBe(true);

  const routes = emergencyRoutes(cropped, undefined, .587);
  const renamedRoutes = emergencyRoutes(cropped, undefined, .587);
  expect(routes.length).toBeGreaterThanOrEqual(4);
  expect(renamedRoutes).toHaveLength(routes.length);
  for (const route of routes) {
    expect(route.open).toBe(true);
    const p0 = sampleSmoothedLaneCurve(route.curve.points, route.curve.cumLen, route.curve.headings, route.start);
    const p1 = sampleSmoothedLaneCurve(route.curve.points, route.curve.cumLen, route.curve.headings, route.start + route.length);
    expect(pointInRing([p0[0], p0[2]], meta.outline)).toBe(false);
    expect(pointInRing([p1[0], p1[2]], meta.outline)).toBe(false);
    expect(Math.hypot(p1[0] - p0[0], p1[2] - p0[2])).toBeGreaterThan(20);
  }

  const sources: number[] = [];
  const render = emergencyTraffic(project.id, .587, (_, units) => sources.push(units.length));
  const read = (tick: number, step = 5) => render([], cropped, normalizeLiveFrame({ tick, renderTick: tick, tickSeconds: step, agents: [] }));

  // Quiet opening at 07:00.
  expect(read(0)).toHaveLength(0);
  expect(sources.at(-1)).toBe(0);

  // Sample 6 simulated hours at 5 s/tick: sparse passes, long quiet intervals, never more than 1 at once.
  let active = 0, quiet = 0, maxQuiet = 0, runQuiet = 0;
  const seenIds = new Set<string>(), models = new Set<string>();
  let firstActiveTick = -1;
  for (let t = 0; t < 4320; t++) {
    const poses = read(t);
    expect(poses.length).toBeLessThanOrEqual(1);
    if (poses.length) {
      if (firstActiveTick < 0) firstActiveTick = t;
      active++;
      if (runQuiet > maxQuiet) maxQuiet = runQuiet;
      runQuiet = 0;
      seenIds.add(poses[0]!.id!);
      models.add(poses[0]!.response!.model);
    } else {
      quiet++;
      runQuiet++;
    }
  }
  expect(firstActiveTick).toBeGreaterThan(50);
  expect(active / (active + quiet)).toBeLessThan(0.05);
  expect(maxQuiet * 5).toBeGreaterThan(900);
  expect(seenIds.size).toBeGreaterThanOrEqual(10);
  expect(seenIds.size).toBeLessThanOrEqual(24);
  expect(models.has("buenos-aires-ambulance")).toBe(true);
  expect(models.has("buenos-aires-police")).toBe(true);

  // Trace the first pass at 0.2 s resolution: enters off-map, crosses inside, exits off-map, then clears audio.
  const fine: { inside: boolean; x: number; z: number }[] = [];
  for (let s = (firstActiveTick - 6) * 5; s <= (firstActiveTick + 12) * 5; s += 0.2) {
    const poses = read(s, 1);
    if (poses.length === 1) {
      const [x, , z] = poses[0]!.at!;
      fine.push({ inside: pointInRing([x!, z!], meta.outline), x: x!, z: z! });
    }
  }
  expect(fine.length).toBeGreaterThan(20);
  expect(fine[0]!.inside).toBe(false);
  expect(fine.some(p => p.inside)).toBe(true);
  expect(fine.at(-1)!.inside).toBe(false);
  expect(read((firstActiveTick + 12) * 5, 1)).toHaveLength(0);
  expect(sources.at(-1)).toBe(0);

  // Deterministic seek, pause, reload, and renamed project parity.
  const snap = (r: ReturnType<typeof emergencyTraffic>, t: number) => r([], cropped, normalizeLiveFrame({ tick: t, renderTick: t, tickSeconds: 5, agents: [] }))
    .map(p => [p.id, p.at, p.heading, p.motion?.(), p.response]);
  const mid = firstActiveTick + 1.4;
  const first = snap(render, mid);
  expect(first).toHaveLength(1);
  expect(snap(render, mid)).toEqual(first);
  expect(snap(render, mid + 300)).toEqual([]);
  expect(snap(render, mid)).toEqual(first);
  const reloaded = emergencyTraffic(renamed.id, .587);
  expect(snap(reloaded, mid)).toEqual(first);

  render([], cropped, null);
  expect(sources.at(-1)).toBe(0);
});

it("routes a paged city from the mapped hospital to the station over directed session streets", () => {
  const district = map("buenos-aires");
  district.buildings.push({ name:"Hospital Italiano de Buenos Aires", centre:[10,10] } as CityMap["buildings"][number],
    { name:"Comisaría Vecinal", centre:[90,90] } as CityMap["buildings"][number]);
  const road = { nodes:"10,10,90,10,90,90,10,90", links:"0,1,1,2,2,3,3,0", offsets:"0,0,0,0" };
  const routes = emergencyRoutes(district,{ road },.7);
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

it("an ambulance brakes behind an accident queue, never jumps, and catches up with its timetable afterwards", () => {
  const scale = 1 / metres(1), length = 1200;
  const route = { model: "new-york-ambulance", start: 0, length, signals: [], timing: [], open: true as const,
    curve: { points: Float32Array.of(-200, 0, 1000, 0), cumLen: Float32Array.of(0, length), headings: new Float32Array(2) } } as unknown as PatrolRoute;
  const atlas = map("new-york"), damage = {} as NonNullable<TrafficPose["damage"]>, guide = patrolGuide(scale);
  const crash: TrafficPose = { id: "crash", mode: "car", at: [20, 0, 0], heading: 0, waiting: true, moving: false, damage };
  const queued: TrafficPose = { id: "queued", mode: "car", at: [12, 0, 0], heading: 0, waiting: true, moving: false };
  let before: number | undefined, speed = 0, stood = false;
  for (let k = 0; k <= 1100; k++) {
    const t = k / 10, x = -150 + t * 10;
    const pose: TrafficPose = { id: "amb", mode: "van", at: [x, 0, 0], heading: 0, moving: true, response: { model: route.model, siren: true, flash: null } };
    const { units, guided } = guide([{ pose, route, travel: x + 200 }], t < 40 ? [crash, queued] : [], t, 1, atlas);
    guide.drawn(units);
    const [shown] = [...units, ...guided], at = shown!.at![0]!;
    if (t < 40) expect(at + 2.95).toBeLessThan(12 - 2.35);
    if (before !== undefined) {
      const now = (at - before) * 10;
      expect(now).toBeGreaterThan(-.01);
      expect(Math.abs(now - speed)).toBeLessThan(1.2);
      stood ||= now < .01;
      speed = now;
    } else speed = 10;
    before = at;
  }
  expect(stood).toBe(true);
  // It is back on its timetable before the end.
  expect(guide.held()).toHaveLength(0);
  // Without an accident the timetable is drawn as it is.
  const free = patrolGuide(scale)([{ pose: queued, route, travel: 0 }], [], 0, 1, atlas);
  expect([free.units[0], free.guided.length, free.calm]).toEqual([queued, 0, undefined]);
});
