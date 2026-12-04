import { test } from "vitest";
import assert from "node:assert/strict";
import {
  behaviorSettingsSchema, behaviorSummary, corridorRuleLines, effectiveCorridorRule, mergeBehavior, resolvedCorridorTable, type BehaviorSettings,
} from "../behavior/behavior.ts";
import { emptySociety, teamFields } from "../project/model.ts";
import type { Society } from "../project/schema.ts";
import { applyBlueprint, setSkin } from "./axes.ts";
import { corridorClassIds, corridorRegistry, createCorridorRegistry, navigationCorridorClasses } from "./corridors.ts";

// The registry's behavior/amsterdam-cycle corridors, checked against the registry entry in the builder's tests.
const amsterdam: BehaviorSettings = behaviorSettingsSchema.parse({
  travelModes: ["walk", "bicycle", "car", "boat"],
  corridors: {
    alley: { walk: "priority", bicycle: "forbid" },
    quay: { walk: "allow", bicycle: "priority", car: "oneway" },
    "bike-bridge": { walk: "priority", bicycle: "priority" },
    "tram-street": { walk: "allow", bicycle: "allow", car: "forbid", tram: "priority", bus: "forbid" },
  },
});
// Julius Caesar's ban on wheeled traffic in Rome between sunrise and late afternoon.
const rome: BehaviorSettings = behaviorSettingsSchema.parse({ corridors: { road: { cart: { rule: "forbid", hours: [360, 1020] } } } });

test("the registry holds the shared corridor vocabulary, each class with its physical envelope", () => {
  assert.deepEqual(corridorRegistry.all.map((definition) => definition.id), [...corridorClassIds]);
  const fits = (id: string) => corridorRegistry.get(id)?.fits;
  assert.deepEqual(fits("alley"), ["walk", "bicycle"]);
  assert.deepEqual(fits("quay"), ["walk", "bicycle", "car", "horse", "cart"]);
  assert.deepEqual(fits("waterway"), ["boat"]);
  assert.deepEqual(fits("rail"), ["train", "tram"]);
  for (const id of ["courtyard", "sidewalk", "park-path", "entrance", "doorway", "pier"]) assert.deepEqual(fits(id), ["walk"], id);
  assert.throws(() => createCorridorRegistry([{ id: "moat", network: "water", widthM: 4, fits: [] }]), /at least one/);
  assert.throws(() => createCorridorRegistry([...corridorRegistry.all, ...corridorRegistry.all.slice(0, 1)]), /duplicate/);
});

test("F-phys: a behavior can never open a corridor to a mode that does not fit there", () => {
  const permissive = behaviorSettingsSchema.parse({ corridors: { alley: { car: "allow" }, "bike-bridge": { car: "priority" }, quay: { bus: "allow" } } });
  for (const [corridor, mode] of [["alley", "car"], ["bike-bridge", "car"], ["quay", "bus"]] as const) {
    assert.deepEqual(effectiveCorridorRule(corridor, mode, permissive),
      { allowed: false, rule: "forbid", oneWay: false, priority: false, reason: "physical" }, mode + " on " + corridor);
    assert.equal(effectiveCorridorRule(corridor, mode, amsterdam).reason, "physical");
  }
  assert.equal(effectiveCorridorRule("canal-of-dreams", "boat").reason, "physical", "an unknown class fits nothing");
});

test("F-rule: Amsterdam narrows what fits, and Rome's cart ban holds by day only", () => {
  assert.deepEqual(effectiveCorridorRule("quay", "car", amsterdam), { allowed: true, rule: "oneway", oneWay: true, priority: false, reason: "policy" });
  assert.deepEqual(effectiveCorridorRule("quay", "bicycle", amsterdam), { allowed: true, rule: "priority", oneWay: false, priority: true, reason: "policy" });
  assert.equal(effectiveCorridorRule("tram-street", "car", amsterdam).allowed, false);
  assert.equal(effectiveCorridorRule("tram-street", "car", amsterdam).reason, "policy");
  assert.equal(effectiveCorridorRule("alley", "bicycle", amsterdam).allowed, false);
  assert.deepEqual(effectiveCorridorRule("quay", "horse", amsterdam), { allowed: true, rule: "allow", oneWay: false, priority: false, reason: "allowed" });
  assert.equal(effectiveCorridorRule("quay", "car").rule, "allow", "no behavior allows whatever fits");

  assert.deepEqual(effectiveCorridorRule("road", "cart", rome, 12 * 60), { allowed: false, rule: "forbid", oneWay: false, priority: false, reason: "policy" });
  assert.deepEqual(effectiveCorridorRule("road", "cart", rome, 22 * 60), { allowed: true, rule: "allow", oneWay: false, priority: false, reason: "hours" });
  assert.equal(effectiveCorridorRule("road", "cart", rome, 1020).allowed, true, "the window ends at its end minute");
  assert.equal(effectiveCorridorRule("road", "cart", rome).allowed, false, "without a minute a timed rule holds");
  const night = behaviorSettingsSchema.parse({ corridors: { road: { car: { rule: "forbid", hours: [1320, 360] } } } });
  assert.deepEqual([60, 720, 1380].map((minute) => effectiveCorridorRule("road", "car", night, minute).allowed), [false, true, false], "wraps past midnight");
});

