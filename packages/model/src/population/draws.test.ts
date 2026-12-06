import { createHash } from "node:crypto";
import { test } from "vitest";
import assert from "node:assert/strict";
import { drawMemberTraits } from "./draws.ts";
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
  for (const input of ["", "abc", "seed:trait:commuters:42:planning", "x".repeat(200)]) {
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
