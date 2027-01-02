// What a page loads at once: not the code of people who decide for themselves when nobody does, and not the files only an
// export copies. This reads the real graph after unused exports are dropped; opening-budget-browser.test.ts checks the built page.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";
import { test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
// Like the site's own build (vite.config.ts): a module that nothing uses is dropped with all it imports.
const unusedGoes: Plugin = { name: "unused-goes", setup(b) {
  b.onResolve({ filter: /\.(ts|json)$/ }, async (args) => {
    if (args.pluginData === root || args.kind === "entry-point") return undefined;
    return { ...await b.resolve(args.path, { resolveDir: args.resolveDir, kind: args.kind, importer: args.importer, pluginData: root }), sideEffects: false };
  });
} };

const pictures = [".glb", ".woff2", ".svg", ".png", ".webp", ".avif", ".jpg", ".bin", ".ktx2", ".css", ".hdr", ".wasm", ".webm", ".mp3", ".ogg"];

/** The bytes each source file adds to what `entry` loads at once, without the chunks it asks for later. */
async function loadedAtOnce(entry: string): Promise<Map<string, number>> {
  const { metafile: { outputs } } = await build({ absWorkingDir: root, entryPoints: [entry], bundle: true, minify: true, splitting: true, platform: "browser",
    format: "esm", conditions: ["noopolis-source"], plugins: [unusedGoes], external: ["#registry", "#picks", "virtual:*"],
    loader: Object.fromEntries(pictures.map((type) => [type, "empty"])), write: false, metafile: true, outdir: "out", logLevel: "silent" });
  const loaded = new Map<string, number>(), seen = new Set<string>(), next = Object.keys(outputs).filter((name) => outputs[name]!.entryPoint === entry);
  for (const name of next) {
    if (seen.has(name)) continue;
    seen.add(name);
    for (const [file, { bytesInOutput }] of Object.entries(outputs[name]!.inputs)) if (bytesInOutput) loaded.set(file, (loaded.get(file) ?? 0) + bytesInOutput);
    next.push(...outputs[name]!.imports.filter((i) => i.kind === "import-statement" && !i.external).map((i) => i.path));
  }
  return loaded;
}

// Measured 2 January 2027: 883 KB, 250 KB of it the schema library. Raise it only for code that every live page needs.
const budget = 920 * 1024;
const own = /\/(own-choice-parts|personal-(parts|runtime|morning|life|facts|talk|moments|errands|counter|free)|lived-(tape|morning)|observed-steps)\.ts$/;

test("the worker of an ordinary live page stays within its bytes and without the code of people who decide for themselves", async () => {
  const [page, chosen] = await Promise.all([loadedAtOnce("scripts/mind-session-worker.ts"), loadedAtOnce("scripts/own-choice-session-worker.ts")]);
  const found = (files: Map<string, number>): string[] => [...files.keys()].filter((file) => own.test(file));
  assert.ok(found(chosen).length > 8, "the names of the code to keep out have changed: " + found(chosen).join(" "));
  assert.deepEqual(found(page), []);
  const bytes = [...page.values()].reduce((sum, each) => sum + each, 0);
  assert.ok(bytes < budget, `the worker loads ${bytes} bytes`);
}, 60_000);

// The packed tool filter alone is 100 KB that no compression shrinks, and both of these would carry it.
test("neither the editor nor its compile worker loads the files that only an export copies", async () => {
  const copied = /\/(filter-payload|export-payload|composed-payload|project-check-payload)\.(ts|json)$/;
  for (const entry of ["src/app/workbench.ts", "src/simulation/live/session-compile-worker.ts"]) {
    const names = [...(await loadedAtOnce(entry)).keys()];
    assert.ok(names.some((name) => name.endsWith("/export-payload-browser.ts")), entry + " no longer exports");
    assert.deepEqual(names.filter((name) => copied.test(name)), [], entry);
  }
}, 60_000);
