// Inside the heads of the Covid 2020 couple, in the built app on the scripted test model: one click from the world
// goes inside Mara's head, her parts speak in turn and she says the line aloud; a face drills into what that part said
// with its own prompt; Julián's head opens beside hers; and Back steps out one level at a time, to the world.
import assert from "node:assert/strict";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace, testProviders } from "./workspace-driver.ts";

const crumbs = (page: Page): Promise<string[]> => page.locator(".inside-crumbs li").allInnerTexts();

test("one click goes inside a head, a face drills into a part, two heads sit side by side, and Back steps out", { skip: !driver, timeout: 300000 }, async (t) => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  // At the authored breakfast both residents are awake and can answer each other.
  project.liveSession = { ...project.liveSession, startMinute: 8 * 60 + 15 };
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, testProviders());
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120000 });

  // Mara chosen in the world: the world and her panel each offer the way in.
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill("Mara");
  await page.locator(".place-finder-result[data-type='agent'][data-place-id='mara']").click();
  await page.locator("#inspector[data-entity='mara']").getByRole("button", { name: "Go inside Mara's head" }).waitFor();
  await page.locator(".world-hud").getByRole("button", { name: "Go inside Mara's head" }).click();

  // Her five parts sit round her head; each speaks in turn, then she says the line aloud.
  const mara = page.locator("[data-inner-room='mara']");
  await mara.locator("[data-inner-said]").waitFor({ timeout: 120000 });
  assert.equal(await mara.locator(".inner-seat").count(), 5);
  assert.ok(Number(await mara.locator(".inner-transcript").getAttribute("data-voices")) >= 1, "the parts spoke before the line");
  assert.deepEqual(await crumbs(page), ["World", "Mara"]);

  // A face opens what that part said over time, with its own prompt and raw reply.
  await mara.locator(".inner-seat[data-part='shadow']").click();
  const shadow = page.locator("[data-inner-part-view='mara/shadow']");
  await shadow.waitFor();
  assert.deepEqual(await crumbs(page), ["World", "Mara", "Shadow"]);
  await shadow.locator("[data-part-prompt]").first().click();
  await shadow.locator("[data-part-ask='Shadow']", { hasText: "You are Shadow, one voice inside the head of Mara" }).waitFor();

  // Back to her head; then Julián's head beside hers, each answering what the other said.
  await page.getByRole("button", { name: "Back to Mara", exact: true }).click();
  await mara.waitFor();
  await page.getByRole("button", { name: "With Julián" }).click();
  await page.locator(".inside-heads[data-heads='2'] [data-inner-room='julian']").waitFor();
  assert.deepEqual(await crumbs(page), ["World", "Mara & Julián"]);

  // Back again leaves the heads for the world, with Mara's own panel.
  await page.getByRole("button", { name: "Back to World", exact: true }).click();
  await page.locator("#inspector[data-entity='mara']:not(.is-inside)").waitFor();
  assert.equal(await page.locator("[data-inner-room]").count(), 0);
});
