import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { CATALOG, webllmCatalog } from "./build-webllm-catalog.ts";

it("the WebLLM catalog matches the installed WebLLM (rebuild: node scripts/build-webllm-catalog.ts)", async () => {
  const committed: unknown = JSON.parse(await readFile(CATALOG, "utf8"));
  const current = await webllmCatalog();
  expect(committed).toEqual(current);
  expect(current.some((entry) => entry.kind === "embedding")).toBe(true);
  expect(current.find((entry) => entry.id === "Qwen2.5-0.5B-Instruct-q4f16_1-MLC")).toMatchObject({ kind: "chat", lowResource: true });
});
