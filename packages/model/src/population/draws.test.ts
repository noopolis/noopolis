import { createHash } from "node:crypto";
import { test } from "vitest";
import assert from "node:assert/strict";
import { drawMemberTraits, memberTraitDrawer, prepareTraitCategories } from "./draws.ts";
import { resolvePopulationGroups } from "./merge.ts";
import type { PopulationSettings } from "./schema.ts";
import { drawUnitForStream, sha256Hex } from "./sha256.ts";

const base: PopulationSettings = {
  seed: "amsterdam-seed",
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
        { id: "practising", label: "Practising", share: 0.12, likes: { worship: 1.5 } },
        { id: "none", label: "None", share: 0.88 },
      ],
    },
    {
      id: "likes",
      label: "Likes",
      pick: "some",
      values: [
        { id: "ice-cream", label: "Ice cream", share: 0.4, likes: { eating: 1.2 } },
        { id: "quiet", label: "Hates crowds", share: 0.2, crowdAversion: 1 },
      ],
    },
  ],
  groups: [
    { id: "commuters", label: "Commuters", size: { count: 200 } },
  ],
};

test("pure SHA-256 matches node:crypto across empty, short and multi-block inputs", () => {
  for (const input of ["", "abc", "seed:trait:commuters:42:planning", "x".repeat(55), "x".repeat(56), "é".repeat(30), "x".repeat(200)]) {
    const expected = createHash("sha256").update(input).digest("hex");
    assert.equal(sha256Hex(input), expected, input.slice(0, 32));
  }
  const u = drawUnitForStream("seed:trait:commuters:0:planning");
  assert.ok(u >= 0 && u < 1);
  assert.equal(u, drawUnitForStream("seed:trait:commuters:0:planning"));
});

test("adding a category leaves every other category's draws completely unchanged", () => {
  const leaf = resolvePopulationGroups(base)[0]!;
  const before = Array.from({ length: 100 }, (_, i) => drawMemberTraits(base, leaf, i, "seed-1").values);

  const extended: PopulationSettings = {
    ...base,
    categories: [
      {
        id: "hobby",
        label: "Hobby",
        pick: "some",
        values: [
          { id: "football", label: "Football", share: 0.12 },
          { id: "rowing", label: "Rowing", share: 0.08 },
        ],
      },
      ...(base.categories ?? []),
      {
        id: "chronotype",
        label: "Chronotype",
        pick: "one",
        values: [
          { id: "lark", label: "Early bird", share: 0.3 },
          { id: "owl", label: "Night owl", share: 0.7 },
        ],
      },
    ],
  };
  const extendedLeaf = resolvePopulationGroups(extended)[0]!;
  for (let i = 0; i < 100; i++) {
    const after = drawMemberTraits(extended, extendedLeaf, i, "seed-1").values;
    assert.deepEqual(after.planning, before[i]!.planning, `member ${i} planning unchanged`);
    assert.deepEqual(after.faith, before[i]!.faith, `member ${i} faith unchanged`);
    assert.deepEqual(after.likes, before[i]!.likes, `member ${i} likes unchanged`);
  }
});

test("growing a group preserves prefix stability for existing member indices", () => {
  const smallLeaf = resolvePopulationGroups(base)[0]!;
  const larger: PopulationSettings = { ...base, groups: [{ id: "commuters", label: "Commuters", size: { count: 500 } }] };
  const largeLeaf = resolvePopulationGroups(larger)[0]!;
  for (let i = 0; i < 50; i++) {
    assert.deepEqual(
      drawMemberTraits(larger, largeLeaf, i, "seed-2"),
      drawMemberTraits(base, smallLeaf, i, "seed-2"),
      `member ${i} identical after growth`,
    );
  }
});

test("a group's drawer picks by the documented stream keys, in UTF-8, and members who pick alike share one result", () => {
  const settings: PopulationSettings = {
    ...base,
    categories: [
      ...(base.categories ?? []),
      { id: "side", label: "Side", pick: "one", values: [{ id: "rive-gauche", label: "Left", share: 0.5 }, { id: "rive-droite", label: "Right", share: 0.5 }],
        given: { category: "planning", shares: { "local-habit": { "rive-gauche": 0.9, "rive-droite": 0.1 } } } },
    ],
    groups: [{ id: "walkers", label: "Walkers", size: { count: 300 } }],
  };
  const leaf = resolvePopulationGroups(settings)[0]!, seed = "graine-é";
  const draw = memberTraitDrawer(prepareTraitCategories(settings.categories ?? []), leaf, seed);
  const one = (key: string, values: { id: string; share: number }[]): string => {
    const unit = drawUnitForStream(key);
    let cursor = 0;
    return values.find((value) => unit < (cursor += value.share))?.id ?? values[values.length - 1]!.id;
  };
  const seen = new Set<object>();
  for (let i = 0; i < 300; i++) {
    const prefix = `${seed}:trait:${leaf.id}:${i}`;
    const planning = one(`${prefix}:planning`, [{ id: "route-planner", share: 0.8 }, { id: "local-habit", share: 0.2 }]);
    const side = one(`${prefix}:side`, planning === "local-habit"
      ? [{ id: "rive-gauche", share: 0.9 }, { id: "rive-droite", share: 0.1 }] : [{ id: "rive-gauche", share: 0.5 }, { id: "rive-droite", share: 0.5 }]);
    const likes = [["ice-cream", 0.4], ["quiet", 0.2]].filter(([id, chance]) => drawUnitForStream(`${prefix}:likes/${id}`) < Number(chance)).map(([id]) => id);
    const drawn = draw(i);
    seen.add(drawn);
    assert.equal(drawn.values["planning"]?.[0], planning, `member ${i} planning`);
    assert.equal(drawn.values["side"]?.[0], side, `member ${i} side`);
    assert.deepEqual(drawn.values["likes"], likes, `member ${i} likes`);
    assert.deepEqual(drawn, drawMemberTraits(settings, leaf, i, seed), `member ${i} as drawn alone`);
  }
  assert.ok(seen.size < 300 / 4, `${seen.size} results for 300 members`);
});

test("large pick sets keep low bits distinct after the member key buffer grows", () => {
  const values = Array.from({ length: 56 }, (_, i) => ({
    id: "choice-" + i, label: "Choice " + i, share: i === 55 ? 1 : i === 0 ? 0.5 : 0,
  }));
  const leaf = resolvePopulationGroups(base)[0]!;
  const seed = "é".repeat(80);
  const draw = memberTraitDrawer(prepareTraitCategories([{ id: "many", label: "Many", pick: "some", values }]), leaf, seed);
  const seen = new Set<boolean>();
  for (const index of [1, 200000, 20, 3, 4, 5, 6, 7, 8, 9]) {
    const key = `${seed}:trait:${leaf.id}:${index}:many/choice-0`;
    const first = createHash("sha256").update(key).digest()[0]! < 128;
    seen.add(first);
    assert.deepEqual(draw(index).values["many"], first ? ["choice-0", "choice-55"] : ["choice-55"]);
  }
  assert.equal(seen.size, 2);
});
