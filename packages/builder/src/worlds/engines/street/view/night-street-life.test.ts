import { expect, test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { loadVenuePeople, nightStreetLife } from "./night-street-life.ts";
import type { NightPose } from "../layout/red-window-figures.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";

const map = cityMap("amsterdam");
function sample(minute: number) {
  const people: NightPose[] = [], props: TrafficPose[] = [];
  nightStreetLife(map, minute, p => people.push(p), props);
  return { people, props };
}
test("evening visitors linger, the club line moves and midnight stays busy", () => {
  const evening = sample(1320);
  expect(evening.people.some(p => p.activity === "browsing")).toBe(true);
  expect(sample(0).people.length).toBeGreaterThan(20);
  const line = evening.people.filter(p => p.id.startsWith("night.queue."));
  expect(line.length).toBeGreaterThan(5);
  const next = sample(1320.4).people;
  expect(next.find(p => p.id === line[0]!.id)).toBeUndefined();
  expect(next.find(p => p.id === line[1]!.id)?.at).toEqual(line[0]!.at);
  expect(sample(1320)).toEqual(evening);
});
test("late visitors and bottles thin out by morning", () => {
  const early = sample(240), dawn = sample(360);
  expect(early.people.some(p => p.posture === "sleeping")).toBe(true);
  expect(early.props.length).toBeGreaterThan(dawn.props.length);
  expect(dawn.props.length).toBeGreaterThan(0);
  expect(early.people.length).toBeLessThan(sample(0).people.length);
  expect(sample(720)).toEqual({ people: [], props: [] });
});

test("the people of every Pompeian bath stand in the building the society opens it as, and the arena crowd leaves with its seats", async () => {
  const map = cityMap("pompeii"), at = (name: string): { id: string; x: number; z: number } => {
    const b = map.buildings.find((q) => q.name === name && !q.hidden && q.partOf === undefined)!, [x0, x1, z0, z1] = b.box;
    // A spot inside the walls: the building's own middle may lie in a court or outside it.
    for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) {
      const x = x0 + ((x1 - x0) * i) / 20, z = z0 + ((z1 - z0) * j) / 20;
      if (inFootprint([x, z], b.rings)) return { id: name, x, z };
    }
    throw new Error("no floor in " + name);
  };
  const places = new Map(["Stabian Baths", "Forum Baths", "Amphitheatre of Pompeii"].map((name) => [name, at(name)]));
  // Their code comes with the city: the first call asks for it, and nobody is there before it is in.
  nightStreetLife(map, 930, () => { throw new Error("the people came with the page"); }, [], places);
  await loadVenuePeople();
  const inside = new Set<unknown>(), gone = new Set<unknown>();
  nightStreetLife(map, 930, (p) => { if (p["indoors"] !== undefined) inside.add((p["inside"] as { id: string }).id); if (p["venue"] === "pompeii-amphitheatre") gone.add(p["goneWhenOpen"]); }, [], places);
  expect([...inside].sort()).toEqual(["Forum Baths", "Stabian Baths"]);
  expect([...gone]).toEqual(["Amphitheatre of Pompeii"]);
});
