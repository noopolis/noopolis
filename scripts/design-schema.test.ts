import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { generated } from "./design-schema.ts";

test("the published design schema and the skill's copies match the zod input definitions", () => {
  for (const [rel, text] of Object.entries(generated()))
    expect(readFileSync(new URL("../" + rel, import.meta.url), "utf8"), `${rel} drifted: run node scripts/design-schema.ts`).toBe(text);
});
