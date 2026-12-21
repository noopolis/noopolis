// The offline file draws a world with no network and no files beside it: the engine mounts (not only the layout
// preview), the city shows real geometry and the camera answers input.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { painted, wheelUntil } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

// NOOPOLIS_DIST tests another build folder, as the static site driver does.
const offline = (): URL => process.env["NOOPOLIS_DIST"]
  ? pathToFileURL(path.resolve(process.env["NOOPOLIS_DIST"], "offline.html"))
  : new URL("../dist/offline.html", import.meta.url);

/** How many colours, at 16 levels a channel, cover at least 0.1% of the picture each. */
function paletteSize(png: PNG): number {
  const counts = new Map<number, number>();
  for (let i = 0; i < png.data.length; i += 4) {
    const key = ((png.data[i] ?? 0) >> 4) << 8 | ((png.data[i + 1] ?? 0) >> 4) << 4 | ((png.data[i + 2] ?? 0) >> 4);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const floor = png.width * png.height / 1000;
  return [...counts.values()].filter((count) => count >= floor).length;
}

test("the offline file mounts the street engine, draws the city and zooms on the wheel", { skip: !driver, timeout: 60000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const errors: string[] = [], requests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  await page.context().setOffline(true);
  const project = registryDocument("skin/metropolis");
  const url = offline();
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

  // The engine replaces the layout preview: a world stuck on "layout" never loaded its engine.
  const pane = page.locator('.orbit-pane[data-world-layer="meshes"]');
  await pane.waitFor();
  await painted(page);
  const canvas = page.locator("#orbit");
  const picture = PNG.sync.read(await canvas.screenshot());
  const colours = paletteSize(picture);
  // The grey layout preview holds about 14 colours; the drawn city (roads, roofs, trees, water) about 45.
  assert.ok(colours >= 30, "the city draws real geometry, not a blank or preview frame: " + colours + " colours");

  const before = await pane.getAttribute("data-camera");
  const box = await canvas.boundingBox();
  assert.ok(box, "the world canvas is on the page");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await wheelUntil(page, -240, async () => (await pane.getAttribute("data-camera")) !== before, 6);
  assert.notEqual(await pane.getAttribute("data-camera"), before, "the wheel moves the camera");

  assert.deepEqual(errors, [], "no page errors");
  assert.deepEqual(requests, [], "the offline file asks the network for nothing");
});
