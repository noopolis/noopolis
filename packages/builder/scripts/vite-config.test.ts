import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { build, type Plugin, type Rollup } from "vite";
import { expect, test } from "vitest";
import config from "../vite.config.ts";
import { asciiScripts } from "./vite-static.ts";

/** A page's entry built with the app's own script settings. */
const built = async (code: string, files: Record<string, Uint8Array> = {}) => {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-vite-config-"));
  try {
    await Promise.all(Object.entries({ "entry.js": code, ...files }).map(([name, data]) => writeFile(path.join(root, name), data)));
    const result = await build({ configFile: false, root, logLevel: "silent", plugins: [asciiScripts()],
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

// One character past Latin-1 makes the browser hold the whole script at two bytes a letter.
test("scripts are plain ASCII", async () => {
  const output = await built('export const mark = "\u2605 \u2013 \u{1F6B2}", dash = /[\u2013\u2014]/;');
  const script = output.find((file) => file.type === "chunk");
  assert.ok(script?.type === "chunk");
  assert.match(script.code, /^[\0-\x7f]*$/);
  const { mark, dash } = await import("data:text/javascript," + encodeURIComponent(script.code)) as { mark: string; dash: RegExp };
  assert.equal(mark, "\u2605 \u2013 \u{1F6B2}");
  assert.ok(dash.test("\u2014"), "a character class keeps its characters");
  assert.ok((config.plugins as Plugin[]).some((plugin) => plugin.name === "noopolis-ascii-scripts"), "the app's build has the step");
  // A worker's file reaches the page's build as an asset, not as a chunk.
  const worker = { "assets/a-worker-b.js": { fileName: "assets/a-worker-b.js", type: "asset", source: 'postMessage("\u2605")' } };
  (asciiScripts().generateBundle as (options: unknown, bundle: unknown) => void)({}, worker);
  assert.equal(worker["assets/a-worker-b.js"].source, 'postMessage("\\u2605")');
});
