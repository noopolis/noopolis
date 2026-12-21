import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { COPIES, generated } from "./design-schema.ts";

const read = (rel: string): string => readFileSync(new URL("../" + rel, import.meta.url), "utf8");

test("the published design schema and the skill's example match the zod input definitions", () => {
  for (const [rel, text] of Object.entries(generated())) expect(read(rel), `${rel} drifted: run pnpm schema`).toBe(text);
});

test("every copy of the schema is its source, byte for byte", () => {
  for (const [copy, source] of Object.entries(COPIES)) expect(read(copy), `${copy} differs from ${source}: run pnpm schema`).toBe(read(source));
});
