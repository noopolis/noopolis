// The Almagro residents drawn as their authored characters (noopolis.person-glb.v1) in the built static site: the
// flat's two residents come in as characters once found, each fetched as its own lean file, with no console or page
// error, and Amsterdam, whose people wear no characters, never asks for one. Where no files ship (the offline file)
// people keep their own looks quietly: person-glb-layer.test.ts.
import assert from "node:assert/strict";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import type { Browser, Page } from "playwright-core";
import { test } from "vitest";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openPlaceFinder } from "./place-finder-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const characterFile = /\/almagro-[a-z]+-[\w-]+\.glb$/;

interface Watched { page: Page; errors: string[]; characters: Map<string, number> }
async function watched(browser: Browser): Promise<Watched> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), errors: string[] = [], characters = new Map<string, number>();
  page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push("console.error: " + message.text()); });
  page.on("requestfinished", (request) => {
    if (!characterFile.test(request.url())) return;
    void request.sizes().then((sizes) => characters.set(request.url().split("/").pop() ?? "", sizes.responseBodySize));
  });
  return { page, errors, characters };
}

async function open(page: Page, url: string, project: Society): Promise<void> {
  await openWithWorkspace(page, url, { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, {});
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120000 });
}

async function findMara(page: Page): Promise<void> {
  await openPlaceFinder(page);
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill("Mara");
  await page.locator(".place-finder-result[data-type='agent'][data-place-id='mara']").click();
}

const almagro = (): Society => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  // At 09:30 Mara teaches and Julián tinkers at the table.
  project.liveSession = { ...project.liveSession, startMinute: 9 * 60 + 30 };
  return project;
};

test("the flat's residents come in as their characters, lean and without an error", { skip: !driver, timeout: 300000 }, async (t) => {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const { page, errors, characters } = await watched(browser), project = almagro();
  await open(page, site.origin + "canvas/?project=" + project.id + "#world", project);
  await findMara(page);
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["drawnCharacters"]) >= 2, undefined, { timeout: 120000 });
  for (const name of ["mara", "julian"]) assert.ok([...characters.keys()].some((file) => file.startsWith("almagro-" + name + "-")), name);
  for (const [file, bytes] of characters) assert.ok(bytes > 0 && bytes <= 1_000_000, `${file}: ${bytes} bytes`);
  assert.deepEqual(errors, []);
});

test("Amsterdam, whose people wear no characters, never fetches one", { skip: !driver, timeout: 300000 }, async (t) => {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const { page, characters } = await watched(browser), project = amsterdamSociety(), fetched: string[] = [];
  page.on("request", (request) => { if (/\/characters\/|almagro-/.test(request.url())) fetched.push(request.url()); });
  await open(page, site.origin + "canvas/?project=" + project.id + "#world", project);
  // A few ticks of the city playing, its people out in the streets.
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) >= 4, undefined, { timeout: 120000 });
  assert.equal(await page.locator(".orbit-pane").getAttribute("data-drawn-characters"), "0");
  assert.deepEqual(fetched, []);
  assert.equal(characters.size, 0);
});