test("the resolved table lists each present class's fitting modes, timed cells with their hours, in a small budget", () => {
  assert.deepEqual(resolvedCorridorTable(["quay", "alley", "atlantis"], amsterdam), {
    alley: { walk: "priority", bicycle: "forbid" },
    quay: { walk: "allow", bicycle: "priority", car: "oneway", horse: "allow", cart: "allow" },
  });
  assert.deepEqual(resolvedCorridorTable(["road"], rome).road?.cart, ["forbid", 360, 1020]);
  const every = JSON.stringify(resolvedCorridorTable(corridorClassIds, amsterdam));
  assert.ok(new TextEncoder().encode(every).byteLength < 1536, "every class resolves in under 1.5 KB: " + every.length);
});

test("a navigation graph names its classes in its walk sections; any other section is a road", () => {
  const links = [[0, 1, "walk/canal-ward/alley/1,2/3,4"], [1, 2, "walk/sidewalk/0,0/1,1"], [2, 3, "street/1/2"], [3, 4]];
  assert.deepEqual(navigationCorridorClasses({ links }), ["alley", "sidewalk", "road"]);
  assert.deepEqual(navigationCorridorClasses(undefined), []);
});

test("behavior settings check their rules, and a project's own corridor rules lay over its preset's", () => {
  for (const bad of [{ corridors: { atlantis: { walk: "allow" } } }, { corridors: { quay: { car: "sometimes" } } },
    { modeShare: { walk: 0.7, bicycle: 0.4 } }, { lines: { tram: { runsOn: ["alley"] } } }, { lines: { boat: { runsOn: [] } } }])
    assert.equal(behaviorSettingsSchema.safeParse(bad).success, false, JSON.stringify(bad));
  const merged = mergeBehavior(amsterdam, { corridors: { quay: { car: "forbid" } }, speedKmh: { bicycle: 18 } });
  assert.deepEqual(merged.corridors?.quay, { walk: "allow", bicycle: "priority", car: "forbid" });
  assert.deepEqual(merged.corridors?.alley, amsterdam.corridors?.alley);
  assert.deepEqual(merged.speedKmh, { bicycle: 18 });
  assert.deepEqual(mergeBehavior(undefined, undefined), {}, "nothing set merges to nothing");
});

test("a behavior summarizes in one plain line, with its corridor rules one per line", () => {
  assert.equal(behaviorSummary(amsterdam), "Travel by walk, bicycle, car and boat; access rules on 4 corridor kinds.");
  assert.equal(behaviorSummary(rome), "Access rules on 1 corridor kind.");
  assert.equal(behaviorSummary({}), undefined, "today's defaults need no line");
  assert.deepEqual(corridorRuleLines(rome), ["road: cart forbid 360-1020"]);
  assert.equal(corridorRuleLines(amsterdam)[1], "quay: walk allow, bicycle priority, car oneway");
});

const town = (): Society => {
  const s = emptySociety("Town");
  s.projectType = "society";
  s.teams.push({ ...teamFields("ward", "Ward"), mapSymbol: "district" });
  return s;
};

test("applying a world preset swaps the behavior the previous preset bundled and keeps one the user chose", () => {
  const s = town();
  applyBlueprint(s, s, "city");
  assert.equal(s.behavior, undefined);
  applyBlueprint(s, s, "amsterdam");
  assert.equal(s.behavior, "behavior/amsterdam-cycle");
  applyBlueprint(s, s, "roman-empire");
  assert.equal(s.behavior, "behavior/historical-rome", "one preset's behavior gives way to the next one's");
  applyBlueprint(s, s, "city");
  assert.equal(s.behavior, undefined, "a preset on today's defaults clears the bundled behavior");

  s.behavior = "behavior/historical-rome";
  applyBlueprint(s, s, "amsterdam");
  assert.equal(s.behavior, "behavior/historical-rome", "a behavior the user chose stays");
  applyBlueprint(s, s, "city");
  assert.equal(s.behavior, "behavior/historical-rome");

  const ward = s.teams.find((team) => team.id === "ward");
  assert.ok(ward);
  applyBlueprint(s, ward, "amsterdam");
  applyBlueprint(s, ward, "city");
  assert.equal(ward.behavior, undefined, "a group swaps its own bundled behavior the same way");
  applyBlueprint(s, ward, "amsterdam");
  setSkin(s, ward, "tokyo");
  applyBlueprint(s, ward, "city");
  assert.equal(ward.behavior, "behavior/amsterdam-cycle", "once the looks are changed by hand the preset no longer owns the behavior");
});
