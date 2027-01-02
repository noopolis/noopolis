// The workers of people who decide for themselves, bundled as the page's build does it. In the offline file each of them
// stands alone, so a chunk it loads late may not import from it again. Otherwise only a whole page build shows that.
import path from "node:path";
import { runInNewContext } from "node:vm";
import { build } from "vite";
import { expect, test } from "vitest";
import config from "../vite.config.ts";
import { classicWorker } from "./offline-workers.ts";

const names = ["mind-session-worker", "own-choice-session-worker", "morning-session-worker"], entry = "virtual:workers", folder = import.meta.dirname;

test("the offline file can carry the workers of a living society with every chunk they load", async () => {
  const start = names.map((name) => `new Worker(new URL("${name}.ts", import.meta.url), { type: "module" });`).join("\n");
  const result = await build({
    configFile: false, root: path.dirname(folder), logLevel: "silent", resolve: config.resolve!, worker: config.worker!,
    plugins: [{ name: "workers", resolveId: (id) => id === entry ? path.join(folder, "workers.js") : undefined,
      load: (id) => id === path.join(folder, "workers.js") ? start : undefined }],
    build: { target: config.build!.target!, modulePreload: false, write: false, rollupOptions: { input: entry } },
  });
  if (!("output" in result)) throw Error("No bundle.");
  const files = new Map(result.output.map((file) => [path.basename(file.fileName), String(file.type === "chunk" ? file.code : file.source)]));
  const read = (file: string) => files.get(file)!.replaceAll("__VITE_PRELOAD__", "void 0");
  for (const name of names) {
    const file = [...files.keys()].find((each) => each.startsWith(name))!;
    expect(await classicWorker(read(file), name, read, async () => null)).not.toContain('import("./');
  }
}, 120_000);

test("the offline city worker inlines shared dependencies of its loaded city", async () => {
  const chunks = new Map([
    ["city.js", 'import { height } from "./shared.js"; export { height as skyline };'],
    ["shared.js", "const height = 42; export { height };"],
  ]);
  const self = { location: { href: "blob:worker" }, result: undefined as Promise<number> | undefined };
  const worker = await classicWorker('self.result = import("./city.js").then(({ skyline }) => skyline); export {};', "city-worker.js",
    (name) => {
      const chunk = chunks.get(name);
      if (chunk === undefined) throw Error("Missing " + name);
      return chunk;
    }, async () => null);
  runInNewContext(worker, { self });
  expect(await self.result).toBe(42);
  expect(worker).not.toContain('import("./');
});
