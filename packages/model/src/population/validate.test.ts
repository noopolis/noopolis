import { test } from "vitest";
import assert from "node:assert/strict";
import { mergePopulation, projectPopulation, resolvePopulationGroups } from "./merge.ts";
import type { PopulationSettings } from "./schema.ts";
import { validatePopulation } from "./validate.ts";

const sample: PopulationSettings = {
  seed: "town",
  planner: { id: "planner", latencyMinutes: 5, refreshMinutes: 5 },
  categories: [
    {
      id: "age",
      label: "Age band",
      pick: "one",
      values: [
        { id: "young", label: "Young", share: 0.4 },
        { id: "older", label: "Older", share: 0.6 },
      ],
    },
    {
      id: "faith",
      label: "Faith",
      pick: "one",
      values: [
        { id: "practising", label: "Practising", share: 0.12, likes: { worship: 1.5 } },
        { id: "none", label: "None", share: 0.88 },
      ],
      given: {
        category: "age",
        shares: {
          young: { practising: 0.05, none: 0.95 },
          older: { practising: 0.17, none: 0.83 },
        },
      },
    },
    {
      id: "hobby",
      label: "Hobby",
      pick: "some",
      values: [
        { id: "football", label: "Football", share: 0.12 },
        { id: "choir", label: "Choir", share: 0.05 },
      ],
    },
  ],
  groups: [
    {
      id: "residents",
      label: "Residents",
      size: { count: 1000 },
      home: { affordance: "home" },
      routine: {
        activities: [
          { id: "work", need: "work", at: "work", start: { from: "08:00", to: "09:00" }, stay: 480 },
          { id: "home", need: "home", at: "home", start: "18:00", notBefore: "17:00", stay: 0 },
        ],
      },
    },
    {
      id: "workers",
      label: "Workers",
      parent: "residents",
      size: { share: 0.7 },
      work: { affordance: "work" },
    },
    {
      id: "bartenders",
      label: "Bartenders",
      parent: "workers",
      size: { share: 0.25 },
      work: { affordance: "work", kinds: ["cafe"] },
      routine: {
        activities: [{ id: "work", start: { mean: "16:00", sd: 30 }, stay: 420 }],
      },
    },
    {
      id: "office-workers",
      label: "Office workers",
      parent: "workers",
      size: { share: 0.75 },
    },
    {
      id: "retirees",
      label: "Retirees",
      parent: "residents",
      size: { share: 0.3 },
      routine: {
        activities: [
          { id: "work", remove: true },
          { id: "errands", need: "shopping", at: { affordance: ["shopping"] }, start: "10:30", stay: 60 },
        ],
      },
    },
  ],
};

test("validates a well-formed population tree, shares and given conditioning", () => {
  assert.doesNotThrow(() => validatePopulation(sample));
  const leaves = resolvePopulationGroups(sample);
  assert.deepEqual(leaves.map((l) => [l.id, l.count]), [
    ["bartenders", 175],
    ["office-workers", 525],
    ["retirees", 300],
  ]);
  assert.equal(leaves.reduce((sum, l) => sum + l.count, 0), 1000);
  const bartenders = leaves.find((l) => l.id === "bartenders");
  assert.deepEqual(bartenders?.lineage, ["residents", "workers", "bartenders"]);
  assert.deepEqual(bartenders?.activities.find((a) => a.id === "work")?.start, { mean: "16:00", sd: 30 });
  const retirees = leaves.find((l) => l.id === "retirees");
  assert.deepEqual(retirees?.activities.map((a) => a.id), ["home", "errands"]);
});

test("rejects bad shares in pick-one categories, given tables and group overrides", () => {
  assert.throws(() => validatePopulation({
    categories: [{ id: "bad", label: "Bad", pick: "one", values: [{ id: "a", label: "A", share: 0.4 }, { id: "b", label: "B", share: 0.4 }] }],
  }), /sum to 1/);
  assert.throws(() => validatePopulation({
    categories: [
      { id: "age", label: "Age", pick: "one", values: [{ id: "young", label: "Y", share: 1 }] },
      {
        id: "faith", label: "Faith", pick: "one",
        values: [{ id: "yes", label: "Y", share: 0.5 }, { id: "no", label: "N", share: 0.5 }],
        given: { category: "age", shares: { young: { yes: 0.2, no: 0.2 } } },
      },
    ],
  }), /given age=young shares must sum to 1/);
  assert.throws(() => validatePopulation({
    categories: [{ id: "faith", label: "Faith", pick: "one", values: [{ id: "yes", label: "Y", share: 0.5 }, { id: "no", label: "N", share: 0.5 }] }],
    groups: [{ id: "r", label: "R", size: { count: 10 }, traits: { faith: { yes: 0.9, no: 0.9 } } }],
  }), /override for faith .* sum to 1/);
});

