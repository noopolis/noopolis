import { expect, test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { nightStreetLife } from "./night-street-life.ts";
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
