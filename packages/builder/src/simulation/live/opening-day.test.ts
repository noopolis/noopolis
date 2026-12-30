import assert from "node:assert/strict";
import { test } from "vitest";
import type { LiveWorld } from "./live-routines.ts";
import { openDay } from "./opening-day.ts";

// Commuters who take the tram to work for a time between 8 and 9 and stay until five.
const city = (extra: Record<string, unknown> = {}): LiveWorld => JSON.parse(JSON.stringify({
  places: { home: { at: 0 }, work: { at: 1 } },
  navigation: { nodes: [[0, 0, 0], [9000, 0, 0]], links: [[0, 1]], ...extra },
  policies: { plan: { estimate: "planner", modes: {} } },
  routes: { tram: { from: "home", to: "work", travel_ticks: 80, ride: { line: "tram-1", board: "a", alight: "b", access_ticks: 4, exit_ticks: 4 } },
    back: { from: "work", to: "home", travel_ticks: 80, ride: { line: "tram-1", board: "b", alight: "a", access_ticks: 4, exit_ticks: 4 } } },
  services: { "tram-1": { mode: "tram", capacity: 200, stops: [{ id: "a", dwell_ticks: 2, travel_ticks: 80 }, { id: "b", dwell_ticks: 2, travel_ticks: 80 }] } },
  bodies: Object.fromEntries(Array.from({ length: 10 }, (_, n) => ["car-" + n, { service: { line: "tram-1" } }])),
  cohorts: { commuters: { count: 1000, seed: "c", policy: "plan", start: "home", params: { walk_speed: { normal: [1.3, 0] }, margin: { uniform: ["2m", "6m"] } }, anchors: { home: ["home"], work: ["work"] },
    goals: [{ at: "home", not_before: "00:01", give_up: "60m" }, { at: "work", by: { uniform: ["04:00", "05:00"] }, late: "20m", stay: "8h" }, { at: "home", not_before: "13:00" }] } },
})) as LiveWorld;
const none = (): boolean => false;
const open = (minute: number, world = city()) => ({ world, ...openDay(world, minute, 15, none) });
const people = (world: LiveWorld): number => Object.values(world.cohorts ?? {}).reduce((sum, { count }) => sum + (count ?? 0), 0);
const startsAt = (world: LiveWorld, place: string): number => Object.values(world.cohorts ?? {}).filter((cohort) =>
  cohort.start === place || Object.keys(cohort.anchors?.[cohort.start as string] ?? {}).join() === place).reduce((sum, { count }) => sum + (count ?? 0), 0);

test("a city that opens in the rush has people at home, at work and in the trams between", () => {
  const { world, underWay } = open(8 * 60 + 25);
  assert.equal(people(world), 1000);
  const riders = underWay!.rides.reduce((sum, ride) => sum + ride.people, 0);
  assert.ok(riders > 100 && riders < 600, "riders " + riders);
  assert.ok(underWay!.rides.every(({ line, board, alight }) => line === "tram-1" && board === "a" && alight === "b"));
  assert.ok(startsAt(world, "home") > 100, "some have not left yet");
  const reaching = underWay!.walks["work"]!.reduce((sum, [, , count]) => sum + count, 0);
  assert.ok(Math.abs(reaching - riders) < 60, `${reaching} on their way to work, ${riders} of them riding`);
});

test("by noon everybody is at work and nobody is under way", () => {
  const { world, underWay } = open(12 * 60);
  assert.equal(underWay, undefined);
  assert.equal(people(world), 1000);
  assert.equal(startsAt(world, "home"), 0);
  const [cohort] = Object.values(world.cohorts!);
  assert.deepEqual(cohort!.goals![0], { at: "home", not_before: "05:00", give_up: "60m" }); // Five in the afternoon, from noon.
});

test("the same day opens the same way twice", () => {
  assert.deepEqual(open(8 * 60 + 25), open(8 * 60 + 25));
});

test("a day that opens at its start keeps its cohorts whole", () => {
  const { world, underWay } = open(4 * 60);
  assert.equal(underWay, undefined);
  assert.deepEqual(Object.keys(world.cohorts!), ["commuters"]);
});

test("lunch already under way is carried and not sent out again", () => {
  const lunch = { id: "lunch", share: .3, at: "12:00", spread_minutes: 30, stay_minutes: 30 };
  const { world, underWay } = open(12 * 60, city({ outings: [lunch] }));
  const later = world.navigation!.outings!;
  assert.ok(underWay && underWay.rides.length > 0);
  assert.ok(later.reduce((sum, { share }) => sum + share, 0) < .3 * .6, "the first half of the lunches has gone");
});

