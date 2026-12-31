import { test } from "vitest";
import assert from "node:assert/strict";
import { stringify } from "yaml";
import { compilePopulation, type PopulationPlace } from "./compile.ts";
import type { PopulationSettings } from "./schema.ts";

const places: readonly PopulationPlace[] = [
  { id: "home-canal", district: "centrum", isHome: true, affordances: [{ kind: "home", satisfies: ["home"] }] },
  { id: "home-jordaan", district: "jordaan", isHome: true, affordances: [{ kind: "home", satisfies: ["home"] }] },
  { id: "stadhuis", district: "centrum", use: "city-hall", affordances: [{ kind: "work", satisfies: ["work"] }] },
  { id: "cafe-mandje", district: "de-wallen", use: "cafe", affordances: [{ kind: "work", satisfies: ["work"] }, { kind: "eating", satisfies: ["eating", "social"] }] },
  { id: "oude-kerk", district: "de-wallen", use: "temple", affordances: [{ kind: "worship", satisfies: ["worship"] }, { kind: "work", satisfies: ["work"] }] },
];

const settings: PopulationSettings = {
  seed: "golden-seed",
  footDetail: "adaptive",
  planner: { id: "planner", latencyMinutes: 5, refreshMinutes: 5, errorMinutes: 1 },
  categories: [
    {
      id: "planning",
      label: "Trip planning",
      pick: "one",
      values: [
        { id: "route-planner", label: "Route planner", share: 0.8, usePlanner: true },
        { id: "local-habit", label: "Local habit", share: 0.2, usePlanner: false },
      ],
    },
    {
      id: "faith",
      label: "Faith",
      pick: "one",
      values: [
        { id: "practising", label: "Practising", share: 0.15, likes: { worship: 1.5 } },
        { id: "none", label: "None", share: 0.85 },
      ],
    },
  ],
  groups: [
    {
      id: "residents",
      label: "Residents",
      size: { count: 200 },
      home: { affordance: "home" },
      walkSpeed: { mean: 1.34, sd: 0.12 },
      marginMinutes: { from: 3, to: 8 },
      learn: 0.5,
      replan: true,
      modes: { walk: 1, tram: 1.8 },
      routine: {
        activities: [
          { id: "work", need: "work", at: "work", start: { from: "08:00", to: "09:00" }, stay: { from: 450, to: 510 }, lateMinutes: 10, days: ["mon", "tue", "wed", "thu", "fri"] },
          { id: "mass", need: "worship", at: { affordance: ["worship"] }, start: "10:00", stay: 60, days: ["sun"], when: { faith: ["practising"] } },
          { id: "home", need: "home", at: "home", start: "18:00", notBefore: { from: "17:00", to: "18:30" }, stay: 0 },
        ],
      },
    },
    {
      id: "office",
      label: "Office workers",
      parent: "residents",
      size: { share: 0.75 },
      work: { affordance: "work", kinds: ["city-hall"] },
    },
    {
      id: "hospitality",
      label: "Hospitality",
      parent: "residents",
      size: { share: 0.25 },
      work: { affordance: "work", kinds: ["cafe"] },
      routine: {
        activities: [
          { id: "work", start: { mean: "16:00", sd: 20 }, stay: 420 },
          { id: "home", start: "23:30", notBefore: "22:30" },
        ],
      },
    },
  ],
};

