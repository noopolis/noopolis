import assert from "node:assert/strict";
import type { Browser } from "playwright-core";
import { test } from "vitest";
import { openPlaceFinder } from "../../../../../scripts/place-finder-driver.ts";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { emptyWorkspace, STORAGE } from "@noopolis/model";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const launch = async (): Promise<Browser> => {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  return chromium.launch({ headless: true, channel: "chrome" });
};

test("the finder takes a map pin, a typed name and a resident to their real places", { skip: !driver, timeout: 35000 }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const project = canalMetropolis(50);
  const page = await browser.newPage({ viewport: { width: 1320, height: 840 }, reducedMotion: "reduce", offline: true });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(5500);
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), {
    key: STORAGE, data: { ...emptyWorkspace(), active: project.id, societies: [project] },
  });
  const url = new URL("../../../../../dist/offline.html?page=canvas&project=canal-metropolis#world", import.meta.url);
  await page.goto(url.href);
  const city = page.locator(".city-pane");
  await page.locator('.city-pane[data-live-tick="0"]').waitFor();
  let finder = await openPlaceFinder(city);
  const filters = finder.getByRole("group", { name: "Place types" });
  const search = finder.getByRole("combobox");
  assert.ok(await search.evaluate(el => el === document.activeElement));
  for (const name of ["Neighborhoods", "Buildings", "Parks", "Agents", "Transit"]) {
    assert.ok(await filters.getByRole("button", { name, exact: true }).isVisible());
  }
  const terminals = finder.locator("g.atlas-terminal");
  assert.equal(await terminals.count(), 2);
  const bus = finder.getByRole("option", { name: "Bus station", exact: true });
  const busId = await bus.getAttribute("data-place-id");
  const pin = terminals.and(finder.locator('[data-finder-place="' + busId + '"]'));
  const icon = await pin.locator("rect").boundingBox();
  assert.ok(icon);
  await page.mouse.click(icon.x + icon.width / 2, icon.y + icon.height / 2);
  await city.locator(".orbit-path").getByText("Bus station", { exact: true }).waitFor();
  assert.equal(await city.getAttribute("data-city-landmark"), busId);
  assert.equal(await city.getAttribute("data-cutaway"), "");

  finder = await openPlaceFinder(city);
  await filters.getByRole("button", { name: "Transit" }).click();
  await search.fill("lockside train station");
  const train = finder.getByRole("option", { name: "Train station", exact: true });
  assert.equal(await finder.getByRole("option").count(), 1);
  const trainId = await train.getAttribute("data-place-id");
  await search.press("Enter");
  assert.equal(await city.getAttribute("data-city-landmark"), trainId);

  await openPlaceFinder(city);
  await filters.getByRole("button", { name: "Agents" }).click();
  assert.equal(await finder.getByRole("option").count(), project.people.length);
  const person = project.people[0];
  assert.ok(person);
  await search.fill(person.name);
  await search.press("Enter");
  await page.locator('#inspector[data-entity="' + person.id + '"]').waitFor();
  assert.equal(await city.getAttribute("data-city-scope"), person.teamIds.find(id => id.startsWith("home-")));
  assert.deepEqual(errors, []);
});

test("canceling the phone finder preserves the Library preview, its camera and local projects", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 760 }, hasTouch: true, offline: true, reducedMotion: "reduce" });
  page.setDefaultTimeout(5500);
  await page.goto(new URL("../../../../../dist/offline.html?page=library&skin=metropolis", import.meta.url).href);
  const preview = page.getByRole("dialog", { name: "Metropolis", exact: true });
  const saved = () => page.evaluate(key => localStorage.getItem(key), STORAGE);
  const before = await saved();
  const camera = preview.locator("[data-zoom]"), zoom = await camera.innerText();
  const finder = await openPlaceFinder(preview);
  await finder.getByRole("button", { name: "Neighborhoods" }).tap();
  const input = finder.getByRole("combobox");
  await input.fill("nowhere with that name");
  assert.equal(await finder.getByRole("option").count(), 0);
  await finder.getByRole("button", { name: "Clear filters" }).tap();
  await finder.getByRole("button", { name: "Zoom map in" }).tap();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await input.fill("Lockside");
  await input.press("Escape");
  assert.ok(await preview.isVisible());
  assert.equal(await finder.isVisible(), false);
  assert.equal(await camera.innerText(), zoom);
  assert.ok(await preview.getByRole("button", { name: "Find a place" }).evaluate(el => el === document.activeElement));
  assert.equal(await saved(), before);
});