test("where the street counts its own walkers, the ones under way make room for them within ten minutes", () => {
  const walking = (extra: Record<string, unknown>) => { const world = city(extra); delete world.routes; delete world.services; delete world.bodies; return open(8 * 60, world).underWay!; };
  const longest = ({ walks }: ReturnType<typeof walking>): number => Math.max(...Object.values(walks).flat().map(([, until]) => until));
  assert.ok(longest(walking({})) > 60);
  assert.ok(longest(walking({ flow_demand: { walkers: Array<number>(24).fill(100_000), visits: [] } })) <= 40);
});

test("once most people are at work, a lunch from work leaves from where they start", () => {
  const lunch = { id: "lunch", share: .3, at: "16:00", spread_minutes: 30, stay_minutes: 30, from: "away" }, shop = { ...lunch, id: "shop", from: undefined };
  const from = (minute: number) => (open(minute, city({ outings: [lunch, shop] })).world.navigation!.outings!).map((outing) => outing.from);
  assert.deepEqual(from(6 * 60), ["away", undefined]);
  assert.deepEqual(from(14 * 60 + 30), [undefined, "away"]);
});

test("opening ahead of departure keeps an unsplit cohort's exact deadline and staggered wake gate", () => {
  const base = city();
  base.cohorts!.commuters!.goals![0] = { at: "home", not_before: { uniform: ["00:01", "00:20"] } };
  const { world } = open(6 * 60, base);
  const goals = world.cohorts!.commuters!.goals!;
  assert.equal(goals[0]!["at"], "home");
  assert.deepEqual(goals[0]!["not_before"], { uniform: ["00:01", "00:20"] });
  assert.deepEqual(goals[1]!["by"], { uniform: ["02:00", "03:00"] });
});

test("split planner cohorts open not_before earlier by the route planner's latency", () => {
  const plain = city(), delayed = city();
  delayed.instruments = { planner: { kind: "route_planner", latency: "5m" } };
  const atHome = (world: LiveWorld) => Object.values(open(8 * 60 + 25, world).world.cohorts!).find((c) => c.start === "home")!;
  const before = (atHome(plain).goals![0]!["not_before"] as { uniform: [string, string] }).uniform;
  const after = (atHome(delayed).goals![0]!["not_before"] as { uniform: [string, string] }).uniform;
  const mins = (s: string) => { const [h = 0, m = 0] = s.split(":").map(Number); return h * 60 + m; };
  assert.ok(mins(after[1]) === mins(before[1]) - 5, `${before} -> ${after}`);
});

test("commuters already waiting for the tram keep their ride and destination when the day opens", () => {
  const { underWay } = open(8 * 60 + 25);
  const waiting = underWay!.rides.filter((ride) => ride.at === 0);
  assert.ok(waiting.length > 0);
  for (const { board, alight, due } of waiting) {
    assert.equal(board, "a");
    assert.equal(alight, "b");
    assert.equal(due?.place, "work");
    assert.ok(due!.until >= 80, "the ride itself takes eighty ticks");
  }
});

test("riders on their way as the session opens ride on from racks along it, at the pace of a bike", () => {
  const racks = Object.fromEntries([1, 2, 3, 4].map((n) => ["bike-rack-" + n, { at: n + 1, classes: ["bike_parking"] }]));
  const world = JSON.parse(JSON.stringify({
    places: { home: { at: 0 }, work: { at: 1 }, ...racks },
    navigation: { nodes: [[0, 0, 0], [2000, 0, 0], [400, 0, 0], [800, 0, 0], [1200, 0, 0], [1600, 0, 0]], links: [[0, 1]] },
    movement: { walk_speed: .5 }, movement_profiles: { bike: { speed: 1.5 } }, access: { cyclist: { profile: "bike" } },
    policies: { ride: { modes: { bike: 1, walk: .5 } } },
    cohorts: { "commuters-riders": { count: 1000, seed: "c", policy: "ride", access: "cyclist", start: "home", anchors: { home: ["home"], work: ["work"] },
      goals: [{ at: "work", not_before: { uniform: ["04:00", "05:00"] }, stay: "8h", give_up: "120m" }] } },
  })) as LiveWorld;
  openDay(world, 8 * 60 + 30, 15, none);
  assert.equal(people(world), 1000);
  const riding = Object.values(world.cohorts!).filter((cohort) => Object.keys(cohort.anchors?.["opening"] ?? {}).some((place) => place.startsWith("bike-rack")));
  const count = riding.reduce((sum, cohort) => sum + (cohort.count ?? 0), 0);
  assert.ok(count > 200 && count < 450, `${count} of 1000 on a bike: 22 minutes of the hour in which they set off`);
  assert.equal(new Set(riding.flatMap((cohort) => Object.keys(cohort.anchors!["opening"]!))).size, 4, "all along the way");
  assert.ok(riding.every((cohort) => cohort.goals![0]!["not_before"] === "00:00"));
});