test("golden compile: lowers groups, route planner, access sets and goals into genre-neutral Simfile 0.2 cohorts", () => {
  const compiled = compilePopulation({ settings, places, availableModes: ["walk", "tram", "bicycle", "lift"] });
  assert.equal(compiled.memberCount, 200);
  assert.equal(compiled.footDetail, "adaptive");
  assert.deepEqual(compiled.instruments, {
    planner: { kind: "route_planner", latency: "5m", refresh: "5m", error: "1m" },
  });
  assert.deepEqual(compiled.access, {
    crowd: { senses: ["sense:agenda", "sense:here"], affordances: ["affordance:go"] },
    "crowd-planner": { senses: ["sense:agenda", "sense:here", "sense:instrument/planner"], affordances: ["affordance:go"] },
  });
  assert.deepEqual(compiled.policies, {
    "crowd-habit": { kind: "goal_seeker", estimate: "habit", learn: 0.5, modes: { bicycle: 0, lift: 0, tram: 1.8, walk: 1 }, replan: true },
    "crowd-planner": { kind: "goal_seeker", estimate: "planner", planner: "planner", learn: 0.5, modes: { bicycle: 0, lift: 0, tram: 1.8, walk: 1 }, replan: true },
  });
  const totalCount = Object.values(compiled.cohorts).reduce((sum, c) => sum + (c.count ?? 0), 0);
  assert.equal(totalCount, 200);
  const plannerCount = Object.values(compiled.cohorts)
    .filter((c) => c.policy === "crowd-planner")
    .reduce((sum, c) => sum + (c.count ?? 0), 0);
  assert.ok(plannerCount > 120 && plannerCount < 190, `most residents use planner (${plannerCount}/200)`);
  // Traits stay in Noopolis: Simfile YAML never mentions category or trait ids like "faith", "practising", or "planning".
  const yaml = stringify(compiled, { lineWidth: 0 });
  for (const traitWord of ["practising", "faith", "planning", "route-planner", "local-habit"]) {
    assert.equal(yaml.includes(traitWord), false, `Simfile output stays genre-neutral (found ${traitWord})`);
  }
  // Golden snapshot of cohort counts and structure for this seed.
  assert.deepEqual(
    Object.fromEntries(Object.entries(compiled.cohorts).map(([id, c]) => [id, { count: c.count, policy: c.policy, goals: c.goals?.length }])),
    {
      "hospitality-habit": { count: 8, policy: "crowd-habit", goals: 2 },
      "hospitality-habit-mass": { count: 2, policy: "crowd-habit", goals: 3 },
      "hospitality-planner": { count: 34, policy: "crowd-planner", goals: 2 },
      "hospitality-planner-mass": { count: 6, policy: "crowd-planner", goals: 3 },
      "office-habit": { count: 24, policy: "crowd-habit", goals: 2 },
      "office-habit-mass": { count: 4, policy: "crowd-habit", goals: 3 },
      "office-planner": { count: 102, policy: "crowd-planner", goals: 2 },
      "office-planner-mass": { count: 20, policy: "crowd-planner", goals: 3 },
    },
  );
});

test("same seed gives byte-identical compiled output, and adding an unrelated category keeps it identical", () => {
  const first = stringify(compilePopulation({ settings, places, seed: "repeat-me" }), { lineWidth: 0 });
  const second = stringify(compilePopulation({ settings, places, seed: "repeat-me" }), { lineWidth: 0 });
  assert.equal(first, second);

  const withExtraCategory: PopulationSettings = {
    ...settings,
    categories: [
      ...(settings.categories ?? []),
      {
        id: "hobby",
        label: "Hobby",
        pick: "some",
        values: [
          { id: "cycling", label: "Cycling", share: 0.4 },
          { id: "chess", label: "Chess", share: 0.1 },
        ],
      },
    ],
  };
  const third = stringify(compilePopulation({ settings: withExtraCategory, places, seed: "repeat-me" }), { lineWidth: 0 });
  assert.equal(third, first);
});

test("shifts goal clock times by startMinute so cohort routines align with session tick 0", () => {
  const compiled = compilePopulation({ settings, places, startMinute: 300 }); // 05:00
  const officePlanner = compiled.cohorts["office-planner"];
  assert.ok(officePlanner);
  assert.deepEqual(officePlanner.goals?.[0]?.by, { uniform: ["03:00", "04:00"] });
  assert.deepEqual(officePlanner.goals?.[1]?.not_before, { uniform: ["12:00", "13:30"] });
  // A morning window shortly before startMinute clamps to 00:00 instead of wrapping to late night (23:xx).
  const lateStart = compilePopulation({ settings, places, startMinute: 570 }); // 09:30, after 08:00-09:00 window
  assert.equal(lateStart.cohorts["office-planner"]?.goals?.[0]?.by, "00:00");
  // A whole day's list keeps that window at the end of its day.
  const wholeDay = compilePopulation({ settings, places, startMinute: 570, wholeDay: true });
  assert.deepEqual(wholeDay.cohorts["office-planner"]?.goals?.[0]?.by, { uniform: ["22:30", "23:30"] });
});

