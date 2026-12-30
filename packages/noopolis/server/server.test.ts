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

test("the folder launcher serves packaged city pages, models, landing media and notices only", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-city-assets-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const files = {
    "cities/buenos-aires-almagro/map.json": "application/json",
    "cities/buenos-aires/overview.json": "application/json",
    "cities/buenos-aires/pages/8-11.json": "application/json",
    "cities/pompeii/house-plots.json": "application/json",
    "cities/amsterdam/roofs.json": "application/json",
    "assets/person-3d.glb": "model/gltf-binary",
    "home/scenes-loop.mp4": "video/mp4",
    "home/scenes-loop.avif": "image/avif",
    "third-party-notices.txt": "text/plain",
    "font-license.txt": "text/plain",
  };
  const denied = ["cities/rome/other.json", "cities/rome/pages/notes.json", "cities/rome/pages/8-11.txt",
    "home/other.mp4", "other.txt", "cities/rome/city.json", "cities/rome/pages/8-11/extra.json"];
  for (const file of [...Object.keys(files), ...denied]) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file);
  }
  const server = createNoopolisServer({ root, indexPath: path.join(root, "index.html") });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.onTestFinished(() => new Promise<void>((done) => server.close(() => done())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  for (const [file, type] of Object.entries(files)) {
    const response = await fetch(base + file + "?v=1");
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get("content-type")?.split(";")[0], type, file);
    assert.equal(await response.text(), file);
    const head = await fetch(base + "library/" + file, { method: "HEAD" });
    assert.equal(head.status, 200, file);
    assert.equal(await head.text(), "");
  }
  for (const file of denied) assert.equal((await fetch(base + file)).status, 404, file);
  assert.equal((await fetch(base + "cities/pompeii/house-plots.json", { method: "POST" })).status, 405);
});

test("hashed build assets allow browser caching while HTML routes and /api/ stay no-store", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "noopolis-cache-"));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const indexPath = path.join(root, "index.html");
  await writeFile(indexPath, "<!doctype html><title>Noopolis</title>");
  await mkdir(path.join(root, "assets"));
  await writeFile(path.join(root, "assets", "manifest-AbCd1234.js"), "export {};");
  await writeFile(path.join(root, "assets", "tree-atlas-AbCd1234.js"), "export const s = '" + "a".repeat(1_100_000) + "';");
  const server = createNoopolisServer({ root, indexPath });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.onTestFinished(() => new Promise<void>((done) => server.close(() => done())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  assert.equal((await fetch(base)).headers.get("cache-control"), "no-store");
  assert.equal((await fetch(base + "api/workspace")).headers.get("cache-control"), "no-store");
  assert.equal((await fetch(base + "assets/manifest-AbCd1234.js")).headers.get("cache-control"), "public, max-age=31536000, immutable");
  const big = await fetch(base + "assets/tree-atlas-AbCd1234.js", { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(big.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(big.headers.get("content-encoding"), "gzip");
  assert.ok((await big.text()).length > 1_100_000);
});
