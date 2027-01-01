import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build, type Rollup } from "vite";
import { expect, test } from "vitest";
import config from "../vite.config.ts";

/** A page's entry built with the app's own script settings. */
const built = async (code: string, files: Record<string, Uint8Array> = {}) => {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-vite-config-"));
  try {
    await Promise.all(Object.entries({ "entry.js": code, ...files }).map(([name, data]) => writeFile(path.join(root, name), data)));
    const result = await build({ configFile: false, root, logLevel: "silent",
      build: { ...config.build, write: false, rollupOptions: { input: path.join(root, "entry.js"), preserveEntrySignatures: "strict" } } });
    return (result as Rollup.RollupOutput).output;
  } finally { await rm(root, { recursive: true, force: true }); }
};

// A page keeps its scripts' text for good, so a picture inside one costs its base64 size for the whole visit.
test("GPU pictures stay files beside the scripts", async () => {
  const output = await built(`export const leaves = new URL("./leaves.ktx2", import.meta.url).href;`, { "leaves.ktx2": new Uint8Array(20_000).fill(7) });
  const script = output.find((file) => file.type === "chunk");
  assert.ok(output.some((file) => file.type === "asset" && file.fileName.endsWith(".ktx2")), "the picture is a file");
  expect(script?.type === "chunk" && script.code).not.toContain("base64");
});