test("staggerWakeMinutes prepends a deterministic zero-stay home wake gate before the first trip", () => {
  const first = compilePopulation({ settings, places, startMinute: 300, staggerWakeMinutes: 20 });
  const second = compilePopulation({ settings, places, startMinute: 300, staggerWakeMinutes: 20 });
  assert.equal(stringify(first, { lineWidth: 0 }), stringify(second, { lineWidth: 0 }));
  const officePlanner = first.cohorts["office-planner"];
  assert.ok(officePlanner);
  assert.deepEqual(officePlanner.goals?.[0], { at: "home", not_before: { uniform: ["00:01", "00:20"] } });
  assert.deepEqual(officePlanner.goals?.[1]?.by, { uniform: ["03:00", "04:00"] });
});

test("lowers travelGroups into Simfile cohort group_size, cohesion, split, rejoin and crowdGroups metadata deterministically", () => {
  const grouped: PopulationSettings = {
    seed: "groups-seed",
    groups: [
      {
        id: "visitors",
        label: "Visitors",
        size: { count: 200 },
        home: { affordance: "home" },
        routine: {
          activities: [
            { id: "visit", need: "leisure", at: { affordance: ["eating", "worship"] }, start: { from: "09:00", to: "11:00" }, stay: 90 },
            { id: "home", need: "home", at: "home", start: "17:00", notBefore: "16:30", stay: 0 },
          ],
        },
      },
      {
        id: "independent",
        label: "Independent",
        parent: "visitors",
        size: { share: 0.6 },
        travelGroups: [
          { id: "couples", kind: "couple", share: 0.35, size: 2, cohesion: 4 },
          { id: "families", kind: "family", share: 0.25, size: { from: 3, to: 5 }, cohesion: 5, split: "on_capacity", rejoin: "next_node" },
          { id: "friends", kind: "friends", share: 0.15, size: { from: 2, to: 4 } },
        ],
      },
      {
        id: "tours",
        label: "Guided tours",
        parent: "visitors",
        size: { share: 0.4 },
        travelGroups: [
          { id: "tour", kind: "tour", share: 1, size: { from: 10, to: 30 }, cohesion: 8, split: "on_capacity", rejoin: "at_destination", guide: true },
        ],
      },
    ],
  };
  const first = compilePopulation({ settings: grouped, places, walkSpeedScale: 0.7 });
  const second = compilePopulation({ settings: grouped, places, walkSpeedScale: 0.7 });
  assert.equal(stringify(first, { lineWidth: 0 }), stringify(second, { lineWidth: 0 }));
  assert.equal(first.memberCount, 200);
  const total = Object.values(first.cohorts).reduce((acc, c) => acc + (c.count ?? 0), 0);
  assert.equal(total, 200);
  assert.equal(first.cohorts["independent"]?.count, 30);
  assert.equal(first.cohorts["independent"]?.group_size, undefined);
  assert.equal(first.cohorts["independent-couples"]?.group_size, 2);
  assert.deepEqual(first.cohorts["independent-families"]?.group_size, { uniform: [3, 5] });
  assert.equal(first.cohorts["independent-families"]?.split, "on_capacity");
  assert.equal(first.cohorts["independent-families"]?.rejoin, "next_node");
  assert.equal(first.cohorts["guided-tour"]?.rejoin, undefined, "default rejoin at_destination is omitted to save Simfile bytes");
  assert.deepEqual(first.cohorts["tours"]?.group_size, { uniform: [10, 30] });
  assert.equal(first.cohorts["tours"]?.count, 80);
  assert.equal(first.cohorts["tours"]?.cohesion, 5.6);
  assert.ok(first.crowdGroups?.some((g) => g.cohort === "tours" && g.kind === "tour" && g.guide === true));
  assert.ok(first.crowdGroups?.some((g) => g.cohort === "independent-families" && g.kind === "family"));
});

