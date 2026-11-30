import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { parse } from "yaml";
import { STORAGE, type Society, type Workspace } from "@noopolis/model";
import { must } from "./world-test-support.ts";

// The exported world parts this test reads.
interface ExportedWorld { bodies: Record<string, { service?: unknown }>; navigation: { foot_clearance?: unknown } }

test("the offline world builder places homes, residents and transit, then reopens the same runnable project", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 75000,
}, async t => {
  const { chromium } = (await import(process.env.NOOPOLIS_PLAYWRIGHT ?? "playwright-core")) as typeof import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 1250, height: 820 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const modal = page.getByRole("dialog", { name: "World builder" });
  const stored = () => page.evaluate((key: string): Society | undefined => {
    const data: Workspace = JSON.parse(localStorage.getItem(key) ?? "null");
    return data.societies.find(p => p.id === data.active);
  }, STORAGE);
  await page.goto(new URL("../../../dist/offline.html", import.meta.url).href);
  await button("New society").click();
  await page.getByLabel("Society name").fill("Union Square");
  await page.getByLabel("Visual skin").selectOption("metropolis");
  await button("Create society").click();
  await button("World builder").click();
  await modal.getByLabel("Houses", { exact: true }).fill("2");
  await modal.getByLabel("Agents", { exact: true }).fill("6");
  await modal.getByRole("checkbox", { name: "City buses" }).check();
  await modal.getByRole("spinbutton", { name: /Buses in service/ }).fill("1");
  await modal.getByLabel("Rail service").selectOption("tram");
  await modal.getByRole("button", { name: "Stops" }).click();
  await modal.locator('[data-finder-place*="station"]').first().waitFor();
  assert.equal(must(await stored()).people.length, 0, "the preview is a draft");
  await modal.getByRole("button", { name: "Apply to world" }).click();
  await modal.waitFor({ state: "hidden" });
  const saved = must(await stored(), "the saved society");
  assert.equal(saved.people.length, 6);
  assert.equal(saved.teams.filter(t => t.groupType === "Household").length, 2);
  assert.equal(saved.people.filter(p => p.trips?.length).length, 6);
  assert.deepEqual(saved.liveSession?.publicTransport, { buses: { count: 1 }, rail: { mode: "tram" } });
  await page.reload();
  await page.locator('.city-pane[data-live-buses="1"][data-live-trams="1"]').waitFor();
  await button("World builder").click();
  await modal.getByLabel("Agents", { exact: true }).fill("7");
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.deepEqual(await stored(), saved);
  const downloading = page.waitForEvent("download");
  await button("Export").click();
  const zip = unzipSync(await readFile(await (await downloading).path()));
  assert.deepEqual(JSON.parse(strFromU8(must(zip["noopolis.json"]))).society, saved);
  const settings: { world: string } = JSON.parse(strFromU8(must(zip["live-session.json"])));
  const world: ExportedWorld = parse(strFromU8(must(zip[settings.world])));
  assert.equal(Object.values(world.bodies).filter(body => body.service).length, 2);
  assert.ok(world.navigation.foot_clearance);
  assert.equal(saved.people.filter(p => zip["agents/" + p.id + "/Spawnfile"]).length, 6);
  assert.deepEqual(errors, []);
});
