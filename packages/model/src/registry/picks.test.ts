import assert from "node:assert/strict";
import { test } from "vitest";
import { entryTemplateId, registryPicks } from "./picks.ts";
import type { RegistryEntry } from "./entries.ts";

const common = { version: "0.1.0", order: 1, skin: "skin/city", description: "d" };
const society = (slug: string, order?: number): RegistryEntry =>
  ({ kind: "society", slug, name: slug.toUpperCase(), ...common, tags: [], world: { generator: "g" }, ...(order === undefined ? {} : { pick: { order, line: slug + " line" } }) });

test("picks come in their own order, each with the template id that starts it and names its cover", () => {
  const picks = registryPicks([society("b", 2), society("plain"), society("a", 1)]);
  assert.deepEqual(picks, [
    { ref: "society/a", id: "society-a", name: "A", line: "a line" },
    { ref: "society/b", id: "society-b", name: "B", line: "b line" },
  ]);
  assert.equal(entryTemplateId(society("x")), "society-x");
});