test("lowers a population's outings to Simfile navigation outings, setting out from work as from away", () => {
  const plain = compilePopulation({ settings, places, availableModes: ["walk"] });
  assert.deepEqual(plain.outings, [], "a population without outings sends nobody out beyond its routines");
  const compiled = compilePopulation({
    settings: {
      ...settings,
      outings: [
        { id: "lunch", label: "Lunch out", share: 0.2, at: "12:10", spreadMinutes: 50, stayMinutes: 25, from: "work" },
        { id: "night-carts", label: "Carts by night", share: 0.03, at: "01:30", spreadMinutes: 60, stayMinutes: 90, sources: ["a law"] },
      ],
    },
    places, availableModes: ["walk"],
  });
  assert.deepEqual(compiled.outings, [
    { id: "lunch", share: 0.2, at: "12:10", spread_minutes: 50, stay_minutes: 25, from: "away" },
    { id: "night-carts", share: 0.03, at: "01:30", spread_minutes: 60, stay_minutes: 90 },
  ]);
});

test("habitual rail visits keep weekday connections, venue times and the return departure", () => {
  const origin = { portal: "west", board: "edge", hub: "station", lines: ["regional"] };
  const monday = { every: 7, on: [0] }, sunday = { every: 7, on: [6] };
  const visitingDays = { every: 7, on: [0, 6] };
  const compiled = compilePopulation({
    places, railBoardPlaces: [{ origin, at: [0, 0, 0], connection: { place: "city-station", headwayMinutes: 15 } }],
    settings: { groups: [{
      id: "visitors", label: "Visitors", size: { count: 10 }, railOrigin: origin,
      work: { affordance: "work", kinds: ["city-hall"] }, routine: { activities: [
        { id: "work", at: "work", need: "work", start: "09:00", takes: 20, days: ["mon"], stay: 60 },
        { id: "visit", at: "work", need: "work", start: { from: "10:00", to: "11:00" }, days: ["sun"], stay: 60 },
        { id: "return", at: "home", need: "home", start: "18:00", notBefore: "17:00", stay: 0 },
      ] },
    }] },
  });
  assert.deepEqual(compiled.cohorts.visitors?.goals, [
    { at: "city-station", by: "08:40", days: monday },
    { at: "work", by: "09:00", takes: "20m", stay: "1h", days: monday },
    { at: "city-station", by: { uniform: ["08:45", "09:45"] }, days: sunday },
    { at: "work", by: { uniform: ["10:00", "11:00"] }, stay: "1h", days: sunday },
    { at: "city-station", not_before: "17:00", days: visitingDays },
    { at: "home", days: visitingDays },
    { at: "home", not_before: "17:00", days: { every: 7, on: [1, 2, 3, 4, 5] } },
  ]);
});

test("habitual rail connections keep giveUpMinutes on the connecting station leg", () => {
  const origin = { portal: "west", board: "edge", hub: "station", lines: ["regional"] };
  const compiled = compilePopulation({
    places, railBoardPlaces: [{ origin, at: [0, 0, 0], connection: { place: "city-station", headwayMinutes: 15 } }],
    settings: { groups: [{
      id: "visitors", label: "Visitors", size: { count: 10 }, railOrigin: origin,
      work: { affordance: "work", kinds: ["city-hall"] }, routine: { activities: [
        { id: "visit", at: "work", need: "work", start: "10:00", stay: 60 },
        { id: "depart", at: "home", need: "home", start: "18:00", notBefore: "17:00", giveUpMinutes: 480, stay: 0 },
      ] },
    }] },
  });
  assert.deepEqual(compiled.cohorts.visitors?.goals?.slice(-2), [
    { at: "city-station", not_before: "17:00", give_up: "8h" },
    { at: "home", give_up: "8h" },
  ]);
});