test("rejects invalid group trees: missing parent, cycles, wrong size kind and non-partitioning shares", () => {
  assert.throws(() => validatePopulation({
    groups: [{ id: "r", label: "R", size: { share: 1 } }],
  }), /Root population group r must declare a count/);
  assert.throws(() => validatePopulation({
    groups: [
      { id: "r", label: "R", size: { count: 100 } },
      { id: "c", label: "C", parent: "r", size: { count: 50 } },
    ],
  }), /Subgroup c must declare a share/);
  assert.throws(() => validatePopulation({
    groups: [
      { id: "r", label: "R", size: { count: 100 } },
      { id: "a", label: "A", parent: "r", size: { share: 0.4 } },
      { id: "b", label: "B", parent: "r", size: { share: 0.4 } },
    ],
  }), /must partition it/);
  assert.throws(() => validatePopulation({
    groups: [
      { id: "a", label: "A", parent: "b", size: { share: 1 } },
      { id: "b", label: "B", parent: "a", size: { share: 1 } },
    ],
  }), /cycle/);
  assert.throws(() => validatePopulation({
    groups: [{ id: "orphan", label: "Orphan", parent: "missing", size: { share: 1 } }],
  }), /unknown parent/);
});

test("rejects unknown category or value in when and backwards spreads", () => {
  assert.throws(() => validatePopulation({
    groups: [{
      id: "r", label: "R", size: { count: 10 },
      routine: { activities: [{ id: "a", need: "work", at: "work", start: { from: "10:00", to: "09:00" }, stay: 60 }] },
    }],
  }), /runs backwards/);
  assert.throws(() => validatePopulation({
    groups: [{
      id: "r", label: "R", size: { count: 10 },
      routine: { activities: [{ id: "a", need: "work", at: "work", start: "09:00", stay: 60, when: { ghost: ["yes"] } }] },
    }],
  }), /unknown trait category ghost/);
});

test("merges a preset with project overrides field by field and entry by id", () => {
  const merged = mergePopulation(sample, {
    footDetail: "full",
    groups: [{ id: "residents", label: "Residents", size: { count: 2000 } }],
  });
  assert.equal(merged.footDetail, "full");
  assert.equal(merged.seed, "town");
  const leaves = resolvePopulationGroups(merged);
  assert.equal(leaves.reduce((sum, l) => sum + l.count, 0), 2000);
  const resolved = projectPopulation(
    { population: "population/town", populationSettings: { groups: [{ id: "residents", label: "Residents", size: { count: 500 } }] } },
    (slug) => (slug === "town" ? sample : undefined),
  );
  assert.equal(resolvePopulationGroups(resolved!).reduce((sum, l) => sum + l.count, 0), 500);
  assert.throws(() => projectPopulation({ population: "population/missing" }, () => undefined), /No population preset/);
});

test("validates travelGroups shares, size bounds, duplicates, and group inheritance", () => {
  const valid: PopulationSettings = {
    groups: [
      {
        id: "visitors",
        label: "Visitors",
        size: { count: 200 },
        travelGroups: [
          { id: "couples", kind: "couple", share: 0.4, size: 2 },
          { id: "families", kind: "family", share: 0.3, size: { from: 3, to: 5 }, split: "on_capacity", rejoin: "at_destination" },
        ],
      },
      { id: "day-visitors", label: "Day visitors", parent: "visitors", size: { share: 0.5 } },
      {
        id: "guided-tours",
        label: "Guided tours",
        parent: "visitors",
        size: { share: 0.5 },
        travelGroups: [{ id: "tour", kind: "tour", share: 1, size: { from: 10, to: 30 }, cohesion: 8, guide: true }],
      },
    ],
  };
  assert.doesNotThrow(() => validatePopulation(valid));
  const leaves = resolvePopulationGroups(valid);
  assert.equal(leaves.find((l) => l.id === "day-visitors")?.travelGroups?.length, 2);
  assert.equal(leaves.find((l) => l.id === "guided-tours")?.travelGroups?.[0]?.kind, "tour");

  assert.throws(() => validatePopulation({
    groups: [{
      id: "bad-sum", label: "Bad", size: { count: 50 },
      travelGroups: [
        { id: "a", kind: "couple", share: 0.7, size: 2 },
        { id: "b", kind: "friends", share: 0.4, size: { from: 2, to: 4 } },
      ],
    }],
  }), /travelGroup shares exceed 1/);

  assert.throws(() => validatePopulation({
    groups: [{
      id: "bad-range", label: "Bad", size: { count: 50 },
      travelGroups: [{ id: "a", kind: "family", share: 0.5, size: { from: 5, to: 3 } }],
    }],
  }), /size range runs backwards/);

  assert.throws(() => validatePopulation({
    groups: [{
      id: "dup", label: "Dup", size: { count: 50 },
      travelGroups: [
        { id: "a", kind: "couple", share: 0.3, size: 2 },
        { id: "a", kind: "friends", share: 0.3, size: 3 },
      ],
    }],
  }), /repeats travelGroup a/);
});
