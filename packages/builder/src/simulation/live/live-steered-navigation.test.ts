import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { compileProject, parseProjectWorld, validateSociety } from "@noopolis/model";
import { liveSessionFiles } from "./live-design.ts";
import { sessionInput } from "./live-input.ts";
import { engineModule } from "./live-engine.ts";
import { createEncounterTracker, livePassingEncounters } from "./live-encounters.ts";
import type { LiveSession, SessionInput } from "./live-types.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
async function walkingEngine(input: SessionInput) {
  expect(input.settings.steeredWalking).toBe(true);
  return import(/* @vite-ignore */ "data:text/javascript;base64," + Buffer.from(engineModule(input.settings)).toString("base64")) as Promise<Engine>;
}

test("steered residents visit another floor and walk together to the market", async () => {
  const file = new URL("../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
  const project = validateSociety(JSON.parse(readFileSync(file, "utf8")).society);
  const agents = project.people.map(({ id }) => id);
  expect(agents).toHaveLength(13);
  const files = compileProject({ ...project, liveSession: { ...project.liveSession, ownChoice: true, agents, simSecondsPerTick: 5 } }, liveSessionFiles);
  const input = sessionInput(files);
  const { world } = parseProjectWorld(files, input.settings.world);
  const nodes = world.navigation!.nodes as number[][];
  const doors = { "dia-market": [-278, 301], "home-sosa": [-264, 295], "home-nico": [-251, 315], "same-post": [-294, 310] };
  for (const [place, [x, z]] of Object.entries(doors)) {
    const door = nodes[world.places![place]!.at!]!;
    expect(Math.hypot(door[0]! - x!, door[2]! - z!)).toBeLessThan(1);
    expect(door[1]).toBeCloseTo(0.33);
  }
  const flats = ["home-ines-tomas", "home-vega", "home-rosa", "home-mara-julian"];
  expect(new Set(flats.map(id => world.places![id]!.at))).toEqual(new Set([world.places!["home-vega"]!.at]));
  const spots = world.navigation!.foot_places as Record<string, Record<string, number>>;
  for (const id of agents) for (const place of [...flats, ...Object.keys(doors)]) expect(spots[id]?.[place]).toBeTypeOf("number");

  const { createSession } = await walkingEngine(input);
  const session = createSession(input);
  const tracker = createEncounterTracker(project);
  const go = (actor: string, to: string, withIds?: string[]) => session.act!([{ actor, to, ...(withIds && { with: withIds }), act_id: actor + "-" + to }]);
  go("tomas", "home-vega");
  const heights: number[] = [];
  for (let i = 0; i < 60; i++) {
    const tomas = session.step().frame.agents.find(a => a.id === "tomas")!;
    if (tomas.place === "home-vega") break;
    heights.push(tomas.at![1]!);
  }
  expect(heights.length).toBeLessThan(60);
  expect(heights[0]).toBeCloseTo(7.18, 1);
  expect(heights.at(-1)).toBeCloseTo(3.43, 1);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(3);

  go("lucia", "dia-market", ["tomas"]);
  let ordered = false, together = false;
  const arrivals = new Set<string>();
  const awake = new Set<string>();
  for (let i = 0; i < 60 && arrivals.size < 2; i++) {
    if (i === 2) go("tomas", "dia-market", ["lucia"]);
    const { frame } = session.step();
    const pair = frame.agents.filter(a => a.id === "lucia" || a.id === "tomas");
    const near = tracker.detect(pair, awake, frame.tick);
    const lucia = near.get("lucia")?.[0], tomas = near.get("tomas")?.[0];
    if (lucia?.where === "stairs" && lucia.relation === "behind" && tomas?.relation === "ahead"
      && pair.every(a => a.at && a.at[1]! > 1 && a.at[1]! < 3)) ordered = true;
    if (lucia?.where === "street" && lucia.relation === "together" && tomas?.relation === "together"
      && pair.every(a => a.at && a.at[2]! < 314 && a.at[1]! < 0.4)) together = true;
    for (const a of pair) if (a.place === "dia-market" && !arrivals.has(a.id)) {
      expect(i).toBeGreaterThanOrEqual(5);
      const spot = a.arrivalFoot!.at!;
      expect(Math.hypot(spot[0]! + 281, spot[2]! - 301)).toBeLessThan(4);
      arrivals.add(a.id);
    }
  }
  expect(arrivals.size).toBe(2);
  expect(ordered).toBe(true);
  expect(together).toBe(true);
});

test("naming a walker who left alone cannot change either path", async () => {
  const file = new URL("../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
  const city = validateSociety(JSON.parse(readFileSync(file, "utf8")).society);
  const agents = city.people.map(({ id }) => id);
  const input = sessionInput(compileProject({ ...city, liveSession: { ...city.liveSession, ownChoice: true, agents, simSecondsPerTick: 5 } }, liveSessionFiles));
  const { createSession } = await walkingEngine(input);
  const paths = (follow: boolean) => {
    const session = createSession(input);
    if (!session.act) throw Error("Expected a steerable session");
    session.act([{ actor: "tomas", to: "home-vega", act_id: "visit" }]);
    let visited = false;
    for (let i = 0; i < 60 && !visited; i++) {
      visited = session.step().frame.agents.some(a => a.id === "tomas" && a.place === "home-vega");
    }
    expect(visited).toBe(true);
    const frames = [];
    session.act([{ actor: "lucia", to: "dia-market", act_id: "solo" }]);
    for (let i = 0; i < 90; i++) {
      if (i === 2) session.act([{ actor: "tomas", to: "dia-market", act_id: "later", ...(follow && { with: ["lucia"] }) }]);
      const pair = session.step().frame.agents.filter(a => a.id === "lucia" || a.id === "tomas");
      expect(pair).toHaveLength(2);
      frames.push(pair.map(a => [a.place, a.at]));
      if (pair.every(a => a.place === "dia-market")) return frames;
    }
    throw Error("Both walkers must arrive");
  };
  expect(paths(true)).toEqual(paths(false));
});

test("missing route progress cannot place a walker on a landing", () => {
  const a = { id: "a", from: "home", to: "market", progress: 0 };
  const b = { id: "b", from: a.from, to: a.to };
  for (const progress of [undefined, NaN, -0.01, 1.01, Infinity]) {
    expect(livePassingEncounters([a, { ...b, progress }], new Set(), () => true).size).toBe(0);
  }
  expect(livePassingEncounters([a, { ...b, progress: 0 }], new Set(), () => true).get("a")?.[0]?.where).toBe("stairs");
  // Good coordinates are sufficient without any route sample.
  expect(livePassingEncounters([{ ...a, at: [0, 0, 1] }, { ...b, at: [1, 0, 1] }], new Set(), () => true)
    .get("a")?.[0]).toMatchObject({ where: "street", distanceM: 1 });
  expect(livePassingEncounters([{ ...a, at: [0, 0, 1] }, { ...b, at: [NaN, 0, 1] }], new Set(), () => true).size).toBe(0);
});

test("motion distinguishes companions from passing walkers and scales 3D distances", () => {
  const a = { id: "a", from: "west", to: "east", at: [1, 0, 0] };
  const b = { id: "b", from: "park", to: "shop", at: [5, 0, 0] };
  const detect = (x: number) => livePassingEncounters([a, b], new Set(), () => false, {
    prevAt: new Map([["a", [0, 0, 0]], ["b", [x, 0, 0]]]), unitsPerMeter: 2,
  });
  expect(detect(4).get("a")).toEqual([{ id: "b", where: "street", relation: "ahead", distanceM: 2 }]);
  expect(detect(4).get("b")?.[0]?.relation).toBe("behind");
  expect(detect(6).get("a")?.[0]?.relation).toBe("passing");
});

test("stopping and rewinding discard old headings", () => {
  const file = new URL("../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
  const tracker = createEncounterTracker(validateSociety(JSON.parse(readFileSync(file, "utf8")).society));
  const detect = (x: number, tick: number) => tracker.detect([
    { id: "a", to: "east", at: [x, 0, 0] }, { id: "b", to: "park", at: [x + 0.5, 0, 0] },
  ], new Set(), tick).get("a")?.[0]?.relation;
  expect(detect(0, 5)).toBe("passing");
  expect(detect(1, 6)).toBe("together");
  expect(detect(0, 4)).toBe("passing");
  tracker.detect([{ id: "a", place: "east" }], new Set(), 5);
  expect(detect(1, 6)).toBe("passing");
});

test("bonded pairs, trios, and quartets sync outside Palacio Raggio and form abreast on Rivadavia", async () => {
  const file = new URL("../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
  const project = validateSociety(JSON.parse(readFileSync(file, "utf8")).society);
  const agents = project.people.map(({ id }) => id);
  const files = compileProject({ ...project, liveSession: { ...project.liveSession, ownChoice: true, agents, simSecondsPerTick: 5 } }, liveSessionFiles);
  const input = sessionInput(files);
  const { createSession } = await walkingEngine(input);
  const walk = (ids: string[]) => {
    const session = createSession(input);
    session.act!(ids.map((actor, i) => ({ actor, to: "dia-market", with: ids.filter((o) => o !== actor), act_id: "f" + i })));
    const arrivals = new Map<string, number>();
    const street: number[][][] = [];
    for (let t = 1; t <= 45; t++) {
      const { frame } = session.step();
      const row = ids.map((id) => frame.agents.find((a) => a.id === id)!);
      for (const a of row) if (a.place === "dia-market" && !arrivals.has(a.id)) arrivals.set(a.id, t);
      if (row.every((a) => a.at && a.at[1]! < 0.5 && a.at[0]! > -288 && a.at[0]! < -278 && a.at[2]! < 310))
        street.push(row.map((a) => a.at!));
      if (arrivals.size === ids.length) break;
    }
    return { arrivals, street };
  };
  const pair = walk(["lucia", "tomas"]);
  expect(Math.abs(pair.arrivals.get("lucia")! - pair.arrivals.get("tomas")!)).toBeLessThanOrEqual(1);
  expect(pair.street.some(([a, b]) => Math.hypot(a![0]! - b![0]!, a![2]! - b![2]!) < 0.7)).toBe(true);
  // Approaching a single-unit street shop stays "street" rather than flipping to "hallway".
  const shopApproach = createEncounterTracker(project, undefined, parseProjectWorld(files, input.settings.world).world.places).detect([
    { id: "lucia", from: "home-vega", to: "dia-market", progress: 0.85, at: [-278.5, 0.33, 303.8, 0] },
    { id: "tomas", from: "home-ines-tomas", to: "dia-market", progress: 0.85, at: [-278.9, 0.33, 304.2, 0] },
  ], new Set(), 1);
  expect(shopApproach.get("lucia")?.[0]?.where).toBe("street");

  const trio = walk(["lucia", "diego", "alma"]);
  expect(trio.street.some((pts) => pts.every((a) => pts.every((b) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) < 1.2)))).toBe(true);

  const quartet = walk(["lucia", "diego", "alma", "rosa"]);
  expect(quartet.street.some((pts) => {
    const ux = 0.88, uz = -0.47, nx = 0.47, nz = 0.88;
    const proj = pts.map((p) => ({ f: p[0]! * ux + p[2]! * uz, s: p[0]! * nx + p[2]! * nz })).sort((a, b) => b.f - a.f);
    return Math.abs(proj[0]!.f - proj[1]!.f) < 0.4 && Math.abs(proj[2]!.f - proj[3]!.f) < 0.4
      && Math.abs(proj[0]!.s - proj[1]!.s) > 0.4 && Math.abs(proj[2]!.s - proj[3]!.s) > 0.4
      && proj[1]!.f - proj[2]!.f > 0.4;
  })).toBe(true);
});

test("a new destination on the stairs supersedes the original apartment visit in the bundled engine", async () => {
  const file = new URL("../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
  const project = validateSociety(JSON.parse(readFileSync(file, "utf8")).society);
  const agents = project.people.map(({ id }) => id);
  const input = sessionInput(compileProject({ ...project, liveSession: {
    ...project.liveSession, ownChoice: true, agents, startMinute: 560, ticks: 300, simSecondsPerTick: 1,
  } }, liveSessionFiles));
  input.seed = "v121-errand";
  const { createSession } = await walkingEngine(input);
  const session = createSession(input);
  const stops = new Set<string>();
  for (let t = 0; t <= 270; ++t) {
    if (t === 11) session.act?.([{ actor: "tomas", act_id: "visit", to: "home-vega" }]);
    if (t === 50) session.act?.([{ actor: "tomas", act_id: "redirect", to: "dia-market", replan: true }]);
    const { frame, actResults } = session.step();
    const agent = frame.agents.find(a => a.id === "tomas");
    if (t === 49) expect(agent?.to).toBe("home-vega");
    if (t === 50) {
      expect(actResults).toContainEqual(expect.objectContaining({ act_id: "redirect", accepted: true }));
      expect(agent?.to).toBe("dia-market");
    }
    if (t >= 50 && agent?.place) stops.add(agent.place);
  }
  expect([...stops]).toEqual(["dia-market"]);
});

test("a passing pedestrian returns through a narrow stairway without getting pinned beside a resident", async () => {
  const file = new URL("../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
  const project = validateSociety(JSON.parse(readFileSync(file, "utf8")).society);
  const agents = project.people.map(p => p.id).sort();
  const liveSession = { ...project.liveSession, ownChoice: true, agents, simSecondsPerTick: 1, startMinute: 560, ticks: 1080 };
  const files = compileProject({ ...project, liveSession }, liveSessionFiles);
  const input = sessionInput(files);
  input.seed = "v121-errand";
  const { world } = parseProjectWorld(files, input.settings.world);
  const nav = world.navigation!;
  const starts = nav.foot_starts as Record<string, number>;
  const positions = nav.nodes as number[][];
  const resident = positions[starts.ines!]!;
  const clearance = (nav.foot_clearance as Record<string, number>)[String(starts.ines)]!;
  const distance = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
  const { createSession } = await walkingEngine(input);
  for (const back of [310, 332, 350]) {
    const session = createSession(structuredClone(input));
    const legs = [[22, "tomas", "dia-market"], [37, "vale", "dia-market"], [227, "vale", "home-sosa"],
      [276, "lucia", "dia-market"], [back, "tomas", "home-ines-tomas"]] as const;
    let close = Infinity, atHome = false, reachedShop = false, nearestResident = Infinity;
    for (let t = 0; t < back + 245; t++) {
      const { frame } = session.step();
      for (const [at, actor, to] of legs) if (at === t) session.act?.([{ actor, to, act_id: actor + t }]);
      const a = frame.agents.find(p => p.id === "tomas")!, b = frame.agents.find(p => p.id === "lucia")!;
      if (a.place === "dia-market") reachedShop = true;
      if (t <= back) continue;
      if (a.place === "home-ines-tomas") { atHome = true; break; }
      if (a.at && b.at) close = Math.min(close, distance(a.at, b.at));
      if (a.at) nearestResident = Math.min(nearestResident, distance(a.at, resident));
    }
    expect(reachedShop).toBe(true);
    expect(close).toBeGreaterThanOrEqual(clearance - 1e-6);
    expect(nearestResident).toBeGreaterThanOrEqual(clearance - 1e-6);
    expect(nearestResident).toBeLessThan(1);
    expect(atHome, "return trip at tick " + back).toBe(true);
  }
});

test("mapped residents are only in earshot at the physical distance between their feet", () => {
  const file = new URL("../../../../registry/societies/scene-covid-couple/project.json", import.meta.url);
  const tracker = createEncounterTracker(validateSociety(JSON.parse(readFileSync(file, "utf8")).society));
  const meet = (x: number, y = 0, to = "east") => tracker.detect([
    { id: "a", to: "east", at: [0, 0, 0] }, { id: "b", to, at: [x, y, 0] },
  ], new Set()).get("a");
  expect(meet(1)?.[0]?.distanceM).toBe(2.4);
  expect(meet(2)?.[0]?.distanceM).toBe(4.8);
  expect(meet(2)?.[0]?.relation).not.toBe("together");
  expect(meet(3)).toBeUndefined();
  expect(meet(2, 0, "north")).toBeUndefined();
  expect(meet(0, 1.1)).toBeUndefined();
});
