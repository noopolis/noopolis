import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createNoopolisServer } from "./server.ts";

test("every builder page, Library tabs included, serves the app so a reload lands back on it", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-pages-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const indexPath = path.join(root, "index.html");
  await writeFile(indexPath, "<!doctype html><title>Noopolis</title>");
  await mkdir(path.join(root, "assets"));
  await writeFile(path.join(root, "assets", "app.js"), "export {};");
  const server = createNoopolisServer({ root, indexPath });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.onTestFinished(() => new Promise<void>((done) => server.close(() => done())));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const status = async (page: string): Promise<number> => (await fetch(new URL(page, url))).status;
  for (const page of ["", "canvas", "library", "library/societies", "library/mcp-servers", "about"]) assert.equal(await status(page), 200, page);
  // A tab page's relative script links resolve one folder down.
  for (const file of ["assets/app.js", "library/assets/app.js"]) assert.equal(await status(file), 200, file);
  for (const page of ["nope", "library/assets/../index.html", "library/a/b", "library/../canvas.json"]) assert.equal(await status(page), 404, page);
});
